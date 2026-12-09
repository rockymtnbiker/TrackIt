import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '../../components/InviteParts';
import type { AuthStackParamList } from '../../navigation/AuthStackNavigator';
import { colors, fonts, space, tap } from '../../theme';
import { AuthFrame, Wordmark } from './AuthParts';

type Props = NativeStackScreenProps<AuthStackParamList, 'SignUp'>;

/**
 * Apple and Google sign-in need native modules that arrive with the next native build (part b).
 * Until then only "Continue with email" shows; switching these on brings back the board's
 * Apple and Google buttons and the "or" divider with no redesign.
 */
const SOCIAL_SIGN_IN = { apple: false, google: false } as const;

/** Board SignUp: the first screen for someone signed out. */
export default function SignUpScreen({ navigation }: Props) {
  const social = SOCIAL_SIGN_IN.apple || SOCIAL_SIGN_IN.google;
  return (
    <AuthFrame
      footer={
        <View>
          <Pressable
            onPress={() => navigation.navigate('Login')}
            accessibilityRole="button"
            accessibilityLabel="Already have an account? Log in"
            style={({ pressed }) => [styles.login, pressed && styles.pressed]}
          >
            <Text style={styles.loginText}>
              Already have an account? <Text style={styles.loginLink}>Log in</Text>
            </Text>
          </Pressable>
          <Text style={styles.terms}>By continuing you agree to the Terms and Privacy Policy.</Text>
        </View>
      }
    >
      <Wordmark />
      <Text style={styles.title} accessibilityRole="header">
        Let&apos;s get you started
      </Text>
      <Text style={styles.lead}>Create an account so your goals are always safe.</Text>

      <View style={styles.buttons}>
        {SOCIAL_SIGN_IN.apple ? (
          <SocialButton label="Continue with Apple" kind="apple" onPress={() => {}} />
        ) : null}
        {SOCIAL_SIGN_IN.google ? (
          <SocialButton label="Continue with Google" kind="google" onPress={() => {}} />
        ) : null}
        {social ? (
          <View style={styles.divider}>
            <View style={styles.rule} />
            <Text style={styles.or}>or</Text>
            <View style={styles.rule} />
          </View>
        ) : null}
        <PrimaryButton label="Continue with email" onPress={() => navigation.navigate('EmailSignUp')} />
      </View>
    </AuthFrame>
  );
}

/** Board SignUp's Apple (ink) and Google (white, outlined) buttons, for part b. */
function SocialButton({
  label,
  kind,
  onPress,
}: {
  label: string;
  kind: 'apple' | 'google';
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.social,
        kind === 'apple' ? styles.apple : styles.google,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.socialText, { color: kind === 'apple' ? colors.card : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: fonts.bold,
    color: colors.text,
    marginTop: 56,
  },
  lead: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginTop: space.sm,
  },
  buttons: {
    marginTop: 36,
    gap: space.md,
  },
  social: {
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  apple: {
    backgroundColor: colors.text,
  },
  google: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.outline,
  },
  socialText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.xs,
  },
  rule: {
    flex: 1,
    height: 1,
    backgroundColor: colors.outline,
  },
  or: {
    fontSize: 13,
    color: colors.muted,
  },
  login: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginText: {
    fontSize: 15,
    color: colors.muted,
  },
  loginLink: {
    fontWeight: fonts.semibold,
    color: colors.blue,
  },
  terms: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.xs,
  },
  pressed: {
    opacity: 0.7,
  },
});
