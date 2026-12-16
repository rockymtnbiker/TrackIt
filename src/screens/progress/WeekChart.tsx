import { Pressable, StyleSheet, Text, View } from 'react-native';
import { parseLocalDate } from '../../lib/localDate';
import type { WeekBar } from '../../lib/reflect/weekReflect';
import { colors, fonts, radius, space } from '../../theme';

/** Bars shown at once; older weeks slide in with the header arrows. */
export const CHART_WEEKS = 8;
const TRACK_HEIGHT = 96;
const BAR_WIDTH = 22;

/** "10/11": the week's start, month/day. */
function shortDate(weekStart: string): string {
  const date = parseLocalDate(weekStart);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * "% DONE EACH WEEK" (Progress tab): up to 8 weeks, oldest at the left, filling from the left.
 * Each bar has its percent above a faint full-height track and the week's start below; the current
 * week is an outlined bar labeled "Now"; a purple dot marks reflected weeks; the selected week has
 * a dark ring. Tapping a bar selects its week.
 */
export function WeekChart({
  bars,
  selected,
  onSelect,
}: {
  bars: WeekBar[];
  selected: string;
  onSelect: (weekStart: string) => void;
}) {
  const slots = Array.from({ length: CHART_WEEKS }, (_, index) => bars[index] ?? null);
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>% DONE EACH WEEK</Text>
        <View style={styles.legend}>
          <View style={[styles.dot, styles.legendDot]} />
          <Text style={styles.legendText}>Reflected</Text>
        </View>
      </View>
      <View style={styles.row}>
        {slots.map((bar, index) =>
          bar ? (
            <Pressable
              key={bar.weekStart}
              onPress={() => onSelect(bar.weekStart)}
              accessibilityRole="button"
              accessibilityState={{ selected: bar.weekStart === selected }}
              accessibilityLabel={`${bar.isCurrent ? 'This week' : `Week of ${shortDate(bar.weekStart)}`}, ${
                bar.percent == null ? 'nothing planned' : `${bar.percent}%`
              }${bar.reflected ? ', reflected' : ''}`}
              style={styles.slot}
            >
              <Text style={styles.value} numberOfLines={1}>
                {bar.percent == null ? '–' : `${bar.percent}%`}
              </Text>
              <View style={[styles.ring, bar.weekStart === selected && styles.ringOn]}>
                <View style={[styles.track, bar.isCurrent && styles.trackNow]}>
                  {bar.percent != null && bar.percent > 0 ? (
                    <View
                      style={[
                        styles.fill,
                        bar.isCurrent && styles.fillNow,
                        { height: `${Math.min(100, bar.percent)}%` },
                      ]}
                    />
                  ) : null}
                </View>
              </View>
              <Text style={[styles.date, bar.isCurrent && styles.dateNow]} numberOfLines={1}>
                {bar.isCurrent ? 'Now' : shortDate(bar.weekStart)}
              </Text>
              <View style={[styles.dot, !bar.reflected && styles.dotHidden]} />
            </Pressable>
          ) : (
            <View key={`empty-${index}`} style={styles.slot} />
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  heading: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  legendText: {
    fontSize: 12,
    color: colors.muted,
  },
  row: {
    flexDirection: 'row',
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    minHeight: 44,
  },
  value: {
    fontSize: 11,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginBottom: space.xs,
  },
  // The selected week's dark ring sits 2 outside the bar.
  ring: {
    padding: 2,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  ringOn: {
    borderColor: colors.text,
  },
  track: {
    width: BAR_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: 5,
    backgroundColor: colors.fill,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  // The current week: an outlined bar.
  trackNow: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.green,
  },
  fill: {
    width: '100%',
    backgroundColor: colors.green,
  },
  fillNow: {
    backgroundColor: colors.greenTint,
  },
  date: {
    fontSize: 11,
    color: colors.muted,
    marginTop: space.xs,
  },
  dateNow: {
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.purpleText,
    marginTop: 3,
  },
  legendDot: {
    marginTop: 0,
  },
  dotHidden: {
    backgroundColor: 'transparent',
  },
});
