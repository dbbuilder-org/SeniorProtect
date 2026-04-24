import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, ScrollView, Text, Pressable, Switch, TextInput, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useTextSize, STEP_LABELS } from '../../contexts/TextSizeContext';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { Card } from '../../components/ui/Card';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '../../lib/api';

interface NotificationPrefs {
  email: boolean;
  push: boolean;
  sms: boolean;
  phone: string | null;
  reminderHour: number;
}

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const { step, setStep, label } = useTextSize();

  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    email: true,
    push: true,
    sms: false,
    phone: null,
    reminderHour: 9,
  });
  const [phoneInput, setPhoneInput] = useState('');
  const [notifLoaded, setNotifLoaded] = useState(false);
  const [savingNotif, setSavingNotif] = useState(false);

  const loadNotifPrefs = useCallback(async () => {
    try {
      const prefs = await api.getNotificationPreferences();
      setNotifPrefs(prefs);
      setPhoneInput(prefs.phone ?? '');
      setNotifLoaded(true);
    } catch {
      setNotifLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (user) loadNotifPrefs();
  }, [user, loadNotifPrefs]);

  async function saveNotifPrefs(patch: Partial<NotificationPrefs>) {
    const updated = { ...notifPrefs, ...patch };
    setNotifPrefs(updated);
    setSavingNotif(true);
    try {
      await api.updateNotificationPreferences(updated);
    } catch {
      Alert.alert('Error', 'Could not save notification settings.');
    } finally {
      setSavingNotif(false);
    }
  }

  async function handleSavePhone() {
    const phone = phoneInput.trim();
    if (phone && !/^\+?[\d\s\-().]{7,15}$/.test(phone)) {
      Alert.alert('Invalid Phone', 'Please enter a valid phone number.');
      return;
    }
    await saveNotifPrefs({ phone: phone || null, sms: phone.length > 0 && notifPrefs.sms });
  }

  function handleFontSizeChange(newStep: number) {
    setStep(newStep);
    // Sync to server (fire-and-forget; AsyncStorage is source of truth on device)
    api.updateProfile({ fontSizePreference: newStep }).catch(() => {});
  }

  const HOUR_LABELS: Record<number, string> = {
    7: '7:00 AM', 8: '8:00 AM', 9: '9:00 AM', 10: '10:00 AM',
    11: '11:00 AM', 12: '12:00 PM', 14: '2:00 PM', 17: '5:00 PM', 20: '8:00 PM',
  };
  const HOUR_OPTIONS = [7, 8, 9, 10, 11, 12, 14, 17, 20];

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

        {notifLoaded && (
          <Card style={styles.card}>
            <SafeText variant="h3">Daily Reminders</SafeText>
            <SafeText variant="caption" color="#616161" style={styles.notifDesc}>
              Get reminded to answer your Legacy question each day.
            </SafeText>

            {/* Email toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleLabel}>
                <Ionicons name="mail-outline" size={22} color="#616161" />
                <SafeText style={styles.toggleText}>Email reminders</SafeText>
              </View>
              <Switch
                value={notifPrefs.email}
                onValueChange={(val) => saveNotifPrefs({ email: val })}
                trackColor={{ false: '#E0E0E0', true: '#7B1FA2' }}
                thumbColor="#FFFFFF"
                disabled={savingNotif}
                accessibilityLabel="Email reminder toggle"
              />
            </View>

            {/* Push toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleLabel}>
                <Ionicons name="notifications-outline" size={22} color="#616161" />
                <SafeText style={styles.toggleText}>Push notifications</SafeText>
              </View>
              <Switch
                value={notifPrefs.push}
                onValueChange={(val) => saveNotifPrefs({ push: val })}
                trackColor={{ false: '#E0E0E0', true: '#7B1FA2' }}
                thumbColor="#FFFFFF"
                disabled={savingNotif}
                accessibilityLabel="Push notification toggle"
              />
            </View>

            {/* SMS toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleLabel}>
                <Ionicons name="chatbubble-outline" size={22} color="#616161" />
                <SafeText style={styles.toggleText}>Text message (SMS)</SafeText>
              </View>
              <Switch
                value={notifPrefs.sms}
                onValueChange={(val) => saveNotifPrefs({ sms: val })}
                trackColor={{ false: '#E0E0E0', true: '#7B1FA2' }}
                thumbColor="#FFFFFF"
                disabled={savingNotif || !notifPrefs.phone}
                accessibilityLabel="SMS reminder toggle"
              />
            </View>

            {/* Phone number field */}
            <SafeText variant="caption" color="#9E9E9E" style={styles.phoneLabel}>
              Phone number for SMS reminders
            </SafeText>
            <View style={styles.phoneRow}>
              <TextInput
                style={styles.phoneInput}
                value={phoneInput}
                onChangeText={setPhoneInput}
                placeholder="(555) 867-5309"
                placeholderTextColor="#9E9E9E"
                keyboardType="phone-pad"
                returnKeyType="done"
                onSubmitEditing={handleSavePhone}
                accessibilityLabel="Phone number for SMS"
              />
              <Pressable
                style={styles.phoneSaveBtn}
                onPress={handleSavePhone}
                accessibilityLabel="Save phone number"
                accessibilityRole="button"
              >
                <SafeText variant="caption" color="#FFFFFF" style={{ fontWeight: '700' }}>Save</SafeText>
              </Pressable>
            </View>

            {/* Reminder time */}
            <SafeText variant="caption" color="#9E9E9E" style={styles.phoneLabel}>
              Preferred reminder time
            </SafeText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hourScroll}>
              {HOUR_OPTIONS.map((h) => (
                <Pressable
                  key={h}
                  style={[styles.hourChip, notifPrefs.reminderHour === h && styles.hourChipActive]}
                  onPress={() => saveNotifPrefs({ reminderHour: h })}
                  accessibilityLabel={`Reminder at ${HOUR_LABELS[h]}`}
                  accessibilityRole="button"
                >
                  <SafeText
                    variant="caption"
                    color={notifPrefs.reminderHour === h ? '#FFFFFF' : '#616161'}
                    style={{ fontWeight: notifPrefs.reminderHour === h ? '700' : '400' }}
                  >
                    {HOUR_LABELS[h]}
                  </SafeText>
                </Pressable>
              ))}
            </ScrollView>
          </Card>
        )}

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
  notifDesc: { marginTop: 4, marginBottom: 12, lineHeight: 18 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  toggleLabel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggleText: { fontSize: 17 },
  phoneLabel: { marginTop: 16, marginBottom: 6 },
  phoneRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  phoneInput: {
    flex: 1,
    height: 52,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 18,
    color: '#212121',
    backgroundColor: '#F9F9F9',
  },
  phoneSaveBtn: {
    backgroundColor: '#7B1FA2',
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hourScroll: { marginTop: 4 },
  hourChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#F0F0F0',
    marginRight: 8,
    marginBottom: 4,
    minHeight: 44,
    justifyContent: 'center',
  },
  hourChipActive: { backgroundColor: '#7B1FA2' },
});
