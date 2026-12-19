import React, { useState, useCallback } from 'react';
import { View, StyleSheet, FlatList, Pressable, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { SpeakButton } from '../../components/voice/SpeakButton';
import { api } from '../../lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';

interface AlertItem {
  id: string;
  title: string;
  summary: string;
  source: 'FTC' | 'News';
  sourceUrl: string;
  publishedAt: string;
  imageUrl?: string;
}

const SOURCE_COLORS = {
  FTC: { bg: '#FFCDD2', text: '#B71C1C' },
  News: { bg: '#BBDEFB', text: '#0D47A1' },
};

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

function buildAlertNarration(title: string, summary?: string): string {
  const parts = [`Here is a scam alert. ${title}`];
  if (summary) parts.push(summary);
  parts.push('Stay safe and share this with family if you think they should know.');
  return parts.join(' ');
}

function openAlertWithConfirm(alert: AlertItem) {
  Alert.alert(
    'Open Article?',
    `This will open the article from ${alert.source} in your browser.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open', onPress: () => Linking.openURL(alert.sourceUrl) },
    ],
  );
}

export default function AlertsScreen() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function loadAlerts() {
    setLoadError(false);
    try {
      const data = await api.getAlerts();
      setAlerts(data);
    } catch {
      setAlerts([]);
      setLoadError(true);
    }
  }

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        await loadAlerts();
        if (!cancelled) setLoading(false);
      })();
      return () => { cancelled = true; };
    }, [])
  );

  async function handleRefresh() {
    setRefreshing(true);
    await loadAlerts();
    setRefreshing(false);
  }

  function renderAlert({ item }: { item: AlertItem }) {
    const colors = SOURCE_COLORS[item.source] || SOURCE_COLORS.News;
    const narration = buildAlertNarration(item.title, item.summary);

    return (
      <Pressable
        style={styles.card}
        onPress={() => openAlertWithConfirm(item)}
        accessibilityLabel={`${item.source} alert: ${item.title}. Tap to open article.`}
        accessibilityRole="link"
      >
        <View style={styles.cardHeader}>
          <View style={[styles.sourceBadge, { backgroundColor: colors.bg }]}>
            <SafeText variant="caption" color={colors.text} style={styles.sourceBadgeText}>
              {item.source}
            </SafeText>
          </View>
          <SafeText variant="caption" color="#9E9E9E">
            {formatDate(item.publishedAt)}
          </SafeText>
        </View>
        <SafeText variant="h3" style={styles.cardTitle}>{item.title}</SafeText>
        {item.summary ? (
          <SafeText variant="body" color="#616161" style={styles.cardSummary} numberOfLines={3}>
            {item.summary}
          </SafeText>
        ) : null}
        <View style={styles.cardFooter}>
          <View style={styles.readMoreRow}>
            <Ionicons name="open-outline" size={16} color="#9E9E9E" />
            <SafeText variant="caption" color="#9E9E9E" style={styles.readMore}>
              Tap to read full article
            </SafeText>
          </View>
          {/* Speaker button — stops propagation so it doesn't open the article */}
          <Pressable
            onPress={(e) => { e.stopPropagation?.(); }}
            accessibilityLabel={`Hear this alert read aloud: ${item.title}`}
          >
            <SpeakButton
              text={narration}
              size="small"
              color="#E65100"
            />
          </Pressable>
        </View>
      </Pressable>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Ionicons name="alert-circle" size={32} color="#E65100" style={styles.headerIcon} />
          <SafeText variant="h1">Alerts</SafeText>
        </View>
        <SafeText variant="body" color="#616161">
          Latest scam and fraud alerts
        </SafeText>
      </View>

      {loading ? (
        <LoadingSpinner message="Loading alerts..." />
      ) : loadError ? (
        <View style={styles.errorState}>
          <Ionicons name="cloud-offline-outline" size={48} color="#BDBDBD" />
          <SafeText variant="body" color="#616161" align="center" style={styles.errorText}>
            Could not load alerts. The server may be waking up.
          </SafeText>
          <Pressable
            style={styles.retryBtn}
            onPress={() => {
              setLoading(true);
              loadAlerts().finally(() => setLoading(false));
            }}
            accessibilityLabel="Tap to retry loading alerts"
            accessibilityRole="button"
          >
            <SafeText variant="body" color="#1565C0" style={styles.retryText}>
              Tap to Retry
            </SafeText>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={alerts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={renderAlert}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="newspaper-outline" size={48} color="#BDBDBD" />
              <SafeText color="#616161" align="center" style={styles.emptyText}>
                No alerts available right now
              </SafeText>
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
  headerIcon: { marginRight: 12 },
  list: { padding: 24, paddingTop: 8 },
  card: {
    backgroundColor: '#FAFAFA',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sourceBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  sourceBadgeText: { fontWeight: '700' },
  cardTitle: { marginBottom: 6 },
  cardSummary: { marginBottom: 8 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  readMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  readMore: { fontWeight: '500' },
  empty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyText: { marginTop: 4 },
  errorState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 48,
  },
  errorText: { marginTop: 12 },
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
