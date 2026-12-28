import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isRepeating, isTracked } from '../../lib/goalTree';
import type { WeekStart } from '../../lib/settingsApi';
import { weekdayOrder } from '../../lib/week';
import { colors, fonts, radius, space, text } from '../../theme';
import type { Goal, GoalEntry } from '../../types/goal';
import { WEEKDAY_INITIALS } from '../../lib/goalDetailText';
import { formatDate } from '../../utils/date';
import {
  amountCard,
  calendarRows,
  countCard,
  firstMonth,
  monthName,
  monthOf,
  shiftMonth,
  type AmountCard,
  type CountCard,
  type WeekPill,
} from './progressModel';

/**
 * Progress tab (boards 7 and 50). Count goals: the "This week" dots and the month calendar with a
 * result pill per week. Amount goals: the progress card and the calendar with week totals.
 * One-time goals: the card with the percent, no calendar.
 */
export function GoalProgressTab({
  goal,
  nodes,
  entries,
  today,
  weekStartsOn,
  bottomInset,
  onDayPress,
  top,
}: {
  goal: Goal;
  nodes: Goal[];
  entries: GoalEntry[];
  today: string;
  weekStartsOn: WeekStart;
  bottomInset: number;
  onDayPress: (date: string) => void;
  /**
   * Normal mode: the big ring and stat tiles. With it, the "This week" dots and the one-time
   * percent card are left out (the ring shows them); amount goals keep their card under it.
   */
  top?: ReactNode;
}) {
  const [month, setMonth] = useState(() => monthOf(today));
  const tracked = isTracked(goal);
  const countGoal = isRepeating(goal) && !tracked;
  const showCalendar = countGoal || tracked;
  const earliest = firstMonth(goal, today);
  const latest = monthOf(today);
  const canGoBack = month > earliest;
  const canGoForward = month < latest;

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.content, { paddingBottom: bottomInset }]}
    >
      {top != null ? (
        <>
          {top}
          {tracked ? (
            <View style={styles.underTop}>
              <AmountCardView card={amountCard(goal, nodes, entries, today, weekStartsOn)} />
            </View>
          ) : null}
        </>
      ) : countGoal ? (
        <CountCardView card={countCard(goal, entries, today, weekStartsOn)} />
      ) : (
        <AmountCardView card={amountCard(goal, nodes, entries, today, weekStartsOn)} />
      )}

      {showCalendar ? (
        <View style={styles.monthCard}>
          <View style={styles.monthHeader}>
            <Text style={styles.monthTitle}>{monthName(month)}</Text>
            <View style={styles.monthArrows}>
              <Pressable
                onPress={() => setMonth(shiftMonth(month, -1))}
                disabled={!canGoBack}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                accessibilityState={{ disabled: !canGoBack }}
                style={({ pressed }) => [styles.monthArrow, pressed && styles.pressed]}
              >
                <Ionicons
                  name="chevron-back"
                  size={18}
                  color={canGoBack ? colors.text : colors.line}
                />
              </Pressable>
              <Pressable
                onPress={() => setMonth(shiftMonth(month, 1))}
                disabled={!canGoForward}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                accessibilityState={{ disabled: !canGoForward }}
                style={({ pressed }) => [styles.monthArrow, pressed && styles.pressed]}
              >
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={canGoForward ? colors.text : colors.line}
                />
              </Pressable>
            </View>
          </View>

          <View style={styles.gridRow}>
            {weekdayOrder(weekStartsOn).map((weekday) => (
              <Text key={weekday} style={[styles.headerCell, styles.headerText]}>
                {WEEKDAY_INITIALS[weekday]}
              </Text>
            ))}
            <Text style={[styles.weekColumn, styles.headerText]}>Week</Text>
          </View>

          {calendarRows(goal, nodes, entries, month, today, weekStartsOn).map((row) => (
            <View key={row.weekStart} style={styles.gridRow}>
              {row.days.map((cell) =>
                cell.inMonth ? (
                  <Pressable
                    key={cell.date}
                    onPress={() => onDayPress(cell.date)}
                    disabled={cell.future}
                    // 40 tall as drawn; the slop brings the tap area to 44.
                    hitSlop={{ top: 2, bottom: 2 }}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatDate(cell.date)}${cell.logged ? ', logged' : ''}`}
                    style={styles.dayCell}
                  >
                    <View style={[styles.dayCircle, cell.logged && styles.dayCircleLogged]}>
                      <Text style={[styles.dayText, cell.logged && styles.dayTextLogged]}>
                        {cell.day}
                      </Text>
                    </View>
                  </Pressable>
                ) : (
                  <View key={cell.date} style={styles.dayCell} />
                ),
              )}
              <View style={styles.weekColumn}>
                {row.pill ? <WeekPillView pill={row.pill} /> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function CountCardView({ card }: { card: CountCard }) {
  const target = card.target ?? 0;
  return (
    <View style={styles.weekCard}>
      <Text style={styles.cardLabel}>{card.label}</Text>
      <View style={styles.dotsRow}>
        {card.showDots
          ? Array.from({ length: target }, (_, index) => (
              <View key={index} style={[styles.dot, index < card.done && styles.dotLogged]} />
            ))
          : null}
        <Text style={styles.weekCount}>
          {card.target != null ? `${card.done} of ${card.target}` : String(card.done)}
        </Text>
      </View>
    </View>
  );
}

function AmountCardView({ card }: { card: AmountCard }) {
  return (
    <View style={styles.amountCard}>
      <Text style={styles.bigLine}>
        <Text style={styles.bigNumber}>{card.big}</Text>
        {card.ofLine ? <Text style={styles.ofLine}> {card.ofLine}</Text> : null}
      </Text>
      {card.fraction != null ? (
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.round(card.fraction * 100)}%` }]} />
          {card.pace != null ? (
            <View style={[styles.paceTick, { left: `${Math.round(card.pace * 100)}%` }]} />
          ) : null}
        </View>
      ) : null}
      {card.under ? <Text style={styles.under}>{card.under}</Text> : null}
      {card.row ? (
        <>
          <View style={styles.divider} />
          <View style={styles.cardRow}>
            <Text style={styles.cardLabel}>{card.row.label}</Text>
            <Text style={styles.cardLabel}>{card.row.value}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

function WeekPillView({ pill }: { pill: WeekPill }) {
  const tone = PILL_TONES[pill.tone];
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      {pill.tone === 'met' ? <Ionicons name="checkmark" size={12} color={tone.fg} /> : null}
      <Text style={[styles.pillText, { color: tone.fg }]} numberOfLines={1} adjustsFontSizeToFit>
        {pill.label}
      </Text>
    </View>
  );
}

const PILL_TONES: Record<WeekPill['tone'], { bg: string; fg: string }> = {
  met: { bg: colors.greenTint, fg: colors.greenText },
  short: { bg: colors.amberTint, fg: colors.amberText },
  current: { bg: colors.blueTint, fg: colors.blueText },
  plain: { bg: colors.fill, fg: colors.text },
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  weekCard: {
    height: 56,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardLabel: {
    ...text.rowTitle,
    color: colors.text,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
  },
  dotLogged: {
    backgroundColor: colors.blue,
  },
  weekCount: {
    ...text.rowSub,
    color: colors.muted,
    marginLeft: 6,
  },
  underTop: {
    marginTop: space.md,
  },
  amountCard: {
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
  },
  bigLine: {
    color: colors.text,
  },
  bigNumber: {
    fontSize: 34,
    fontWeight: fonts.bold,
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  ofLine: {
    fontSize: 15,
    color: colors.muted,
  },
  bar: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.line,
    marginTop: 10,
    overflow: 'visible',
  },
  barFill: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.blue,
  },
  paceTick: {
    position: 'absolute',
    top: -3,
    width: 2,
    height: 16,
    marginLeft: -1,
    borderRadius: 1,
    backgroundColor: colors.text,
  },
  under: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.sm,
  },
  divider: {
    height: 1,
    backgroundColor: colors.line,
    marginVertical: space.md,
  },
  cardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  monthCard: {
    marginTop: space.md,
    paddingTop: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.card,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.sm,
  },
  monthTitle: {
    ...text.rowTitle,
    color: colors.text,
  },
  monthArrows: {
    flexDirection: 'row',
    gap: space.sm,
  },
  // 32 as drawn; the hitSlop of 6 brings the tap area to 44.
  monthArrow: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerText: {
    fontSize: 11,
    color: colors.muted,
    textAlign: 'center',
    paddingVertical: space.xs,
  },
  headerCell: {
    flex: 1,
  },
  dayCell: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleLogged: {
    backgroundColor: colors.green,
  },
  dayText: {
    fontSize: 13,
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  dayTextLogged: {
    color: colors.card,
    fontWeight: fonts.semibold,
  },
  weekColumn: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    height: 28,
    minWidth: 52,
    maxWidth: 62,
    borderRadius: 14,
    paddingHorizontal: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pillText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.7,
  },
});
