import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvaAgreementView } from '../components/AvaAgreementView';
import { AvaCrisisView } from '../components/AvaCrisisView';
import { AvaGoalChatView } from '../components/AvaGoalChatView';
import { KeyboardSafe } from '../components/KeyboardSafe';
import { GoalNameInput } from '../components/goal/GoalNameInput';
import { RepeatFields } from '../components/goal/RepeatFields';
import { TargetDateField } from '../components/goal/TargetDateField';
import { AVA_CHAT_COPY, AVA_UNSAVED_COPY, SHOW_AVA_GOAL_CHAT } from '../constants/maya/goalChat';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { agreeToAva, hasAgreedToAva } from '../lib/avaAgreement';
import { showGoalAddedToast } from '../lib/goalAddedToast';
import { createGoal, getChildren } from '../lib/goalTreeApi';
import {
  draftFromChat,
  fieldsFromDraft,
  formNote,
  MAYA_MESSAGE_MAX,
  opensOnAva,
} from '../lib/mayaGoalChat';
import { newGoalDraft, newGoalFields, WHY_LABEL, type NewGoalDraft } from '../lib/newGoal';
import { inviteChoices, type InviteChoice } from '../lib/avaInvite';
import { coachBookingStart } from '../lib/startCoachBooking';
import { recordWrapChange } from '../lib/reflect/wrapChanges';
import { todayLocal } from '../lib/localDate';
import { KINDS } from '../lib/goalShape';
import { useAvaGoalChat } from '../lib/useAvaGoalChat';
import { useKeyboardOpen } from '../lib/useKeyboardOpen';
import { useBookableCall } from '../lib/useBookableCall';
import type { TodayStackParamList } from '../navigation/GoalsStackNavigator';
import { leaveGoalFlow } from '../navigation/leaveGoalFlow';
import { colors, radius, space, tap, text } from '../theme';

type Props = NativeStackScreenProps<TodayStackParamList, 'CreateGoal'>;

type Draft = NewGoalDraft;

/**
 * Android only: how far the keyboard covers the sheet, in points. On iOS, measureInWindow leaves out
 * the gap above a page sheet, so the result is too small by that much there.
 */
function useKeyboardOverlap(ref: RefObject<ComponentRef<typeof View> | null>): number {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      const keyboardTop = event.endCoordinates.screenY;
      ref.current?.measureInWindow((_x, y, _width, height) => {
        setOverlap(Math.max(0, y + height - keyboardTop));
      });
    });
    const hide = Keyboard.addListener(hideEvent, () => setOverlap(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [ref]);
  return overlap;
}

/** Longer than this and the form opens instead of waiting to know whether it is a first goal. */
const FIRST_GOAL_WAIT_MS = 4000;

