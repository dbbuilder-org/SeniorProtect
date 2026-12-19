import { useState, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, ActivityIndicator, View } from 'react-native';
import { Audio, AVPlaybackStatus } from 'expo-av';
import { SafeText } from '../ui/SafeText';
import { api } from '../../lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';

interface SpeakButtonProps {
  /** Text to be spoken via TTS */
  text: string;
  /** If true, begins loading and playing as soon as mounted */
  autoPlay?: boolean;
  /** Label shown below the button */
  label?: string;
  /** Size variant */
  size?: 'small' | 'large';
  /** Override button background color */
  color?: string;
}

type PlayState = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

/**
 * A speak/play button that fetches TTS from the server and plays it via expo-av.
 * The server saves the audio as a static file; this component just plays from the URL.
 */
export function SpeakButton({
  text,
  autoPlay = false,
  label,
  size = 'large',
  color = '#1565C0',
}: SpeakButtonProps) {
  const [playState, setPlayState] = useState<PlayState>('idle');
  const soundRef = useRef<Audio.Sound | null>(null);
  const autoPlayedRef = useRef(false);

  useEffect(() => {
    return () => {
      soundRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (autoPlay && !autoPlayedRef.current && playState === 'idle') {
      autoPlayedRef.current = true;
      handlePress();
    }
  });

  async function handlePress() {
    // If currently playing, pause
    if (playState === 'playing' && soundRef.current) {
      await soundRef.current.pauseAsync().catch(() => {});
      setPlayState('paused');
      return;
    }

    // If paused, resume
    if (playState === 'paused' && soundRef.current) {
      await soundRef.current.playAsync().catch(() => {});
      setPlayState('playing');
      return;
    }

    // Otherwise load and play fresh
    if (soundRef.current) {
      await soundRef.current.unloadAsync().catch(() => {});
      soundRef.current = null;
    }

    setPlayState('loading');

    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });

      const { url } = await api.speakText(text);
      const fullUrl = `${BASE_URL}${url}`;

      const { sound } = await Audio.Sound.createAsync(
        { uri: fullUrl },
        { shouldPlay: true },
        (status: AVPlaybackStatus) => {
          if (!status.isLoaded) return;
          if (status.didJustFinish) {
            setPlayState('idle');
            soundRef.current?.unloadAsync().catch(() => {});
            soundRef.current = null;
          }
        }
      );

      soundRef.current = sound;
      setPlayState('playing');
    } catch {
      setPlayState('error');
    }
  }

  const iconName =
    playState === 'playing' ? 'pause-circle' :
    playState === 'error' ? 'refresh-circle' :
    'volume-high';

  const isLarge = size === 'large';
  const btnSize = isLarge ? 64 : 48;
  const iconSize = isLarge ? 32 : 24;

  return (
    <View style={styles.container}>
      <Pressable
        style={[
          styles.btn,
          { width: btnSize, height: btnSize, borderRadius: btnSize / 2, backgroundColor: color },
          playState === 'error' && styles.btnError,
        ]}
        onPress={handlePress}
        disabled={playState === 'loading'}
        accessibilityLabel={
          playState === 'playing' ? 'Pause audio' :
          playState === 'paused' ? 'Resume audio' :
          playState === 'error' ? 'Retry audio' :
          label ?? 'Hear this explained'
        }
        accessibilityRole="button"
        accessibilityState={{ busy: playState === 'loading' }}
      >
        {playState === 'loading' ? (
          <ActivityIndicator size={isLarge ? 'large' : 'small'} color="#FFFFFF" />
        ) : (
          <Ionicons name={iconName} size={iconSize} color="#FFFFFF" />
        )}
      </Pressable>

      {label ? (
        <SafeText
          variant="caption"
          color={playState === 'error' ? '#B71C1C' : '#616161'}
          style={styles.label}
        >
          {playState === 'error' ? 'Tap to retry' : label}
        </SafeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: 6 },
  btn: { alignItems: 'center', justifyContent: 'center' },
  btnError: { backgroundColor: '#C62828' },
  label: { textAlign: 'center' },
});
