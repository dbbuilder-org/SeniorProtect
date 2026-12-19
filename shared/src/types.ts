export enum ThreatLevel {
  Safe = 'safe',
  Caution = 'caution',
  Danger = 'danger',
}

export enum ContentType {
  Email = 'email',
  Text = 'text',
  Url = 'url',
}

export interface ThreeQuestions {
  whoIsThisFrom: {
    summary: string;
    detail: string;
    trustIndicator: ThreatLevel;
  };
  whatDoTheyWant: {
    summary: string;
    detail: string;
    trustIndicator: ThreatLevel;
  };
  shouldITrust: {
    summary: string;
    detail: string;
    trustIndicator: ThreatLevel;
  };
}

export interface ThreatSignal {
  category: string;
  pattern: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  matched: string;
}

export interface CheckResult {
  id: string;
  contentType: ContentType;
  threatLevel: ThreatLevel;
  score: number;
  confidence: number;
  threeQuestions: ThreeQuestions;
  signals: ThreatSignal[];
  summary: string;
  checkedAt: string;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: User;
  tokens: AuthTokens;
}

export interface TrustedSite {
  id: string;
  name: string;
  domain: string;
  category: TrustedSiteCategory;
  description: string;
  verified: boolean;
}

export enum TrustedSiteCategory {
  Banking = 'banking',
  Government = 'government',
  Healthcare = 'healthcare',
  Shopping = 'shopping',
  Social = 'social',
  Email = 'email',
  Utilities = 'utilities',
}

export interface ApiError {
  error: string;
  message: string;
  statusCode: number;
}

export interface CheckRequest {
  content: string;
  contentType: ContentType;
  metadata?: {
    sender?: string;
    subject?: string;
    source?: string;
  };
}

export interface EmergencyAction {
  id: string;
  title: string;
  description: string;
  steps: string[];
  urgency: 'immediate' | 'soon' | 'when-possible';
  contacts?: { name: string; phone?: string; url?: string }[];
}

// Local government/community sites discovered via Google Places API
export interface LocalSite {
  id: string;
  name: string;
  domain: string;
  category: string;
  description: string;
  zip_prefix: string;
  address: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  verified: boolean;
}

// Geographic area for a 3-digit zip prefix
export interface GeoArea {
  zip_prefix: string;
  city: string | null;
  state_code: string | null;
  state_name: string | null;
  latitude: number | null;
  longitude: number | null;
}

// User profile returned from GET /api/v1/user/profile
export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  zip_code: string | null;
  font_size_preference: number;
  created_at: string;
}

// Threat check statistics for a user
export interface UserStats {
  total: number;
  safe: number;
  caution: number;
  danger: number;
  threatsCaught: number;
}

// Single threat check row from history
export interface ThreatCheck {
  id: string;
  content_type: ContentType;
  threat_level: ThreatLevel;
  summary: string;
  created_at: string;
}

// Subscription
export type SubscriptionTier = 'free' | 'premium';

export interface SubscriptionStatus {
  tier: SubscriptionTier;
  expiresAt: string | null;
  isPremium: boolean;
}

export interface GiftCodeRedeemResult {
  success: boolean;
  expiresAt: string;
}

// Legacy feature types
export enum LegacyCategory {
  Roots = 'Roots',
  ComingOfAge = 'Coming of Age',
  LoveAndFamily = 'Love & Family',
  WorkAndPurpose = 'Work & Purpose',
  HardTimes = 'Hard Times',
  JoyAndLaughter = 'Joy & Laughter',
  YourVoice = 'Your Voice',
  YourLegacy = 'Your Legacy',
}

export interface LegacyQuestion {
  id: number;
  category: LegacyCategory;
  questionText: string;
  audioAssetPath: string | null;
  voiceOnly: boolean;
  followUpHints: string[];
  emotionalWeight: 1 | 2 | 3;
  estimatedMinutes: number;
  tags: string[];
  servedAfterCount: number;
  isActive: boolean;
  displayOrder: number;
}

export interface LegacyResponse {
  id: number;
  userId: string;
  questionId: number;
  questionText?: string;
  responseText: string | null;
  audioDurationSeconds: number | null;
  aiSummary: string | null;
  keyQuotes: string[];
  emotionalTone: string | null;
  isPrivate: boolean;
  respondedAt: string;
}

export interface PersonalityProfile {
  generatedAt: string;
  narrative: string;
  traits: { label: string; description: string }[];
  themes: string[];
  questionsAnswered: number;
}

export interface LegacySession {
  id: number;
  userId: string;
  questionsAnswered: number;
  personalityProfile: PersonalityProfile | null;
  profileGeneratedAt: string | null;
  lastActiveAt: string;
}

export interface LegacyShareToken {
  token: string;
  label: string | null;
  notifyEmail: string | null;
  expiresAt: string | null;
  viewCount: number;
  createdAt: string;
}
