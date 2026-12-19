import { View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { SafeText } from './SafeText';
import { BigButton } from './BigButton';
import Ionicons from '@expo/vector-icons/Ionicons';

interface UpgradePromptProps {
  featureName?: string;
}

export function UpgradePrompt({ featureName = 'this feature' }: UpgradePromptProps) {
  return (
    <View style={styles.container}>
      <Ionicons name="book-outline" size={56} color="#7B1FA2" style={styles.icon} />
      <SafeText variant="h2" align="center" style={styles.title}>
        Your Legacy
      </SafeText>
      <SafeText variant="body" color="#616161" align="center" style={styles.sub}>
        Preserve your memories, your wisdom, and your voice for the people you love.
      </SafeText>
      <View style={styles.features}>
        {[
          'Daily guided memory questions',
          'Speak or type your answers',
          'AI-powered personality portrait',
          'Share your story with family',
        ].map((f) => (
          <View key={f} style={styles.featureRow}>
            <Ionicons name="checkmark-circle" size={22} color="#7B1FA2" />
            <SafeText variant="body" style={styles.featureText}>{f}</SafeText>
          </View>
        ))}
      </View>
      <BigButton
        title="Upgrade — $7.99/mo"
        onPress={() => router.push('/upgrade')}
        style={styles.btn}
        accessibilityLabel="Upgrade to Your Legacy for $7.99 per month"
      />
      <SafeText variant="caption" color="#9E9E9E" align="center" style={styles.annual}>
        Or $59.99/year · Cancel anytime · Gift to a loved one
      </SafeText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    paddingTop: 40,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  icon: { marginBottom: 16 },
  title: { marginBottom: 8 },
  sub: { marginBottom: 24, maxWidth: 300 },
  features: { width: '100%', marginBottom: 28, gap: 14 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureText: { flex: 1 },
  btn: { marginBottom: 12 },
  annual: { marginTop: 4 },
});
