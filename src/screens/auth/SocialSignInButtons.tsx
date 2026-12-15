import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  appleSignInAvailable,
  googleSignInAvailable,
  signInWithApple,
  signInWithGoogle,
  type SocialSignInResult,
} from '../../lib/socialSignIn';
import { colors, fonts, space } from '../../theme';
import { authText } from './AuthParts';

/**
 * Apple (Apple's own button, as App Review expects) and Google (Google's G logo) for Sign up and
 * Log in. Each shows only where it works: Apple on iOS, Google once its native code is in the
 * build (not Expo Go). `separator` shows under the buttons only when at least one is there.
 * A closed Apple or Google sheet shows no error. After sign-in, RootNavigator takes over.
 */
export function SocialSignInButtons({
  mode,
  separator,
}: {
  mode: 'signUp' | 'logIn';
  separator?: ReactNode;
}) {
  const [apple, setApple] = useState(false);
  const [google] = useState(googleSignInAvailable);
  const [busy, setBusy] = useState<'apple' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void appleSignInAvailable().then((available) => {
      if (mounted.current) {
        setApple(available);
      }
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  if (!apple && !google) {
    return null;
  }

  const run = async (which: 'apple' | 'google', signIn: () => Promise<SocialSignInResult>) => {
    if (busy) {
      return;
    }
    setBusy(which);
    setError(null);
    const result = await signIn();
    if (!mounted.current) {
      return;
    }
    setBusy(null);
    if (result.error && !result.cancelled) {
      setError(result.error);
    }
  };

  return (
    <View>
      <View style={styles.buttons}>
        {apple ? (
          <View pointerEvents={busy ? 'none' : 'auto'} style={busy ? styles.dimmed : undefined}>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={
                mode === 'signUp'
                  ? AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                  : AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN
              }
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={28}
              style={styles.apple}
              onPress={() => void run('apple', signInWithApple)}
            />
          </View>
        ) : null}
        {google ? (
          <GoogleButton
            label={mode === 'signUp' ? 'Continue with Google' : 'Sign in with Google'}
            busy={busy === 'google'}
            disabled={busy != null}
            onPress={() => void run('google', signInWithGoogle)}
          />
        ) : null}
      </View>
      {error ? (
        <Text style={authText.message} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {separator}
    </View>
  );
}

/** White, outlined button with Google's G logo (board SignUp). */
function GoogleButton({
  label,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      style={({ pressed }) => [
        styles.google,
        disabled && !busy && styles.dimmed,
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <>
          <GoogleLogo />
          <Text style={styles.googleText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * Google's standard "G" logo. Its four colors are Google's brand colors, which their branding
 * rules require unchanged, so they are the one place outside the theme (and the one red).
 */
const GOOGLE_BRAND = {
  blue: '#4285F4',
  green: '#34A853',
  yellow: '#FBBC05',
  red: '#EA4335',
} as const;

function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48" accessibilityElementsHidden>
      <Path
        fill={GOOGLE_BRAND.red}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill={GOOGLE_BRAND.blue}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill={GOOGLE_BRAND.yellow}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill={GOOGLE_BRAND.green}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  buttons: {
    gap: space.md,
  },
  apple: {
    height: 56,
    width: '100%',
  },
  google: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.outline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  googleText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  dimmed: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.7,
  },
});
