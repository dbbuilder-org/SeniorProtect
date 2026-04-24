import { useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Pressable,
  TextInput,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { UpgradePrompt } from '../../components/ui/UpgradePrompt';
import { VoicePlayer } from '../../components/voice/VoicePlayer';
import { VoiceRecorder } from '../../components/voice/VoiceRecorder';
import { useSubscription } from '../../contexts/SubscriptionContext';
import { api } from '../../lib/api';
import type { PersonalityProfile } from '@senior-protect/shared';
import Ionicons from '@expo/vector-icons/Ionicons';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

interface QuestionRow {
  id: number;
  category: string;
  question_text: string;
  audio_asset_path: string | null;
  voice_only: boolean;
  follow_up_hints: string[];
  emotional_weight: number;
  estimated_minutes: number;
}

interface ResponseRow {
  id: number;
  question_id: number;
  question_text: string;
  category: string;
  response_text: string | null;
  ai_summary: string | null;
  emotional_tone: string | null;
  key_quotes: string[];
  is_private: boolean;
  responded_at: string;
}

export default function LegacyScreen() {
  const { isPremium } = useSubscription();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [question, setQuestion] = useState<QuestionRow | null>(null);
  const [responses, setResponses] = useState<ResponseRow[]>([]);
  const [questionsAnswered, setQuestionsAnswered] = useState(0);
  const [responseText, setResponseText] = useState('');
  const [view, setView] = useState<'question' | 'browse'>('question');
  const [profile, setProfile] = useState<PersonalityProfile | null>(null);
  const [responsesWithText, setResponsesWithText] = useState(0);
  const [generatingProfile, setGeneratingProfile] = useState(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const { session, nextQuestion } = await api.getLegacySession();
      setQuestion(nextQuestion as unknown as QuestionRow | null);
      setQuestionsAnswered(session.questionsAnswered);
      setResponseText('');
    } catch {
      // UpgradePrompt handles 402; other errors silently degrade
    } finally {
      setLoading(false);
    }
  }, []);

  const loadResponses = useCallback(async () => {
    try {
      const data = await api.getLegacyResponses();
      setResponses(data as unknown as ResponseRow[]);
    } catch {}
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const data = await api.getPersonalityProfile();
      setProfile(data.profile);
      setResponsesWithText(data.responsesWithText);
    } catch {}
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!isPremium) return;
      loadSession();
      loadResponses();
      loadProfile();
    }, [isPremium, loadSession, loadResponses, loadProfile])
  );

  async function handleSave() {
    if (!question || !responseText.trim()) return;
    setSaving(true);
    try {
      await api.saveLegacyResponse({
        questionId: question.id,
        responseText: responseText.trim(),
      });
      setResponseText('');
      // Reload in parallel — profile may have been auto-generated
      await Promise.all([loadSession(), loadResponses(), loadProfile()]);
      Alert.alert('Saved!', 'Your memory has been added to your story.');
    } catch (err: any) {
      Alert.alert('Could not save', err.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSkip() {
    Alert.alert('Skip this question?', 'You can come back to it later.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Skip',
        onPress: async () => {
          if (question) {
            try {
              await api.saveLegacyResponse({
                questionId: question.id,
                responseText: '',
                isPrivate: true,
              });
            } catch {}
          }
          await loadSession();
        },
      },
    ]);
  }

  async function handleGenerateProfile() {
    setGeneratingProfile(true);
    try {
      const data = await api.generatePersonalityProfile();
      setProfile(data.profile);
      setResponsesWithText(data.responsesWithText);
      setView('browse');
    } catch (err: any) {
      Alert.alert(
        'Could not generate profile',
        err.message || 'Please try again in a moment.'
      );
    } finally {
      setGeneratingProfile(false);
    }
  }

  if (!isPremium) return <UpgradePrompt featureName="My Story" />;

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ActivityIndicator size="large" color="#7B1FA2" style={styles.loader} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <SafeText variant="h2" color="#7B1FA2">My Story</SafeText>
        <View style={styles.headerRight}>
          <SafeText variant="caption" color="#9E9E9E">{questionsAnswered} answered</SafeText>
          <Pressable
            style={styles.viewToggle}
            onPress={() => setView(v => v === 'question' ? 'browse' : 'question')}
            accessibilityLabel={view === 'question' ? 'Browse my story' : 'Answer a question'}
            accessibilityRole="button"
          >
            <Ionicons
              name={view === 'question' ? 'library-outline' : 'pencil-outline'}
              size={24}
              color="#7B1FA2"
            />
          </Pressable>
        </View>
      </View>

      {view === 'question' ? (
        <QuestionView
          question={question}
          responseText={responseText}
          onChangeText={setResponseText}
          onSave={handleSave}
          onSkip={handleSkip}
          saving={saving}
        />
      ) : (
        <BrowseView
          responses={responses}
          profile={profile}
          responsesWithText={responsesWithText}
          onGenerateProfile={handleGenerateProfile}
          generatingProfile={generatingProfile}
        />
      )}
    </SafeAreaView>
  );
}

