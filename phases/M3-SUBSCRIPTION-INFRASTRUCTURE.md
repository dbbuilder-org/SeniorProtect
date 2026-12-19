# M3 — Subscription Infrastructure
**Status:** Pending (blocked on M2)  
**Goal:** Subscription gating is complete. Premium routes return 402 for free users. RevenueCat and Stripe integrations are wired. Gift codes work end-to-end. A test user can be manually upgraded to premium via the database or gift code redemption.

---

## What M2 Left Us

After M2, we have:
- 5-tab app layout (Status | Alerts | Check | Sites | Settings)
- Check hub routing to email, text, URL, phone screens
- Font size synced to server
- 108 tests passing (82 unit + 26 integration)
- Migrations 001–004 and 007 applied

What M3 adds: the commercial layer that unlocks the Legacy memory capture feature in M4. Nothing in M3 ships user-facing Legacy features — this milestone is purely infrastructure.

---

## Changes

### 1. Migration `008_subscriptions.sql`

**`server/src/db/migrations/008_subscriptions.sql`** (new file):

```sql
-- Subscription tier and billing identity on the users table
ALTER TABLE users
  ADD COLUMN subscription_tier VARCHAR(20) NOT NULL DEFAULT 'free'
    CHECK (subscription_tier IN ('free', 'premium')),
  ADD COLUMN subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN revenuecat_user_id VARCHAR(255),
  ADD COLUMN stripe_customer_id VARCHAR(255);

-- Gift codes purchased via Stripe or issued manually
CREATE TABLE gift_codes (
  id SERIAL PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  duration_months INT NOT NULL DEFAULT 12,
  purchased_by_email VARCHAR(255),
  redeemed_by_user_id VARCHAR(255) REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  redeemed_at TIMESTAMPTZ,
  stripe_payment_intent_id VARCHAR(255)
);

CREATE INDEX idx_gift_codes_code ON gift_codes(code);
CREATE INDEX idx_gift_codes_redeemed_by ON gift_codes(redeemed_by_user_id);
```

Run with `npm run db:migrate` after creating this file.

---

### 2. `server/src/middleware/requirePremium.ts`

**`server/src/middleware/requirePremium.ts`** (new file):

```typescript
import { Request, Response, NextFunction } from 'express';
import { query } from '../db/pool.js';

export async function requirePremium(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await query(
      'SELECT subscription_tier, subscription_expires_at FROM users WHERE id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: 'Unauthorized', message: 'User not found.' });
      return;
    }

    const { subscription_tier, subscription_expires_at } = result.rows[0];
    const isExpired = subscription_expires_at && new Date(subscription_expires_at) < new Date();

    if (subscription_tier !== 'premium' || isExpired) {
      res.status(402).json({
        error: 'PremiumRequired',
        message: 'This feature requires a SeniorProtect Premium subscription.',
        upgradeUrl: '/upgrade',
      });
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
}
```

Usage pattern — stack after `requireAuth`:
```typescript
router.get('/some-premium-route', requireAuth, requirePremium, handler);
```

`requireAuth` must run first (populates `req.userId`). `requirePremium` does a single DB query — intentionally not cached at this level. If query latency becomes an issue in M5+, add an in-memory LRU cache with a 60-second TTL.

---

### 3. `server/src/services/subscription/subscriptionService.ts`

**`server/src/services/subscription/subscriptionService.ts`** (new file):

