import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { changePassword, MIN_PASSWORD } from '../../lib/accountAuth';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, space } from '../../theme';
import { EditorShell, editorStyles as styles, SaveButton } from './accountEditor';

type Props = NativeStackScreenProps<YouStackParamList, 'ChangePassword'>;

/**
 * Change password (from Login, 67). Not drawn: follows the Screen name editor (65). At least 8
 * characters, as at sign-up, typed twice.
 */
export default function ChangePasswordScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const longEnough = password.length >= MIN_PASSWORD;
  const matches = password === confirm;
  const canSave = longEnough && matches && !saving;

  const hint =
    password && !longEnough
      ? `Use at least ${MIN_PASSWORD} characters.`
      : confirm && !matches
        ? "The passwords don't match."
        : null;

  const save = async () => {
    if (!canSave) {
      return;
    }
    setSaving(true);
    setMessage(null);
    const result = await changePassword(password);
    setSaving(false);
    if (result.kind === 'error') {
      setMessage(result.message);
      return;
    }
    Alert.alert('Password changed', 'Use your new password next time you log in.', [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  };

  const field = (
    value: string,
    onChange: (next: string) => void,
    label: string,
    last: boolean,
  ) => (
    <TextInput
      value={value}
      onChangeText={(next) => {
        onChange(next);
        setMessage(null);
      }}
      editable={!saving}
      secureTextEntry
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="new-password"
      textContentType="newPassword"
      returnKeyType={last ? 'done' : 'next'}
      onSubmitEditing={last ? () => void save() : undefined}
      style={[styles.input, message ? styles.inputProblem : null]}
      accessibilityLabel={label}
    />
  );

  return (
    <EditorShell onBack={() => navigation.goBack()}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Change password
        </Text>
        <Text style={styles.helper}>At least {MIN_PASSWORD} characters.</Text>

        <Text style={styles.label}>New password</Text>
        {field(password, setPassword, 'New password', false)}
        <Text style={[styles.label, styles.labelGap]}>Type it again</Text>
        {field(confirm, setConfirm, 'Type the new password again', true)}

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
      </ScrollView>
    </EditorShell>
  );
}
