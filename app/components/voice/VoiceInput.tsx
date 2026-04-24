import { useState, useRef } from 'react';
import { Pressable, StyleSheet, View, ActivityIndicator, Modal } from 'react-native';
import { Audio } from 'expo-av';
import { SafeText } from '../ui/SafeText';
import { api } from '../../lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';

interface VoiceInputProps {
  onTranscript: (text: string) => void;
  /** Label shown on the mic button — defaults to 'Check by voice' */
  label?: string;
  disabled?: boolean;
}

type State = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'error';

/**
 * Inline mic button for quick voice-to-text check input.
 * Max 60 seconds. Shows a modal overlay while recording.
 */
export function VoiceInput({ onTranscript, label = 'Check by voice', disabled = false }: VoiceInputProps) {
  const recordingRef = useRef<Audio.Recording | null>(null);
  const [state, setState] = useState<State>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const MAX_SECONDS = 60;

  async function startRecording() {
    setState('requesting');
    setErrorMsg('');
    setElapsed(0);

    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        setErrorMsg('Microphone permission required.');
        setState('error');
        return;
      }

      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setState('recording');

      // Auto-stop at 60 seconds
      timerRef.current = setInterval(() => {
        setElapsed((s) => {
          if (s + 1 >= MAX_SECONDS) {
            stopAndTranscribe();
            return MAX_SECONDS;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('Could not start recording. Please try again.');
      setState('error');
    }
  }

  async function stopAndTranscribe() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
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
        setErrorMsg('No speech detected. Please speak clearly and try again.');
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
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recordingRef.current) {
      try { await recordingRef.current.stopAndUnloadAsync(); } catch {}
      recordingRef.current = null;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
    setState('idle');
    setErrorMsg('');
  }

  const showModal = state === 'recording' || state === 'transcribing' || state === 'requesting';

  return (
    <>
      <Pressable
        style={[styles.micBtn, (disabled || showModal) && styles.micBtnDisabled]}
        onPress={state === 'error' ? () => setState('idle') : startRecording}
        disabled={disabled || showModal}
        accessibilityLabel={label}
        accessibilityRole="button"
      >
        {state === 'error' ? (
          <Ionicons name="refresh" size={22} color="#FFFFFF" />
        ) : (
          <Ionicons name="mic" size={22} color="#FFFFFF" />
        )}
      </Pressable>

      <Modal
        visible={showModal}
        transparent
        animationType="fade"
        onRequestClose={cancel}
      >
        <Pressable style={styles.overlay} onPress={() => {}}>
          <View style={styles.panel}>
            {state === 'requesting' && (
              <>
                <ActivityIndicator size="large" color="#7B1FA2" />
                <SafeText variant="bodyLarge" align="center" style={styles.panelText}>
                  Starting microphone...
                </SafeText>
              </>
            )}

            {state === 'recording' && (
              <>
                <View style={styles.pulseRing}>
                  <View style={styles.micCircle}>
                    <Ionicons name="mic" size={48} color="#FFFFFF" />
                  </View>
                </View>
                <SafeText variant="h2" align="center" color="#C62828" style={styles.panelText}>
                  Recording...
                </SafeText>
                <SafeText variant="body" color="#616161" align="center">
                  {MAX_SECONDS - elapsed}s remaining — tap below when done
                </SafeText>
                <Pressable
                  style={styles.stopBtn}
                  onPress={stopAndTranscribe}
                  accessibilityLabel="Stop recording"
                  accessibilityRole="button"
                >
                  <Ionicons name="stop-circle" size={28} color="#FFFFFF" />
                  <SafeText variant="bodyLarge" color="#FFFFFF" style={styles.stopBtnLabel}>
                    Done Speaking
                  </SafeText>
                </Pressable>
                <Pressable
                  style={styles.cancelBtn}
                  onPress={cancel}
                  accessibilityLabel="Cancel"
                  accessibilityRole="button"
                >
                  <SafeText variant="body" color="#9E9E9E">Cancel</SafeText>
                </Pressable>
              </>
            )}

            {state === 'transcribing' && (
              <>
                <ActivityIndicator size="large" color="#7B1FA2" />
                <SafeText variant="bodyLarge" align="center" style={styles.panelText}>
                  Writing it down...
                </SafeText>
              </>
            )}
          </View>
        </Pressable>
      </Modal>

      {state === 'error' && errorMsg ? (
        <SafeText variant="caption" color="#B71C1C" style={styles.errorText}>{errorMsg}</SafeText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  micBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#7B1FA2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnDisabled: { opacity: 0.5 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  panel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 36,
    alignItems: 'center',
    width: '100%',
    gap: 20,
    minHeight: 260,
    justifyContent: 'center',
  },
  panelText: { marginTop: 8 },
  pulseRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(198, 40, 40, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#C62828',
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 14,
    gap: 10,
    minHeight: 60,
    width: '100%',
    justifyContent: 'center',
  },
  stopBtnLabel: { fontWeight: '700' },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 24,
    minHeight: 44,
    justifyContent: 'center',
  },
  errorText: { marginTop: 4 },
});
