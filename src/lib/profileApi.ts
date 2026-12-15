import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

type ProfileRow = {
  display_name: string | null;
  onboarded_at?: string | null;
  age_range?: string | null;
  /** Version 2 (migration 20261203120000). Screen name and birthdate are set during sign-up. */
  screen_name?: string | null;
  screen_name_changed_at?: string | null;
  birthdate?: string | null;
  icon_letters?: string | null;
};

export type AgeRange = 'under_18' | '18_24' | '25_34' | '35_49' | '50_plus' | 'prefer_not';

const AGE_RANGES: readonly AgeRange[] = [
  'under_18',
  '18_24',
  '25_34',
  '35_49',
  '50_plus',
  'prefer_not',
];

const AGE_BY_CHOICE: Record<string, AgeRange> = {
  'under-18': 'under_18',
  '18-24': '18_24',
  '25-34': '25_34',
  '35-49': '35_49',
  '50-plus': '50_plus',
  'prefer-not': 'prefer_not',
  'Under 18': 'under_18',
  '18–24': '18_24',
  '25–34': '25_34',
  '35–49': '35_49',
  '50+': '50_plus',
  'Prefer not to say': 'prefer_not',
};

export function ageRangeFromChoice(choice: string): AgeRange | null {
  return AGE_BY_CHOICE[choice] ?? null;
}

function ageRangeFromStored(value: string | null | undefined): AgeRange | null {
  if (!value) {
    return null;
  }
  return AGE_RANGES.find((item) => item === value) ?? null;
}

export type MyProfile = {
  displayName: string;
  onboardedAt: string | null;
};

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    throw error;
  }
  const userId = data.user?.id;
  if (!userId) {
    throw new Error('You must be signed in.');
  }
  return userId;
}

export async function getMyProfile(): Promise<MyProfile> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, onboarded_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  const row = data as ProfileRow | null;
  return {
    displayName: (row?.display_name ?? '').trim(),
    onboardedAt: row?.onboarded_at ?? null,
  };
}

export async function getDisplayName(): Promise<string> {
  const profile = await getMyProfile();
  return profile.displayName;
}

/** Raw profiles.age_range. Empty when the person has not answered. */
export async function getStoredAgeRange(): Promise<string | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('age_range')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  const value = (data as ProfileRow | null)?.age_range?.trim() ?? '';
  return value ? value : null;
}

/** Known adult age ranges. under_18, prefer_not, "Under 13" and empty are not adult. */
const ADULT_AGE_RANGES: readonly AgeRange[] = ['18_24', '25_34', '35_49', '50_plus'];

/** True only for a stored age_range that is a known adult value (coach card). */
export function isAdultAgeRange(value: string | null | undefined): boolean {
  const range = ageRangeFromStored(value?.trim());
  return range !== null && ADULT_AGE_RANGES.includes(range);
}

export type SettingsAgeChoice = AgeRange | 'under_13';

/** Maps a stored profiles.age_range onto the Settings row. */
export function settingsAgeFromStored(value: string | null): SettingsAgeChoice | null {
  if (isUnder13(value)) {
    return 'under_13';
  }
  return ageRangeFromStored(value);
}

/** Groups are 13+. The stored value "Under 13" is the only block. */
export function isUnder13(age: string | null): boolean {
  if (!age) {
    return false;
  }
  const key = age.trim().toLowerCase();
  return key === 'under 13' || key === 'under_13' || key === 'under-13';
}

export async function getAgeRange(): Promise<AgeRange | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('age_range')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return ageRangeFromStored((data as ProfileRow | null)?.age_range);
}

export async function getGuidelinesAgreedAt(): Promise<string | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('guidelines_agreed_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  const value = (data as { guidelines_agreed_at?: string | null } | null)?.guidelines_agreed_at;
  return value ?? null;
}

export async function agreeToCommunityGuidelines(): Promise<void> {
  const { error } = await supabase.rpc('agree_to_community_guidelines');
  if (error) {
    throw error;
  }
}

export async function saveAgeRange(ageRange: AgeRange): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase.from('profiles').update({ age_range: ageRange }).eq('id', userId);

  if (error) {
    throw error;
  }
}

