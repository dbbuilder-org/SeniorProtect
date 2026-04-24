import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from './ui/SafeText';
import { BigButton } from './ui/BigButton';
import { Input } from './ui/Input';
import { LoadingSpinner } from './ui/LoadingSpinner';
import { api } from '../lib/api';

interface CheckFormProps {
  type: 'text' | 'email';
  title: string;
  placeholder: string;
  senderField?: boolean;
  subjectField?: boolean;
  /** Pre-fill the content field (e.g. from voice input) */
  initialContent?: string;
}

export function CheckForm({ type, title, placeholder, senderField = false, subjectField = false, initialContent = '' }: CheckFormProps) {
  const [content, setContent] = useState(initialContent);
  const [sender, setSender] = useState('');
  const [subject, setSubject] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCheck() {
    if (!content.trim()) return;
    setError('');
    setLoading(true);

    try {
      const metadata: { sender?: string; subject?: string } = {};
      if (sender) metadata.sender = sender;
      if (subject) metadata.subject = subject;

      const result = type === 'email'
        ? await api.checkEmail(content, metadata)
        : await api.checkText(content, metadata);

      router.push({
        pathname: '/(tabs)/check-results',
        params: { data: JSON.stringify(result) },
      });
    } catch (err: any) {
      setError(err.message || 'Check failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <LoadingSpinner message={`Checking ${type}...`} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SafeText variant="h1">{title}</SafeText>
          <SafeText variant="body" color="#616161" style={styles.desc}>
            Paste the content below and we'll check it for you.
          </SafeText>

          {error && (
            <View style={styles.errorBox}>
              <SafeText color="#B71C1C">{error}</SafeText>
            </View>
          )}

          <Input
            label="Content"
            value={content}
            onChangeText={setContent}
            placeholder={placeholder}
            multiline
            autoCapitalize="none"
            style={styles.multiline}
          />

          <View style={styles.screenshotNotice}>
            <SafeText variant="caption" color="#757575" align="center">
              Screenshot analysis coming soon — for now, type or paste the text content
            </SafeText>
          </View>

          {senderField && (
            <Input
              label="From (optional)"
              value={sender}
              onChangeText={setSender}
              placeholder="Sender email or name"
              autoCapitalize="none"
            />
          )}

          {subjectField && (
            <Input
              label="Subject (optional)"
              value={subject}
              onChangeText={setSubject}
              placeholder="Email subject line"
            />
          )}

          <BigButton
            title="Check Now"
            onPress={handleCheck}
            disabled={!content.trim()}
            accessibilityLabel={`Check this ${type} for scams`}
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
  errorBox: {
    backgroundColor: '#FFEBEE',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  multiline: { minHeight: 120 },
  screenshotNotice: {
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
});
