import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useAuth } from '../../context/AuthContext';
import {
  progressCardStatus,
  type ReflectGoal,
  type ReflectPill,
  type WeekProgress,
  type WeekReflection,
} from '../../lib/reflect/weekReflect';
import { ProgressRing } from '../../components/ProgressRing';
import { loadWeekReflection } from '../../lib/reflect/weekReflectApi';
import { clearReflectSession, useReflectedGoals } from '../../lib/reflect/reflectSession';
import type { TodayStackParamList } from '../../navigation/GoalsStackNavigator';
import { addDays } from '../../utils/date';
import { colors, fonts, radius, space, tap } from '../../theme';
import { ReflectComment } from './ReflectComment';
import { savedLine } from '../../lib/reflect/pastReflect';

type Props = NativeStackScreenProps<TodayStackParamList, 'ReflectHub'>;

/** A load faster than this shows no spinner. */
const SPINNER_DELAY_MS = 300;
const DONUT_SIZE = 104;
const DONUT_STROKE = 10;
const BUTTON_HEIGHT = 56;
/** The list fades out over this height above the pinned button. */
const FADE_HEIGHT = 32;

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; result: WeekReflection };

const PILLS: Record<ReflectPill, { label: string; text: string; bg: string }> = {
  on_target: { label: 'On target', text: colors.greenText, bg: colors.onTargetTint },
  behind: { label: 'Behind', text: colors.amberText, bg: colors.behindTint },
  achieved: { label: 'Achieved', text: colors.greenText, bg: colors.greenTint },
};

/**
 * Reflect hub (boards 4 and 4b, Maya off): the week's comment, numbers and goals, with week
 * arrows and Finish reflection pinned at the bottom. A goal row opens the normal goal screen
 * until reflect mode (11b) exists.
 */
