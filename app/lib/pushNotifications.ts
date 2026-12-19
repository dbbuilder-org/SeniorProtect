/**
 * Expo push notification registration.
 * Requests permission, fetches the Expo push token, and sends it to the server.
 * Must be called from a physical device (not simulator) after auth is ready.
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

// Configure how notifications appear while the app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Request push permission and register the Expo push token with the server.
 * Call this once after the user is authenticated.
 * Silent no-op on simulators.
 */
export async function registerForPushNotifications(): Promise<void> {
  if (!Device.isDevice) {
    // Simulators cannot receive push notifications
    return;
  }

  try {
    // Android: create notification channel
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('daily-reminders', {
        name: 'Daily Reminders',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#7B1FA2',
        description: 'Daily reminders to answer your Legacy question',
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('[push] Permission not granted — skipping token registration');
      return;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    if (!projectId) {
      console.warn('[push] No EAS projectId found in app config');
      return;
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });

    if (token) {
      await api.registerPushToken(token);
      console.log('[push] Token registered successfully');
    }
  } catch (err) {
    // Never crash the app due to push registration failure
    console.error('[push] Registration error:', err);
  }
}
