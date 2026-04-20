import { useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../components/ui/SafeText';
import { BigButton } from '../components/ui/BigButton';
import { useSubscription } from '../contexts/SubscriptionContext';
import { api } from '../lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';

export default function UpgradeScreen() {
  const { refreshStatus } = useSubscription();
  const [showGiftCode, setShowGiftCode] = useState(false);
  const [giftCode, setGiftCode] = useState('');
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [restoreLoading, setRestoreLoading] = useState(false);

  async function handleRedeemGiftCode() {
    if (!giftCode.trim()) return;
    setRedeemLoading(true);
    try {
      await api.redeemGiftCode(giftCode.trim());
      await refreshStatus();
      Alert.alert('Welcome to Your Legacy!', 'Your gift code has been applied. Enjoy your premium access.');
      router.back();
    } catch (err: any) {
      Alert.alert('Code Not Found', err.message || 'That gift code is not valid. Please check and try again.');
    } finally {
      setRedeemLoading(false);
    }
  }

  async function handleRestore() {
    setRestoreLoading(true);
    try {
      const status = await api.restoreSubscription();
      await refreshStatus();
      if (status.isPremium) {
        Alert.alert('Welcome Back!', 'Your subscription has been restored.');
        router.back();
      } else {
        Alert.alert('No Active Subscription', 'We could not find an active subscription for your account.');
      }
    } catch {
      Alert.alert('Restore Failed', 'Could not restore purchases. Please try again.');
    } finally {
      setRestoreLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Close button */}
        <Pressable
          style={styles.closeBtn}
          onPress={() => router.back()}
          accessibilityLabel="Close"
          accessibilityRole="button"
        >
          <Ionicons name="close" size={28} color="#616161" />
        </Pressable>

        {/* Hero */}
        <Ionicons name="book-outline" size={64} color="#7B1FA2" style={styles.heroIcon} />
        <SafeText variant="h1" align="center" style={styles.heroTitle}>Your Legacy</SafeText>
        <SafeText variant="body" color="#616161" align="center" style={styles.heroSub}>
          Your stories deserve to be preserved.{'\n'}Your family deserves to know who you really are.
        </SafeText>

        {/* Feature list */}
        <View style={styles.features}>
          {[
            { icon: 'mic-outline', text: 'Speak or type your memories — in your own words' },
            { icon: 'chatbubble-outline', text: '100 guided questions across your whole life story' },
            { icon: 'sparkles-outline', text: 'AI creates your personality portrait from your answers' },
            { icon: 'share-outline', text: 'Share your story with family — no account needed' },
            { icon: 'document-text-outline', text: 'Download your complete story as a PDF keepsake' },
          ].map((f) => (
            <View key={f.text} style={styles.featureRow}>
              <Ionicons name={f.icon as any} size={24} color="#7B1FA2" />
              <SafeText variant="body" style={styles.featureText}>{f.text}</SafeText>
            </View>
          ))}
        </View>

        {/* Pricing cards */}
        <View style={styles.pricingRow}>
          <View style={[styles.priceCard, styles.priceCardMonthly]}>
            <SafeText variant="h3" align="center" color="#7B1FA2">Monthly</SafeText>
            <SafeText variant="h1" align="center" color="#7B1FA2">$7.99</SafeText>
            <SafeText variant="caption" align="center" color="#9E9E9E">per month</SafeText>
          </View>
          <View style={[styles.priceCard, styles.priceCardAnnual]}>
            <View style={styles.bestValueBadge}>
              <SafeText variant="caption" color="#FFFFFF" style={styles.bestValueText}>Best Value</SafeText>
            </View>
            <SafeText variant="h3" align="center" color="#FFFFFF">Annual</SafeText>
            <SafeText variant="h1" align="center" color="#FFFFFF">$59.99</SafeText>
            <SafeText variant="caption" align="center" color="rgba(255,255,255,0.8)">per year · save 37%</SafeText>
          </View>
        </View>

        {/* In-app purchase note */}
        <SafeText variant="caption" color="#9E9E9E" align="center" style={styles.iapNote}>
          Subscriptions managed through the App Store.{'\n'}Cancel anytime in Settings → Subscriptions.
        </SafeText>

        {/* Gift code */}
        {showGiftCode ? (
          <View style={styles.giftSection}>
            <SafeText variant="body" style={styles.giftLabel}>Enter your gift code:</SafeText>
            <TextInput
              style={styles.giftInput}
              value={giftCode}
              onChangeText={(t) => setGiftCode(t.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              placeholderTextColor="#9E9E9E"
              autoCapitalize="characters"
              autoCorrect={false}
              accessibilityLabel="Gift code"
            />
            <BigButton
              title={redeemLoading ? 'Redeeming...' : 'Apply Gift Code'}
              onPress={handleRedeemGiftCode}
              disabled={!giftCode.trim() || redeemLoading}
              style={styles.giftBtn}
              accessibilityLabel="Apply gift code"
            />
          </View>
        ) : (
          <Pressable
            style={styles.giftLink}
            onPress={() => setShowGiftCode(true)}
            accessibilityLabel="I have a gift code"
            accessibilityRole="button"
          >
            <SafeText variant="body" color="#7B1FA2">🎁 I have a gift code</SafeText>
          </Pressable>
        )}

        {/* Restore */}
        <Pressable
          style={styles.restoreLink}
          onPress={handleRestore}
          disabled={restoreLoading}
          accessibilityLabel="Restore previous purchases"
          accessibilityRole="button"
        >
          <SafeText variant="caption" color="#9E9E9E">
            {restoreLoading ? 'Restoring...' : 'Restore Purchases'}
          </SafeText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 24, paddingBottom: 40 },
  closeBtn: { alignSelf: 'flex-end', padding: 8, marginBottom: 8 },
  heroIcon: { alignSelf: 'center', marginBottom: 16 },
  heroTitle: { marginBottom: 8 },
  heroSub: { marginBottom: 28, lineHeight: 26 },
  features: { gap: 16, marginBottom: 28 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  featureText: { flex: 1 },
  pricingRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  priceCard: {
    flex: 1,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    position: 'relative',
  },
  priceCardMonthly: {
    borderWidth: 2,
    borderColor: '#CE93D8',
    backgroundColor: '#F9F0FF',
  },
  priceCardAnnual: {
    backgroundColor: '#7B1FA2',
  },
  bestValueBadge: {
    position: 'absolute',
    top: -12,
    backgroundColor: '#E65100',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  bestValueText: { fontWeight: '700' },
  iapNote: { marginBottom: 20 },
  giftSection: { gap: 10, marginBottom: 16 },
  giftLabel: { marginBottom: 4 },
  giftInput: {
    height: 60,
    borderWidth: 2,
    borderColor: '#CE93D8',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    letterSpacing: 2,
    color: '#212121',
  },
  giftBtn: { marginTop: 4 },
  giftLink: { alignItems: 'center', paddingVertical: 16 },
  restoreLink: { alignItems: 'center', paddingVertical: 12 },
});
