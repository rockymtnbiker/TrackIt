import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PartnerWin } from './kudosApi';
import { supabase } from './supabase';

/**
 * Slice 13a: the People banner's ×. It hides one win (by win key) on this phone until the next
 * local midnight. Once that passes the win shows again if it is still recent and unsent.
 * Nothing is stored on the server. The Partner screen's Send kudos button ignores this.
 */

const PREFIX = 'trackit.kudosHidden.';

type HiddenMap = Record<string, number>;

async function storageKey(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  return userId ? `${PREFIX}${userId}` : null;
}

async function readHidden(key: string): Promise<HiddenMap> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const map: HiddenMap = {};
    for (const [winKey, until] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof until === 'number' && Number.isFinite(until)) {
        map[winKey] = until;
      }
    }
    return map;
  } catch {
    return {};
  }
}

function nextLocalMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime();
}

/** The × on the banner: hidden until the next local midnight. */
export async function hideWinUntilMidnight(winKey: string): Promise<void> {
  const key = await storageKey();
  if (!key) {
    return;
  }
  const map = await readHidden(key);
  map[winKey] = nextLocalMidnight();
  await AsyncStorage.setItem(key, JSON.stringify(map)).catch(() => undefined);
}

/**
 * The wins not hidden right now, in the same order. Also drops stored hide times that have passed
 * or whose win is no longer in the list (sent, or no longer recent).
 */
export async function visibleWins(wins: PartnerWin[]): Promise<PartnerWin[]> {
  const key = await storageKey();
  if (!key) {
    return wins;
  }
  const map = await readHidden(key);
  const now = Date.now();
  const current = new Set(wins.map((win) => win.key));
  const kept: HiddenMap = {};
  for (const [winKey, until] of Object.entries(map)) {
    if (until > now && current.has(winKey)) {
      kept[winKey] = until;
    }
  }
  if (Object.keys(kept).length !== Object.keys(map).length) {
    await AsyncStorage.setItem(key, JSON.stringify(kept)).catch(() => undefined);
  }
  return wins.filter((win) => !(win.key in kept));
}
