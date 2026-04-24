import { useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { Input } from '../../components/ui/Input';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { api } from '../../lib/api';

export default function CheckUrlScreen() {
  const { prefill } = useLocalSearchParams<{ prefill?: string }>();
  const [url, setUrl] = useState(prefill || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCheck() {
    const trimmed = url.trim();
    if (!trimmed) return;
    const withProtocol = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    setError('');
    setLoading(true);
    try {
      const result = await api.checkUrl(withProtocol);
      router.push({ pathname: '/(tabs)/check-results', params: { data: JSON.stringify(result) } });
    } catch (err: any) {
      setError(err.message || 'Could not check that link. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <LoadingSpinner message="Checking link..." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SafeText variant="h1">Check a Link</SafeText>
          <SafeText variant="body" color="#616161" style={styles.desc}>
            Paste any link here and we'll check if it's safe before you open it.
          </SafeText>
          {error && (
            <View style={styles.errorBox}>
              <SafeText color="#B71C1C">{error}</SafeText>
            </View>
          )}
          <Input
            label="Link or Web Address"
            value={url}
            onChangeText={setUrl}
            placeholder="Paste the link here"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Link to check"
            accessibilityHint="Paste the link or web address you want to check for safety"
          />
          <BigButton
            title="Check This Link"
            onPress={handleCheck}
            disabled={!url.trim()}
            accessibilityLabel="Check this link for scams"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  content: { padding: 20, paddingTop: 16 },
  desc: { marginTop: 2, marginBottom: 12 },
  errorBox: { backgroundColor: '#FFEBEE', padding: 12, borderRadius: 8, marginBottom: 12 },
});
