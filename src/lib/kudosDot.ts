import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

/**
 * Slice 13b: the People tab dot's kudos reasons. Opening People saves the ids of the unseen
 * received kudos ('k:<id>') and the recent unsent partner wins ('w:<win key>') that were there.
 * The dot then shows only for ids not in that list, so it clears when People opens while the
 * banner stays until the kudos are seen. Kept on this phone only.
 */

const PREFIX = 'trackit.peopleDotSeen.';

async function storageKey(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  return userId ? `${PREFIX}${userId}` : null;
}

export function kudosDotId(kudosId: string): string {
  return `k:${kudosId}`;
}

export function winDotId(winKey: string): string {
  return `w:${winKey}`;
}

export async function readDotSeen(): Promise<Set<string>> {
  const key = await storageKey();
  if (!key) {
    return new Set();
  }
  try {
    const raw = await AsyncStorage.getItem(key);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

/** People opened: these ids no longer light the dot. Replaces the list, so old ids drop off. */
export async function saveDotSeen(ids: string[]): Promise<void> {
  const key = await storageKey();
  if (!key) {
    return;
  }
  await AsyncStorage.setItem(key, JSON.stringify(ids)).catch(() => undefined);
}