// ── Question view ──────────────────────────────────────────────────────────

function QuestionView({
  question, responseText, onChangeText, onSave, onSkip, saving,
}: {
  question: QuestionRow | null;
  responseText: string;
  onChangeText: (t: string) => void;
  onSave: () => void;
  onSkip: () => void;
  saving: boolean;
}) {
  if (!question) {
    return (
      <View style={styles.emptyCenter}>
        <Ionicons name="checkmark-circle" size={64} color="#7B1FA2" />
        <SafeText variant="h2" align="center" style={styles.emptyTitle}>
          You've answered every question!
        </SafeText>
        <SafeText variant="body" color="#616161" align="center">
          Your complete story is waiting in the library.
        </SafeText>
      </View>
    );
  }

  const audioUrl = question.audio_asset_path
    ? `${BASE_URL}${question.audio_asset_path}`
    : null;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.questionContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.categoryBadge}>
        <SafeText variant="caption" color="#7B1FA2" style={styles.categoryText}>
          {question.category}
        </SafeText>
      </View>

      <SafeText variant="h2" style={styles.questionText}>
        {question.question_text}
      </SafeText>

      {audioUrl && (
        <VoicePlayer audioUrl={audioUrl} label={`Listen: ${question.question_text}`} />
      )}

      {question.follow_up_hints?.length > 0 && (
        <View style={styles.hints}>
          <SafeText variant="caption" color="#9E9E9E" style={styles.hintsLabel}>
            Things to consider:
          </SafeText>
          {question.follow_up_hints.map((hint, i) => (
            <SafeText key={i} variant="caption" color="#757575" style={styles.hintItem}>
              • {hint}
            </SafeText>
          ))}
        </View>
      )}

      <View style={styles.recorderWrap}>
        <SafeText variant="caption" color="#9E9E9E" style={styles.recorderLabel}>
          Speak your answer:
        </SafeText>
        <VoiceRecorder
          onTranscript={(text) =>
            onChangeText(responseText ? `${responseText} ${text}` : text)
          }
          disabled={saving}
        />
      </View>

      <TextInput
        style={styles.textInput}
        value={responseText}
        onChangeText={onChangeText}
        placeholder="Type or speak your memory here..."
        placeholderTextColor="#BDBDBD"
        multiline
        textAlignVertical="top"
        accessibilityLabel="Your response"
      />

      <BigButton
        title={saving ? 'Saving...' : 'Save to My Story'}
        onPress={onSave}
        disabled={!responseText.trim() || saving}
        style={styles.saveBtn}
        accessibilityLabel="Save response to your story"
      />

      <View style={styles.footer}>
        <SafeText variant="caption" color="#BDBDBD">
          ~{question.estimated_minutes} min to answer
        </SafeText>
        <Pressable
          onPress={onSkip}
          accessibilityLabel="Skip this question"
          accessibilityRole="button"
          style={styles.skipBtn}
        >
          <SafeText variant="caption" color="#BDBDBD">Skip</SafeText>
        </Pressable>
      </View>
    </ScrollView>
  );
}

// ── Browse view ────────────────────────────────────────────────────────────

