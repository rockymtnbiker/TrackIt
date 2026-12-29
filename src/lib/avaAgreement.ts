import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * That he agreed to his Ava chat going to OpenAI (slice 15a2-12). Asked once per account, and
 * remembered on this phone only.
 */
const key = (userId: string) => `trackit.avaOpenAiAgreed.${userId}`;

/** If the phone can't store it, it still holds until the app closes. */
const agreedNow = new Set<string>();

/** False when it can't be read: asking again is the safe side. */
export async function hasAgreedToAva(userId: string): Promise<boolean> {
  if (agreedNow.has(userId)) {
    return true;
  }
  try {
    return (await AsyncStorage.getItem(key(userId))) !== null;
  } catch {
    return false;
  }
}

export async function agreeToAva(userId: string): Promise<void> {
  agreedNow.add(userId);
  await AsyncStorage.setItem(key(userId), new Date().toISOString()).catch(() => undefined);
}
