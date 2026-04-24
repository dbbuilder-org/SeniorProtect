import { useState, useRef } from 'react';
import { Pressable, StyleSheet, View, ActivityIndicator } from 'react-native';
import { Audio } from 'expo-av';
import { SafeText } from '../ui/SafeText';
import { api } from '../../lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';

interface VoiceRecorderProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
}

type RecordState = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'error';

export function VoiceRecorder({ onTranscript, disabled = false }: VoiceRecorderProps) {
  const recordingRef = useRef<Audio.Recording | null>(null);
  const [state, setState] = useState<RecordState>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  async function startRecording() {
    setState('requesting');
    setErrorMsg('');
    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        setErrorMsg('Microphone permission is required to record your voice.');
        setState('error');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setState('recording');
    } catch {
      setErrorMsg('Could not start recording. Please try again.');
      setState('error');
    }
  }

  async function stopAndTranscribe() {
    if (!recordingRef.current) return;
    setState('transcribing');

    try {
      await recordingRef.current.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });

      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      if (!uri) {
        setErrorMsg('Recording failed. Please try again.');
        setState('error');
        return;
      }

      const { text } = await api.transcribeAudio(uri);
      if (!text.trim()) {
        setErrorMsg('No speech detected. Please try speaking clearly.');
        setState('error');
        return;
      }

      onTranscript(text.trim());
      setState('idle');
    } catch (err: any) {
      setErrorMsg(err.message || 'Transcription failed. Please try again.');
      setState('error');
    }
  }

  async function cancel() {
    if (recordingRef.current) {
      try {
        await recordingRef.current.stopAndUnloadAsync();
      } catch {}
      recordingRef.current = null;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
    setState('idle');
    setErrorMsg('');
  }

  const isRecording = state === 'recording';
  const isBusy = state === 'requesting' || state === 'transcribing';

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Pressable
          style={[
            styles.recordBtn,
            isRecording && styles.recordBtnActive,
            (isBusy || disabled) && styles.recordBtnDisabled,
          ]}
          onPress={isRecording ? stopAndTranscribe : startRecording}
          disabled={isBusy || disabled}
          accessibilityLabel={isRecording ? 'Stop recording and transcribe' : 'Record your answer by voice'}
          accessibilityRole="button"
          accessibilityState={{ busy: isBusy }}
        >
          {isBusy ? (
            <ActivityIndicator size={24} color="#FFFFFF" />
          ) : (
            <Ionicons
              name={isRecording ? 'stop-circle' : 'mic'}
              size={28}
              color="#FFFFFF"
            />
          )}
        </Pressable>

        <View style={styles.labelWrap}>
          <SafeText variant="body" color={isRecording ? '#C62828' : '#424242'} style={styles.label}>
            {state === 'idle' && 'Speak your answer'}
            {state === 'requesting' && 'Requesting microphone...'}
            {state === 'recording' && 'Recording — tap to finish'}
            {state === 'transcribing' && 'Transcribing your voice...'}
            {state === 'error' && 'Try again'}
          </SafeText>
          {isRecording && (
            <SafeText variant="caption" color="#9E9E9E">Tap the button when done speaking</SafeText>
          )}
        </View>

        {isRecording && (
          <Pressable
            style={styles.cancelBtn}
            onPress={cancel}
            accessibilityLabel="Cancel recording"
            accessibilityRole="button"
          >
            <Ionicons name="close-circle" size={24} color="#9E9E9E" />
          </Pressable>
        )}
      </View>

      {state === 'error' && errorMsg ? (
        <SafeText variant="caption" color="#B71C1C" style={styles.errorText}>{errorMsg}</SafeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  recordBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#7B1FA2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordBtnActive: { backgroundColor: '#C62828' },
  recordBtnDisabled: { backgroundColor: '#BDBDBD' },
  labelWrap: { flex: 1, gap: 2 },
  label: { fontWeight: '600' },
  cancelBtn: { padding: 4 },
  errorText: { marginLeft: 4 },
});
