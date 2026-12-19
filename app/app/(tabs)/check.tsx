import { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { VoiceInput } from '../../components/voice/VoiceInput';
import Ionicons from '@expo/vector-icons/Ionicons';

/** Heuristic: decide which check type fits a spoken description */
function detectContentType(text: string): 'url' | 'text' {
  const t = text.trim().toLowerCase();
  if (/https?:\/\/|www\.|\.com|\.org|\.net|\.gov|\.edu|click here|link/.test(t)) return 'url';
  return 'text';
}

export default function CheckScreen() {
  const [voiceTranscript, setVoiceTranscript] = useState('');

  function handleVoiceTranscript(text: string) {
    setVoiceTranscript(text);
    // Auto-route based on content type
    const type = detectContentType(text);
    if (type === 'url') {
      router.push({ pathname: '/(tabs)/check-url', params: { prefill: text } });
    } else {
      router.push({ pathname: '/(tabs)/check-text', params: { prefill: text } });
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <SafeText variant="h1" style={styles.heading}>Check Something</SafeText>
        <SafeText variant="body" color="#616161" style={styles.sub}>
          Not sure if something is safe? Check it here.
        </SafeText>

        {/* Voice input — describe what you received */}
        <View style={styles.voiceCard}>
          <View style={styles.voiceCardHeader}>
            <Ionicons name="mic" size={24} color="#7B1FA2" />
            <SafeText variant="h3" color="#4A148C" style={styles.voiceCardTitle}>
              Describe it by voice
            </SafeText>
          </View>
          <SafeText variant="body" color="#616161" style={styles.voiceCardDesc}>
            Tap the mic and describe what you received — a text, email, or link.
          </SafeText>
          <View style={styles.voiceRow}>
            <VoiceInput
              onTranscript={handleVoiceTranscript}
              label="Speak to check"
            />
            <SafeText variant="body" color="#9E9E9E" style={styles.voiceOrText}>
              Tap mic and describe what you received
            </SafeText>
          </View>
        </View>

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <SafeText variant="caption" color="#9E9E9E" style={styles.dividerText}>or choose below</SafeText>
          <View style={styles.dividerLine} />
        </View>

        <BigButton
          title="Check a Text Message"
          onPress={() => router.push('/(tabs)/check-text')}
          style={styles.btn}
          accessibilityLabel="Check a text message for scams"
        />
        <BigButton
          title="Check an Email"
          onPress={() => router.push('/(tabs)/check-email')}
          style={styles.btn}
          variant="outline"
          accessibilityLabel="Check an email for scams"
        />
        <BigButton
          title="Check a Link"
          onPress={() => router.push('/(tabs)/check-url')}
          style={styles.btn}
          variant="outline"
          accessibilityLabel="Check a link or website for scams"
        />
        <BigButton
          title="Check a Phone Number"
          onPress={() => router.push('/(tabs)/check-phone')}
          style={styles.btn}
          variant="outline"
          accessibilityLabel="Check a phone number"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 20, paddingTop: 24, paddingBottom: 40 },
  heading: { marginBottom: 4 },
  sub: { marginBottom: 20 },

  voiceCard: {
    backgroundColor: '#F3E5F5',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#CE93D8',
    gap: 12,
  },
  voiceCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  voiceCardTitle: { fontWeight: '700' },
  voiceCardDesc: { lineHeight: 22 },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  voiceOrText: { flex: 1, lineHeight: 20 },

  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E0E0E0',
  },
  dividerText: { paddingHorizontal: 4 },

  btn: { marginBottom: 12 },
});
