/**
 * Impersonation detection using the user's behavioral fingerprint.
 *
 * This is entirely rule-based — no AI call at check time. It matches the content
 * against the cached BehaviorProfile to find mismatches that suggest social engineering:
 * - Names claimed in the message don't match known family members
 * - Institutions referenced don't match what the user actually uses
 * - Request patterns contradict documented behavioral norms
 *
 * Only runs when the user has a behavior profile (i.e., is a premium Legacy user
 * with enough story content for the extractor to have run).
 */
import type { ThreatSignal } from '@senior-protect/shared';
import type { BehaviorProfile } from '../legacy/behaviorExtractor.js';

/** Normalize to lowercase, remove punctuation for comparison */
function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function containsWord(text: string, word: string): boolean {
  const n = normalize(text);
  const w = normalize(word);
  // Word boundary match — avoids "bank" matching "banking"
  return new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(n);
}

/** Names in message that look like family references but don't match known names */
function detectNameMismatches(
  content: string,
  profile: BehaviorProfile
): ThreatSignal[] {
  if (profile.knownFamilyNames.length === 0) return [];

  const signals: ThreatSignal[] = [];

  // Patterns that suggest someone is claiming to be a family member
  const familyClaimPatterns = [
    /\bit'?s?\s+me[,\s]+(\w+)/gi,                    // "It's me, Sarah"
    /\bthis\s+is\s+(\w+)[,\s]/gi,                     // "This is Sarah,"
    /\byour\s+(?:son|daughter|grandson|granddaughter|nephew|niece|brother|sister)\s+(\w+)/gi,
    /\b(\w+)\s+here[,\s!]/gi,                          // "Sarah here!"
    /\bfrom\s+(\w+)\s*(?:,|\.|!|\?|$)/gi,             // "From Sarah"
    /\bregards[,\s]+(\w+)\s*(?:,|\.|!|\?|$)/gi,       // "Regards, Sarah"
  ];

  const claimedNames = new Set<string>();
  for (const pattern of familyClaimPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      const name = match[1];
      if (name && name.length > 1 && name.length < 20) {
        claimedNames.add(name.charAt(0).toUpperCase() + name.slice(1).toLowerCase());
      }
    }
  }

  for (const claimedName of claimedNames) {
    const isKnown = profile.knownFamilyNames.some(
      (known) => normalize(known) === normalize(claimedName)
    );

    if (!isKnown) {
      signals.push({
        category: 'personal_mismatch',
        pattern: 'unknown_family_name',
        description: `Someone named "${claimedName}" is claiming to be a family member, but this name doesn't appear in your life story. Your known family members are: ${profile.knownFamilyNames.join(', ')}.`,
        severity: 'high',
        matched: claimedName,
      });
    }
  }

  return signals;
}

/** Institution referenced in message doesn't match what user actually uses */
function detectInstitutionMismatches(
  content: string,
  profile: BehaviorProfile
): ThreatSignal[] {
  if (profile.knownInstitutions.length === 0) return [];

  const signals: ThreatSignal[] = [];

  // Common institution types with their detection keywords
  const FINANCIAL_SIGNALS = [
    'bank', 'credit union', 'savings', 'checking', 'account', 'wire transfer',
    'routing number', 'account number',
  ];

  const contentLower = content.toLowerCase();
  const seemsFinancial = FINANCIAL_SIGNALS.some((kw) => contentLower.includes(kw));

  if (!seemsFinancial) return [];

  // Look for institution names mentioned in the message
  const mentionedInstitutions: string[] = [];
  const COMMON_INSTITUTIONS = [
    'chase', 'wells fargo', 'bank of america', 'citibank', 'us bank',
    'td bank', 'capital one', 'pnc', 'regions', 'suntrust', 'truist',
    'navy federal', 'usaa', 'ally', 'discover', 'american express',
    'fidelity', 'vanguard', 'charles schwab', 'social security', 'medicare',
    'irs', 'aarp', 'aetna', 'humana', 'united health',
  ];

  for (const inst of COMMON_INSTITUTIONS) {
    if (containsWord(content, inst)) {
      mentionedInstitutions.push(inst);
    }
  }

  // If a financial institution is mentioned in the message but not in the user's profile
  for (const mentioned of mentionedInstitutions) {
    const isKnown = profile.knownInstitutions.some(
      (known) => normalize(known).includes(normalize(mentioned)) || normalize(mentioned).includes(normalize(known).split(' ')[0])
    );

    if (!isKnown) {
      signals.push({
        category: 'personal_mismatch',
        pattern: 'unknown_institution',
        description: `This message is from "${mentioned}" but that institution doesn't match the banks or organizations you mentioned in your life story. Your known institutions: ${profile.knownInstitutions.join(', ')}.`,
        severity: 'medium',
        matched: mentioned,
      });
    }
  }

  return signals;
}

