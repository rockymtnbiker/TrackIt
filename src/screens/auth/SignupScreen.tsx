import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import {
  FormFieldRow,
  FormInlineInput,
} from '../../components/FormFields';
import { useAuth } from '../../context/AuthContext';
import type { AuthStackParamList } from '../../navigation/AuthStackNavigator';
import { colors } from '../../theme';

type Props = NativeStackScreenProps<AuthStackParamList, 'Signup'>;

export default function SignupScreen({ navigation }: Props) {
  const { signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) {
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    const result = await signUp(email.trim(), password);
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
    } else if (result.notice === 'confirm-email') {
      setNotice('Check your email and tap the link to confirm your account. Then log in.');
    } else if (result.notice === 'existing') {
      setNotice('That email may already have an account. Try logging in.');
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardSafe style={styles.flex}>
        <View style={styles.content}>
          <Text style={styles.title}>Sign up</Text>
          <Text style={styles.subtitle}>Create your TrackIt account</Text>

          <View style={styles.card}>
            <View style={styles.fields}>
              <FormFieldRow label="Email">
                <FormInlineInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="emailAddress"
                  autoFocus
                />
              </FormFieldRow>
              <FormFieldRow label="Password">
                <FormInlineInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                />
              </FormFieldRow>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            {notice ? (
              <Text style={styles.noticeText} accessibilityLiveRegion="polite">
                {notice}
              </Text>
            ) : null}

            <Pressable
              onPress={onSubmit}
              disabled={!canSubmit}
              style={({ pressed }) => [
                styles.primaryButton,
                !canSubmit && styles.primaryButtonDisabled,
                pressed && canSubmit && styles.pressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>Create account</Text>
              )}
            </Pressable>
          </View>

          <Pressable
            onPress={() => navigation.navigate('Login')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={styles.switchText}>
              Already have an account?{' '}
              <Text style={styles.switchLink}>Log in</Text>
            </Text>
          </Pressable>
        </View>
      </KeyboardSafe>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#f2f2f7',
  },
  flex: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 16,
    justifyContent: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#111',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 15,
    color: '#666',
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  fields: {
    gap: 12,
  },
  errorText: {
    marginTop: 12,
    fontSize: 14,
    color: '#c62828',
  },
  noticeText: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    color: colors.blueText,
  },
  primaryButton: {
    marginTop: 16,
    backgroundColor: '#007aff',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryButtonDisabled: {
    backgroundColor: '#a8c8f0',
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  switchText: {
    textAlign: 'center',
    fontSize: 15,
    color: '#666',
  },
  switchLink: {
    color: '#007aff',
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
});
