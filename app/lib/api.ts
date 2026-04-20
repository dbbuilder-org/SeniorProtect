import type { CheckResult, TrustedSite, LocalSite, UserProfile, UserStats, ThreatCheck, SubscriptionStatus, GiftCodeRedeemResult } from '@senior-protect/shared';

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