```typescript
import { query } from '../../db/pool.js';
import { SubscriptionStatus } from '@senior-protect/shared';

export async function getUserSubscription(userId: string): Promise<SubscriptionStatus> {
  const result = await query(
    'SELECT subscription_tier, subscription_expires_at FROM users WHERE id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    return { tier: 'free', expiresAt: null, isPremium: false };
  }

  const { subscription_tier, subscription_expires_at } = result.rows[0];
  const expiresAt = subscription_expires_at ? new Date(subscription_expires_at).toISOString() : null;
  const isExpired = expiresAt && new Date(expiresAt) < new Date();
  const isPremium = subscription_tier === 'premium' && !isExpired;

  return {
    tier: isPremium ? 'premium' : 'free',
    expiresAt,
    isPremium,
  };
}

export async function upgradeUser(userId: string, durationDays: number): Promise<void> {
  // If already premium with future expiry, extend from that date; otherwise extend from now
  await query(
    `UPDATE users
     SET subscription_tier = 'premium',
         subscription_expires_at = CASE
           WHEN subscription_expires_at > NOW()
             THEN subscription_expires_at + ($2 || ' days')::INTERVAL
           ELSE NOW() + ($2 || ' days')::INTERVAL
         END
     WHERE id = $1`,
    [userId, durationDays.toString()]
  );
}

export async function downgradeUser(userId: string): Promise<void> {
  await query(
    `UPDATE users
     SET subscription_tier = 'free',
         subscription_expires_at = NULL
     WHERE id = $1`,
    [userId]
  );
}

export async function setRevenueCatUserId(userId: string, revenuecatUserId: string): Promise<void> {
  await query(
    'UPDATE users SET revenuecat_user_id = $2 WHERE id = $1',
    [userId, revenuecatUserId]
  );
}
```

---

### 4. `server/src/services/subscription/revenueCatWebhook.ts`

**`server/src/services/subscription/revenueCatWebhook.ts`** (new file):

RevenueCat sends webhooks for all subscription lifecycle events. The server must verify the HMAC-SHA256 signature before acting on any event.

```typescript
import crypto from 'crypto';
import { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { upgradeUser, downgradeUser, setRevenueCatUserId } from './subscriptionService.js';
import { query } from '../../db/pool.js';

// RevenueCat sends X-RevenueCat-Signature: sha256=<hex>
export function verifyRevenueCatSignature(req: Request): boolean {
  const signature = req.headers['x-revenuecat-signature'] as string | undefined;
  if (!signature || !env.revenuecatWebhookSecret) return false;

  const expected = crypto
    .createHmac('sha256', env.revenuecatWebhookSecret)
    .update(JSON.stringify(req.body))
    .digest('hex');

  // Timing-safe comparison
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature.replace('sha256=', ''), 'hex'),
      Buffer.from(expected, 'hex')
    );
  } catch {
    return false;
  }
}

// Maps RevenueCat product identifiers to days of premium access
const PRODUCT_DURATION_DAYS: Record<string, number> = {
  'sp_monthly': 31,
  'sp_annual': 365,
};

export async function handleRevenueCatWebhook(req: Request, res: Response): Promise<void> {
  if (!verifyRevenueCatSignature(req)) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  const { event } = req.body;
  if (!event) {
    res.status(400).json({ error: 'Missing event' });
    return;
  }

  const { type, app_user_id, product_id, expiration_at_ms } = event;

  // app_user_id is the Clerk userId we pass to RevenueCat at login
  const userId = app_user_id as string;

  try {
    switch (type) {
      case 'INITIAL_PURCHASE':
      case 'RENEWAL': {
        const durationDays = PRODUCT_DURATION_DAYS[product_id] ?? 31;
        await upgradeUser(userId, durationDays);
        // Store RevenueCat's own user ID for future lookups
        await setRevenueCatUserId(userId, app_user_id);
        console.log(`[subscription] ${type}: upgraded user ${userId} for ${durationDays} days`);
        break;
      }

      case 'CANCELLATION':
        // Cancellation = user has turned off auto-renew, but is premium until expiry
        // Don't downgrade immediately — expiration_at_ms tells us when access ends
        if (expiration_at_ms) {
          await query(
            'UPDATE users SET subscription_expires_at = to_timestamp($2 / 1000.0) WHERE id = $1',
            [userId, expiration_at_ms]
          );
        }
        console.log(`[subscription] CANCELLATION: user ${userId} premium ends at ${expiration_at_ms}`);
        break;

      case 'EXPIRATION':
      case 'REFUND':
        await downgradeUser(userId);
        console.log(`[subscription] ${type}: downgraded user ${userId}`);
        break;

      default:
        // Unhandled event types (PRODUCT_CHANGE, etc.) — log and ack
        console.log(`[subscription] unhandled event type: ${type}`);
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('[subscription] webhook processing error:', err);
    // Return 200 to prevent RevenueCat from retrying — log the error separately
    res.status(200).json({ received: true, error: 'Processing error logged' });
  }
}
```

