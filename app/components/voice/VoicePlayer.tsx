import { useState, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, ActivityIndicator } from 'react-native';
import { Audio } from 'expo-av';
import { SafeText } from '../ui/SafeText';
import Ionicons from '@expo/vector-icons/Ionicons';

interface VoicePlayerProps {
  audioUrl: string;
  /** Accessible description of what's being played */
  label?: string;
}

export function VoicePlayer({ audioUrl, label = 'Play question audio' }: VoicePlayerProps) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');

  useEffect(() => {
    // Configure audio session on mount
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      allowsRecordingIOS: false,
    }).catch(() => {});

    return () => {
      soundRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  // Reload if URL changes
  useEffect(() => {
    soundRef.current?.unloadAsync().catch(() => {});
    soundRef.current = null;
    setStatus('idle');
  }, [audioUrl]);

  async function handlePress() {
    if (status === 'playing') {
      await soundRef.current?.pauseAsync();
      setStatus('paused');
      return;
    }

    if (status === 'paused') {
      await soundRef.current?.playAsync();
      setStatus('playing');
      return;
    }

    // idle or error — load and play
    setStatus('loading');
    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUrl },
        { shouldPlay: true },
        (playbackStatus) => {
          if (!playbackStatus.isLoaded) return;
          if (playbackStatus.didJustFinish) {
            setStatus('idle');
            soundRef.current?.unloadAsync().catch(() => {});
            soundRef.current = null;
          }
        }
      );
      soundRef.current = sound;
      setStatus('playing');
    } catch {
      setStatus('error');
    }
  }

  const iconName = status === 'playing' ? 'pause-circle' : 'play-circle';
  const iconColor = status === 'error' ? '#B71C1C' : '#7B1FA2';
  const labelText =
    status === 'loading' ? 'Loading...' :
    status === 'playing' ? 'Pause' :
    status === 'paused' ? 'Resume' :
    status === 'error' ? 'Retry' :
    'Listen to question';

  return (
    <Pressable
      style={styles.container}
      onPress={handlePress}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy: status === 'loading' }}
    >
      {status === 'loading' ? (
        <ActivityIndicator size={28} color="#7B1FA2" />
      ) : (
        <Ionicons name={iconName} size={36} color={iconColor} />
      )}
      <View>
        <SafeText variant="body" color={iconColor} style={styles.label}>{labelText}</SafeText>
        {status === 'error' && (
          <SafeText variant="caption" color="#B71C1C">Could not load audio</SafeText>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F3E5F5',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    minHeight: 60,
  },
  label: { fontWeight: '600' },
});
