import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { ONBOARDING } from '../../constants/onboarding';
import {
  SCREEN_NAME_PATTERN,
  getScreenName,
  isScreenNameAvailable,
  saveScreenName,
} from '../../lib/profileApi';
import { containsBlockedWord } from '../../lib/wordFilter';
import type { OnboardingStackParamList } from '../../navigation/OnboardingStackNavigator';
import { colors, fonts, radius, space } from '../../theme';
import { OnboardingButton, OnboardingFrame } from './OnboardingFrame';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'ScreenName'>;

const copy = ONBOARDING.screenName;

/** Board 31. The "Have an invite code?" link comes in slice B5. */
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

  const save = async () => {
    if (!canSave) {
      return;
    }
    if (containsBlockedWord(trimmed)) {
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
      navigation.navigate('Birthday');
    } catch {
      setMessage(copy.checkError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <OnboardingFrame
      step={0}
      keyboard
      footer={
        <OnboardingButton label={copy.next} onPress={() => void save()} disabled={!canSave} />
      }
    >
      <View style={styles.body}>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.helper}>{copy.helper}</Text>
        {ready ? (
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={(value) => {
              setName(value.replace(/\s/g, ''));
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
        {saving ? <ActivityIndicator color={colors.blue} /> : null}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: space.md,
  },
  title: {
    fontFamily: fonts.display.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text,
    textAlign: 'center',
  },
  helper: {
    fontFamily: fonts.body.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: space.sm,
  },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    minHeight: 50,
    paddingHorizontal: space.md + 2,
    fontFamily: fonts.body.regular,
    fontSize: 17,
    color: colors.text,
  },
  loading: {
    minHeight: 50,
  },
  rules: {
    fontFamily: fonts.body.regular,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
  },
  message: {
    fontFamily: fonts.body.medium,
    fontSize: 14,
    color: colors.amberText,
    textAlign: 'center',
  },
});