**Note on RevenueCat integration:** The mobile app passes `req.userId` (Clerk user ID) as the RevenueCat `appUserId` at login time using the RevenueCat SDK. This is the link between Clerk auth and RevenueCat's subscription records. See RevenueCat docs for `Purchases.configure({ appUserID: clerkUserId })`.

---

### 5. `server/src/services/subscription/giftCodeService.ts`

**`server/src/services/subscription/giftCodeService.ts`** (new file):

Gift codes are 32-character uppercase hex strings, unique in the `gift_codes` table. They represent a duration of premium access (default: 12 months). Codes can be issued manually in the database for MVP; Stripe purchase flow is deferred to M5.

```typescript
import crypto from 'crypto';
import { query } from '../../db/pool.js';
import { upgradeUser } from './subscriptionService.js';

// Generate a gift code — call this from a seed script or admin tool
// Returns the new code string
export async function generateGiftCode(
  durationMonths: number = 12,
  purchasedByEmail?: string,
  stripePaymentIntentId?: string
): Promise<string> {
  const code = crypto.randomBytes(16).toString('hex').toUpperCase();

  await query(
    `INSERT INTO gift_codes (code, duration_months, purchased_by_email, stripe_payment_intent_id)
     VALUES ($1, $2, $3, $4)`,
    [code, durationMonths, purchasedByEmail ?? null, stripePaymentIntentId ?? null]
  );

  return code;
}

export async function redeemGiftCode(
  userId: string,
  rawCode: string
): Promise<{ durationMonths: number }> {
  const code = rawCode.trim().toUpperCase();

  const result = await query(
    `SELECT id, duration_months, redeemed_at
     FROM gift_codes
     WHERE code = $1`,
    [code]
  );

  if (result.rows.length === 0) {
    throw new Error('GiftCodeNotFound');
  }

  const giftCode = result.rows[0];

  if (giftCode.redeemed_at) {
    throw new Error('GiftCodeAlreadyRedeemed');
  }

  // Mark redeemed atomically — prevents race condition where two requests redeem simultaneously
  const updateResult = await query(
    `UPDATE gift_codes
     SET redeemed_by_user_id = $2,
         redeemed_at = NOW()
     WHERE id = $1 AND redeemed_at IS NULL
     RETURNING id`,
    [giftCode.id, userId]
  );

  if (updateResult.rows.length === 0) {
    // Another request won the race
    throw new Error('GiftCodeAlreadyRedeemed');
  }

  const durationDays = giftCode.duration_months * 30;
  await upgradeUser(userId, durationDays);

  return { durationMonths: giftCode.duration_months };
}
```

---

### 6. `server/src/routes/subscription.ts`

**`server/src/routes/subscription.ts`** (new file):

