import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '../../components/InviteParts';
import { useAuth } from '../../context/AuthContext';
import type { AuthStackParamList } from '../../navigation/AuthStackNavigator';
import { colors, fonts, space, tap } from '../../theme';
import { AuthField, AuthFrame, authText } from './AuthParts';
import { SocialSignInButtons } from './SocialSignInButtons';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

/**
 * Log in: styled to match board EmailSignUp (no board of its own). Apple and Google sit above the
 * email fields, with a line pointing email sign-ups to the fields (Hide My Email makes a new account).
 */
export default function LoginScreen({ navigation }: Props) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = email.trim().length > 0 && password.length > 0;

  const onSubmit = async () => {
    if (!canSubmit || submitting) {
      return;
    }
    setError(null);
    setSubmitting(true);
    const result = await signIn(email.trim(), password);
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
    }
  };

  return (
    <AuthFrame
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      footer={
        <View>
          <Pressable
            onPress={() => navigation.navigate('SignUp')}
            accessibilityRole="button"
            accessibilityLabel="Don't have an account? Sign up"
            style={({ pressed }) => [styles.switch, pressed && styles.pressed]}
          >
            <Text style={styles.switchText}>
              Don&apos;t have an account? <Text style={styles.switchLink}>Sign up</Text>
            </Text>
          </Pressable>
          <PrimaryButton
            label="Log in"
            onPress={() => void onSubmit()}
            disabled={!canSubmit}
            busy={submitting}
          />
        </View>
      }
    >
      <Text style={authText.title} accessibilityRole="header">
        Log in
      </Text>
      <Text style={authText.lead}>Welcome back to TrackIt</Text>
      <View style={styles.social}>
        <SocialSignInButtons
          mode="logIn"
          separator={<Text style={styles.emailLine}>Signed up with email? Log in with email</Text>}
        />
      </View>
      <AuthField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@email.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
      />
      <AuthField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Password"
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={() => void onSubmit()}
      />
      {error ? (
        <Text style={authText.message} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  social: {
    marginTop: space.xl,
  },
  emailLine: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.lg,
  },
  switch: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  switchText: {
    fontSize: 15,
    color: colors.muted,
  },
  switchLink: {
    fontWeight: fonts.semibold,
    color: colors.blue,
  },
  pressed: {
    opacity: 0.7,
  },
});
