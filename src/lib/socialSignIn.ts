import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform, TurboModuleRegistry } from 'react-native';
import { supabase } from './supabase';

/**
 * Sign in with Apple and Google (slice 4b part b). Both hand an ID token to Supabase, which makes
 * the account on first use and links it to an existing account with the same confirmed email.
 * cancelled: the person closed the Apple or Google sheet, so the screen shows nothing.
 */
export type SocialSignInResult = { error: string | null; cancelled: boolean };

const OK: SocialSignInResult = { error: null, cancelled: false };
const CANCELLED: SocialSignInResult = { error: null, cancelled: true };

function codeOf(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') {
    return false;
  }
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Apple: email only (no name; the screen name comes from setup). */
export async function signInWithApple(): Promise<SocialSignInResult> {
  try {
    // Apple gets the hashed nonce, Supabase the raw one, so a token can't be replayed.
    const rawNonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      rawNonce,
    );
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) {
      return { error: 'Could not sign in with Apple. Try again.', cancelled: false };
    }
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    });
    return error ? { error: 'Could not sign in with Apple. Try again.', cancelled: false } : OK;
  } catch (error) {
    if (codeOf(error) === 'ERR_REQUEST_CANCELED') {
      return CANCELLED;
    }
    return { error: 'Could not sign in with Apple. Try again.', cancelled: false };
  }
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

let google: GoogleModule | null | undefined;
let googleConfigured = false;

/**
 * The Google library throws as soon as it loads where its native code is missing (Expo Go, or a
 * build made before it was added), so it is only loaded after checking the native module exists.
 */
function loadGoogle(): GoogleModule | null {
  if (google !== undefined) {
    return google;
  }
  google = null;
  if (
    Platform.OS === 'ios' &&
    GOOGLE_IOS_CLIENT_ID &&
    GOOGLE_WEB_CLIENT_ID &&
    TurboModuleRegistry.get('RNGoogleSignin') != null
  ) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      google = require('@react-native-google-signin/google-signin') as GoogleModule;
    } catch {
      google = null;
    }
  }
  return google;
}

export function googleSignInAvailable(): boolean {
  return loadGoogle() != null;
}

export async function signInWithGoogle(): Promise<SocialSignInResult> {
  const lib = loadGoogle();
  if (!lib) {
    return { error: 'Google sign-in is not available here.', cancelled: false };
  }
  const { GoogleSignin, statusCodes } = lib;
  try {
    if (!googleConfigured) {
      GoogleSignin.configure({
        iosClientId: GOOGLE_IOS_CLIENT_ID,
        webClientId: GOOGLE_WEB_CLIENT_ID,
      });
      googleConfigured = true;
    }
    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') {
      return CANCELLED;
    }
    const token = response.data.idToken;
    if (!token) {
      return { error: 'Could not sign in with Google. Try again.', cancelled: false };
    }
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
    return error ? { error: 'Could not sign in with Google. Try again.', cancelled: false } : OK;
  } catch (error) {
    const code = codeOf(error);
    if (code === statusCodes.SIGN_IN_CANCELLED || code === statusCodes.IN_PROGRESS) {
      return CANCELLED;
    }
    return { error: 'Could not sign in with Google. Try again.', cancelled: false };
  }
}

/** On log out, so the next Google sign-in offers the account picker again. */
export async function signOutOfGoogle(): Promise<void> {
  const lib = loadGoogle();
  if (!lib) {
    return;
  }
  try {
    await lib.GoogleSignin.signOut();
  } catch {
    // Not signed in to Google in this app.
  }
}