```typescript
import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { handleRevenueCatWebhook } from '../services/subscription/revenueCatWebhook.js';
import { getUserSubscription } from '../services/subscription/subscriptionService.js';
import { redeemGiftCode } from '../services/subscription/giftCodeService.js';
import { query } from '../db/pool.js';

const router = Router();

// POST /api/v1/subscription/webhook
// No auth — HMAC verified inside handler. Must parse raw body for signature verification.
router.post('/webhook', (req: Request, res: Response) => {
  handleRevenueCatWebhook(req, res);
});

// GET /api/v1/subscription/status
router.get('/status', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await getUserSubscription(req.userId!);
    res.json(status);
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/subscription/gift/redeem
// Body: { code: string }
router.post('/gift/redeem', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = req.body;
    if (!code || typeof code !== 'string') {
      res.status(400).json({ error: 'ValidationError', message: 'Gift code is required.' });
      return;
    }

    const result = await redeemGiftCode(req.userId!, code);
    const status = await getUserSubscription(req.userId!);

    res.json({
      success: true,
      durationMonths: result.durationMonths,
      subscription: status,
    });
  } catch (err: any) {
    if (err.message === 'GiftCodeNotFound') {
      res.status(404).json({ error: 'GiftCodeNotFound', message: 'That gift code was not found. Please check and try again.' });
      return;
    }
    if (err.message === 'GiftCodeAlreadyRedeemed') {
      res.status(409).json({ error: 'GiftCodeAlreadyRedeemed', message: 'This gift code has already been used.' });
      return;
    }
    next(err);
  }
});

// POST /api/v1/subscription/restore
// Syncs entitlement from RevenueCat — for when a user reinstalls the app.
// In M3 this is a stub that checks our DB; full RC API sync deferred to M5.
router.post('/restore', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await getUserSubscription(req.userId!);
    // TODO (M5): if not premium locally, query RevenueCat REST API with revenuecat_user_id
    res.json({ restored: true, subscription: status });
  } catch (err) {
    next(err);
  }
});

export default router;
```

**Mount in `server/src/index.ts`:**
```typescript
import subscriptionRoutes from './routes/subscription.js';
// ...
app.use('/api/v1/subscription', subscriptionRoutes);
```

**Important:** The webhook route must use raw body parsing for HMAC verification. In `index.ts`, ensure `express.json()` is applied globally but the webhook route gets the raw buffer. One approach:

```typescript
// In index.ts, before express.json() middleware:
app.use('/api/v1/subscription/webhook', express.raw({ type: 'application/json' }));
// Global JSON parser for all other routes:
app.use(express.json());
```

Then in the webhook handler, parse `req.body` from the raw buffer when computing the signature. Adjust `verifyRevenueCatSignature` to accept a `rawBody: Buffer` parameter instead of `req.body`.

---

### 7. Shared types — `shared/src/types.ts`

Append after `ThreatCheck`:

```typescript
// Subscription
export type SubscriptionTier = 'free' | 'premium';

export interface SubscriptionStatus {
  tier: SubscriptionTier;
  expiresAt: string | null;  // ISO 8601, null if free or lifetime
  isPremium: boolean;        // false if tier='premium' but expired
}
```

Run `npm run build:shared` after this edit before starting the server.

---

### 8. `app/contexts/SubscriptionContext.tsx`

**`app/contexts/SubscriptionContext.tsx`** (new file):

```typescript
import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';
import type { SubscriptionStatus, SubscriptionTier } from '@senior-protect/shared';

interface SubscriptionContextValue {
  tier: SubscriptionTier;
  isPremium: boolean;
  expiresAt: string | null;
  isLoading: boolean;
  refreshStatus: () => Promise<void>;
  redeemGiftCode: (code: string) => Promise<{ durationMonths: number }>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [status, setStatus] = useState<SubscriptionStatus>({ tier: 'free', expiresAt: null, isPremium: false });
  const [isLoading, setIsLoading] = useState(true);

  const refreshStatus = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const result = await api.getSubscriptionStatus();
      setStatus(result);
    } catch {
      // Non-fatal — default to free
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      refreshStatus();
    } else {
      setIsLoading(false);
    }
  }, [isAuthenticated, refreshStatus]);

  const redeemGiftCode = useCallback(async (code: string) => {
    const result = await api.redeemGiftCode(code);
    await refreshStatus();
    return result;
  }, [refreshStatus]);

  return (
    <SubscriptionContext.Provider value={{
      tier: status.tier,
      isPremium: status.isPremium,
      expiresAt: status.expiresAt,
      isLoading,
      refreshStatus,
      redeemGiftCode,
    }}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription must be used within SubscriptionProvider');
  return ctx;
}
```

