/**
 * Family view — opened via deep link seniorprotect://share/:token
 * or https://seniorprotect-api.onrender.com/share/:token (web fallback).
 * No login required.
 */
import { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { api } from '../../lib/api';
import Ionicons from '@expo/vector-icons/Ionicons';

interface SharedResponse {
  id: number;
  question_text: string;
  category: string;
  response_text: string | null;
  ai_summary: string | null;
  emotional_tone: string | null;
  key_quotes: string[];
  responded_at: string;
}

interface SharedStory {
  ownerName: string | null;
  responses: SharedResponse[];
}

const TONE_COLORS: Record<string, string> = {
  nostalgic: '#7B68EE',
  joyful: '#FFA500',
  reflective: '#4CAF50',
  proud: '#FFD700',
  bittersweet: '#9E9E9E',
  grateful: '#E91E63',
  humorous: '#00BCD4',
  wistful: '#FF7043',
  determined: '#F44336',
  peaceful: '#8BC34A',
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  } catch { return ''; }
}

export default function FamilyViewScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [story, setStory] = useState<SharedStory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) { setError('Invalid link.'); setLoading(false); return; }
    api.getSharedStory(token)
      .then((data) => { setStory(data as unknown as SharedStory); })
      .catch(() => { setError('This story link is not valid or has expired.'); })
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ActivityIndicator size="large" color="#7B1FA2" style={styles.loader} />
        <SafeText variant="body" color="#9E9E9E" align="center">Loading story...</SafeText>
      </SafeAreaView>
    );
  }

  if (error || !story) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.errorState}>
          <Ionicons name="link-outline" size={64} color="#BDBDBD" />
          <SafeText variant="h2" align="center" style={styles.errorTitle}>Story Not Found</SafeText>
          <SafeText variant="body" color="#9E9E9E" align="center">{error}</SafeText>
          <Pressable
            style={styles.backBtn}
            onPress={() => router.replace('/(tabs)')}
            accessibilityLabel="Go to home"
            accessibilityRole="button"
          >
            <SafeText variant="body" color="#FFFFFF" style={styles.backBtnText}>Go Home</SafeText>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const ownerFirst = story.ownerName?.split(' ')[0] || 'Someone';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Ionicons name="book" size={36} color="#7B1FA2" />
          <SafeText variant="h1" style={styles.headerTitle}>
            {ownerFirst}'s Story
          </SafeText>
          <SafeText variant="body" color="#9E9E9E" style={styles.headerSub}>
            A life preserved in their own words
          </SafeText>
          <View style={styles.countBadge}>
            <SafeText variant="caption" color="#7B1FA2" style={styles.countBadgeText}>
              {story.responses.length} memor{story.responses.length !== 1 ? 'ies' : 'y'}
            </SafeText>
          </View>
        </View>

        {/* Memories */}
        {story.responses.length === 0 ? (
          <View style={styles.emptyState}>
            <SafeText variant="body" color="#9E9E9E" align="center">
              No memories have been shared yet.
            </SafeText>
          </View>
        ) : (
          story.responses.map((r) => (
            <MemoryCard key={r.id} response={r} />
          ))
        )}

        {/* Footer */}
        <View style={styles.footer}>
          <SafeText variant="caption" color="#9E9E9E" align="center" style={styles.footerText}>
            Preserved with SeniorProtect
          </SafeText>
          <Pressable
            style={styles.downloadBtn}
            onPress={() => Linking.openURL('https://apps.apple.com/app/id6759036276')}
            accessibilityLabel="Download SeniorProtect app"
            accessibilityRole="link"
          >
            <SafeText variant="caption" color="#7B1FA2" style={styles.downloadBtnText}>
              Download the app →
            </SafeText>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function MemoryCard({ response: r }: { response: SharedResponse }) {
  const toneColor = r.emotional_tone ? TONE_COLORS[r.emotional_tone] ?? '#7B1FA2' : '#7B1FA2';

  return (
    <View style={styles.memoryCard}>
      <View style={styles.memoryHeader}>
        <View style={styles.categoryBadge}>
          <SafeText variant="caption" color="#4A148C" style={styles.categoryText}>{r.category}</SafeText>
        </View>
        {r.emotional_tone && (
          <View style={[styles.toneDot, { backgroundColor: toneColor }]} />
        )}
        <SafeText variant="caption" color="#9E9E9E" style={styles.memoryDate}>
          {formatDate(r.responded_at)}
        </SafeText>
      </View>
      <SafeText variant="body" color="#757575" style={styles.questionText}>{r.question_text}</SafeText>
      {r.ai_summary ? (
        <SafeText variant="body" color="#6A1B9A" style={styles.aiSummary}>{r.ai_summary}</SafeText>
      ) : null}
      <SafeText variant="bodyLarge" style={styles.responseText}>{r.response_text}</SafeText>
      {r.key_quotes?.length > 0 && (
        <View style={styles.keyQuotes}>
          {r.key_quotes.map((q, i) => (
            <SafeText key={i} variant="body" color="#6A1B9A" style={styles.keyQuote}>"{q}"</SafeText>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAF8F5' },
  loader: { marginTop: 80 },
  content: { paddingBottom: 60 },

  header: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    padding: 32,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#F0E6FF',
    marginBottom: 16,
    gap: 8,
  },
  headerTitle: { color: '#4A148C', textAlign: 'center' },
  headerSub: { textAlign: 'center' },
  countBadge: {
    backgroundColor: '#EDE7F6',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
    marginTop: 4,
  },
  countBadgeText: { fontWeight: '700' },

  memoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 20,
    marginHorizontal: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#7B1FA2',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  memoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  categoryBadge: {
    backgroundColor: '#EDE7F6',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  categoryText: { fontWeight: '700' },
  toneDot: { width: 10, height: 10, borderRadius: 5 },
  memoryDate: { marginLeft: 'auto' },
  questionText: { fontSize: 13, fontStyle: 'italic', marginBottom: 8, lineHeight: 18 },
  aiSummary: { fontStyle: 'italic', marginBottom: 8, lineHeight: 20 },
  responseText: { lineHeight: 26, marginBottom: 4 },
  keyQuotes: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F0E6FF', gap: 6 },
  keyQuote: { fontStyle: 'italic', lineHeight: 22 },

  errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 16, marginTop: 80 },
  errorTitle: { color: '#4A148C' },
  backBtn: {
    backgroundColor: '#7B1FA2',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 8,
    minHeight: 56,
    justifyContent: 'center',
  },
  backBtnText: { fontWeight: '700' },

  emptyState: { padding: 40 },
  footer: { alignItems: 'center', padding: 32, gap: 8 },
  footerText: {},
  downloadBtn: { paddingVertical: 8 },
  downloadBtnText: { fontWeight: '600' },
});
