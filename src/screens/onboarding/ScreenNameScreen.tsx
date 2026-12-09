import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { PrimaryButton, TextLinkButton } from '../../components/InviteParts';
import { ONBOARDING } from '../../constants/onboarding';
import {
  SCREEN_NAME_PATTERN,
  getScreenName,
  isScreenNameAvailable,
  saveScreenName,
} from '../../lib/profileApi';
import { screenNameProblem } from '../../lib/identity';
import type { OnboardingStackParamList } from '../../navigation/OnboardingStackNavigator';
import { setPendingInvite } from '../../navigation/onboardingHandoff';
import { colors, fonts, space } from '../../theme';
import { AuthFrame, Wordmark } from '../auth/AuthParts';
import { cleanScreenNameInput } from '../../lib/screenNameInput';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'ScreenName'>;

const copy = ONBOARDING.screenName;

/** Board Welcome: "Pick a screen name", with "Have an invite code?" above Continue. */
export default function ScreenNameScreen({ navigation }: Props) {
  const [name, setName] = useState('');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getScreenName()
      .then((value) => {
        if (!cancelled) {
          setName(value);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trimmed = name.trim();
  const valid = SCREEN_NAME_PATTERN.test(trimmed);
  const canSave = ready && !saving && valid;

  const save = async (next: 'Birthday' | 'InviteCode' = 'Birthday') => {
    if (!canSave) {
      return;
    }
    if (screenNameProblem(trimmed) === 'blocked') {
      setMessage(copy.blocked);
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      if (!(await isScreenNameAvailable(trimmed))) {
        setMessage(copy.taken);
        return;
      }
      if ((await saveScreenName(trimmed)) === 'taken') {
        setMessage(copy.taken);
        return;
      }
      if (next === 'Birthday') {
        // "Continue" skips the code step, so nothing from an earlier visit is kept.
        setPendingInvite(null);
      }
      navigation.navigate(next);
    } catch {
      setMessage(copy.checkError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthFrame
      footer={
        <View>
          <TextLinkButton
            label="Have an invite code?"
            onPress={() => void save('InviteCode')}
            disabled={!canSave}
          />
          <View style={styles.footerGap} />
          <PrimaryButton
            label={copy.next}
            onPress={() => void save()}
            disabled={!canSave}
            busy={saving}
          />
        </View>
      }
    >
      <Wordmark tone="ink" />
      <Text style={styles.title} accessibilityRole="header">
        {copy.title}
      </Text>
      <Text style={styles.helper}>{copy.helper}</Text>
      <Text style={styles.label}>{copy.placeholder}</Text>
      {ready ? (
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={(value) => {
            setName(cleanScreenNameInput(value));
            if (message) {
              setMessage(null);
            }
          }}
          placeholder={copy.placeholder}
          placeholderTextColor={colors.muted}
          maxLength={20}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username-new"
          textContentType="nickname"
          autoFocus
          editable={!saving}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          accessibilityLabel={copy.placeholder}
        />
      ) : (
        <ActivityIndicator color={colors.blue} style={styles.loading} />
      )}
      {message ? (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : (
        <Text style={styles.rules}>{copy.rules}</Text>
      )}
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  title: {
    fontWeight: fonts.bold,
    fontSize: 28,
    lineHeight: 32,
    color: colors.text,
    marginTop: 60,
  },
  helper: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 6,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 28,
    marginBottom: 6,
  },
  input: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  loading: {
    height: 56,
  },
  rules: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.md,
  },
  message: {
    fontWeight: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.amberText,
    marginTop: space.md,
  },
  footerGap: {
    height: 4,
  },
});
