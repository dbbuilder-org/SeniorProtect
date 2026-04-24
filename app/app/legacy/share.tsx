/**
 * Share token management — create, view, and delete family share links.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  TextInput,
  Modal,
  Share,
  Clipboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { api } from '../../lib/api';
import type { LegacyShareToken } from '@senior-protect/shared';
import Ionicons from '@expo/vector-icons/Ionicons';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

function shareUrl(token: string): string {
  // Point to the server's public HTML page
  return `${BASE_URL}/share/${token}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never expires';
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch { return ''; }
}

export default function ShareScreen() {
  const [tokens, setTokens] = useState<LegacyShareToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newExpiry, setNewExpiry] = useState('');

  const loadTokens = useCallback(async () => {
    try {
      const data = await api.getShareTokens();
      setTokens(data);
    } catch {
      Alert.alert('Error', 'Could not load your share links.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTokens(); }, [loadTokens]);

  async function handleCreate() {
    setCreating(true);
    try {
      const expiresInDays = newExpiry ? parseInt(newExpiry, 10) : undefined;
      const token = await api.createShareToken({
        label: newLabel.trim() || undefined,
        notifyEmail: newEmail.trim() || undefined,
        expiresInDays: expiresInDays && !isNaN(expiresInDays) ? expiresInDays : undefined,
      });
      setTokens((prev) => [token, ...prev]);
      setShowCreate(false);
      setNewLabel('');
      setNewEmail('');
      setNewExpiry('');
      // Immediately offer to share
      const url = shareUrl(token.token);
      Share.share({ message: `Here is my life story: ${url}`, url });
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not create link.');
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(token: LegacyShareToken) {
    Alert.alert(
      'Revoke Link?',
      `This will permanently disable the link${token.label ? ` "${token.label}"` : ''}. Family members who have it will no longer be able to view your story.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteShareToken(token.id);
              setTokens((prev) => prev.filter((t) => t.token !== token.token));
            } catch {
              Alert.alert('Error', 'Could not delete this link.');
            }
          },
        },
      ]
    );
  }

  function handleCopy(token: LegacyShareToken) {
    const url = shareUrl(token.token);
    Clipboard.setString(url);
    Alert.alert('Copied!', 'The share link has been copied to your clipboard.');
  }

  async function handleShare(token: LegacyShareToken) {
    const url = shareUrl(token.token);
    Share.share({
      message: `Here is my life story: ${url}`,
      url,
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          style={styles.backBtn}
          onPress={() => router.back()}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Ionicons name="chevron-back" size={28} color="#7B1FA2" />
        </Pressable>
        <SafeText variant="h2" color="#4A148C">Share My Story</SafeText>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeText variant="body" color="#616161" style={styles.desc}>
          Create a private link to share your memories with family. They don't need an account.
        </SafeText>

        <BigButton
          title="Create New Share Link"
          onPress={() => setShowCreate(true)}
          style={styles.createBtn}
          accessibilityLabel="Create a new family share link"
        />

        {loading ? (
          <LoadingSpinner message="Loading your links..." />
        ) : tokens.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="link-outline" size={48} color="#BDBDBD" />
            <SafeText variant="body" color="#9E9E9E" align="center" style={styles.emptyText}>
              No share links yet. Create one and send it to your family.
            </SafeText>
          </View>
        ) : (
          tokens.map((t) => (
            <View key={t.token} style={styles.tokenCard}>
              <View style={styles.tokenTop}>
                <SafeText variant="h3" color="#4A148C">{t.label || 'Family Link'}</SafeText>
                <View style={styles.viewCountBadge}>
                  <Ionicons name="eye-outline" size={14} color="#7B1FA2" />
                  <SafeText variant="caption" color="#7B1FA2">{t.viewCount} view{t.viewCount !== 1 ? 's' : ''}</SafeText>
                </View>
              </View>
              <SafeText variant="caption" color="#9E9E9E" style={styles.tokenMeta}>
                Expires: {formatDate(t.expiresAt)}
                {t.notifyEmail ? ` · Notifies ${t.notifyEmail}` : ''}
              </SafeText>
              <View style={styles.tokenActions}>
                <Pressable
                  style={[styles.actionBtn, styles.shareBtn]}
                  onPress={() => handleShare(t)}
                  accessibilityLabel="Share this link"
                  accessibilityRole="button"
                >
                  <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                  <SafeText variant="body" color="#FFFFFF" style={styles.actionBtnText}>Share</SafeText>
                </Pressable>
                <Pressable
                  style={[styles.actionBtn, styles.copyBtn]}
                  onPress={() => handleCopy(t)}
                  accessibilityLabel="Copy link"
                  accessibilityRole="button"
                >
                  <Ionicons name="copy-outline" size={18} color="#7B1FA2" />
                  <SafeText variant="body" color="#7B1FA2" style={styles.actionBtnText}>Copy</SafeText>
                </Pressable>
                <Pressable
                  style={[styles.actionBtn, styles.deleteBtn]}
                  onPress={() => handleDelete(t)}
                  accessibilityLabel="Revoke this link"
                  accessibilityRole="button"
                >
                  <Ionicons name="trash-outline" size={18} color="#B71C1C" />
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Create Link Modal */}
      <Modal
        visible={showCreate}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowCreate(false)}
      >
        <SafeAreaView style={styles.modalContainer} edges={['top']}>
          <View style={styles.modalHeader}>
            <SafeText variant="h2" color="#4A148C">New Share Link</SafeText>
            <Pressable
              onPress={() => setShowCreate(false)}
              style={styles.modalClose}
              accessibilityLabel="Close"
              accessibilityRole="button"
            >
              <Ionicons name="close" size={28} color="#616161" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <SafeText variant="body" color="#616161" style={styles.modalDesc}>
              Anyone with this link can read your public memories. You can revoke it at any time.
            </SafeText>

            <SafeText variant="body" style={styles.fieldLabel}>Label (optional)</SafeText>
            <TextInput
              style={styles.fieldInput}
              value={newLabel}
              onChangeText={setNewLabel}
              placeholder="e.g. For my daughter Sarah"
              placeholderTextColor="#9E9E9E"
              accessibilityLabel="Link label"
            />

            <SafeText variant="body" style={styles.fieldLabel}>Notify email (optional)</SafeText>
            <SafeText variant="caption" color="#9E9E9E" style={styles.fieldHint}>
              We'll email this address when you add a new memory.
            </SafeText>
            <TextInput
              style={styles.fieldInput}
              value={newEmail}
              onChangeText={setNewEmail}
              placeholder="daughter@example.com"
              placeholderTextColor="#9E9E9E"
              keyboardType="email-address"
              autoCapitalize="none"
              accessibilityLabel="Notify email address"
            />

            <SafeText variant="body" style={styles.fieldLabel}>Expires in (optional)</SafeText>
            <TextInput
              style={styles.fieldInput}
              value={newExpiry}
              onChangeText={(t) => setNewExpiry(t.replace(/\D/g, ''))}
              placeholder="Days (leave blank = never expires)"
              placeholderTextColor="#9E9E9E"
              keyboardType="number-pad"
              accessibilityLabel="Expiration days"
            />

            <BigButton
              title="Create & Share"
              onPress={handleCreate}
              disabled={creating}
              style={styles.createSubmitBtn}
              accessibilityLabel="Create share link"
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    gap: 8,
  },
  backBtn: { padding: 4, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  content: { padding: 20, paddingBottom: 40 },
  desc: { marginBottom: 20, lineHeight: 22 },
  createBtn: { marginBottom: 24 },

  tokenCard: {
    backgroundColor: '#FAF5FF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E1BEE7',
    gap: 8,
  },
  tokenTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  viewCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EDE7F6',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  tokenMeta: { lineHeight: 18 },
  tokenActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
    minHeight: 44,
  },
  shareBtn: { backgroundColor: '#7B1FA2', flex: 1, justifyContent: 'center' },
  copyBtn: { backgroundColor: '#EDE7F6', flex: 1, justifyContent: 'center' },
  deleteBtn: { backgroundColor: '#FFEBEE', paddingHorizontal: 14 },
  actionBtnText: { fontWeight: '600' },

  emptyState: { alignItems: 'center', paddingTop: 48, gap: 12 },
  emptyText: { marginTop: 4 },

  modalContainer: { flex: 1, backgroundColor: '#FFFFFF' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  modalClose: { padding: 4, minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'flex-end' },
  modalContent: { padding: 20, paddingBottom: 40 },
  modalDesc: { marginBottom: 24, lineHeight: 22 },
  fieldLabel: { fontWeight: '600', marginBottom: 6, marginTop: 16 },
  fieldHint: { marginBottom: 6, lineHeight: 18 },
  fieldInput: {
    height: 56,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    color: '#212121',
    backgroundColor: '#F9F9F9',
  },
  createSubmitBtn: { marginTop: 28 },
});
