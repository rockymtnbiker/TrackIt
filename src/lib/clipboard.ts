import { requireOptionalNativeModule } from 'expo';

type NativeClipboard = {
  getStringAsync(options: object): Promise<string>;
  setStringAsync(text: string, options: object): Promise<boolean>;
};

/**
 * The phone's clipboard, straight from expo-clipboard's native module. Never load the package on
 * demand (await import('expo-clipboard')): in a build made before it was added, that load fails,
 * and React Native reports the failure as fatal before any catch runs, which closes the app (the
 * Paste crash in TestFlight build 3). Here a missing module is an ordinary error.
 */
function nativeClipboard(): NativeClipboard {
  const clipboard = requireOptionalNativeModule<NativeClipboard>('ExpoClipboard');
  if (!clipboard) {
    throw new Error('Copy and paste need an updated app.');
  }
  return clipboard;
}

/** The copied text; '' when nothing (or no text) is copied. Throws when this build has no clipboard. */
export async function readClipboard(): Promise<string> {
  return (await nativeClipboard().getStringAsync({})) ?? '';
}

/** Throws when this build has no clipboard. */
export async function copyToClipboard(text: string): Promise<void> {
  await nativeClipboard().setStringAsync(text, {});
}
