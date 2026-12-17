import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProgressRing } from '../../components/ProgressRing';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { todayLocal } from '../../lib/localDate';
import { useReflectWaiting } from '../../lib/reflect/reflectWaiting';
import {
  firstGoalWeek,
  getWeekReflection,
  progressCardStatus,
  waitingWeeks,
  weekBars,
  weekRangeDash,
  type ReflectPill,
  type WeekReflection,
} from '../../lib/reflect/weekReflect';
import { loadReflectData, type ReflectData } from '../../lib/reflect/weekReflectApi';
import { startOfWeek } from '../../lib/week';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { TodayStackParamList } from '../../navigation/GoalsStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { addDays } from '../../utils/date';
import { CHART_WEEKS, WeekChart } from './WeekChart';

type Props = NativeStackScreenProps<TodayStackParamList, 'ProgressMain'>;

const RING_SIZE = 104;

const PILLS: Record<ReflectPill, { label: string; text: string; bg: string }> = {
  on_target: { label: 'On target', text: colors.greenText, bg: colors.onTargetTint },
  behind: { label: 'Behind', text: colors.amberText, bg: colors.behindTint },
  achieved: { label: 'Achieved', text: colors.greenText, bg: colors.greenTint },
};

/** The first of the 8 weeks on the chart, so `selected` is shown and the chart never starts before his first week. */
function windowFor(selected: string, current: string, earliest: string, previous: string | null): string {
  const lastStart = addDays(current, -(CHART_WEEKS - 1) * 7);
  let start = previous ?? (lastStart > earliest ? lastStart : earliest);
  if (selected < start) {
    start = selected;
  } else if (selected > addDays(start, (CHART_WEEKS - 1) * 7)) {
    start = addDays(selected, -(CHART_WEEKS - 1) * 7);
  }
  return start < earliest ? earliest : start;
}

/**
 * Progress tab: the week's chart, its card, a way into reflecting and the week's goals. Opens on
 * the current week; the header arrows step through weeks back to his first.
 */
