import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../context/AuthContext';
import { registerPushToken } from '../lib/pushTokens';
import { handleReminderResponse, rebuildReminders } from '../lib/reminders';

/**
 * Reschedules local reminders and saves this phone's push token when the app opens or returns,
 * and opens the screen a reminder or push points at.
 */
export function ReminderSync() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) {
      return;
    }
    void rebuildReminders();
    void registerPushToken();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void rebuildReminders();
        void registerPushToken();
      }
    });
    return () => subscription.remove();
  }, [user]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleReminderResponse(response);
    });
    void Notifications.getLastNotificationResponseAsync().then((response) =>
      handleReminderResponse(response),
    );
    return () => subscription.remove();
  }, []);

  return null;
}
