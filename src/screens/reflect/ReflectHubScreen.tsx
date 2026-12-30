import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useAuth } from '../../context/AuthContext';
import {
  weekRangeDash,
  type ReflectGoal,
  type ReflectPill,
  type WeekReflection,
} from '../../lib/reflect/weekReflect';
import { loadWeekReflection } from '../../lib/reflect/weekReflectApi';
import { clearReflectSession, useReflectedGoals } from '../../lib/reflect/reflectSession';
import { getActiveSettings } from '../../lib/settingsApi';
import type { TodayStackParamList } from '../../navigation/GoalsStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { ComingSoonTag } from '../you/ComingSoonTag';
import { ReflectComment } from './ReflectComment';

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
 * The reflect screen (boards 4 and 4b, Maya off), only for reflecting: full screen on the purple
 * reflect page, the week in the header (no week arrows), the week's comment, numbers and goals,
 * and Finish reflection pinned at the bottom. Progress covers looking at a week; a week that is
 * already reflected, or older than the last two weeks, cannot be reflected here.
 */
export default function ReflectHubScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const week = route.params?.weekStart ?? null;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [spinner, setSpinner] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // "Done with this goal" checks live only while the screen is open.
  useEffect(() => () => clearReflectSession(), []);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        return;
      }
      let live = true;
      setSpinner(false);
      const timer = setTimeout(() => {
        if (live) {
          setSpinner(true);
        }
      }, SPINNER_DELAY_MS);
      void loadWeekReflection(userId, week)
        .then((result) => {
          if (live) {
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

  const result = load.status === 'ready' ? load.result : null;
  const doneGoals = useReflectedGoals(result?.weekStart ?? null);

  // Finish reflection opens Wrap up; the save happens on Wrap up's Finish. It saves steps done
  // over steps planned (savedPercent), not the partial-credit percent shown here.
  const finish = () => {
    if (!result || !result.canReflect) {
      return;
    }
    navigation.navigate('WrapUp', {
      weekStart: result.weekStart,
      donePct: result.savedPercent,
      goals: result.goals.map((goal) => ({ id: goal.id, title: goal.title, weekPct: goal.weekPct })),
    });
  };

  // Enough room for the last row to scroll fully clear of the fade and the button.
  const buttonSpace = FADE_HEIGHT + BUTTON_HEIGHT + insets.bottom + space.lg * 2;
  const weekStartsOn = getActiveSettings().weekStart;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {result ? weekRangeDash(result.weekStart, weekStartsOn) : ' '}
          </Text>
          <Text style={styles.range}>{result?.cardLabel ?? ' '}</Text>
        </View>
        {/* Keeps the title centered (no week arrows here). */}
        <View style={styles.headerSpacer} />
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
      ) : !result.canReflect ? (
        <View style={styles.center}>
          <Text style={styles.muted}>
            {result.isReflected
              ? result.savedOnLabel
                ? `Reflected ${result.savedOnLabel}.`
                : 'This week is reflected.'
              : 'Only the last two weeks can be reflected.'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: buttonSpace }]}>
          <ReflectComment label={result.cardLabel} text={result.systemLine} />
          {/* Her reflection conversation (13d to 13g) is not built yet, so it says so. */}
          <Pressable
            onPress={() =>
              Alert.alert('Coming soon', 'Reflecting with Ava comes in a later update.')
            }
            accessibilityRole="button"
            accessibilityLabel="Reflect with Ava, coming soon"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.avaIcon}>
              <Ionicons name="sparkles" size={16} color={colors.purpleText} />
            </View>
            <Text style={[styles.rowTitle, styles.rowText]} numberOfLines={1}>
              Reflect with Ava
            </Text>
            <ComingSoonTag />
          </Pressable>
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
                  checked={goal.reflectedThisWeek || doneGoals.has(goal.id)}
                  onPress={() =>
                    navigation.push('Goal', { goalId: goal.id, reflectWeek: result.weekStart })
                  }
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {result?.canReflect ? (
        <View style={styles.footer} pointerEvents="box-none">
          <Svg width="100%" height={FADE_HEIGHT} pointerEvents="none">
            <Defs>
              <LinearGradient id="hubFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.reflectBg} stopOpacity={0} />
                <Stop offset="1" stopColor={colors.reflectBg} stopOpacity={1} />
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
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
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
    backgroundColor: colors.reflectBg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    gap: space.sm,
  },
  headerSpacer: {
    width: tap,
    height: tap,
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
    color: colors.purpleText,
    marginTop: 2,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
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
  avaIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.purpleTint,
    alignItems: 'center',
    justifyContent: 'center',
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
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  footerButton: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    backgroundColor: colors.reflectBg,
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