export default function ProgressScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { settings } = useSettings();
  const weekStartsOn = settings.weekStart;
  const { refresh: refreshWaiting } = useReflectWaiting();
  const today = todayLocal();
  const current = startOfWeek(today, weekStartsOn);

  const [data, setData] = useState<ReflectData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(current);
  // The chart's first week, and the first-goal week it was worked out for (a new one starts over).
  const [chartWindow, setChartWindow] = useState<{ start: string; first: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      refreshWaiting();
      if (!userId) {
        return;
      }
      let live = true;
      void loadReflectData(userId)
        .then((next) => {
          if (live) {
            setData(next);
            setError(null);
          }
        })
        .catch((loadError: unknown) => {
          if (live) {
            setError(loadError instanceof Error ? loadError.message : 'Please try again.');
          }
        });
      return () => {
        live = false;
      };
    }, [userId, refreshWaiting, reloadKey]),
  );

  // Arriving on Progress (a bar tap, a swipe, the reminder) shows the current week; Back from a
  // goal or from reflecting keeps the week he was on. A bar tap also closes what Progress opened.
  useEffect(() => {
    const tabs = navigation.getParent();
    if (!tabs) {
      return;
    }
    const toCurrent = () => setSelected(startOfWeek(todayLocal(), weekStartsOn));
    const offFocus = tabs.addListener('focus', toCurrent);
    const offPress = tabs.addListener('tabPress' as never, () => {
      toCurrent();
      // On Progress already, its stack closes what it opened by itself; from another tab, close
      // it here so the tap lands on the current week.
      if (!tabs.isFocused() && navigation.getState().index > 0) {
        navigation.popToTop();
      }
    });
    return () => {
      offFocus();
      offPress();
    };
  }, [navigation, weekStartsOn]);

  // A new week start setting (or a new week) moves the selection onto a real week start.
  useEffect(() => {
    setSelected((week) => (week > current ? current : startOfWeek(week, weekStartsOn)));
    setChartWindow(null);
  }, [current, weekStartsOn]);

  const earliest = useMemo(
    () => (data && userId ? firstGoalWeek(data.goals, userId, weekStartsOn) : null),
    [data, userId, weekStartsOn],
  );
  const firstWeek = earliest != null && earliest < current ? earliest : current;

  useEffect(() => {
    setChartWindow((previous) => ({
      start: windowFor(
        selected,
        current,
        firstWeek,
        previous && previous.first === firstWeek ? previous.start : null,
      ),
      first: firstWeek,
    }));
  }, [selected, current, firstWeek]);
  const windowStart = chartWindow?.start ?? null;

  const result: WeekReflection | null = useMemo(
    () =>
      data && userId
        ? getWeekReflection({ ...data, userId, weekStart: selected, today, weekStartsOn })
        : null,
    [data, userId, selected, today, weekStartsOn],
  );

  const bars = useMemo(() => {
    if (!data || !userId || !windowStart) {
      return [];
    }
    const weeks: string[] = [];
    for (let index = 0; index < CHART_WEEKS; index += 1) {
      const week = addDays(windowStart, index * 7);
      if (week > current) {
        break;
      }
      weeks.push(week);
    }
    return weekBars({ ...data, userId, weeks, today, weekStartsOn });
  }, [data, userId, windowStart, current, today, weekStartsOn]);

  const waiting = useMemo(
    () =>
      data && userId
        ? waitingWeeks({ goals: data.goals, userId, reflections: data.reflections, today, weekStartsOn })
        : [],
    [data, userId, today, weekStartsOn],
  );

  const isCurrent = selected === current;
  const canEarlier = selected > firstWeek;
  const canLater = selected < current;
  // The week the purple button reflects: the selected week when it is waiting; on the current
  // week, last week if waiting, else the week before.
  const reflectTarget = isCurrent
    ? (waiting[0] ?? null)
    : waiting.includes(selected)
      ? selected
      : null;
  const openReflect = (weekStart: string) => navigation.navigate('ReflectHub', { weekStart });
  const noGoals = data != null && earliest == null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <CircleButton
          icon="chevron-back"
          label="Earlier week"
          disabled={!canEarlier}
          onPress={() => setSelected(addDays(selected, -7))}
        />
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {weekRangeDash(selected, weekStartsOn)}
        </Text>
        <CircleButton
          icon="chevron-forward"
          label="Later week"
          disabled={!canLater}
          onPress={() => setSelected(addDays(selected, 7))}
        />
      </View>

      {error && !data ? (
        <View style={styles.center}>
          <Text style={styles.muted}>{error}</Text>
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
          <ActivityIndicator color={colors.muted} />
        </View>
      ) : noGoals ? (
        <View style={styles.center}>
          <Text style={styles.muted}>Your progress shows up here once you add a goal.</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
        >
          <WeekChart bars={bars} selected={selected} onSelect={setSelected} />

          <View style={styles.weekCard}>
            <View style={styles.ringBox}>
              <ProgressRing percent={result.percent} size={RING_SIZE} stroke={10} />
              <View style={styles.ringCenter} pointerEvents="none">
                <Text style={styles.ringPercent}>{result.percent}%</Text>
              </View>
            </View>
            {isCurrent ? (
              <>
                <Text style={styles.status}>{progressCardStatus(result.progress.status)}</Text>
                <Text style={styles.cardLine}>
                  {current === firstWeek ? 'Your first week' : 'This week'} · Day{' '}
                  {result.progress.dayNumber} of 7
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.cardStrong}>
                  {result.stepsDone} of {result.stepsTotal} steps done
                </Text>
                {result.goalsOnPace ? (
                  <Text style={styles.cardLine}>
                    {result.goalsOnPace.onPace} of {result.goalsOnPace.total} goals on track
                  </Text>
                ) : null}
                {result.vsPrior ? (
                  <Text style={styles.cardLine}>{result.vsPrior} vs prior week</Text>
                ) : null}
              </>
            )}
          </View>

          {result.isReflected ? (
            <View style={styles.reflectedCard}>
              <Text style={styles.reflectedText}>
                {result.savedOnLabel ? `Reflected ${result.savedOnLabel}` : 'Reflected'}
              </Text>
            </View>
          ) : reflectTarget ? (
            <Pressable
              onPress={() => openReflect(reflectTarget)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.reflectButton, pressed && styles.pressed]}
            >
              <Text style={styles.reflectText}>
                {`Reflect on ${weekRangeDash(reflectTarget, weekStartsOn)}`}
              </Text>
            </Pressable>
          ) : null}

          <Text style={styles.section}>GOALS</Text>
          {result.goals.length === 0 ? (
            <Text style={styles.empty}>No goals were active this week.</Text>
          ) : (
            <View style={styles.rows}>
              {result.goals.map((goal) => {
                const pill = !isCurrent && goal.pill ? PILLS[goal.pill] : null;
                return (
                  <Pressable
                    key={goal.id}
                    // Every week opens the normal goal page.
                    onPress={() => navigation.push('Goal', { goalId: goal.id })}
                    accessibilityRole="button"
                    accessibilityLabel={[goal.title || 'Untitled', goal.subLine, pill?.label]
                      .filter(Boolean)
                      .join(', ')}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <ProgressRing percent={result.progress.goalPct[goal.id] ?? null} size={28} stroke={3} />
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
              })}
            </View>
          )}

          {isCurrent && !result.isReflected && waiting.length === 0 && result.goals.length > 0 ? (
            <Pressable
              onPress={() => openReflect(current)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.earlyLink, pressed && styles.pressed]}
            >
              <Text style={styles.earlyText}>Start this week's reflection early</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function CircleButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.circle, disabled && styles.circleDisabled, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={disabled ? colors.outline : colors.text} />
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
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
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
    fontSize: 15,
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
  weekCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.lg,
    alignItems: 'center',
  },
  ringBox: {
    width: RING_SIZE,
    height: RING_SIZE,
  },
  ringCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPercent: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  status: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.greenText,
    marginTop: space.md,
    textAlign: 'center',
  },
  cardStrong: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginTop: space.md,
  },
  cardLine: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
  },
  reflectButton: {
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.purpleText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reflectText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  reflectedCard: {
    minHeight: tap,
    borderRadius: radius.card,
    backgroundColor: colors.reflectBand,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  reflectedText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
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
    minHeight: 60,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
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
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
