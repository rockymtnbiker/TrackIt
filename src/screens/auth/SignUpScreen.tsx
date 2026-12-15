import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '../../components/InviteParts';
import type { AuthStackParamList } from '../../navigation/AuthStackNavigator';
import { colors, fonts, space } from '../../theme';
import { AuthFrame, Wordmark } from './AuthParts';
import { SocialSignInButtons } from './SocialSignInButtons';

type Props = NativeStackScreenProps<AuthStackParamList, 'SignUp'>;

/** Board SignUp: the first screen for someone signed out. */
export default function SignUpScreen({ navigation }: Props) {
  return (
    <AuthFrame
      footer={
        <View>
          <Text style={styles.loginLead}>Already have an account?</Text>
          <Pressable
            onPress={() => navigation.navigate('Login')}
            accessibilityRole="button"
            accessibilityLabel="Log in"
            style={({ pressed }) => [styles.login, pressed && styles.pressed]}
          >
            <Text style={styles.loginText}>Log in</Text>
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
        <SocialSignInButtons
          mode="signUp"
          separator={
            <View style={styles.divider}>
              <View style={styles.rule} />
              <Text style={styles.or}>or</Text>
              <View style={styles.rule} />
            </View>
          }
        />
        <PrimaryButton label="Continue with email" onPress={() => navigation.navigate('EmailSignUp')} />
      </View>
    </AuthFrame>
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
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.md,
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
  loginLead: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: space.sm,
  },
  /** Outlined, the same 56 pill as the Google button. */
  login: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  terms: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.md,
  },
  pressed: {
    opacity: 0.7,
  },
});
