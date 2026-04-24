/**
 * Expo Push Notification service.
 * Sends via Expo's managed push infrastructure which forwards to APNS (iOS) and FCM (Android).
 * No additional SDK needed on server — just a POST to exp.host.
 */

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  badge?: number;
}

/**
 * Send a push notification to a single Expo push token.
 * Fails silently if the token is invalid or the device is not reachable.
 */
export async function sendPushNotification(
  pushToken: string,
  payload: PushPayload
): Promise<void> {
  if (!pushToken || !pushToken.startsWith('ExponentPushToken[')) {
    return; // Not a valid Expo token
  }

  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: pushToken,
        title: payload.title,
        body: payload.body,
        data: payload.data ?? {},
        sound: payload.sound ?? 'default',
        badge: payload.badge,
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error(`[push] Expo push failed (${response.status}): ${text}`);
    } else {
      const result = await response.json().catch(() => null) as { data?: { status?: string; details?: { error?: string } } } | null;
      // Log DeviceNotRegistered errors so stale tokens can be cleaned up
      if (result?.data?.status === 'error') {
        const details = result.data.details?.error;
        if (details === 'DeviceNotRegistered') {
          console.warn(`[push] DeviceNotRegistered for token ${pushToken.slice(0, 30)}...`);
        }
      }
    }
  } catch (err) {
    console.error('[push] Network error sending push notification:', err);
  }
}

/**
 * Send to multiple tokens in one batched request (Expo limit: 100 per batch).
 */
export async function sendPushNotificationBatch(
  tokens: string[],
  payload: PushPayload
): Promise<void> {
  const validTokens = tokens.filter((t) => t.startsWith('ExponentPushToken['));
  if (validTokens.length === 0) return;

  // Chunk into batches of 100
  const batches: string[][] = [];
  for (let i = 0; i < validTokens.length; i += 100) {
    batches.push(validTokens.slice(i, i + 100));
  }

  await Promise.all(
    batches.map(async (batch) => {
      const messages = batch.map((to) => ({
        to,
        title: payload.title,
        body: payload.body,
        data: payload.data ?? {},
        sound: payload.sound ?? 'default',
        badge: payload.badge,
      }));

      try {
        const response = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-Encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messages),
        });

        if (!response.ok) {
          console.error(`[push] Batch push failed (${response.status})`);
        }
      } catch (err) {
        console.error('[push] Batch push network error:', err);
      }
    })
  );
}
