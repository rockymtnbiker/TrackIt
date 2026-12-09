import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Text } from 'react-native';
import { PrimaryButton } from '../../components/InviteParts';
import { useAuth } from '../../context/AuthContext';
import type { AuthStackParamList } from '../../navigation/AuthStackNavigator';
import { AuthField, AuthFrame, authText } from './AuthParts';

type Props = NativeStackScreenProps<AuthStackParamList, 'EmailSignUp'>;

const MIN_PASSWORD = 8;

/** Board EmailSignUp: "Create your account". */
export default function EmailSignUpScreen({ navigation }: Props) {
  const { signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = email.trim().length > 0 && password.length >= MIN_PASSWORD;

  const onSubmit = async () => {
    if (!canSubmit || submitting) {
      return;
    }
    setMessage(null);
    setSubmitting(true);
    const result = await signUp(email.trim(), password);
    setSubmitting(false);
    if (result.error) {
      setMessage(result.error);
    } else if (result.notice === 'confirm-email') {
      setMessage('Check your email and tap the link to confirm your account. Then log in.');
    } else if (result.notice === 'existing') {
      setMessage('That email may already have an account. Try logging in.');
    }
  };

  return (
    <AuthFrame
      onBack={() => navigation.goBack()}
      footer={
        <PrimaryButton
          label="Continue"
          onPress={() => void onSubmit()}
          disabled={!canSubmit}
          busy={submitting}
        />
      }
    >
      <Text style={authText.title} accessibilityRole="header">
        Create your account
      </Text>
      <AuthField
        label="Email"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          setMessage(null);
        }}
        placeholder="you@email.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        autoFocus
      />
      <AuthField
        label="Password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          setMessage(null);
        }}
        placeholder="At least 8 characters"
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={() => void onSubmit()}
      />
      <Text style={authText.note}>You&apos;ll use this email and password to log in.</Text>
      {message ? (
        <Text style={authText.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </AuthFrame>
  );
}
