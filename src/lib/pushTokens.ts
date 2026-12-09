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

// TEMPORARY 17b diagnostic: remove. The last registration's steps, shown on Settings > Notifications.
let diagnostic = 'not run yet';
const diagnosticListeners = new Set<(status: string) => void>();

function setDiagnostic(status: string): void {
  diagnostic = status;
  for (const listener of diagnosticListeners) {
    listener(status);
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

/** TEMPORARY 17b diagnostic: remove. Calls back now and on every change; returns the unsubscribe. */
export function watchPushDiagnostic(listener: (status: string) => void): () => void {
  diagnosticListeners.add(listener);
  listener(diagnostic);
  return () => {
    diagnosticListeners.delete(listener);
  };
}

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
  // TEMPORARY 17b diagnostic: remove (the steps list and every setDiagnostic call below).
  const steps: string[] = [];
  const note = (step: string) => {
    steps.push(step);
    setDiagnostic(steps.join(' · '));
  };
  try {
    note('running');
    const permission = await notificationPermission();
    note(`permission ${permission}`);
    if (permission !== 'granted') {
      return;
    }
    const id = projectId();
    note(id ? 'projectId found' : 'projectId missing');
    if (!id) {
      return;
    }
    let data: string;
    try {
      ({ data } = await Notifications.getExpoPushTokenAsync({ projectId: id }));
    } catch (tokenError) {
      note(`token error: ${errorText(tokenError)}`);
      throw tokenError;
    }
    note(data ? `token ${data.slice(0, 12)}…` : 'token empty');
    if (!data) {
      return;
    }
    const { error } = await supabase.rpc('register_push_token', {
      p_token: data,
      p_platform: Platform.OS === 'android' ? 'android' : 'ios',
      p_time_zone: timeZone(),
    });
    if (error) {
      note(`RPC error: ${error.message}`);
      console.warn('Push token not saved', error.message);
      return;
    }
    note('RPC ok');
    await AsyncStorage.setItem(TOKEN_KEY, data);
  } catch (error) {
    if (!steps.some((step) => step.startsWith('token error'))) {
      note(`error: ${errorText(error)}`);
    }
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