const TEMPERATURES = ['level-up', 'handling', 'stretched', 'stuck'] as const;

export type TemperatureId = (typeof TEMPERATURES)[number];

function temperatureKey(userId: string): string {
  return `maya-temperature:${userId}`;
}

function temperatureFromStored(value: string | null): TemperatureId | null {
  return TEMPERATURES.find((item) => item === value) ?? null;
}

/** Once per user on this device. profiles has no column for this answer. */
export async function getTemperature(): Promise<TemperatureId | null> {
  try {
    const userId = await requireUserId();
    const raw = await AsyncStorage.getItem(temperatureKey(userId));
    return temperatureFromStored(raw);
  } catch {
    return null;
  }
}

export async function saveTemperature(temperature: TemperatureId): Promise<void> {
  const userId = await requireUserId();
  await AsyncStorage.setItem(temperatureKey(userId), temperature);
}

export async function saveDisplayName(displayName: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: displayName.trim() })
    .eq('id', userId);

  if (error) {
    throw error;
  }
}

export const SCREEN_NAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

/** The person's own screen name, or '' when none is set yet. */
export async function getScreenName(): Promise<string> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('screen_name')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return ((data as ProfileRow | null)?.screen_name ?? '').trim();
}

/** Asks the server whether a screen name is free (case ignored). Your own name counts as free. */
export async function isScreenNameAvailable(name: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_screen_name_available', { p_name: name });
  if (error) {
    throw error;
  }
  return data === true;
}

export type SaveScreenNameResult = 'saved' | 'taken' | 'locked';

/**
 * Saves the screen name, and uses it as the display name partners and groups see.
 * The server stamps screen_name_changed_at. Returns 'taken' if someone claimed it first, and
 * 'locked' if the server refused a second change within 30 days (migration 20261205120000).
 */
export async function saveScreenName(name: string): Promise<SaveScreenNameResult> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from('profiles')
    .update({ screen_name: name, display_name: name })
    .eq('id', userId);
  if (error) {
    if (error.code === '23505') {
      return 'taken';
    }
    if (error.message?.includes('screen_name_locked')) {
      return 'locked';
    }
    throw error;
  }
  return 'saved';
}

/** Who the person is on You: screen name, when it last changed, and icon letters. */
export type MyIdentity = {
  screenName: string;
  displayName: string;
  /** Set by the server when an existing screen name changes; null before the first change. */
  screenNameChangedAt: string | null;
  iconLetters: string | null;
};

export async function getMyIdentity(): Promise<MyIdentity> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, screen_name, screen_name_changed_at, icon_letters')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  const row = data as ProfileRow | null;
  return {
    screenName: (row?.screen_name ?? '').trim(),
    displayName: (row?.display_name ?? '').trim(),
    screenNameChangedAt: row?.screen_name_changed_at ?? null,
    iconLetters: row?.icon_letters?.trim() || null,
  };
}

/** Saves the icon letters (already cleaned: 1 or 2 uppercase letters). */
export async function saveIconLetters(letters: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from('profiles')
    .update({ icon_letters: letters })
    .eq('id', userId);
  if (error) {
    throw error;
  }
}

/**
 * Saves the birthdate (YYYY-MM-DD) and the age range that follows from it, for 13 and older only.
 * The server locks both once the birthdate is set.
 */
export async function saveBirthdate(birthdate: string, ageRange: AgeRange): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from('profiles')
    .update({ birthdate, age_range: ageRange })
    .eq('id', userId);
  if (error) {
    throw error;
  }
}

/** True once a birthdate is saved. Age range is then fixed and not editable on Profile. */
export async function hasBirthdate(): Promise<boolean> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('birthdate')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return Boolean((data as ProfileRow | null)?.birthdate);
}

/** Sets onboarded_at when it is still null. Returns false if this account was already onboarded. */
export async function markOnboarded(): Promise<boolean> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('profiles')
    .update({ onboarded_at: new Date().toISOString() })
    .eq('id', userId)
    .is('onboarded_at', null)
    .select('id');

  if (error) {
    throw error;
  }

  return Array.isArray(data) && data.length > 0;
}
