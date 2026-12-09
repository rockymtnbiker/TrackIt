import { supabase } from './supabase';

/** Settings > Notifications > Group messages (slice 17b). No row means Right away. */
export type GroupNotifyMode = 'instant' | 'summary';

/** Never throws: before the migration is run, every group reads as Right away. */
export async function getGroupNotifyModes(): Promise<Map<string, GroupNotifyMode>> {
  const modes = new Map<string, GroupNotifyMode>();
  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) {
      return modes;
    }
    const { data, error } = await supabase
      .from('group_notify_prefs')
      .select('group_id, mode')
      .eq('user_id', userId);
    if (error || !Array.isArray(data)) {
      return modes;
    }
    for (const row of data as { group_id: string; mode: string }[]) {
      modes.set(row.group_id, row.mode === 'summary' ? 'summary' : 'instant');
    }
  } catch {
    // Everything stays Right away.
  }
  return modes;
}

/** Never throws; returns whether it was saved. */
export async function saveGroupNotifyMode(groupId: string, mode: GroupNotifyMode): Promise<boolean> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) {
      return false;
    }
    const { error } = await supabase.from('group_notify_prefs').upsert(
      { user_id: userId, group_id: groupId, mode, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,group_id' },
    );
    if (error) {
      console.warn('Group notification setting not saved', error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Group notification setting not saved', error);
    return false;
  }
}