**Wire into `app/app/_layout.tsx`:**

Current provider stack: `ClerkProvider → SafeAreaProvider → AuthProvider → TextSizeProvider`

Add `SubscriptionProvider` after `AuthProvider`:
```typescript
// app/app/_layout.tsx
import { SubscriptionProvider } from '../contexts/SubscriptionContext';

// In JSX:
<AuthProvider>
  <SubscriptionProvider>
    <TextSizeProvider>
      <Stack />
    </TextSizeProvider>
  </SubscriptionProvider>
</AuthProvider>
```

`SubscriptionProvider` must be inside `AuthProvider` so that `useAuth().isAuthenticated` is available when it runs its initial fetch.

---

### 9. `app/app/upgrade.tsx`

**`app/app/upgrade.tsx`** (new file — standalone screen, not a tab):

```typescript
import { useState } from 'react';
import { View, StyleSheet, ScrollView, Modal, TextInput, Pressable, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../components/ui/SafeText';
import { BigButton } from '../components/ui/BigButton';
import { useSubscription } from '../contexts/SubscriptionContext';

export default function UpgradeScreen() {
  const { redeemGiftCode, refreshStatus } = useSubscription();
  const [giftCodeModalVisible, setGiftCodeModalVisible] = useState(false);
  const [giftCode, setGiftCode] = useState('');
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [redeemError, setRedeemError] = useState('');

  async function handleRedeem() {
    setRedeemError('');
    setRedeemLoading(true);
    try {
      const result = await redeemGiftCode(giftCode.trim());
      setGiftCodeModalVisible(false);
      Alert.alert(
        'Gift Code Redeemed!',
        `You now have ${result.durationMonths} months of SeniorProtect Premium. Your stories are safe with us.`,
        [{ text: 'Continue', onPress: () => router.back() }]
      );
    } catch (err: any) {
      setRedeemError(err.message?.includes('NotFound')
        ? 'That code was not found. Please check and try again.'
        : err.message?.includes('AlreadyRedeemed')
        ? 'This code has already been used.'
        : 'Something went wrong. Please try again.');
    } finally {
      setRedeemLoading(false);
    }
  }

  async function handleRestore() {
    await refreshStatus();
    Alert.alert('Purchases Restored', 'Your subscription status has been updated.');
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <SafeText variant="h1" align="center" style={styles.headline}>
          Your stories deserve to be preserved.
        </SafeText>

        <SafeText variant="body" color="#616161" align="center" style={styles.subhead}>
          SeniorProtect Premium adds Your Legacy — a private memory journal where you
          answer one question a day and build a story only you could tell.
        </SafeText>

        {/* Monthly plan card */}
        <View style={styles.planCard}>
          <SafeText variant="h2">Monthly</SafeText>
          <SafeText variant="h1" style={styles.price}>$7.99</SafeText>
          <SafeText variant="caption" color="#757575">per month</SafeText>
          <BigButton
            title="Start Monthly Plan"
            onPress={() => Alert.alert('Coming Soon', 'In-app purchase will be available in the next update.')}
            style={styles.planBtn}
            accessibilityLabel="Subscribe for $7.99 per month"
          />
        </View>

        {/* Annual plan card */}
        <View style={[styles.planCard, styles.planCardFeatured]}>
          <View style={styles.bestValueBadge}>
            <SafeText variant="caption" color="#FFFFFF">BEST VALUE</SafeText>
          </View>
          <SafeText variant="h2">Annual</SafeText>
          <SafeText variant="h1" style={styles.price}>$59.99</SafeText>
          <SafeText variant="caption" color="#757575">per year — save 37%</SafeText>
          <BigButton
            title="Start Annual Plan"
            onPress={() => Alert.alert('Coming Soon', 'In-app purchase will be available in the next update.')}
            style={styles.planBtn}
            accessibilityLabel="Subscribe for $59.99 per year"
          />
        </View>

        <Pressable
          onPress={() => setGiftCodeModalVisible(true)}
          style={styles.giftCodeLink}
          accessibilityRole="button"
          accessibilityLabel="I have a gift code"
        >
          <SafeText variant="body" color="#1565C0">I have a gift code</SafeText>
        </Pressable>

        <Pressable
          onPress={handleRestore}
          style={styles.restoreLink}
          accessibilityRole="button"
          accessibilityLabel="Restore previous purchases"
        >
          <SafeText variant="caption" color="#757575">Restore Purchases</SafeText>
        </Pressable>
      </ScrollView>

      {/* Gift code modal */}
      <Modal
        visible={giftCodeModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setGiftCodeModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <SafeText variant="h2" style={styles.modalTitle}>Enter Gift Code</SafeText>
            <TextInput
              style={styles.codeInput}
              value={giftCode}
              onChangeText={(t) => setGiftCode(t.toUpperCase())}
              placeholder="XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              accessibilityLabel="Gift code"
              accessibilityHint="Enter your 32-character gift code"
            />
            {redeemError ? (
              <SafeText variant="body" color="#B71C1C" style={styles.redeemError}>{redeemError}</SafeText>
            ) : null}
            <BigButton
              title={redeemLoading ? 'Redeeming...' : 'Redeem Code'}
              onPress={handleRedeem}
              disabled={redeemLoading || giftCode.trim().length === 0}
            />
            <Pressable
              onPress={() => setGiftCodeModalVisible(false)}
              style={styles.cancelLink}
              accessibilityRole="button"
            >
              <SafeText variant="body" color="#757575">Cancel</SafeText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 24, paddingTop: 32 },
  headline: { marginBottom: 16 },
  subhead: { marginBottom: 32, lineHeight: 26 },
  planCard: {
    backgroundColor: '#F5F5F5',
    borderRadius: 16,
    padding: 24,
    marginBottom: 16,
    alignItems: 'center',
  },
  planCardFeatured: {
    backgroundColor: '#E8EAF6',
    borderWidth: 2,
    borderColor: '#3949AB',
    position: 'relative',
  },
  bestValueBadge: {
    position: 'absolute',
    top: -12,
    backgroundColor: '#3949AB',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  price: { marginTop: 4, marginBottom: 2 },
  planBtn: { marginTop: 16, width: '100%' },
  giftCodeLink: { alignItems: 'center', paddingVertical: 20, minHeight: 60 },
  restoreLink: { alignItems: 'center', paddingVertical: 12 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 28,
    paddingBottom: 40,
  },
  modalTitle: { marginBottom: 20 },
  codeInput: {
    borderWidth: 1,
    borderColor: '#9E9E9E',
    borderRadius: 8,
    padding: 16,
    fontSize: 16,
    fontFamily: 'monospace',
    marginBottom: 16,
    color: '#212121',
    minHeight: 60,
  },
  redeemError: { marginBottom: 12 },
  cancelLink: { alignItems: 'center', paddingVertical: 16, minHeight: 60 },
});
```