export default function ReflectHubScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [week, setWeek] = useState<string | null>(route.params?.weekStart ?? null);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [shown, setShown] = useState<WeekReflection | null>(null);
  const [spinner, setSpinner] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // "Done with this goal" checks live only while the hub is open.
  useEffect(() => () => clearReflectSession(), []);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        return;
      }
      let live = true;
      setLoad({ status: 'loading' });
      setSpinner(false);
      const timer = setTimeout(() => {
        if (live) {
          setSpinner(true);
        }
      }, SPINNER_DELAY_MS);
      void loadWeekReflection(userId, week)
        .then((result) => {
          if (live) {
            setShown(result);
            setLoad({ status: 'ready', result });
          }
        })
        .catch((error: unknown) => {
          if (live) {
            setLoad({
              status: 'error',
              message: error instanceof Error ? error.message : 'Please try again.',
            });
          }
        })
        .finally(() => clearTimeout(timer));
      return () => {
        live = false;
        clearTimeout(timer);
      };
    }, [userId, week, reloadKey]),
  );

  const leave = () => {
    navigation.goBack();
    if (route.params?.from === 'You') {
      navigation.getParent()?.navigate('You');
    }
  };

  const result = load.status === 'ready' ? load.result : null;
  const header = result ?? shown;
  const doneGoals = useReflectedGoals(result?.weekStart ?? null);
  // The current week, not yet reflected, opens as a progress view until he starts reflecting early.
  const [early, setEarly] = useState(false);
  useEffect(() => setEarly(false), [week]);
  const isProgressView = (item: WeekReflection | null): boolean =>
    item != null && item.isCurrentWeek && !item.isReflected && item.progress != null && !early;
  const progressView = isProgressView(result);
  const headerProgress = isProgressView(header);

  // Finish reflection opens Wrap up; the save happens on Wrap up's Finish. A reflected week is
  // read-only and has no button.
  const finish = () => {
    if (!result || result.isReflected) {
      return;
    }
    navigation.navigate('WrapUp', {
      weekStart: result.weekStart,
      donePct: result.percent,
      goals: result.goals.map((goal) => ({ id: goal.id, title: goal.title, weekPct: goal.weekPct })),
    });
  };

  const step = (days: number) => {
    if (header) {
      setWeek(addDays(header.weekStart, days));
    }
  };

  // Enough room for the last row to scroll fully clear of the fade and the button.
  const buttonSpace = FADE_HEIGHT + BUTTON_HEIGHT + insets.bottom + space.lg * 2;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={leave} />
        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
            {(headerProgress
              ? 'This week'
              : header?.isReflected
                ? header.rangeLabel
                : header?.title) ?? ' '}
          </Text>
          <Text style={styles.range}>
            {header?.isReflected
              ? header.savedOnLabel
                ? `Reflected ${header.savedOnLabel}`
                : 'Reflected'
              : (header?.rangeLabel ?? ' ')}
          </Text>
        </View>
        <View style={styles.arrows}>
          <CircleButton
            icon="chevron-back"
            label="Earlier week"
            disabled={!result?.canGoEarlier}
            onPress={() => step(-7)}
          />
          <CircleButton
            icon="chevron-forward"
            label="Later week"
            disabled={!result?.canGoLater}
            onPress={() => step(7)}
          />
        </View>
      </View>

      {load.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.muted}>{load.message}</Text>
          <Pressable
            onPress={() => setReloadKey((key) => key + 1)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : !result ? (
        <View style={styles.center}>
          {spinner ? <ActivityIndicator color={colors.muted} /> : null}
        </View>
      ) : progressView && result.progress ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
        >
          <ProgressCard progress={result.progress} />
          <Text style={styles.section}>YOUR GOALS</Text>
          {result.goals.length === 0 ? (
            <Text style={styles.empty}>No goals are active this week.</Text>
          ) : (
            <View style={styles.rows}>
              {result.goals.map((goal) => (
                <ProgressRow
                  key={goal.id}
                  goal={goal}
                  percent={result.progress?.goalPct[goal.id] ?? null}
                  onPress={() => navigation.push('Goal', { goalId: goal.id })}
                />
              ))}
            </View>
          )}
          <Pressable
            onPress={() => setEarly(true)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.earlyLink, pressed && styles.pressed]}
          >
            <Text style={styles.earlyText}>Start this week's reflection early</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: buttonSpace }]}>
          <ReflectComment
            label={result.isReflected ? 'That week' : result.cardLabel}
            text={result.systemLine}
          />
          <Numbers result={result} />
          <Text style={styles.section}>YOUR GOALS</Text>
          {result.goals.length === 0 ? (
            <Text style={styles.empty}>No goals were active this week.</Text>
          ) : (
            <View style={styles.rows}>
              {result.goals.map((goal) => (
                <GoalRow
                  key={goal.id}
                  goal={goal}
                  checked={result.isReflected || goal.reflectedThisWeek || doneGoals.has(goal.id)}
                  onPress={() =>
                    // A reflected week opens the goal's past week (read-only Summary).
                    result.isReflected
                      ? navigation.push('Goal', {
                          goalId: goal.id,
                          pastWeek: result.weekStart,
                          pastSavedOn: result.savedOn,
                          pastChanges: result.savedChanges[goal.id] ?? null,
                        })
                      : navigation.push('Goal', { goalId: goal.id, reflectWeek: result.weekStart })
                  }
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {result?.isReflected ? (
        <View
          style={[styles.savedFooter, { paddingBottom: insets.bottom + space.lg }]}
          pointerEvents="none"
        >
          <Text style={styles.savedText}>{savedLine(result.savedOnLabel)}</Text>
        </View>
      ) : result && !progressView ? (
        <View style={styles.footer} pointerEvents="box-none">
          <Svg width="100%" height={FADE_HEIGHT} pointerEvents="none">
            <Defs>
              <LinearGradient id="hubFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
                <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={FADE_HEIGHT} fill="url(#hubFade)" />
          </Svg>
          <View style={[styles.footerButton, { paddingBottom: insets.bottom + space.lg }]}>
          <Pressable
            onPress={finish}
            accessibilityRole="button"
            style={({ pressed }) => [styles.finish, pressed && styles.pressed]}
          >
            <Text style={styles.finishText}>Finish reflection</Text>
          </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function CircleButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.circle,
        disabled && styles.circleDisabled,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={22} color={disabled ? colors.outline : colors.text} />
    </Pressable>
  );
}

function Donut({ percent }: { percent: number }) {
  const r = (DONUT_SIZE - DONUT_STROKE) / 2;
  const c = DONUT_SIZE / 2;
  const circumference = 2 * Math.PI * r;
  const progress = Math.max(0, Math.min(1, percent / 100));
  return (
    <View style={styles.donut}>
      <Svg width={DONUT_SIZE} height={DONUT_SIZE}>
        <Circle cx={c} cy={c} r={r} stroke={colors.fill} strokeWidth={DONUT_STROKE} fill="none" />
        {progress > 0 ? (
          <Circle
            cx={c}
            cy={c}
            r={r}
            stroke={colors.green}
            strokeWidth={DONUT_STROKE}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circumference * progress} ${circumference}`}
            rotation={-90}
            origin={`${c}, ${c}`}
          />
        ) : null}
      </Svg>
      <View style={styles.donutCenter} pointerEvents="none">
        <Text style={styles.percent}>{percent}%</Text>
      </View>
    </View>
  );
}

function Numbers({ result }: { result: WeekReflection }) {
  const streak = `${result.streakWeeks} ${result.streakWeeks === 1 ? 'week' : 'weeks'}`;
  const columns = [
    {
      value: result.goalsOnPace ? `${result.goalsOnPace.onPace} of ${result.goalsOnPace.total}` : '—',
      label: 'goals on track',
    },
    { value: result.vsPrior ?? '—', label: 'vs prior week' },
    { value: streak, label: '80%+ streak' },
  ];
  return (
    <View style={styles.numbers}>
      <View style={styles.donutRow}>
        <Donut percent={result.percent} />
        <Text style={styles.stepsDone}>
          {result.stepsDone} of {result.stepsTotal} steps done
        </Text>
      </View>
      <View style={styles.columns}>
        {columns.map((column) => (
          <View key={column.label} style={styles.column}>
            <Text style={styles.columnValue}>{column.value}</Text>
            <Text style={styles.columnLabel}>{column.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The This week card: donut, the status message in green, and "Day N of 7". */
function ProgressCard({ progress }: { progress: WeekProgress }) {
  return (
    <View style={[styles.numbers, styles.donutRow]}>
      <Donut percent={progress.percent} />
      <Text style={styles.status}>{progressCardStatus(progress.status)}</Text>
      <Text style={styles.stepsDone}>Day {progress.dayNumber} of 7</Text>
    </View>
  );
}

/** A goal row in the This week view: ring, title, result line, chevron. */
function ProgressRow({
  goal,
  percent,
  onPress,
}: {
  goal: ReflectGoal;
  percent: number | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[goal.title || 'Untitled', goal.subLine].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <ProgressRing percent={percent} size={28} stroke={3} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {goal.title || 'Untitled'}
        </Text>
        {goal.subLine ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {goal.subLine}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

function GoalRow({
  goal,
  checked,
  onPress,
}: {
  goal: ReflectGoal;
  checked: boolean;
  onPress: () => void;
}) {
  const pill = goal.pill ? PILLS[goal.pill] : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[goal.title, goal.subLine, pill?.label, checked ? 'reflected' : null]
        .filter(Boolean)
        .join(', ')}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.check, checked && styles.checkOn]}>
        {checked ? <Ionicons name="checkmark" size={16} color={colors.card} /> : null}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {goal.title || 'Untitled'}
        </Text>
        {goal.subLine ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {goal.subLine}
          </Text>
        ) : null}
      </View>
      {pill ? (
        <View style={[styles.pill, { backgroundColor: pill.bg }]}>
          <Text style={[styles.pillText, { color: pill.text }]}>{pill.label}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    gap: space.sm,
  },
  titleBlock: {
    flex: 1,
    alignItems: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  range: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  arrows: {
    flexDirection: 'row',
    gap: space.sm,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleDisabled: {
    opacity: 0.6,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    gap: space.md,
  },
  muted: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
  },
  retry: {
    minHeight: tap,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  content: {
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  numbers: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    padding: space.lg,
  },
  donutRow: {
    alignItems: 'center',
  },
  donut: {
    width: DONUT_SIZE,
    height: DONUT_SIZE,
  },
  donutCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  percent: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  stepsDone: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.sm,
  },
  status: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.greenText,
    marginTop: space.md,
    textAlign: 'center',
  },
  earlyLink: {
    minHeight: tap,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    marginTop: space.sm,
  },
  earlyText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  columns: {
    flexDirection: 'row',
    marginTop: space.lg,
    paddingTop: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  column: {
    flex: 1,
    alignItems: 'center',
  },
  columnValue: {
    fontSize: 17,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  columnLabel: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginTop: space.sm,
    marginLeft: space.xs,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    marginLeft: space.xs,
  },
  rows: {
    gap: space.sm,
  },
  row: {
    height: 60,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    borderColor: colors.green,
    backgroundColor: colors.green,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowSub: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 1,
  },
  pill: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 12,
    fontWeight: fonts.semibold,
  },
  savedFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: space.md,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    backgroundColor: colors.bg,
  },
  savedText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  footerButton: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    backgroundColor: colors.bg,
  },
  finish: {
    height: BUTTON_HEIGHT,
    borderRadius: BUTTON_HEIGHT / 2,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
