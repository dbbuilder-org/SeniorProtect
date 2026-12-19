import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import type { SubscriptionTier } from '@senior-protect/shared';
import { useAuth } from './AuthContext';

interface SubscriptionContextValue {
  tier: SubscriptionTier;
  isPremium: boolean;
  isLoading: boolean;
  expiresAt: string | null;
  refreshStatus: () => Promise<void>;
  redeemGiftCode: (code: string) => Promise<{ success: boolean; expiresAt: string }>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [tier, setTier] = useState<SubscriptionTier>('free');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const refreshStatus = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoading(true);
      const status = await api.getSubscriptionStatus();
      setTier(status.tier);
      setExpiresAt(status.expiresAt);
    } catch {
      // Silently fail — default to free
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      refreshStatus();
    } else {
      setTier('free');
      setExpiresAt(null);
    }
  }, [isAuthenticated, refreshStatus]);

  async function redeemGiftCode(code: string): Promise<{ success: boolean; expiresAt: string }> {
    const result = await api.redeemGiftCode(code);
    await refreshStatus();
    return result;
  }

  return (
    <SubscriptionContext.Provider
      value={{
        tier,
        isPremium: tier === 'premium',
        isLoading,
        expiresAt,
        refreshStatus,
        redeemGiftCode,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription must be used within SubscriptionProvider');
  return ctx;
}
