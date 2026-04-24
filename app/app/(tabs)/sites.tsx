import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, StyleSheet, FlatList, Pressable, TextInput, Text, Modal, Image, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useTextSize } from '../../contexts/TextSizeContext';
import { api } from '../../lib/api';
import { getFavorites, toggleFavorite } from '../../lib/favorites';
import { getZipCode } from '../../lib/zipCode';
import Ionicons from '@expo/vector-icons/Ionicons';

const CATEGORIES = [
  { key: '', label: 'All Categories' },
  { key: 'banking', label: 'Banking' },
  { key: 'government', label: 'Government' },
  { key: 'healthcare', label: 'Healthcare' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'social', label: 'Social' },
  { key: 'email', label: 'Email' },
  { key: 'utilities', label: 'Utilities' },
  { key: 'transportation', label: 'Transportation' },
];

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

export default function SitesScreen() {
  const { scale } = useTextSize();
  const [sites, setSites] = useState<Site[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [localSites, setLocalSites] = useState<Site[]>([]);

  const selectedLabel = CATEGORIES.find((c) => c.key === category)?.label || 'All Categories';

  async function loadSites(searchText: string, cat: string) {
    setLoading(true);
    setLoadError(false);
    try {
      if (searchText) {
        const data = await api.searchSites(searchText, cat || undefined);
        setSites(data);
      } else {
        const data = await api.getSites(cat || undefined);
        setSites(data);
      }
    } catch {
      setSites([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      getFavorites().then(setFavorites);
      // Load local sites if zip is set
      getZipCode().then((zip) => {
        if (zip) {
          api.getLocalSites(zip).then(setLocalSites).catch(() => {});
        }
      });
    }, [])
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.length >= 2 || search.length === 0) {
        loadSites(search, category);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, category]);

  const sortedSites = useMemo(() => {
    const favSet = new Set(favorites);
    return [...sites].sort((a, b) => {
      const aFav = favSet.has(a.id) ? 0 : 1;
      const bFav = favSet.has(b.id) ? 0 : 1;
      return aFav - bFav;
    });
  }, [sites, favorites]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const [favIds] = await Promise.all([
        getFavorites(),
        loadSites(search, category),
      ]);
      setFavorites(favIds);
    } catch {} finally {
      setRefreshing(false);
    }
  }

  async function handleToggleFavorite(id: string) {
    const updated = await toggleFavorite(id);
    setFavorites(updated);
  }

  const scaledSearch = Math.round(18 * scale);
  const scaledCategory = Math.round(13 * scale);

  function renderSite({ item }: { item: Site }) {
    const isFav = favorites.includes(item.id);
    const colors = CATEGORY_COLORS[item.category] || { bg: '#CFD8DC', text: '#263238' };
    const catLabel = CATEGORIES.find((c) => c.key === item.category)?.label || item.category;

    return (
      <Pressable
        style={[styles.siteRow, { backgroundColor: colors.bg }]}
        onPress={() => openSiteWithConfirm(item)}
        accessibilityLabel={`${item.name}, ${catLabel}. Tap to open. ${isFav ? 'Favorited' : 'Not favorited'}.`}
        accessibilityRole="link"
      >
        <Image
          source={{ uri: `https://www.google.com/s2/favicons?domain=${item.domain}&sz=32` }}
          style={styles.favicon}
        />
        <View style={styles.siteInfo}>
          <SafeText variant="h3" color={colors.text} style={styles.siteName}>{item.name}</SafeText>
          <SafeText variant="caption" color={colors.text + 'AA'}>{item.domain}</SafeText>
        </View>
        <View style={[styles.categoryBadge, { backgroundColor: 'rgba(255,255,255,0.5)' }]}>
          <Text allowFontScaling={false} style={[styles.categoryText, { color: colors.text, fontSize: scaledCategory }]}>{catLabel}</Text>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            handleToggleFavorite(item.id);
          }}
          hitSlop={12}
          accessibilityLabel={isFav ? 'Remove from favorites' : 'Add to favorites'}
          accessibilityRole="button"
          style={styles.starBtn}
        >
          <Ionicons
            name={isFav ? 'star' : 'star-outline'}
            size={26}
            color={isFav ? '#F57C00' : '#BDBDBD'}
          />
        </Pressable>
      </Pressable>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Ionicons name="shield-checkmark" size={32} color="#2E7D32" style={styles.headerIcon} />
          <SafeText variant="h1">Sites</SafeText>
        </View>
        <SafeText variant="body" color="#616161">
          Tap a site to visit, tap the star to favorite
        </SafeText>
      </View>

      <TextInput
        allowFontScaling={false}
        style={[styles.searchInput, { fontSize: scaledSearch }]}
        value={search}
        onChangeText={setSearch}
        placeholder="Search sites..."
        placeholderTextColor="#9E9E9E"
        accessibilityLabel="Search trusted sites"
      />

      {/* Category Dropdown */}
      <Pressable
        style={styles.dropdown}
        onPress={() => setDropdownOpen(true)}
        accessibilityLabel={`Category filter: ${selectedLabel}`}
        accessibilityRole="button"
      >
        <SafeText variant="body" color="#1565C0">{selectedLabel}</SafeText>
        <Ionicons name="chevron-down" size={20} color="#1565C0" />
      </Pressable>

      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDropdownOpen(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setDropdownOpen(false)}>
          <View style={styles.modalContent}>
            <SafeText variant="h3" style={styles.modalTitle}>Select Category</SafeText>
            {CATEGORIES.map((item) => (
              <Pressable
                key={item.key}
                style={[styles.modalOption, category === item.key && styles.modalOptionActive]}
                onPress={() => {
                  setCategory(item.key);
                  setDropdownOpen(false);
                }}
                accessibilityLabel={item.label}
                accessibilityRole="button"
              >
                <SafeText
                  variant="body"
                  color={category === item.key ? '#1565C0' : '#212121'}
                >
                  {item.label}
                </SafeText>
                {category === item.key && (
                  <Ionicons name="checkmark" size={22} color="#1565C0" />
                )}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>

      {loading ? (
        <LoadingSpinner message="Loading sites..." />
      ) : loadError ? (
        <View style={styles.errorState}>
          <Ionicons name="cloud-offline-outline" size={48} color="#BDBDBD" />
          <SafeText variant="body" color="#616161" align="center" style={styles.errorText}>
            Could not load sites. The server may be waking up.
          </SafeText>
          <Pressable
            style={styles.retryBtn}
            onPress={() => loadSites(search, category)}
            accessibilityLabel="Tap to retry loading sites"
            accessibilityRole="button"
          >
            <SafeText variant="body" color="#1565C0" style={styles.retryText}>
              Tap to Retry
            </SafeText>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={sortedSites}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={renderSite}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          ListHeaderComponent={localSites.length > 0 ? (
            <View style={styles.localSection}>
              <View style={styles.localHeader}>
                <Ionicons name="location" size={20} color="#E65100" />
                <SafeText variant="h3" color="#E65100" style={styles.localTitle}>Local Resources</SafeText>
              </View>
              {localSites.map((site) => {
                const colors = CATEGORY_COLORS[site.category] || { bg: '#CFD8DC', text: '#263238' };
                return (
                  <Pressable
                    key={site.id}
                    style={[styles.siteRow, { backgroundColor: colors.bg }]}
                    onPress={() => openSiteWithConfirm(site)}
                    accessibilityLabel={`Local resource: ${site.name}. Tap to open.`}
                    accessibilityRole="link"
                  >
                    <Image
                      source={{ uri: `https://www.google.com/s2/favicons?domain=${site.domain}&sz=32` }}
                      style={styles.favicon}
                    />
                    <View style={styles.siteInfo}>
                      <SafeText variant="h3" color={colors.text} style={styles.siteName}>{site.name}</SafeText>
                      <SafeText variant="caption" color={colors.text + 'AA'}>{site.domain}</SafeText>
                    </View>
                    <Ionicons name="location" size={18} color={colors.text + '88'} />
                  </Pressable>
                );
              })}
              <View style={styles.localDivider}>
                <SafeText variant="h3" color="#424242" style={styles.allSitesLabel}>All Trusted Sites</SafeText>
              </View>
            </View>
          ) : undefined}
          ListEmptyComponent={
            <View style={styles.empty}>
              <SafeText color="#616161" align="center">No sites found</SafeText>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { padding: 24, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  headerIcon: { fontSize: 32, marginRight: 12 },
  searchInput: {
    marginHorizontal: 24,
    height: 60,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    backgroundColor: '#F5F5F5',
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 24,
    marginTop: 12,
    marginBottom: 8,
    height: 52,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#1565C0',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 8,
    maxHeight: '70%',
  },
  modalTitle: {
    padding: 16,
    paddingBottom: 8,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 8,
    minHeight: 52,
  },
  modalOptionActive: {
    backgroundColor: '#E3F2FD',
  },
  list: { padding: 24, paddingTop: 8 },
  siteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    minHeight: 64,
  },
  favicon: {
    width: 32,
    height: 32,
    borderRadius: 6,
    marginRight: 12,
    backgroundColor: '#E0E0E0',
  },
  siteInfo: { flex: 1 },
  siteName: { marginBottom: 2 },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginLeft: 8,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  starBtn: {
    marginLeft: 10,
    padding: 4,
  },
  localSection: { marginBottom: 8 },
  localHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  localTitle: { fontWeight: '700' },
  localDivider: {
    marginTop: 16,
    marginBottom: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
  },
  allSitesLabel: { fontWeight: '700' },
  empty: { padding: 48 },
  errorState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 48,
  },
  errorText: {
    marginTop: 12,
  },
  retryBtn: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#E3F2FD',
    minHeight: 52,
    justifyContent: 'center',
  },
  retryText: { fontWeight: '600' },
});