Register in the router as a standalone screen (not a tab). In `app/app/_layout.tsx` root `<Stack>`, add:
```typescript
<Stack.Screen name="upgrade" options={{ title: 'Go Premium', presentation: 'modal' }} />
```

---

### 10. `app/components/ui/UpgradePrompt.tsx`

**`app/components/ui/UpgradePrompt.tsx`** (new file):

This component replaces screen content when a free user lands on a premium feature. It is not a modal — it fills the screen body so the user has full context about what they are missing.

```typescript
import { View, StyleSheet, Pressable } from 'react-native';
import { router } from 'expo-router';
import { SafeText } from './SafeText';
import { BigButton } from './BigButton';

interface UpgradePromptProps {
  featureName: string;
  pitch: string;
  onNotNow?: () => void;
}

export function UpgradePrompt({ featureName, pitch, onNotNow }: UpgradePromptProps) {
  return (
    <View style={styles.container}>
      <View style={styles.iconArea}>
        {/* Crown or lock icon — emoji fallback until custom icons added */}
        <SafeText style={styles.icon}>✨</SafeText>
      </View>
      <SafeText variant="h2" align="center" style={styles.featureName}>
        {featureName}
      </SafeText>
      <SafeText variant="body" color="#616161" align="center" style={styles.pitch}>
        {pitch}
      </SafeText>
      <BigButton
        title="Upgrade to Premium"
        onPress={() => router.push('/upgrade')}
        style={styles.upgradeBtn}
        accessibilityLabel="Upgrade to SeniorProtect Premium"
      />
      {onNotNow && (
        <Pressable
          onPress={onNotNow}
          style={styles.notNow}
          accessibilityRole="button"
          accessibilityLabel="Not now"
        >
          <SafeText variant="body" color="#757575">Not Now</SafeText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  iconArea: { marginBottom: 20 },
  icon: { fontSize: 56 },
  featureName: { marginBottom: 12 },
  pitch: { marginBottom: 32, lineHeight: 26 },
  upgradeBtn: { width: '100%' },
  notNow: { marginTop: 20, paddingVertical: 16, minHeight: 60, alignItems: 'center' },
});
```

