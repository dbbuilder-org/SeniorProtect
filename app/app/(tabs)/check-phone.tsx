import { useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { Input } from '../../components/ui/Input';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { api } from '../../lib/api';

export default function CheckPhoneScreen() {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCheck() {
    const trimmed = phone.trim();
    if (!trimmed) return;
    setError('');
    setLoading(true);
    try {
      const result = await api.checkPhone(trimmed);
      router.push({ pathname: '/(tabs)/check-results', params: { data: JSON.stringify(result) } });
    } catch (err: any) {
      setError(err.message || 'Could not check that number. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <LoadingSpinner message="Checking number..." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SafeText variant="h1">Check a Phone Number</SafeText>
          <SafeText variant="body" color="#616161" style={styles.desc}>
            Enter a phone number and we'll give you guidance on whether to answer or call back.
          </SafeText>
          {error && (
            <View style={styles.errorBox}>
              <SafeText color="#B71C1C">{error}</SafeText>
            </View>
          )}
          <Input
            label="Phone Number"
            value={phone}
            onChangeText={setPhone}
            placeholder="e.g. 555-867-5309"
            keyboardType="phone-pad"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Phone number to check"
            accessibilityHint="Enter the phone number you want to check"
          />
          <BigButton
            title="Check This Number"
            onPress={handleCheck}
            disabled={!phone.trim()}
            accessibilityLabel="Check this phone number"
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
