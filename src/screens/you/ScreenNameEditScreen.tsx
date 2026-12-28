import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { refreshMyIconLetters, screenNameProblem, screenNameUnlockDate } from '../../lib/identity';
import { getMyIdentity, isScreenNameAvailable, saveScreenName } from '../../lib/profileApi';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { formatFullDate } from '../../utils/date';

type Props = NativeStackScreenProps<YouStackParamList, 'ScreenName'>;

type Check = 'same' | 'invalid' | 'blocked' | 'checking' | 'available' | 'taken' | 'error';

const MESSAGES: Partial<Record<Check, string>> = {
  invalid: 'Use 3 to 20 letters, numbers or underscores.',
  blocked: "That name isn't allowed. Try another.",
  taken: 'That name is taken. Try another.',
  error: 'Could not check that name. Try again.',
};

/** How long typing must pause before the name is checked with the server. */
const CHECK_DELAY_MS = 400;

function unlockLabel(date: Date): string {
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return sameYear
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : formatFullDate(date);
}

/**
 * Screen name (65): edit and Save. 65a: a taken name turns the field amber and Save gray.
 * 65b: within 30 days of the last change the field is locked, with the date it opens, and no Save.
 * The server refuses an early change too (migration 20261205120000).
 */
export default function ScreenNameEditScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [current, setCurrent] = useState('');
  const [name, setName] = useState('');
  const [unlock, setUnlock] = useState<Date | null>(null);
  const [check, setCheck] = useState<Check>('same');
  const [saving, setSaving] = useState(false);
  const checkGen = useRef(0);

  const load = () =>
    getMyIdentity().then((identity) => {
      setCurrent(identity.screenName);
      setName(identity.screenName);
      setUnlock(identity.screenName ? screenNameUnlockDate(identity.screenNameChangedAt) : null);
      setCheck('same');
      setLoaded(true);
    });

  useEffect(() => {
    load().catch((error) => {
      setLoaded(true);
      Alert.alert(
        'Could not load your screen name',
        error instanceof Error ? error.message : 'Please try again.',
      );
    });
  }, []);

  // Check the name as he types, once typing pauses.
  useEffect(() => {
    if (!loaded || unlock) {
      return;
    }
    const gen = ++checkGen.current;
    const trimmed = name.trim();
    if (trimmed === current) {
      setCheck('same');
      return;
    }
    const problem = screenNameProblem(trimmed);
    if (problem) {
      setCheck(problem);
      return;
    }
    setCheck('checking');
    const timer = setTimeout(() => {
      isScreenNameAvailable(trimmed)
        .then((free) => {
          if (gen === checkGen.current) {
            setCheck(free ? 'available' : 'taken');
          }
        })
        .catch(() => {
          if (gen === checkGen.current) {
            setCheck('error');
          }
        });
    }, CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [name, current, loaded, unlock]);

  const save = async () => {
    if (check !== 'available' || saving) {
      return;
    }
    setSaving(true);
    try {
      const result = await saveScreenName(name.trim());
      if (result === 'taken') {
        setCheck('taken');
        return;
      }
      if (result === 'locked') {
        await load();
        return;
      }
      if (user?.id) {
        void refreshMyIconLetters(user.id);
      }
      navigation.goBack();
    } catch (error) {
      Alert.alert(
        'Could not save your screen name',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const locked = unlock != null;
  const taken = check === 'taken';
  const canSave = check === 'available' && !saving;
  const message = locked
    ? `You can change your name again on ${unlockLabel(unlock)}.`
    : MESSAGES[check];

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Screen name
        </Text>
        <Text style={styles.helper}>This is how others identify you.</Text>
        <Text style={styles.label}>Screen name</Text>
        {loaded ? (
          <TextInput
            value={name}
            onChangeText={(value) => setName(value.replace(/\s/g, ''))}
            editable={!locked && !saving}
            maxLength={20}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username-new"
            textContentType="nickname"
            returnKeyType="done"
            onSubmitEditing={() => void save()}
            style={[styles.input, taken && styles.inputTaken, locked && styles.inputLocked]}
            accessibilityLabel="Screen name"
          />
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.blue} />
          </View>
        )}
        {message ? (
          <Text
            style={[styles.message, taken && styles.messageTaken]}
            accessibilityLiveRegion="polite"
          >
            {message}
          </Text>
        ) : null}
        {loaded && !locked ? (
          <Pressable
            onPress={() => void save()}
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            style={({ pressed }) => [
              styles.save,
              !canSave && styles.saveOff,
              pressed && styles.pressed,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.card} />
            ) : (
              <Text style={[styles.saveText, !canSave && styles.saveTextOff]}>Save</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space.lg,
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  helper: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.xl,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginBottom: space.xs,
  },
  input: {
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.blue,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  inputTaken: {
    borderColor: colors.amber,
  },
  inputLocked: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.fill,
    color: colors.muted,
  },
  loading: {
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    fontSize: 13,
    color: colors.muted,
    marginTop: space.sm,
  },
  messageTaken: {
    color: colors.amberText,
  },
  save: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  saveOff: {
    backgroundColor: colors.line,
  },
  saveText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  saveTextOff: {
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
