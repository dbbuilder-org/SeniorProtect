import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { SpeakButton } from '../../components/voice/SpeakButton';

const LEVEL_STYLES = {
  safe: { bg: '#E8F5E9', text: '#1B5E20', icon: '✅', title: 'Looks Safe' },
  caution: { bg: '#FFF3E0', text: '#BF360C', icon: '⚠️', title: 'Be Careful' },
  danger: { bg: '#FFEBEE', text: '#B71C1C', icon: '🚨', title: 'Warning — Likely a Scam' },
};

/** Build a spoken narrative from a CheckResult for TTS */
function buildNarration(result: any): string {
  const tq = result.threeQuestions;
  const openers: Record<string, string> = {
    safe: 'Good news. I checked this and it looks safe.',
    caution: 'I found a few things worth mentioning. Please read carefully before responding.',
    danger: 'Please be very careful. I found serious warning signs that this may be a scam.',
  };
  const parts: string[] = [openers[result.threatLevel] ?? openers.caution];

  if (tq) {
    parts.push('Let me answer the three questions.');
    if (tq.whoIsThisFrom?.summary) parts.push(`Who is this from? ${tq.whoIsThisFrom.summary}`);
    if (tq.whatDoTheyWant?.summary) parts.push(`What do they want? ${tq.whatDoTheyWant.summary}`);
    if (tq.shouldITrust?.summary) parts.push(`Should you trust this? ${tq.shouldITrust.summary}`);
  }

  if (result.threatLevel === 'danger') {
    parts.push(
      'I strongly recommend you do not respond to this message. ' +
        'If you are unsure what to do, please ask a trusted family member for help.'
    );
  } else if (result.threatLevel === 'caution') {
    parts.push('When in doubt, ask a family member before responding.');
  }

  return parts.join(' ');
}

export default function ResultsScreen() {
  const { data } = useLocalSearchParams<{ data: string }>();
  const [showSignals, setShowSignals] = useState(false);

  let result: any;
  try {
    result = JSON.parse(data || '{}');
  } catch {
    result = {};
  }

  const level = result.threatLevel || 'safe';
  const levelStyle = LEVEL_STYLES[level as keyof typeof LEVEL_STYLES] || LEVEL_STYLES.safe;
  const tq = result.threeQuestions || {};
  const narration = useMemo(() => buildNarration(result), [data]);
  const isDanger = level === 'danger';

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Banner */}
        <View style={[styles.banner, { backgroundColor: levelStyle.bg }]}>
          <SafeText style={styles.bannerIcon}>{levelStyle.icon}</SafeText>
          <SafeText variant="h1" color={levelStyle.text} align="center">
            {levelStyle.title}
          </SafeText>
          <SafeText variant="bodyLarge" color={levelStyle.text} align="center" style={styles.bannerDesc}>
            {result.summary}
          </SafeText>
          <Badge level={level} />
        </View>

        {/* Hear This Explained — prominent for danger, secondary otherwise */}
        {narration ? (
          <View style={[styles.hearSection, isDanger && styles.hearSectionDanger]}>
            <SpeakButton
              text={narration}
              autoPlay={isDanger}
              label="Hear this explained"
              size="large"
              color={isDanger ? '#B71C1C' : '#1565C0'}
            />
            {isDanger && (
              <SafeText variant="body" color="#B71C1C" align="center" style={styles.hearDangerNote}>
                Playing automatically — this is important
              </SafeText>
            )}
          </View>
        ) : null}

        {/* Personal Mismatch Warning — shown when behavioral signals found */}
        {result.signals?.some((s: any) => s.category === 'personal_mismatch') && (
          <ImpersonationCard signals={result.signals.filter((s: any) => s.category === 'personal_mismatch')} />
        )}

        {/* Three Questions */}
        <SafeText variant="h2" style={styles.sectionTitle}>Three Questions</SafeText>

        {tq.whoIsThisFrom && (
          <QuestionCard
            icon="👤"
            title="Who is this from?"
            summary={tq.whoIsThisFrom.summary}
            detail={tq.whoIsThisFrom.detail}
            level={tq.whoIsThisFrom.trustIndicator}
          />
        )}

        {tq.whatDoTheyWant && (
          <QuestionCard
            icon="🎯"
            title="What do they want?"
            summary={tq.whatDoTheyWant.summary}
            detail={tq.whatDoTheyWant.detail}
            level={tq.whatDoTheyWant.trustIndicator}
          />
        )}

        {tq.shouldITrust && (
          <QuestionCard
            icon="🤔"
            title="Should I trust this?"
            summary={tq.shouldITrust.summary}
            detail={tq.shouldITrust.detail}
            level={tq.shouldITrust.trustIndicator}
          />
        )}

        {/* Signals */}
        {result.signals?.length > 0 && (
          <>
            <Pressable
              onPress={() => setShowSignals(!showSignals)}
              style={styles.signalsToggle}
              accessibilityLabel={showSignals ? 'Hide detailed findings' : 'Show detailed findings'}
              accessibilityRole="button"
            >
              <SafeText variant="h3" color="#1565C0">
                {showSignals ? '▼' : '▶'} {result.signals.length} Warning Sign{result.signals.length !== 1 ? 's' : ''} Found
              </SafeText>
            </Pressable>

            {showSignals && result.signals.map((signal: any, i: number) => (
              <Card key={i} variant={signal.severity === 'critical' ? 'danger' : 'caution'} style={styles.signalCard}>
                <SafeText variant="body">{signal.description}</SafeText>
                <SafeText variant="caption" color="#616161">
                  Category: {signal.category} • Severity: {signal.severity}
                </SafeText>
              </Card>
            ))}
          </>
        )}

        {/* Actions */}
        <View style={styles.actions}>
          <BigButton
            title="Go Home"
            onPress={() => router.replace('/(tabs)')}
            accessibilityLabel="Return to home screen"
          />
        </View>
      </ScrollView>
    </View>
  );
}

