import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { changeEmail, looksLikeEmail } from '../../lib/accountAuth';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, space } from '../../theme';
import { EditorShell, editorStyles as styles, SaveButton } from './accountEditor';

type Props = NativeStackScreenProps<YouStackParamList, 'ChangeEmail'>;

/**
 * Change email (from Login, 67). Not drawn: follows the Screen name editor (65). Save asks
 * Supabase; if the new address must be confirmed, Login keeps the old email with a waiting note.
 */
export default function ChangeEmailScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const current = user?.email ?? '';
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const trimmed = email.trim();
  const same = trimmed.toLowerCase() === current.toLowerCase();
  const canSave = looksLikeEmail(trimmed) && !same && !saving && !sentTo;

  const hint =
    trimmed && !looksLikeEmail(trimmed)
      ? "That doesn't look like a valid email address."
      : trimmed && same
        ? 'That is already your email.'
        : null;

  const save = async () => {
    if (!canSave) {
      return;
    }
    setSaving(true);
    setMessage(null);
    const result = await changeEmail(trimmed);
    setSaving(false);
    if (result.kind === 'error') {
      setMessage(result.message);
      return;
    }
    if (result.kind === 'changed') {
      navigation.goBack();
      return;
    }
    setSentTo(result.newEmail);
  };

  return (
    <EditorShell onBack={() => navigation.goBack()}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Change email
        </Text>
        <Text style={styles.helper}>You use this email to log in.</Text>

        <Text style={styles.label}>Current email</Text>
        <Text style={styles.current} numberOfLines={1} ellipsizeMode="middle">
          {current}
        </Text>

        {sentTo ? (
          <>
            <Text style={styles.done} accessibilityLiveRegion="polite">
              Check your inbox to confirm {sentTo}. Until then, you keep logging in with {current}.
            </Text>
            <SaveButton label="Done" enabled onPress={() => navigation.goBack()} />
          </>
        ) : (
          <>
            <Text style={styles.label}>New email</Text>
            <TextInput
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                setMessage(null);
              }}
              editable={!saving}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="done"
              onSubmitEditing={() => void save()}
              style={[styles.input, message ? styles.inputProblem : null]}
              accessibilityLabel="New email"
            />
            {message || hint ? (
              <Text
                style={[styles.message, message ? styles.messageProblem : null]}
                accessibilityLiveRegion="polite"
              >
                {message ?? hint}
              </Text>
            ) : null}
            <SaveButton
              label="Save"
              enabled={canSave}
              onPress={() => void save()}
              busy={saving ? <ActivityIndicator color={colors.card} /> : null}
            />
          </>
        )}
      </ScrollView>
    </EditorShell>
  );
}