function BrowseView({
  responses, profile, responsesWithText, onGenerateProfile, generatingProfile,
}: {
  responses: ResponseRow[];
  profile: PersonalityProfile | null;
  responsesWithText: number;
  onGenerateProfile: () => void;
  generatingProfile: boolean;
}) {
  const visible = responses.filter(r => !r.is_private && r.response_text?.trim());

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.browseContent}>
      {/* Personality profile card */}
      {profile ? (
        <ProfileCard profile={profile} />
      ) : responsesWithText >= 5 ? (
        <View style={styles.generateCard}>
          <Ionicons name="sparkles-outline" size={32} color="#7B1FA2" style={styles.generateIcon} />
          <SafeText variant="h3" align="center" color="#7B1FA2">
            Ready to meet yourself?
          </SafeText>
          <SafeText variant="body" color="#616161" align="center" style={styles.generateSub}>
            You've shared {responsesWithText} memories. Let AI create your personality portrait.
          </SafeText>
          <BigButton
            title={generatingProfile ? 'Generating your portrait...' : 'Generate My Portrait'}
            onPress={onGenerateProfile}
            disabled={generatingProfile}
            style={styles.generateBtn}
            accessibilityLabel="Generate personality portrait from your memories"
          />
        </View>
      ) : null}

      {visible.length === 0 ? (
        <View style={styles.emptyCenter}>
          <Ionicons name="book-outline" size={64} color="#CE93D8" />
          <SafeText variant="h2" align="center" style={styles.emptyTitle}>
            Your story is just beginning
          </SafeText>
          <SafeText variant="body" color="#616161" align="center">
            Answer your first question to start building your legacy.
          </SafeText>
        </View>
      ) : (
        <>
          {visible.map(r => <ResponseCard key={r.id} response={r} />)}

          {/* Share & export */}
          <View style={styles.shareSection}>
            <SafeText variant="caption" color="#9E9E9E" style={styles.shareSectionLabel}>
              SHARE YOUR STORY
            </SafeText>
            <BigButton
              title="Share with Family"
              onPress={() => router.push('/legacy/share')}
              style={styles.shareBtn}
              variant="outline"
              accessibilityLabel="Share your story with family members"
            />
          </View>
        </>
      )}
    </ScrollView>
  );
}

// ── Profile card ───────────────────────────────────────────────────────────