/** How many goals he has. undefined: still loading. null: could not be loaded (in time). */
function useGoalCount(): number | null | undefined {
  const [count, setCount] = useState<number | null | undefined>(
    SHOW_AVA_GOAL_CHAT ? undefined : null,
  );
  useEffect(() => {
    if (!SHOW_AVA_GOAL_CHAT) {
      return undefined;
    }
    let active = true;
    const settle = (value: number | null) => {
      if (active) {
        active = false;
        setCount(value);
      }
    };
    const timer = setTimeout(() => settle(null), FIRST_GOAL_WAIT_MS);
    getChildren(null)
      .then((goals) => settle(goals.length))
      .catch(() => settle(null));
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return count;
}

export default function CreateGoalScreen({ navigation, route }: Props) {
  const fromWrapUp = route.params?.fromWrapUp ?? null;
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<Draft>(newGoalDraft);
  const sheetRef = useRef<ComponentRef<typeof View>>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { settings, loading: settingsLoading } = useSettings();
  const goalCount = useGoalCount();
  const bookableCall = useBookableCall(SHOW_AVA_GOAL_CHAT);
  // Invite a partner and booking open on top of this sheet, so the chat is as he left it when they
  // close. What he finished there comes back as a param, and isn't offered again.
  const [completed, setCompleted] = useState<InviteChoice[]>([]);
  const justCompleted = route.params?.completed;
  useEffect(() => {
    if (justCompleted) {
      setCompleted((current) => [...current, justCompleted]);
    }
  }, [justCompleted]);

  const coachBookable = bookableCall !== null && !completed.includes('coach');
  /** null until it is known whether the sheet opens on Ava. 'agree': in place of her chat. */
  const [view, setView] = useState<'form' | 'agree' | 'ava' | null>(
    SHOW_AVA_GOAL_CHAT && !fromWrapUp ? null : 'form',
  );
  const [note, setNote] = useState<string | null>(null);
  const ava = useAvaGoalChat({
    firstGoal: goalCount === 0,
    coachBookable,
    onUnavailable: (chat, unsent) => {
      setDraft((current) => draftFromChat(chat, current, todayLocal(), unsent));
      setNote(formNote(chat, true));
      setView('form');
    },
    onSaved: (goal) => {
      if (fromWrapUp) {
        recordWrapChange(fromWrapUp, { kind: 'newGoal', goalId: goal.id, title: goal.title });
      }
    },
  });
  const { open: openAva } = ava;
  const savedGoalId = ava.savedGoal?.id ?? null;

  const userId = useAuth().user?.id ?? null;
  /** That his chat may go to OpenAI. undefined: not read yet. */
  const [agreed, setAgreed] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    setAgreed(undefined);
    if (!SHOW_AVA_GOAL_CHAT || !userId) {
      return undefined;
    }
    let active = true;
    void hasAgreedToAva(userId).then((value) => {
      if (active) {
        setAgreed(value);
      }
    });
    return () => {
      active = false;
    };
  }, [userId]);

  // The only way into her chat: both entries go through 'agree', and nothing is sent before it.
  useEffect(() => {
    if (view !== 'agree' || !agreed) {
      return;
    }
    // The first time, the goal he typed is his first message to her.
    openAva(fieldsFromDraft(draft, ava.chat?.fields), draft.title.trim().slice(0, MAYA_MESSAGE_MAX));
    setNote(null);
    setView('ava');
  }, [view, agreed, openAva, draft, ava.chat]);

  const agree = () => {
    if (userId) {
      void agreeToAva(userId);
      setAgreed(true);
    }
  };

  // Decided once, when the goals and the Ava setting are known.
  useEffect(() => {
    if (view !== null || settingsLoading || goalCount === undefined) {
      return;
    }
    if (
      opensOnAva({
        enabled: SHOW_AVA_GOAL_CHAT,
        level: settings.mayaLevel,
        goalCount,
        fromWrapUp: fromWrapUp != null,
      })
    ) {
      setView('agree');
    } else {
      setView('form');
    }
  }, [view, settingsLoading, goalCount, settings.mayaLevel, fromWrapUp]);

  // Chats aren't saved: once he has written something, a swipe down can't close the sheet. After a
  // save, Done or Close is the way out, so changes he hasn't saved aren't lost without asking.
  const chatStarted = ava.outgoing !== null || (ava.chat?.messages.length ?? 0) > 1;
  const holdSheet = view === 'ava' && (chatStarted || ava.phase === 'crisis');
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !holdSheet });
  }, [navigation, holdSheet]);

  const setUpWithAva = () => {
    Keyboard.dismiss();
    setView('agree');
  };

  const continueInForm = () => {
    const left = ava.pause();
    if (left) {
      setDraft((current) => draftFromChat(left.chat, current, todayLocal(), left.unsent));
      setNote(formNote(left.chat, false));
    }
    setView('form');
  };

  const update = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  // Only the name is required; everything else is optional.
  const canSave = draft.title.trim().length > 0 && !saving;
  // iOS: the scroll view adds the keyboard's height itself (automaticallyAdjustKeyboardInsets),
  // which also works inside this page sheet. Android: the sheet is padded by the measured overlap.
  const measuredOverlap = useKeyboardOverlap(sheetRef);
  const keyboardOverlap = Platform.OS === 'ios' ? 0 : measuredOverlap;
  // Ava's chat on iOS: KeyboardSafe, as on the partner chat. The sheet starts below the top of the
  // screen, and KeyboardSafe has to be told by how much or it lifts the input too little.
  const keyboardOpen = useKeyboardOpen();
  const { height: windowHeight } = useWindowDimensions();
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);
  // On the form too: the sheet opens there, and moving on to the chat is not a new layout.
  const onSheetLayout = (event: LayoutChangeEvent) =>
    setSheetHeight(event.nativeEvent.layout.height);
  const sheetTop = sheetHeight === null ? 0 : Math.max(0, windowHeight - sheetHeight);

  const save = async (openDetails: boolean) => {
    if (!canSave) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const goal = await createGoal(newGoalFields(draft));
      if (fromWrapUp) {
        // Opened from Wrap up: back to Wrap up (not Home), where the goal shows as "New goal".
        recordWrapChange(fromWrapUp, { kind: 'newGoal', goalId: goal.id, title: goal.title });
      }
      navigation.goBack();
      if (openDetails) {
        navigation.navigate('Goal', { goalId: goal.id });
      } else if (!fromWrapUp) {
        showGoalAddedToast(goal.id);
      }
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : "Couldn't save the goal. Try again.");
    }
  };

  /** Set by the first way out after the save, so a second tap does nothing. */
  const leftSavedRef = useRef(false);
  const inCrisis = ava.phase === 'crisis';

  /** Closes the sheet onto Home, or Wrap up when he started there. False: already left. */
  const leaveSaved = (): boolean => {
    if (leftSavedRef.current) {
      return false;
    }
    leftSavedRef.current = true;
    if (fromWrapUp) {
      navigation.goBack();
    } else {
      leaveGoalFlow(navigation, 'home');
    }
    return true;
  };

  /** Done, and the end of Close: out, with the goal as it was last saved. */
  const done = () => {
    const goalId = ava.savedGoal?.id;
    if (!goalId) {
      return;
    }
    Keyboard.dismiss();
    ava.finish();
    if (leaveSaved() && !fromWrapUp) {
      showGoalAddedToast(goalId);
    }
  };

  /** The way out while there are changes that aren't saved. */
  const close = () => {
    if (ava.saving === 'saving') {
      return;
    }
    if (ava.saving === 'saved') {
      done();
      return;
    }
    Keyboard.dismiss();
    Alert.alert(AVA_UNSAVED_COPY.title, AVA_UNSAVED_COPY.message, [
      {
        text: AVA_UNSAVED_COPY.save,
        onPress: () => {
          ava.stopWaiting();
          // Not saved: the chat stays, with why above the button.
          void ava.save().then((saved) => {
            if (saved) {
              done();
            }
          });
        },
      },
      { text: AVA_UNSAVED_COPY.discard, onPress: done },
      { text: AVA_UNSAVED_COPY.cancel, style: 'cancel' },
    ]);
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  // Android's back after a save: the same as the button on screen.
  useEffect(() => {
    if (!savedGoalId || inCrisis) {
      return undefined;
    }
    return navigation.addListener('beforeRemove', (event) => {
      if (!leftSavedRef.current) {
        event.preventDefault();
        closeRef.current();
      }
    });
  }, [navigation, savedGoalId, inCrisis]);

  const bookCoachCall = async () => {
    const start = await coachBookingStart(savedGoalId);
    if (leftSavedRef.current || !navigation.isFocused()) {
      return;
    }
    if (start.screen === 'booked') {
      setCompleted((current) => [...current, 'coach']);
    } else if (start.screen === 'CoachWeekFull') {
      navigation.navigate('CoachWeekFull');
    } else {
      navigation.navigate('CoachBooking', start.params);
    }
  };

  if (view === 'agree') {
    return (
      <View
        ref={sheetRef}
        style={[styles.sheet, styles.avaSheet]}
        onLayout={onSheetLayout}
      >
        {agreed === false ? (
          <AvaAgreementView onAgree={agree} onForm={() => setView('form')} />
        ) : null}
      </View>
    );
  }

  if (view === 'ava') {
    return (
      <View
        ref={sheetRef}
        style={[styles.sheet, styles.avaSheet, { paddingBottom: keyboardOverlap }]}
        onLayout={onSheetLayout}
      >
        {inCrisis ? (
          <AvaCrisisView
            onBack={() => (savedGoalId ? void leaveSaved() : leaveGoalFlow(navigation, 'home'))}
          />
        ) : (
          <KeyboardSafe
            behavior="padding"
            keyboardVerticalOffset={sheetTop}
            enabled={Platform.OS === 'ios'}
          >
            <AvaGoalChatView
              ava={ava}
              choices={inviteChoices(bookableCall, completed)}
              keyboardOpen={keyboardOpen}
              onCancel={() => navigation.goBack()}
              onForm={continueInForm}
              onDone={done}
              onClose={close}
              onInvite={() => {
                Keyboard.dismiss();
                navigation.navigate('InvitePartner', { overAva: true });
              }}
              onBookCoach={bookCoachCall}
            />
          </KeyboardSafe>
        )}
      </View>
    );
  }

  return (
    <View
      ref={sheetRef}
      style={[styles.sheet, { paddingBottom: keyboardOverlap }]}
      onLayout={onSheetLayout}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          hitSlop={space.sm}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
        >
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">
          New goal
        </Text>
        <View style={styles.headerButton} />
      </View>

      {/* Create goal and Add more details are the last items in the scroll, never pinned. The
          sheet covers the floating bar, so the padding clears the home indicator. With the
          keyboard up, the scroll gets the keyboard's height as extra bottom space, so both
          buttons can be scrolled fully above it. */}
      {view === null ? (
        <ActivityIndicator style={styles.loading} color={colors.muted} />
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {note ? (
            <Text style={styles.note} accessibilityLiveRegion="polite">
              {note}
            </Text>
          ) : null}

          {SHOW_AVA_GOAL_CHAT && ava.phase !== 'limit' ? (
            <Pressable
              onPress={setUpWithAva}
              accessibilityRole="button"
              style={({ pressed }) => [styles.avaRow, pressed && styles.pressed]}
            >
              <Ionicons name="sparkles" size={20} color={colors.purpleText} />
              <View style={styles.avaRowText}>
                <Text style={styles.avaRowTitle}>{AVA_CHAT_COPY.row}</Text>
                <Text style={styles.avaRowSub}>{AVA_CHAT_COPY.rowSub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ) : null}

          <Text style={styles.label}>What do you want to do?</Text>
          <GoalNameInput
            value={draft.title}
            onChangeText={(title) => update({ title })}
            style={styles.input}
            returnKeyType="next"
          />

          <Text style={styles.label}>{WHY_LABEL}</Text>
          <TextInput
            value={draft.why}
            onChangeText={(why) => update({ why })}
            accessibilityLabel={WHY_LABEL}
            style={[styles.input, styles.multiline]}
            multiline
          />

          <Text style={styles.label}>What kind of goal?</Text>
          <View style={styles.segments} accessibilityRole="radiogroup">
            {KINDS.map((kind) => {
              const selected = draft.kind === kind.value;
              return (
                <Pressable
                  key={kind.value}
                  onPress={() => update({ kind: kind.value })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.segment, selected && styles.segmentSelected]}
                >
                  <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                    {kind.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <RepeatFields shape={draft} onChange={update} />

          <TargetDateField
            value={draft.targetDate}
            onChange={(targetDate) => update({ targetDate })}
          />

          <View style={styles.actions}>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              onPress={() => save(false)}
              disabled={!canSave}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              style={({ pressed }) => [
                styles.createButton,
                !canSave && styles.createButtonDisabled,
                pressed && canSave && styles.pressed,
              ]}
            >
              {saving ? (
                <ActivityIndicator color={colors.card} />
              ) : (
                <Text style={styles.createText}>Create goal</Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => save(true)}
              disabled={!canSave}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              style={({ pressed }) => [styles.detailsButton, pressed && canSave && styles.pressed]}
            >
              <Text style={[styles.detailsText, !canSave && styles.detailsTextDisabled]}>
                Add more details
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  avaSheet: {
    backgroundColor: colors.card,
  },
  loading: {
    marginTop: space.xxl,
  },
  note: {
    ...text.body,
    color: colors.text,
    backgroundColor: colors.blueTint,
    borderRadius: radius.md,
    padding: space.md,
    overflow: 'hidden',
    marginBottom: space.md,
  },
  avaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.purpleTint,
  },
  avaRowText: {
    flex: 1,
  },
  avaRowTitle: {
    ...text.rowTitle,
    color: colors.purpleText,
  },
  avaRowSub: {
    ...text.rowSub,
    color: colors.muted,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    minHeight: tap + space.md,
  },
  headerButton: {
    minWidth: 64,
    minHeight: tap,
    justifyContent: 'center',
  },
  cancel: {
    ...text.body,
    fontSize: 16,
    color: colors.blueText,
  },
  headerTitle: {
    ...text.screenTitle,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xl,
  },
  actions: {
    marginTop: space.xl,
  },
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  input: {
    ...text.body,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: tap,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  segments: {
    flexDirection: 'row',
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    padding: 2,
  },
  segment: {
    flex: 1,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md - 2,
  },
  segmentSelected: {
    backgroundColor: colors.card,
  },
  segmentText: {
    ...text.pill,
    color: colors.muted,
  },
  segmentTextSelected: {
    color: colors.text,
  },
  error: {
    ...text.rowSub,
    color: colors.amberText,
    marginBottom: space.sm,
  },
  createButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButtonDisabled: {
    backgroundColor: colors.blueBorder,
  },
  createText: {
    ...text.button,
    color: colors.card,
  },
  detailsButton: {
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  detailsText: {
    ...text.button,
    color: colors.blueText,
  },
  detailsTextDisabled: {
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
