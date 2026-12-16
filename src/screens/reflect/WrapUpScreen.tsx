import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSettings } from '../../context/SettingsContext';
import { checkBadges } from '../../lib/badges';
import { todayLocal } from '../../lib/localDate';
import { clearReflectSession } from '../../lib/reflect/reflectSession';
import { useReflectWaiting } from '../../lib/reflect/reflectWaiting';
import { changedTargetGoals, flushTargets, targetChangesFor } from '../../lib/reflect/targetSession';
import {
  newGoalsOf,
  savedChangesFor,
  wrapChangesFor,
  wrapUpRows,
  type WrapRow,
} from '../../lib/reflect/wrapChanges';
import { cancelThisWeeksReflectionReminder } from '../../lib/reminders';
import { saveReflection } from '../../lib/reviewApi';
import { startOfWeek } from '../../lib/week';
import type { TodayStackParamList } from '../../navigation/GoalsStackNavigator';
import { addDays } from '../../utils/date';
import { colors, fonts, radius, space, tap } from '../../theme';
import { ReflectComment } from './ReflectComment';

type Props = NativeStackScreenProps<TodayStackParamList, 'WrapUp'>;

const BUTTON_HEIGHT = 56;
const ROW_HEIGHT = 56;
/** The list fades out over this height above the pinned button. */
const FADE_HEIGHT = 32;
/** Finish sits 24 from the bottom of the screen (more on phones with a larger home bar). */
const BUTTON_BOTTOM = 24;

const COMMENT_LABEL = 'Nice work';
const COMMENT_TEXT = 'Here is what is set for next week. Anything new you want to start?';

/**
 * Wrap up (board ReflectWrapOff, Maya off): what is set for next week, a way to start a new goal,
 * and Finish, which saves the reflection and replaces Wrap up and the hub with Week reflected.
 * Back returns to the hub with nothing saved.
 */
export default function WrapUpScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { weekStart, donePct, goals } = route.params;
  const [rows, setRows] = useState<WrapRow[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // Progress's dot and Reflect buttons check again once this week is saved.
  const { refresh: refreshWaiting } = useReflectWaiting();

  // Rebuilt on focus, so a goal created from here shows when Create goal closes.
  useFocusEffect(
    useCallback(() => {
      setRows(wrapUpRows(goals, wrapChangesFor(weekStart), targetChangesFor(weekStart)));
    }, [goals, weekStart]),
  );

  const finish = async () => {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      // Target changes save first; a goal whose final target differs from its start-of-session
      // target is marked target_changed.
      await flushTargets(weekStart);
      const changed = changedTargetGoals(weekStart);
      // Each goal also keeps what was decided (the lines above), for the past week's screens.
      const decided = wrapChangesFor(weekStart);
      const targets = targetChangesFor(weekStart);
      const newGoals = newGoalsOf(
        goals.map((goal) => goal.id),
        decided,
      );
      await saveReflection({
        weekStart,
        donePct,
        goalCheckins: [
          ...goals.map((goal) => ({
            goal_id: goal.id,
            week_pct: goal.weekPct,
            target_changed: changed.has(goal.id),
            changes: savedChangesFor(goal.id, decided, targets),
          })),
          ...newGoals.map((goal) => ({
            goal_id: goal.id,
            week_pct: null,
            target_changed: false,
            changes: savedChangesFor(goal.id, decided, targets),
          })),
        ],
        partnerCheckin: null,
        coachCheckin: null,
        maya: false,
      });
      clearReflectSession(weekStart);
      refreshWaiting();
    } catch (error) {
      savingRef.current = false;
      setSaving(false);
      Alert.alert(
        'Could not save the reflection',
        error instanceof Error ? error.message : 'Please try again.',
      );
      return;
    }
    // Badges earned by this Finish show on Week reflected instead of the usual popup.
    let badgeKeys: string[] = [];
    try {
      badgeKeys = await checkBadges();
    } catch (error) {
      console.warn('Could not check badges', error);
    }
    const current = startOfWeek(todayLocal(), settings.weekStart);
    if (weekStart === current || weekStart === addDays(current, -7)) {
      await cancelThisWeeksReflectionReminder();
    }
    // Week reflected takes the place of the hub and Wrap up.
    navigation.dispatch((state) => {
      const hub = state.routes.findIndex((item) => item.name === 'ReflectHub');
      const kept = state.routes.slice(0, hub >= 0 ? hub : state.routes.length - 1);
      const routes = [...kept, { name: 'WeekReflected' as const, params: { badgeKeys } }];
      return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
    });
  };

  const bottom = Math.max(insets.bottom, BUTTON_BOTTOM);
  // Enough room for the last row to scroll fully clear of the fade and the button.
  const buttonSpace = FADE_HEIGHT + BUTTON_HEIGHT + bottom + space.sm;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          Wrap up
        </Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: buttonSpace }]}>
        <ReflectComment label={COMMENT_LABEL} text={COMMENT_TEXT} tight />
        <WrapUpCoachCardSlot />

        <Text style={styles.section}>NEXT WEEK</Text>
        <View style={styles.list}>
          {rows.map((row, index) => (
            <View key={row.id} style={[styles.row, index > 0 && styles.rowDivider]}>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {row.title}
              </Text>
              {row.lines.map((line, lineIndex) => (
                <Text key={lineIndex} style={[styles.line, line.muted && styles.lineMuted]}>
                  {line.text}
                </Text>
              ))}
            </View>
          ))}
        </View>
        <WrapUpPartnerNoteSlot />

        <View style={styles.newRow}>
          <Text style={styles.newText}>Start something new</Text>
          <Pressable
            onPress={() => navigation.navigate('CreateGoal', { fromWrapUp: weekStart })}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => [styles.addPill, pressed && styles.pressed]}
          >
            <Text style={styles.addPillText}>Add a goal</Text>
          </Pressable>
        </View>
      </ScrollView>

      <View style={styles.footer} pointerEvents="box-none">
        <Svg width="100%" height={FADE_HEIGHT} pointerEvents="none">
          <Defs>
            <LinearGradient id="wrapFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={FADE_HEIGHT} fill="url(#wrapFade)" />
        </Svg>
        <View style={[styles.footerButton, { paddingBottom: bottom }]}>
          <Pressable
            onPress={() => void finish()}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => [styles.finish, pressed && styles.pressed]}
          >
            {saving ? (
              <ActivityIndicator color={colors.card} />
            ) : (
              <Text style={styles.finishText}>Finish</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** Hidden slot: the amber coach card (slice 14). Draws nothing until then. */
function WrapUpCoachCardSlot() {
  return null;
}

/** Hidden slot: the partner-note row (slice 12). Draws nothing until then. */
function WrapUpPartnerNoteSlot() {
  return null;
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
    gap: space.md,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
    marginTop: 18,
    marginBottom: space.sm,
    marginLeft: space.xs,
  },
  list: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  row: {
    paddingVertical: 10,
    paddingHorizontal: space.lg,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginBottom: 2,
  },
  line: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  lineMuted: {
    color: colors.muted,
  },
  newRow: {
    marginTop: space.sm,
    height: ROW_HEIGHT,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingLeft: space.lg,
    paddingRight: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  newText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  addPill: {
    height: tap,
    borderRadius: 22,
    paddingHorizontal: 18,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPillText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  footerButton: {
    paddingHorizontal: space.lg,
    backgroundColor: colors.bg,
  },
  finish: {
    height: BUTTON_HEIGHT,
    borderRadius: 28,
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
