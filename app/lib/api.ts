import type { CheckResult, TrustedSite, LocalSite, UserProfile, UserStats, ThreatCheck, SubscriptionStatus, GiftCodeRedeemResult, LegacyQuestion, LegacyResponse, LegacySession, LegacyShareToken } from '@senior-protect/shared';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

type TokenGetter = () => Promise<string | null>;

let tokenGetter: TokenGetter | null = null;

/** Called by AuthContext to wire Clerk's getToken into API requests */
export function setTokenGetter(getter: TokenGetter) {
  tokenGetter = getter;
}

interface ApiOptions {
  method?: string;
  body?: string;
  auth?: boolean;
}

export interface ApiErrorResponse {
  error: string;
  message: string;
  statusCode: number;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async fetch<T>(endpoint: string, options: ApiOptions = {}): Promise<T> {
    const { method = 'GET', body, auth = true } = options;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (auth && tokenGetter) {
      const token = await tokenGetter();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }

    const url = `${this.baseUrl}${endpoint}`;

    const response = await fetch(url, {
      method,
      headers,
      body,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }));
      throw new ApiError(error.message || 'Request failed', response.status);
    }

    return response.json();
  }

  // Check methods
  async checkEmail(content: string, metadata?: { sender?: string; subject?: string }): Promise<CheckResult> {
    return this.fetch<CheckResult>('/api/v1/check/email', {
      method: 'POST',
      body: JSON.stringify({ content, metadata }),
    });
  }

  async checkText(content: string, metadata?: { sender?: string }): Promise<CheckResult> {
    return this.fetch<CheckResult>('/api/v1/check/text', {
      method: 'POST',
      body: JSON.stringify({ content, metadata }),
    });
  }

  async checkUrl(url: string): Promise<CheckResult> {
    return this.fetch<CheckResult>('/api/v1/check/url', {
      method: 'POST',
      body: JSON.stringify({ content: url }),
    });
  }

  async checkPhone(phoneNumber: string): Promise<CheckResult> {
    return this.fetch<CheckResult>('/api/v1/check/phone', {
      method: 'POST',
      body: JSON.stringify({ content: phoneNumber }),
    });
  }

  // Sites
  async getSites(category?: string): Promise<TrustedSite[]> {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    return this.fetch<TrustedSite[]>(`/api/v1/sites${query}`);
  }

  async addTrustedSite(name: string, domain: string, category: string, description?: string): Promise<TrustedSite> {
    return this.fetch<TrustedSite>('/api/v1/sites', {
      method: 'POST',
      body: JSON.stringify({ name, domain, category, description: description || '' }),
    });
  }

  async searchSites(q: string, category?: string): Promise<TrustedSite[]> {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    return this.fetch<TrustedSite[]>(`/api/v1/sites/search?${params.toString()}`);
  }

  // Alerts
  async getAlerts(): Promise<any[]> {
    return this.fetch<any[]>('/api/v1/alerts', { auth: false });
  }

  // Local sites
  async getLocalSites(zip: string): Promise<LocalSite[]> {
    return this.fetch<LocalSite[]>(`/api/v1/sites/local?zip=${encodeURIComponent(zip)}`);
  }

  // User profile
  async getUserProfile(): Promise<UserProfile> {
    return this.fetch<UserProfile>('/api/v1/user/profile');
  }

  async updateProfile(data: { displayName?: string; fontSizePreference?: number }): Promise<UserProfile> {
    return this.fetch<UserProfile>('/api/v1/user/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async setUserZip(zipCode: string): Promise<{ zipCode: string }> {
    return this.fetch<{ zipCode: string }>('/api/v1/user/zip', {
      method: 'PUT',
      body: JSON.stringify({ zipCode }),
    });
  }

  // User dashboard
  async getRecentChecks(limit = 5): Promise<ThreatCheck[]> {
    return this.fetch<ThreatCheck[]>(`/api/v1/user/checks?limit=${limit}`);
  }

  async getUserStats(): Promise<UserStats> {
    return this.fetch<UserStats>('/api/v1/user/statistics');
  }

  // Subscription
  async getSubscriptionStatus(): Promise<SubscriptionStatus> {
    return this.fetch<SubscriptionStatus>('/api/v1/subscription/status');
  }

  async redeemGiftCode(code: string): Promise<GiftCodeRedeemResult> {
    return this.fetch<GiftCodeRedeemResult>('/api/v1/subscription/gift/redeem', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  }

  async restoreSubscription(): Promise<SubscriptionStatus> {
    return this.fetch<SubscriptionStatus>('/api/v1/subscription/restore', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  // Legacy
  async getLegacySession(): Promise<{ session: LegacySession; nextQuestion: LegacyQuestion | null }> {
    return this.fetch('/api/v1/legacy/session');
  }

  async getNextQuestion(): Promise<LegacyQuestion> {
    return this.fetch('/api/v1/legacy/question/next');
  }

  async getLegacyResponses(): Promise<LegacyResponse[]> {
    return this.fetch('/api/v1/legacy/responses');
  }

  async saveLegacyResponse(data: {
    questionId: number;
    responseText?: string;
    audioDurationSeconds?: number;
    isPrivate?: boolean;
  }): Promise<LegacyResponse> {
    return this.fetch('/api/v1/legacy/responses', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateLegacyResponse(
    responseId: number,
    data: { responseText?: string; isPrivate?: boolean }
  ): Promise<LegacyResponse> {
    return this.fetch(`/api/v1/legacy/responses/${responseId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async createShareToken(data: {
    label?: string;
    notifyEmail?: string;
    expiresInDays?: number;
  }): Promise<LegacyShareToken> {
    return this.fetch('/api/v1/legacy/share-tokens', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getSharedStory(token: string): Promise<{ ownerName: string | null; responses: any[] }> {
    return this.fetch(`/api/v1/legacy/shared/${token}`, { auth: false });
  }

  async getShareTokens(): Promise<LegacyShareToken[]> {
    return this.fetch('/api/v1/legacy/share-tokens');
  }

  async deleteShareToken(id: number): Promise<void> {
    return this.fetch(`/api/v1/legacy/share-tokens/${id}`, { method: 'DELETE' });
  }

  async exportMemoryPdf(): Promise<Blob> {
    const token = tokenGetter ? await tokenGetter() : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const response = await fetch(`${this.baseUrl}/api/v1/legacy/export/pdf`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Export failed' }));
      throw new ApiError(error.message || 'Export failed', response.status);
    }
    return response.blob();
  }

  async getPersonalityProfile(): Promise<{
    profile: PersonalityProfile | null;
    profileGeneratedAt: string | null;
    responsesWithText: number;
  }> {
    return this.fetch('/api/v1/legacy/profile');
  }

  async generatePersonalityProfile(): Promise<{
    profile: PersonalityProfile;
    responsesWithText: number;
  }> {
    return this.fetch('/api/v1/legacy/profile/generate', { method: 'POST', body: '{}' });
  }

  /**
   * Generate TTS audio for any text.
   * Returns a URL path to the audio file (e.g. /audio/tts/{uuid}.mp3).
   * The file is served as static content — no auth needed to play it.
   */
  async speakText(text: string, voice?: string, speed?: number): Promise<{ url: string }> {
    return this.fetch('/api/v1/voice/speak', {
      method: 'POST',
      body: JSON.stringify({ text, voice, speed }),
    });
  }

  /**
   * Transcribe a voice recording via Whisper.
   * `audioUri` is a local file URI from expo-av recording.
   * Returns the transcribed text.
   */
  // Notifications
  async registerPushToken(token: string): Promise<void> {
    await this.fetch('/api/v1/user/push-token', {
      method: 'PUT',
      body: JSON.stringify({ token }),
    });
  }

  async getNotificationPreferences(): Promise<{
    email: boolean;
    push: boolean;
    sms: boolean;
    phone: string | null;
    reminderHour: number;
  }> {
    return this.fetch('/api/v1/user/notifications');
  }

  async updateNotificationPreferences(prefs: {
    email?: boolean;
    push?: boolean;
    sms?: boolean;
    phone?: string | null;
    reminderHour?: number;
  }): Promise<{
    email: boolean;
    push: boolean;
    sms: boolean;
    phone: string | null;
    reminderHour: number;
  }> {
    return this.fetch('/api/v1/user/notifications', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
  }

  async transcribeAudio(audioUri: string): Promise<{ text: string }> {
    const headers: Record<string, string> = {};
    if (tokenGetter) {
      const token = await tokenGetter();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }

    const formData = new FormData();
    formData.append('audio', {
      uri: audioUri,
      name: 'recording.m4a',
      type: 'audio/m4a',
    } as any);

    const response = await fetch(`${this.baseUrl}/api/v1/voice/transcribe`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Transcription failed' }));
      throw new ApiError(error.message || 'Transcription failed', response.status);
    }

    return response.json();
  }
}

export class ApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
  }
}

export const api = new ApiClient(BASE_URL);
