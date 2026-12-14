import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { notificationPermission } from './reminders';
import { supabase } from './supabase';

/**
 * Server push (slice 17b): this phone's Expo push token, saved for the signed-in person with the
 * phone's time zone (for the 7:00 PM group summary). Never throws; before the migration is run,
 * or in Expo Go, it quietly does nothing.
 */

const TOKEN_KEY = 'trackit.push-token';

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

function timeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

/** Saves this phone's token for the signed-in person, once notifications are allowed. */
export async function registerPushToken(): Promise<void> {
  try {
    const permission = await notificationPermission();
    if (permission !== 'granted') {
      return;
    }
    const id = projectId();
    if (!id) {
      return;
    }
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    if (!data) {
      return;
    }
    const { error } = await supabase.rpc('register_push_token', {
      p_token: data,
      p_platform: Platform.OS === 'android' ? 'android' : 'ios',
      p_time_zone: timeZone(),
    });
    if (error) {
      console.warn('Push token not saved', error.message);
      return;
    }
    await AsyncStorage.setItem(TOKEN_KEY, data);
  } catch (error) {
    console.warn('Push token not available', error);
  }
}

/** Before signing out: this phone stops getting that person's pushes. */
export async function unregisterPushToken(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) {
      return;
    }
    await supabase.rpc('unregister_push_token', { p_token: token });
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    console.warn('Push token not removed', error);
  }
}
