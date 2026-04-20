import React from 'react';
import { View, StyleSheet, ScrollView, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useTextSize, STEP_LABELS } from '../../contexts/TextSizeContext';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { Card } from '../../components/ui/Card';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '../../lib/api';

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const { step, setStep, label } = useTextSize();

  function handleFontSizeChange(newStep: number) {
    setStep(newStep);
    // Sync to server (fire-and-forget; AsyncStorage is source of truth on device)
    api.updateProfile({ fontSizePreference: newStep }).catch(() => {});
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Text allowFontScaling={false} style={styles.headerIcon}>{'\u2699\uFE0F'}</Text>
          <SafeText variant="h1">Settings</SafeText>
        </View>

        <Card style={styles.card}>
          <SafeText variant="h3">Account</SafeText>
          <View style={styles.row}>
            <SafeText color="#616161">Name</SafeText>
            <SafeText>{user?.displayName || 'Unknown'}</SafeText>
          </View>
          <View style={styles.row}>
            <SafeText color="#616161">Email</SafeText>
            <SafeText>{user?.email || 'Unknown'}</SafeText>
          </View>
        </Card>

        <Card style={styles.card}>
          <SafeText variant="h3">Text Size</SafeText>
          <SafeText variant="caption" color="#616161" style={styles.sizeHint}>
            Current: {label}
          </SafeText>
          <View style={styles.sizeControl}>
            <Pressable
              onPress={() => handleFontSizeChange(step - 1)}
              disabled={step === 0}
              style={[styles.sizeBtn, step === 0 && styles.sizeBtnDisabled]}
              accessibilityLabel="Decrease text size"
              accessibilityRole="button"
            >
              <Ionicons name="remove-circle" size={44} color={step === 0 ? '#BDBDBD' : '#1565C0'} />
            </Pressable>

            <View style={styles.sizeSteps}>
              {STEP_LABELS.map((lbl, i) => (
                <Pressable
                  key={i}
                  onPress={() => handleFontSizeChange(i)}
                  style={[styles.stepDot, i === step && styles.stepDotActive]}
                  accessibilityLabel={`Text size: ${lbl}`}
                  accessibilityRole="button"
                >
                  <SafeText
                    variant="caption"
                    color={i === step ? '#FFFFFF' : '#616161'}
                    align="center"
                  >
                    {i === 0 ? 'A' : ''}
                    {i > 0 ? 'A'.padEnd(1) : ''}
                  </SafeText>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={() => handleFontSizeChange(step + 1)}
              disabled={step === STEP_LABELS.length - 1}
              style={[styles.sizeBtn, step === STEP_LABELS.length - 1 && styles.sizeBtnDisabled]}
              accessibilityLabel="Increase text size"
              accessibilityRole="button"
            >
              <Ionicons name="add-circle" size={44} color={step === STEP_LABELS.length - 1 ? '#BDBDBD' : '#1565C0'} />
            </Pressable>
          </View>

          <View style={styles.previewBox}>
            <SafeText variant="body">Preview: The quick brown fox</SafeText>
          </View>
        </Card>

        <Card style={styles.card}>
          <SafeText variant="h3">About</SafeText>
          <View style={styles.row}>
            <SafeText color="#616161">Version</SafeText>
            <SafeText>2.0.0</SafeText>
          </View>
          <SafeText variant="caption" color="#616161" style={styles.about}>
            SeniorProtect helps you stay safe from online scams, phishing, and fraud.
            We check emails, websites, and text messages to identify potential threats.
          </SafeText>
        </Card>

        <BigButton
          title="Sign Out"
          onPress={logout}
          variant="outline"
          accessibilityLabel="Sign out of your account"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 24 },
  headerRow: { flexDirection: 'row' as const, alignItems: 'center' as const },
  headerIcon: { fontSize: 32, marginRight: 12 },
  card: { marginTop: 16, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  about: { marginTop: 8 },
  sizeHint: { marginTop: 8 },
  sizeControl: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    gap: 8,
  },
  sizeBtn: {
    padding: 4,
  },
  sizeBtnDisabled: {
    opacity: 0.4,
  },
  sizeSteps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E0E0E0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepDotActive: {
    backgroundColor: '#1565C0',
  },
  previewBox: {
    marginTop: 16,
    padding: 16,
    backgroundColor: '#F5F5F5',
    borderRadius: 10,
  },
});