function ProfileCard({ profile }: { profile: PersonalityProfile }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.profileCard}>
      <View style={styles.profileHeader}>
        <Ionicons name="sparkles" size={22} color="#7B1FA2" />
        <SafeText variant="h3" color="#7B1FA2" style={styles.profileTitle}>
          Your Portrait
        </SafeText>
        <Pressable
          onPress={() => setExpanded(e => !e)}
          accessibilityLabel={expanded ? 'Collapse portrait' : 'Expand portrait'}
          accessibilityRole="button"
          style={styles.profileExpandBtn}
        >
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color="#9E9E9E"
          />
        </Pressable>
      </View>

      <SafeText variant="body" color="#212121" style={styles.profileNarrative}>
        {profile.narrative}
      </SafeText>

      {expanded && (
        <>
          {profile.traits.length > 0 && (
            <View style={styles.traitsSection}>
              <SafeText variant="caption" color="#9E9E9E" style={styles.sectionLabel}>
                YOUR TRAITS
              </SafeText>
              {profile.traits.map((t, i) => (
                <View key={i} style={styles.traitRow}>
                  <SafeText variant="body" color="#7B1FA2" style={styles.traitLabel}>
                    {t.label}
                  </SafeText>
                  <SafeText variant="caption" color="#616161" style={styles.traitDesc}>
                    {t.description}
                  </SafeText>
                </View>
              ))}
            </View>
          )}

          {profile.themes.length > 0 && (
            <View style={styles.themesSection}>
              <SafeText variant="caption" color="#9E9E9E" style={styles.sectionLabel}>
                LIFE THEMES
              </SafeText>
              <View style={styles.themeChips}>
                {profile.themes.map((theme, i) => (
                  <View key={i} style={styles.themeChip}>
                    <SafeText variant="caption" color="#7B1FA2">{theme}</SafeText>
                  </View>
                ))}
              </View>
            </View>
          )}

          <SafeText variant="caption" color="#BDBDBD" style={styles.profileDate}>
            Based on {profile.questionsAnswered} memories ·{' '}
            {new Date(profile.generatedAt).toLocaleDateString('en-US', {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </SafeText>
        </>
      )}
    </View>
  );
}

// ── Response card ──────────────────────────────────────────────────────────

function ResponseCard({ response }: { response: ResponseRow }) {
  const [expanded, setExpanded] = useState(false);
  const text = response.response_text ?? '';
  const preview = text.length > 120 ? text.slice(0, 120) + '...' : text;

  const toneColor: Record<string, string> = {
    nostalgic: '#7B1FA2', joyful: '#E65100', reflective: '#1565C0',
    proud: '#2E7D32', bittersweet: '#6A1B9A', grateful: '#F57F17',
    humorous: '#C62828', wistful: '#4527A0', determined: '#283593', peaceful: '#1B5E20',
  };
  const dotColor = response.emotional_tone ? (toneColor[response.emotional_tone] ?? '#BDBDBD') : '#BDBDBD';

  return (
    <Pressable
      style={styles.responseCard}
      onPress={() => setExpanded(e => !e)}
      accessibilityLabel={`Your answer to: ${response.question_text}`}
      accessibilityRole="button"
    >
      <View style={styles.responseHeader}>
        <View style={styles.responseCategoryBadge}>
          <SafeText variant="caption" color="#7B1FA2">{response.category}</SafeText>
        </View>
        <View style={styles.responseHeaderRight}>
          {response.emotional_tone && (
            <View style={[styles.toneDot, { backgroundColor: dotColor }]} />
          )}
          {response.is_private && (
            <Ionicons name="lock-closed" size={13} color="#BDBDBD" />
          )}
        </View>
      </View>

      <SafeText variant="body" color="#424242" style={styles.responseQuestion}>
        {response.question_text}
      </SafeText>

      {/* AI summary shown when collapsed */}
      {!expanded && response.ai_summary ? (
        <SafeText variant="caption" color="#7B1FA2" style={styles.aiSummary}>
          {response.ai_summary}
        </SafeText>
      ) : null}

      {/* Full text when expanded */}
      {expanded && (
        <>
          <SafeText variant="body" color="#616161" style={styles.responseText}>
            {text}
          </SafeText>

          {/* Key quotes */}
          {response.key_quotes?.length > 0 && (
            <View style={styles.quotesSection}>
              {response.key_quotes.map((q, i) => (
                <SafeText key={i} variant="caption" color="#9E9E9E" style={styles.quote}>
                  "{q}"
                </SafeText>
              ))}
            </View>
          )}
        </>
      )}

      {!expanded && text.length > 120 && (
        <SafeText variant="caption" color="#BDBDBD" style={styles.readMore}>
          Tap to read more
        </SafeText>
      )}

      <SafeText variant="caption" color="#BDBDBD" style={styles.responseDate}>
        {new Date(response.responded_at).toLocaleDateString('en-US', {
          month: 'long', day: 'numeric', year: 'numeric',
        })}
      </SafeText>
    </Pressable>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAFA' },
  loader: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3E5F5',
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  viewToggle: { padding: 4 },
  scroll: { flex: 1 },
  questionContent: { padding: 20, paddingBottom: 48 },
  browseContent: { padding: 16, paddingBottom: 48, gap: 12 },
  categoryBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E5F5',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 16,
  },
  categoryText: { fontWeight: '600' },
  questionText: { marginBottom: 20, lineHeight: 32 },
  hints: { marginTop: 20, marginBottom: 8, gap: 6 },
  hintsLabel: { marginBottom: 4, fontWeight: '600' },
  hintItem: { lineHeight: 20 },
  recorderWrap: { marginTop: 20, gap: 8 },
  recorderLabel: { fontWeight: '600' },
  textInput: {
    borderWidth: 2,
    borderColor: '#CE93D8',
    borderRadius: 16,
    padding: 16,
    fontSize: 18,
    lineHeight: 28,
    minHeight: 140,
    backgroundColor: '#FFFFFF',
    color: '#212121',
    marginTop: 16,
    marginBottom: 20,
  },
  saveBtn: { marginBottom: 12 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  skipBtn: { paddingVertical: 4, paddingHorizontal: 8 },
  emptyCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 16,
    minHeight: 300,
  },
  emptyTitle: { marginTop: 8 },
  // Generate profile
  generateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#7B1FA2',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#F3E5F5',
  },
  generateIcon: { marginBottom: 4 },
  generateSub: { maxWidth: 260, textAlign: 'center' },
  generateBtn: { width: '100%', marginTop: 8 },
  // Profile card
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 2,
    borderColor: '#CE93D8',
    gap: 12,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileTitle: { flex: 1 },
  profileExpandBtn: { padding: 4 },
  profileNarrative: { lineHeight: 26, fontStyle: 'italic' },
  traitsSection: { gap: 10 },
  sectionLabel: { fontWeight: '700', letterSpacing: 0.5, marginBottom: 4 },
  traitRow: { gap: 2 },
  traitLabel: { fontWeight: '700' },
  traitDesc: { lineHeight: 20 },
  themesSection: { gap: 8 },
  themeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeChip: {
    backgroundColor: '#F3E5F5',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  profileDate: { marginTop: 4 },
  // Response card
  responseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    gap: 8,
  },
  responseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  responseCategoryBadge: {
    backgroundColor: '#F3E5F5',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  responseHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toneDot: { width: 8, height: 8, borderRadius: 4 },
  responseQuestion: { fontWeight: '600', lineHeight: 24 },
  aiSummary: { lineHeight: 20, fontStyle: 'italic' },
  responseText: { lineHeight: 26 },
  quotesSection: { gap: 4, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: '#F3E5F5' },
  quote: { lineHeight: 20 },
  readMore: {},
  responseDate: {},
  // Share section
  shareSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  shareSectionLabel: { fontWeight: '700', letterSpacing: 0.5 },
  shareBtn: { width: '100%', marginBottom: 0 },
});