---

### 11. `server/src/config/env.ts` additions

Add three new keys to the `env` object:

```typescript
// Subscription (M3)
revenuecatWebhookSecret: process.env.REVENUECAT_WEBHOOK_SECRET || '',
stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
```

Add to the production `recommended` array:
```typescript
const recommended = [
  'GOOGLE_SAFE_BROWSING_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'REVENUECAT_WEBHOOK_SECRET',  // add
];
```

Also add these to `server/.env.example` (or document in a separate env setup note):
```
REVENUECAT_WEBHOOK_SECRET=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

---

### 12. `app/lib/api.ts` — Add subscription methods

Add to the `ApiClient` class:

```typescript
import type { SubscriptionStatus } from '@senior-protect/shared';

// Subscription
async getSubscriptionStatus(): Promise<SubscriptionStatus> {
  return this.fetch<SubscriptionStatus>('/api/v1/subscription/status', { auth: true });
}

async redeemGiftCode(code: string): Promise<{ durationMonths: number; subscription: SubscriptionStatus }> {
  return this.fetch('/api/v1/subscription/gift/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
    auth: true,
  });
}

async restorePurchases(): Promise<{ restored: boolean; subscription: SubscriptionStatus }> {
  return this.fetch('/api/v1/subscription/restore', {
    method: 'POST',
    auth: true,
  });
}
```

---

## Files to Create

```
server/src/db/migrations/008_subscriptions.sql
server/src/middleware/requirePremium.ts
server/src/services/subscription/subscriptionService.ts
server/src/services/subscription/revenueCatWebhook.ts
server/src/services/subscription/giftCodeService.ts
server/src/routes/subscription.ts
app/contexts/SubscriptionContext.tsx
app/app/upgrade.tsx
app/components/ui/UpgradePrompt.tsx
```

## Files to Modify

```
shared/src/types.ts              — SubscriptionTier, SubscriptionStatus
server/src/config/env.ts         — revenuecatWebhookSecret, stripeSecretKey, stripeWebhookSecret
server/src/index.ts              — mount subscription routes, raw body for webhook
app/app/_layout.tsx              — add SubscriptionProvider, upgrade screen in Stack
app/lib/api.ts                   — add subscription API methods
```

---

## Build Order

1. Add types to `shared/src/types.ts` → `npm run build:shared`
2. Create `008_subscriptions.sql` → `npm run db:migrate`
3. Update `env.ts` with new keys
4. Create `subscriptionService.ts`
5. Create `revenueCatWebhook.ts`
6. Create `giftCodeService.ts`
7. Create `routes/subscription.ts`
8. Mount in `index.ts`
9. Create `requirePremium.ts`
10. Add API methods to `app/lib/api.ts`
11. Create `SubscriptionContext.tsx`
12. Wire `SubscriptionProvider` into `_layout.tsx`
13. Create `upgrade.tsx` and register in Stack
14. Create `UpgradePrompt.tsx`
15. Run full test suite — confirm 108 still pass

---

## Manual Testing

```bash
# Create a test gift code directly in the DB:
psql postgresql://seniorprotect:seniorprotect@localhost:5434/seniorprotect \
  -c "INSERT INTO gift_codes (code, duration_months) VALUES ('TESTCODE12345678TESTCODE12345678', 12);"

