import React, { useState, useCallback } from 'react';
import { View, StyleSheet, FlatList, Pressable, Image, Alert, Linking, Modal, TextInput } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../contexts/AuthContext';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { api } from '../../lib/api';
import { getFavorites } from '../../lib/favorites';
import { getZipCode, setZipCode as saveZipCode } from '../../lib/zipCode';
import Ionicons from '@expo/vector-icons/Ionicons';

const CATEGORY_COLORS: Record<string, { bg: string; text: string }> = {
  banking: { bg: '#BBDEFB', text: '#0D47A1' },
  government: { bg: '#FFCDD2', text: '#B71C1C' },
  healthcare: { bg: '#C8E6C9', text: '#1B5E20' },
  shopping: { bg: '#FFE0B2', text: '#E65100' },
  social: { bg: '#E1BEE7', text: '#6A1B9A' },
  email: { bg: '#B3E5FC', text: '#01579B' },
  utilities: { bg: '#CFD8DC', text: '#263238' },
  transportation: { bg: '#FFE0B2', text: '#E65100' },
};

interface Site {
  id: string;
  name: string;
  domain: string;
  category: string;
  description: string;
  verified: boolean;
}

function openSiteWithConfirm(site: Site) {
  Alert.alert(
    `Open ${site.name}?`,
    `This will open https://${site.domain} in your browser.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open', onPress: () => Linking.openURL(`https://${site.domain}`) },
    ],
  );
}

