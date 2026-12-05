import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The "Added as Not started" toast shows once per person, the first time a step is added as Not
 * started. Stored on the phone only.
 */
const key = (userId: string) => `trackit.notStartedTipShown.${userId}`;

/** True the first time only; marks it as shown. */
export async function takeNotStartedTip(userId: string): Promise<boolean> {
  try {
    if ((await AsyncStorage.getItem(key(userId))) != null) {
      return false;
    }
    await AsyncStorage.setItem(key(userId), '1');
    return true;
  } catch {
    return false;
  }
}