# Redeem it via curl:
curl -X POST http://localhost:3000/api/v1/subscription/gift/redeem \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <clerk-token>" \
  -d '{"code":"TESTCODE12345678TESTCODE12345678"}'

# Verify premium status:
curl http://localhost:3000/api/v1/subscription/status \
  -H "Authorization: Bearer <clerk-token>"
# Expected: { "tier": "premium", "isPremium": true, "expiresAt": "..." }

# Verify 402 on premium route (run from M4 after a premium route exists):
# Downgrade user first:
psql ... -c "UPDATE users SET subscription_tier='free', subscription_expires_at=NULL WHERE id='user_xxx';"
# Then hit the route and confirm 402 with { error: 'PremiumRequired' }
```

---

## Acceptance Criteria

- [ ] `npm run db:migrate` applies `008_subscriptions.sql` cleanly
- [ ] `GET /api/v1/subscription/status` returns `{ tier: 'free', isPremium: false, expiresAt: null }` for a new user
- [ ] Gift code can be created in DB and redeemed via `POST /api/v1/subscription/gift/redeem`
- [ ] After redemption, `GET /api/v1/subscription/status` returns `{ tier: 'premium', isPremium: true }`
- [ ] Redeeming the same code twice returns 409
- [ ] RevenueCat INITIAL_PURCHASE webhook upgrades user (test with `REVENUECAT_WEBHOOK_SECRET` set)
- [ ] RevenueCat EXPIRATION webhook downgrades user
- [ ] A route protected by `requirePremium` returns 402 for free user, passes for premium user
- [ ] Upgrade screen renders with two price cards and gift code modal
- [ ] `UpgradePrompt` renders correctly with featureName and pitch text
- [ ] `SubscriptionContext` fetches status on auth and exposes `isPremium`
- [ ] `npm run build:shared` exits 0 with new types
- [ ] 108 existing tests still pass

---

## Commit Message

```
M3: Subscription infrastructure — premium gating, RevenueCat webhook, gift codes

- Add migration 008: subscription_tier, subscription_expires_at, gift_codes table
- Add requirePremium middleware: 402 with upgradeUrl for free/expired users
- Add subscriptionService: getUserSubscription, upgradeUser, downgradeUser
- Add revenueCatWebhook: handle INITIAL_PURCHASE, RENEWAL, CANCELLATION, EXPIRATION, REFUND
- Add giftCodeService: generateGiftCode, redeemGiftCode (atomic update prevents race)
- Add subscription routes: webhook, status, gift/redeem, restore
- Add SubscriptionTier + SubscriptionStatus to shared types
- Add SubscriptionContext + SubscriptionProvider to app
- Add upgrade.tsx screen with monthly/annual cards and gift code modal
- Add UpgradePrompt component for inline premium feature gates
- Add subscription env vars: revenuecatWebhookSecret, stripeSecretKey, stripeWebhookSecret
```