export default function HomeScreen() {
  const { user } = useAuth();
  const [favoriteSites, setFavoriteSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showZipModal, setShowZipModal] = useState(false);
  const [zipInput, setZipInput] = useState('');
  const [zipChecked, setZipChecked] = useState(false);

  // Show zip modal once on first launch only (track with AsyncStorage flag)
  useFocusEffect(
    useCallback(() => {
      if (zipChecked) return;
      (async () => {
        const [zip, alreadyPrompted] = await Promise.all([
          getZipCode(),
          AsyncStorage.getItem('zip_modal_shown'),
        ]);
        if (!alreadyPrompted && !zip) {
          setShowZipModal(true);
          await AsyncStorage.setItem('zip_modal_shown', 'true');
        }
        setZipChecked(true);
      })();
    }, [zipChecked])
  );

  async function handleZipSubmit() {
    const zip = zipInput.trim();
    if (!/^\d{5}$/.test(zip)) {
      Alert.alert('Invalid Zip', 'Please enter a 5-digit US zip code.');
      return;
    }
    await saveZipCode(zip);
    // Save to server too (fire-and-forget)
    api.setUserZip(zip).catch(() => {});
    setShowZipModal(false);
  }

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        setLoadError(false);
        try {
          const [allSites, favIds] = await Promise.all([
            api.getSites(),
            getFavorites(),
          ]);
          if (cancelled) return;
          const favSet = new Set(favIds);
          setFavoriteSites(allSites.filter((s: Site) => favSet.has(s.id)));
        } catch {
          if (!cancelled) {
            setFavoriteSites([]);
            setLoadError(true);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => { cancelled = true; };
    }, [])
  );

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const [allSites, favIds] = await Promise.all([api.getSites(), getFavorites()]);
      const favSet = new Set(favIds);
      setFavoriteSites(allSites.filter((s: Site) => favSet.has(s.id)));
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setRefreshing(false);
    }
  }

  const firstName = user?.displayName?.split(' ')[0] || '';

  function renderFavoriteSite({ item }: { item: Site }) {
    const colors = CATEGORY_COLORS[item.category] || { bg: '#CFD8DC', text: '#263238' };
    return (
      <Pressable
        style={[styles.favCard, { backgroundColor: colors.bg }]}
        onPress={() => openSiteWithConfirm(item)}
        accessibilityLabel={`Open ${item.name} at ${item.domain}`}
        accessibilityRole="link"
      >
        <Image
          source={{ uri: `https://www.google.com/s2/favicons?domain=${item.domain}&sz=32` }}
          style={styles.favFavicon}
        />
        <View style={styles.favInfo}>
          <SafeText variant="h3" color={colors.text}>{item.name}</SafeText>
          <SafeText variant="caption" color={colors.text + 'CC'}>{item.domain}</SafeText>
        </View>
        <Ionicons name="open-outline" size={20} color={colors.text + '88'} />
      </Pressable>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Ionicons name="shield-half" size={32} color="#C62828" />
        <SafeText variant="h1" style={styles.greeting}>
          {firstName ? `Hi, ${firstName}!` : 'SeniorProtect'}
        </SafeText>
      </View>

      <SafeText variant="body" color="#616161" style={styles.subtitle}>
        Your favorite trusted sites
      </SafeText>

      {/* Favorites list */}
      <FlatList
        data={favoriteSites}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.favList}
        renderItem={renderFavoriteSite}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        ListEmptyComponent={
          loading ? (
            <SafeText variant="body" color="#616161" align="center" style={styles.emptyText}>
              Loading...
            </SafeText>
          ) : loadError ? (
            <View style={styles.emptyState}>
              <Ionicons name="cloud-offline-outline" size={48} color="#BDBDBD" />
              <SafeText variant="body" color="#616161" align="center" style={styles.emptyLabel}>
                Could not load sites. The server may be waking up.
              </SafeText>
              <Pressable
                style={styles.retryBtn}
                onPress={() => {
                  setLoading(true);
                  setLoadError(false);
                  Promise.all([api.getSites(), getFavorites()])
                    .then(([allSites, favIds]) => {
                      const favSet = new Set(favIds);
                      setFavoriteSites(allSites.filter((s: Site) => favSet.has(s.id)));
                    })
                    .catch(() => { setLoadError(true); setFavoriteSites([]); })
                    .finally(() => setLoading(false));
                }}
                accessibilityLabel="Tap to retry"
                accessibilityRole="button"
              >
                <SafeText variant="body" color="#1565C0" style={styles.retryText}>
                  Tap to Retry
                </SafeText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="star-outline" size={48} color="#BDBDBD" />
              <SafeText variant="body" color="#616161" align="center" style={styles.emptyLabel}>
                Add favorites on the Sites tab
              </SafeText>
              <Pressable
                style={styles.goToSitesBtn}
                onPress={() => router.navigate('/(tabs)/sites')}
                accessibilityLabel="Go to Sites tab"
                accessibilityRole="button"
              >
                <SafeText variant="body" color="#1565C0" style={styles.goToSitesText}>
                  Go to Sites
                </SafeText>
              </Pressable>
            </View>
          )
        }
      />

      {/* Action buttons */}
      <View style={styles.actions}>
        <BigButton
          title="Check Something"
          icon={<Ionicons name="search" size={22} color="#FFFFFF" />}
          onPress={() => router.navigate('/(tabs)/check')}
          style={styles.actionBtn}
          accessibilityLabel="Check an email, text, link, or phone number for scams"
        />
      </View>

      {/* Zip Code Prompt Modal */}
      <Modal
        visible={showZipModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowZipModal(false)}
      >
        <Pressable style={styles.zipOverlay} onPress={() => {}}>
          <View style={styles.zipModal}>
            <Ionicons name="location-outline" size={40} color="#E65100" style={styles.zipIcon} />
            <SafeText variant="h2" align="center" style={styles.zipTitle}>
              Local Resources
            </SafeText>
            <SafeText variant="body" color="#616161" align="center" style={styles.zipDesc}>
              Enter your zip code to see local senior centers, government offices, and health resources near you.
            </SafeText>
            <TextInput
              style={styles.zipInput}
              value={zipInput}
              onChangeText={(text) => setZipInput(text.replace(/\D/g, '').slice(0, 5))}
              placeholder="Enter zip code"
              placeholderTextColor="#9E9E9E"
              keyboardType="number-pad"
              maxLength={5}
              accessibilityLabel="Zip code"
            />
            <Pressable
              style={[styles.zipSubmitBtn, zipInput.length !== 5 && styles.zipSubmitDisabled]}
              onPress={handleZipSubmit}
              disabled={zipInput.length !== 5}
              accessibilityLabel="Save zip code"
              accessibilityRole="button"
            >
              <SafeText variant="body" color="#FFFFFF" style={styles.zipSubmitText}>
                Save
              </SafeText>
            </Pressable>
            <Pressable
              onPress={() => setShowZipModal(false)}
              style={styles.zipSkipBtn}
              accessibilityLabel="Skip entering zip code"
              accessibilityRole="button"
            >
              <SafeText variant="body" color="#9E9E9E">
                Skip for now
              </SafeText>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 4,
    gap: 12,
  },
  greeting: { flex: 1 },

  subtitle: {
    paddingHorizontal: 24,
    paddingBottom: 12,
  },

  favList: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 8,
  },
  favCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    minHeight: 68,
  },
  favFavicon: {
    width: 32,
    height: 32,
    borderRadius: 6,
    marginRight: 14,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  favInfo: { flex: 1 },

  emptyState: {
    alignItems: 'center',
    paddingTop: 60,
    gap: 12,
  },
  emptyText: { paddingTop: 48 },
  emptyLabel: { marginTop: 4 },
  goToSitesBtn: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#E3F2FD',
    minHeight: 52,
    justifyContent: 'center',
  },
  goToSitesText: { fontWeight: '600' },
  retryBtn: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#E3F2FD',
    minHeight: 52,
    justifyContent: 'center',
  },
  retryText: { fontWeight: '600' },

  actions: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  actionBtn: { marginBottom: 0 },

  zipOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  zipModal: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
  },
  zipIcon: { marginBottom: 12 },
  zipTitle: { marginBottom: 8 },
  zipDesc: { marginBottom: 20 },
  zipInput: {
    width: '100%',
    height: 60,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 24,
    textAlign: 'center',
    backgroundColor: '#F5F5F5',
    letterSpacing: 4,
  },
  zipSubmitBtn: {
    width: '100%',
    height: 56,
    backgroundColor: '#E65100',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  zipSubmitDisabled: {
    opacity: 0.4,
  },
  zipSubmitText: { fontWeight: '700', fontSize: 18 },
  zipSkipBtn: {
    marginTop: 14,
    padding: 8,
  },
});
