import { supabase } from './supabase';

/** Settings > Notifications toggles (journey 11). No row, or no table yet, means everything is on. */
export type NotificationPrefs = {
  reflectionOn: boolean;
  peopleMessagesOn: boolean;
  peopleActivityOn: boolean;
  nudgesOn: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  reflectionOn: true,
  peopleMessagesOn: true,
  peopleActivityOn: true,
  nudgesOn: true,
};

type PrefsRow = {
  reflection_on: boolean | null;
  people_messages_on: boolean | null;
  people_activity_on: boolean | null;
  nudges_on: boolean | null;
};

/** Never throws: any failure (signed out, table not created yet) reads as everything on. */
export async function getNotificationPrefs(): Promise<NotificationPrefs> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) {
      return { ...DEFAULT_NOTIFICATION_PREFS };
    }
    const { data, error } = await supabase
      .from('notification_prefs')
      .select('reflection_on, people_messages_on, people_activity_on, nudges_on')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) {
      return { ...DEFAULT_NOTIFICATION_PREFS };
    }
    const row = data as PrefsRow;
    return {
      reflectionOn: row.reflection_on !== false,
      peopleMessagesOn: row.people_messages_on !== false,
      peopleActivityOn: row.people_activity_on !== false,
      nudgesOn: row.nudges_on !== false,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

/** Never throws: if the table is not there yet the change only lasts until the app reloads. */
export async function saveNotificationPrefs(prefs: NotificationPrefs): Promise<boolean> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) {
      return false;
    }
    const { error } = await supabase.from('notification_prefs').upsert(
      {
        user_id: userId,
        reflection_on: prefs.reflectionOn,
        people_messages_on: prefs.peopleMessagesOn,
        people_activity_on: prefs.peopleActivityOn,
        nudges_on: prefs.nudgesOn,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    if (error) {
      console.warn('Notification settings not saved', error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Notification settings not saved', error);
    return false;
  }
}