/** Message asks for behavior that contradicts documented personality */
function detectBehaviorContradictions(
  content: string,
  profile: BehaviorProfile
): ThreatSignal[] {
  if (profile.unusualPatterns.length === 0) return [];

  const signals: ThreatSignal[] = [];
  const contentLower = content.toLowerCase();

  // High-risk request keywords
  const HIGH_RISK_REQUESTS = [
    { keywords: ['wire transfer', 'wire money', 'wire funds'], label: 'wire transfer' },
    { keywords: ['gift card', 'itunes card', 'google play card', 'amazon card'], label: 'gift card payment' },
    { keywords: ['cryptocurrency', 'bitcoin', 'crypto', 'wallet address'], label: 'cryptocurrency payment' },
    { keywords: ['send cash', 'mail cash', 'money order'], label: 'cash payment' },
    { keywords: ['western union', 'moneygram', 'zelle', 'venmo', 'cashapp'], label: 'money transfer app' },
    { keywords: ['do not tell', "don't tell", 'keep secret', 'between us', 'don\'t mention'], label: 'secrecy request' },
    { keywords: ['urgent', 'immediately', 'right away', 'act now', 'today only', 'expires'], label: 'false urgency' },
  ];

  const triggeredRequests = HIGH_RISK_REQUESTS.filter(({ keywords }) =>
    keywords.some((kw) => contentLower.includes(kw))
  );

  if (triggeredRequests.length === 0) return [];

  // Check if any unusual patterns from the behavior profile describe this situation
  const relevantPattern = profile.unusualPatterns.find((pattern) => {
    const pLower = pattern.toLowerCase();
    return triggeredRequests.some(({ label }) =>
      pLower.includes(label.split(' ')[0]) || pLower.includes('money') || pLower.includes('financial')
    );
  });

  if (relevantPattern) {
    const requested = triggeredRequests.map((r) => r.label).join(', ');
    signals.push({
      category: 'personal_mismatch',
      pattern: 'behavior_contradiction',
      description: `This message requests ${requested}, which contradicts what you've shared about yourself: "${relevantPattern}"`,
      severity: 'high',
      matched: triggeredRequests[0].keywords[0],
    });
  } else if (triggeredRequests.some(({ label }) =>
    ['wire transfer', 'gift card payment', 'cryptocurrency payment'].includes(label)
  )) {
    // Even without explicit profile match, flag high-risk payment patterns
    const requested = triggeredRequests.map((r) => r.label).join(', ');
    signals.push({
      category: 'personal_mismatch',
      pattern: 'unusual_payment_request',
      description: `This message is requesting ${requested} — a method commonly used by scammers. Legitimate businesses and family members rarely ask for payment this way.`,
      severity: 'high',
      matched: triggeredRequests[0].keywords[0],
    });
  }

  return signals;
}

/**
 * Analyze content for personal impersonation signals.
 * Returns [] if no behavior profile is available or no mismatches found.
 * Fast — no async I/O or AI calls.
 */
export function detectImpersonation(
  content: string,
  profile: BehaviorProfile | null
): ThreatSignal[] {
  if (!profile) return [];

  return [
    ...detectNameMismatches(content, profile),
    ...detectInstitutionMismatches(content, profile),
    ...detectBehaviorContradictions(content, profile),
  ];
}