function ImpersonationCard({ signals }: { signals: any[] }) {
  const hasNameMismatch = signals.some((s) => s.pattern === 'unknown_family_name');
  const hasInstitution = signals.some((s) => s.pattern === 'unknown_institution');
  const hasBehavior = signals.some((s) => ['behavior_contradiction', 'unusual_payment_request'].includes(s.pattern));

  return (
    <View style={styles.impersonationCard}>
      <View style={styles.impersonationHeader}>
        <SafeText style={styles.impersonationIcon}>🛡️</SafeText>
        <SafeText variant="h3" color="#4A148C" style={styles.impersonationTitle}>
          Your Story Says Something Different
        </SafeText>
      </View>
      <SafeText variant="body" color="#555" style={styles.impersonationIntro}>
        Based on your life story, we noticed something that doesn't add up:
      </SafeText>
      {signals.map((signal, i) => (
        <View key={i} style={styles.impersonationSignal}>
          <SafeText style={styles.impersonationBullet}>⚠️</SafeText>
          <SafeText variant="body" color="#4A148C" style={styles.impersonationSignalText}>
            {signal.description}
          </SafeText>
        </View>
      ))}
      {(hasNameMismatch || hasInstitution || hasBehavior) && (
        <View style={styles.impersonationAdvice}>
          <SafeText variant="body" color="#B71C1C" style={styles.impersonationAdviceText}>
            If someone is claiming to be a family member or trusted institution, call them directly using a phone number you already know — not one from this message.
          </SafeText>
        </View>
      )}
    </View>
  );
}

function QuestionCard({ icon, title, summary, detail, level }: {
  icon: string; title: string; summary: string; detail: string; level: string;
}) {
  const borderColor = level === 'danger' ? '#B71C1C' : level === 'caution' ? '#BF360C' : '#1B5E20';

  return (
    <Card style={[styles.questionCard, { borderLeftColor: borderColor, borderLeftWidth: 4 }]}>
      <SafeText style={styles.questionIcon}>{icon}</SafeText>
      <SafeText variant="h3">{title}</SafeText>
      <SafeText variant="bodyLarge" style={styles.questionSummary}>{summary}</SafeText>
      <SafeText variant="body" color="#616161">{detail}</SafeText>
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingBottom: 48 },
  banner: {
    padding: 32,
    alignItems: 'center',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  bannerIcon: { fontSize: 64, marginBottom: 8 },
  bannerDesc: { marginTop: 8, marginBottom: 16 },
  hearSection: {
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    gap: 8,
  },
  hearSectionDanger: {
    backgroundColor: '#FFF8F8',
    borderBottomColor: '#FFCDD2',
  },
  hearDangerNote: { marginTop: 4 },
  sectionTitle: { padding: 24, paddingBottom: 8 },
  questionCard: { marginHorizontal: 24, marginBottom: 12 },
  questionIcon: { fontSize: 32, marginBottom: 4 },
  questionSummary: { marginTop: 4, marginBottom: 4, fontWeight: '600' },
  signalsToggle: { paddingHorizontal: 24, paddingVertical: 16 },
  signalCard: { marginHorizontal: 24, marginBottom: 8 },
  actions: { padding: 24, paddingTop: 16 },

  // Impersonation card
  impersonationCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: '#F3E5F5',
    borderRadius: 16,
    padding: 20,
    borderWidth: 2,
    borderColor: '#7B1FA2',
    gap: 12,
  },
  impersonationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  impersonationIcon: { fontSize: 28 },
  impersonationTitle: { flex: 1, lineHeight: 24 },
  impersonationIntro: { lineHeight: 22, color: '#555' },
  impersonationSignal: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#EDE7F6',
    borderRadius: 10,
    padding: 14,
  },
  impersonationBullet: { fontSize: 18 },
  impersonationSignalText: { flex: 1, lineHeight: 22 },
  impersonationAdvice: {
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    padding: 14,
    borderLeftWidth: 3,
    borderLeftColor: '#B71C1C',
  },
  impersonationAdviceText: { lineHeight: 22, fontWeight: '600' },
});
