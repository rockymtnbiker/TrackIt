import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { callTitle } from '../../constants/coach';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import {
  buildGoalSnapshot,
  COACH_NOTE_MAX,
  coachBookingErrorMessage,
  createPendingCoachBooking,
  getMyActiveCoachBooking,
  subtreeIds,
} from '../../lib/coachBookingApi';
import { isFinished } from '../../lib/goalStatus';
import { getAllGoals, getEntries } from '../../lib/goalTreeApi';
import { todayLocal } from '../../lib/localDate';
import { useKeyboardOpen } from '../../lib/useKeyboardOpen';
import { useReturnAfterBooking } from '../../lib/useReturnAfterBooking';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap, text } from '../../theme';
import type { Goal } from '../../types/goal';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachBooking'>;

/** "Not sure yet" in the one-choice list. */
const NOT_SURE = 'not_sure';
/** The counter shows from here on. */
const COUNTER_FROM = 400;

/** His active personal goals: top-level, not Achieved or Closed, not a group's copy. */
function personalActiveGoals(all: Goal[]): Goal[] {
  return all
    .filter((goal) => goal.parentId == null && !isFinished(goal) && goal.groupLink !== 'copy')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

/**
 * Screen 23b: which goal the Achievement Coach should see (or Not sure yet) and an optional note.
 * Continue saves the pending booking, then opens the day and time step. What he typed and picked
 * stays on errors and when he comes back.
 */
export default function CoachGoalPickScreen({ navigation, route }: Props) {
  useReturnAfterBooking(navigation, route.params?.returnTo);
  const kind = route.params?.kind ?? 'first';
  const preselectGoalIds = route.params?.preselectGoalIds;
  // A stable key, so opening 23b again with other goals preselects again.
  const preselectKey = (preselectGoalIds ?? []).join(',');
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { settings } = useSettings();
  const tabBarHeight = useFloatingTabBarHeight();
  const keyboardOpen = useKeyboardOpen();
  // Continue is the last item in the scroll; the padding clears the floating bar, which hides
  // while the keyboard is open.
  const bottomPadding =
    (keyboardOpen ? 0 : tabBarHeight > 0 ? tabBarHeight : insets.bottom) + space.xl;

  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [allNodes, setAllNodes] = useState<Goal[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A booked call that hasn't ended: the database refuses a second one, so Continue stays off.
  const [alreadyBooked, setAlreadyBooked] = useState(false);
  // Book your next call: the last call's goal starts chosen once, if it is still active.
  // The preselectKey already applied (null: none yet).
  const preselected = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) {
      return;
    }
    setLoadFailed(false);
    try {
      const [all, booked] = await Promise.all([getAllGoals(user.id), getMyActiveCoachBooking()]);
      setAlreadyBooked(booked !== null);
      setAllNodes(all);
      setGoals(personalActiveGoals(all));
    } catch {
      setLoadFailed(true);
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!goals || preselected.current === preselectKey) {
      return;
    }
    const first = preselected.current === null;
    preselected.current = preselectKey;
    const pick = preselectKey
      .split(',')
      .find((id) => id && goals.some((goal) => goal.id === id));
    if (pick) {
      // The first time, keep a choice he already made; later opens move to the new goal.
      setChoice((current) => (first ? (current ?? pick) : pick));
    }
  }, [goals, preselectKey]);

  // A goal that disappeared on reload can't stay chosen.
  useEffect(() => {
    if (goals && choice && choice !== NOT_SURE && !goals.some((goal) => goal.id === choice)) {
      setChoice(null);
    }
  }, [goals, choice]);

  const canContinue = choice !== null && !saving && !alreadyBooked;

  const onContinue = async () => {
    if (!canContinue || !user?.id) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let goalId: string | null = null;
      let snapshot = null;
      if (choice !== NOT_SURE) {
        const goal = allNodes.find((item) => item.id === choice);
        if (!goal) {
          throw new Error('goal_not_found');
        }
        const entries = await getEntries(subtreeIds(goal.id, allNodes), undefined, undefined, user.id);
        snapshot = buildGoalSnapshot(goal, allNodes, entries, todayLocal(), settings.weekStart);
        goalId = goal.id;
      }
      const bookingId = await createPendingCoachBooking(goalId, snapshot, note, kind);
      navigation.navigate('CoachPickTime', { bookingId, kind });
    } catch (caught) {
      setError(coachBookingErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const options: { key: string; label: string }[] = [
    ...(goals ?? []).map((goal) => ({ key: goal.id, label: goal.title })),
    { key: NOT_SURE, label: 'Not sure yet' },
  ];

  return (
    // iOS: the scroll view adds the keyboard's height itself, so the note box and Continue can be
    // scrolled fully above it. Android keeps the app's KeyboardSafe lift.
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0} enabled={Platform.OS !== 'ios'}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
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
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          {callTitle(kind)}
        </Text>
        <Text style={styles.question}>Which goal do you want help with?</Text>

        {goals === null && !loadFailed ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : null}
        {loadFailed ? (
          <View style={styles.loadFailed}>
            <Text style={styles.errorText}>Your goals didn't load.</Text>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {goals !== null ? (
          <View style={styles.list} accessibilityRole="radiogroup">
            {options.map((option, index) => {
              const selected = option.key === choice;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setChoice(option.key)}
                  disabled={saving}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: saving }}
                  style={({ pressed }) => [
                    styles.row,
                    index > 0 && styles.rowDivider,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.rowText} numberOfLines={2}>
                    {option.label}
                  </Text>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={selected ? colors.blue : colors.outline}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <Text style={styles.label}>Anything else to add?</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          multiline
          textAlignVertical="top"
          maxLength={COACH_NOTE_MAX}
          editable={!saving}
          style={styles.input}
          accessibilityLabel="Anything else to add?"
        />
        {note.length >= COUNTER_FROM ? (
          <Text style={styles.counter}>
            {note.length}/{COACH_NOTE_MAX}
          </Text>
        ) : null}
        <Text style={styles.note}>
          Your coach will see this goal (its why, progress and steps) and your note when you book.
          Nothing else in TrackIt.
        </Text>
        {alreadyBooked || error ? (
          <Text style={styles.errorText} accessibilityLiveRegion="polite">
            {alreadyBooked ? 'You already have a call booked.' : error}
          </Text>
        ) : null}
        <Pressable
          onPress={() => void onContinue()}
          disabled={!canContinue}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canContinue }}
          style={({ pressed }) => [
            styles.continue,
            !canContinue && styles.continueOff,
            pressed && styles.pressed,
          ]}
        >
          {saving ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.continueText}>Continue</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardSafe>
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
    ...text.screenTitle,
    color: colors.text,
  },
  question: {
    ...text.rowTitle,
    color: colors.text,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  loading: {
    marginVertical: space.xl,
  },
  loadFailed: {
    gap: space.sm,
    alignItems: 'flex-start',
  },
  retry: {
    minHeight: tap,
    justifyContent: 'center',
  },
  retryText: {
    ...text.pill,
    color: colors.blueText,
  },
  list: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  row: {
    minHeight: tap + space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  rowText: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  label: {
    ...text.rowTitle,
    color: colors.text,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  input: {
    height: 140,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.card,
    padding: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  counter: {
    ...text.label,
    color: colors.muted,
    alignSelf: 'flex-end',
    marginTop: space.xs,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.sm,
  },
  errorText: {
    ...text.body,
    color: colors.amberText,
    marginTop: space.lg,
  },

  continue: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  continueOff: {
    opacity: 0.4,
  },
  continueText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
