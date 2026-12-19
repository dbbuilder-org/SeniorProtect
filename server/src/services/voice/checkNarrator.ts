/**
 * Converts a CheckResult into a conversational spoken narrative for seniors.
 * Returns a plain string ready for TTS synthesis.
 */

interface ThreeQItem {
  summary?: string;
  detail?: string;
  trustIndicator?: string;
}

interface NarrableCheckResult {
  threatLevel: 'safe' | 'caution' | 'danger';
  summary?: string;
  threeQuestions?: {
    whoIsThisFrom?: ThreeQItem;
    whatDoTheyWant?: ThreeQItem;
    shouldITrust?: ThreeQItem;
  };
}

export function buildCheckNarration(result: NarrableCheckResult, displayName?: string): string {
  const firstName = displayName ? displayName.split(' ')[0] : '';
  const greeting = firstName ? `${firstName}, ` : '';

  const openers: Record<string, string> = {
    safe: `Good news. ${greeting}I checked this and it looks safe.`,
    caution: `${greeting}I found a few things worth mentioning. Please read carefully before responding.`,
    danger: `${greeting}please be very careful. I found serious warning signs that this may be a scam.`,
  };

  const parts: string[] = [openers[result.threatLevel] ?? openers.caution];

  const tq = result.threeQuestions;
  if (tq) {
    parts.push('Let me answer the three questions.');

    if (tq.whoIsThisFrom?.summary) {
      parts.push(`Who is this from? ${tq.whoIsThisFrom.summary}`);
    }
    if (tq.whatDoTheyWant?.summary) {
      parts.push(`What do they want? ${tq.whatDoTheyWant.summary}`);
    }
    if (tq.shouldITrust?.summary) {
      parts.push(`Should you trust this? ${tq.shouldITrust.summary}`);
    }
  }

  if (result.threatLevel === 'danger') {
    parts.push(
      'I strongly recommend you do not respond to this message. ' +
        'If you are unsure what to do, please ask a trusted family member for help before taking any action.'
    );
  } else if (result.threatLevel === 'caution') {
    parts.push('When in doubt, it is always okay to ask a family member before responding.');
  }

  return parts.join(' ');
}

export function buildAlertNarration(title: string, summary?: string): string {
  const parts: string[] = [`Here is a scam alert. ${title}`];
  if (summary) {
    parts.push(summary);
  }
  parts.push('Stay safe and share this with family if you think they should know.');
  return parts.join(' ');
}
