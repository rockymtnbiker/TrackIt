import { formatAmount } from '../../lib/goalShape';
import {
  buildChildrenMap,
  dayCount,
  effectivePct,
  goalStartDate,
  isDaily,
  isEstimate,
  isRepeating,
  isTracked,
  paceInfo,
  periodTarget,
  periodTotal,
  rollupTotal,
} from '../../lib/goalTree';
import { parseLocalDate } from '../../lib/localDate';
import { dailyAmounts } from '../../lib/metrics';
import type { WeekStart } from '../../lib/settingsApi';
import { endOfWeek, startOfWeek } from '../../lib/week';
import type { Goal, GoalEntry } from '../../types/goal';
import { addDays } from '../../utils/date';

/** "2026-12" for the month containing a date. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthIndex] = month.split('-').map(Number);
  const shifted = new Date(year, monthIndex - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

export function monthName(month: string): string {
  return parseLocalDate(`${month}-01`).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function lastDayOf(month: string): string {
  const [year, monthIndex] = month.split('-').map(Number);
  const day = new Date(year, monthIndex, 0).getDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

function daysBetween(start: string, end: string): number {
  return Math.round(
    (parseLocalDate(end.slice(0, 10)).getTime() - parseLocalDate(start.slice(0, 10)).getTime()) /
      86_400_000,
  );
}

export type DayCell = {
  date: string;
  inMonth: boolean;
  day: number;
  logged: boolean;
  future: boolean;
};

export type WeekPill = {
  label: string;
  tone: 'met' | 'short' | 'current' | 'plain';
};

export type CalendarRow = {
  weekStart: string;
  days: DayCell[];
  pill: WeekPill | null;
};

/** Rows of the month calendar, one per week in the person's week order, with each week's pill. */
export function calendarRows(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  month: string,
  today: string,
  weekStartsOn: WeekStart,
): CalendarRow[] {
  const first = `${month}-01`;
  const last = lastDayOf(month);
  const tracked = isTracked(goal);
  const firstRow = startOfWeek(first, weekStartsOn);
  const amounts = tracked
    ? dailyAmounts(goal, nodes, entries, firstRow, endOfWeek(last, weekStartsOn))
    : null;
  const start = goalStartDate(goal) || today;
  const weekPeriod = (goal.repeatPeriod ?? 'week') === 'week';

  const rows: CalendarRow[] = [];
  for (let weekStart = firstRow; weekStart <= last; weekStart = addDays(weekStart, 7)) {
    const weekEnd = endOfWeek(weekStart, weekStartsOn);
    const days: DayCell[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const date = addDays(weekStart, offset);
      const logged = amounts
        ? (amounts.get(date) ?? 0) > 0
        : dayCount(entries, goal.id, date) > 0;
      days.push({
        date,
        inMonth: date >= first && date <= last,
        day: parseLocalDate(date).getDate(),
        logged,
        future: date > today,
      });
    }

    let pill: WeekPill | null = null;
    const current = weekStart <= today && today <= weekEnd;
    const started = weekEnd >= start;
    if (started && weekStart <= today) {
      if (amounts) {
        let sum = 0;
        for (let offset = 0; offset < 7; offset += 1) {
          sum += amounts.get(addDays(weekStart, offset)) ?? 0;
        }
        const label = goal.unit ? `${formatAmount(sum)} ${goal.unit}` : formatAmount(sum);
        pill = { label, tone: current ? 'current' : 'plain' };
      } else if (isRepeating(goal) && weekPeriod) {
        const total = periodTotal(goal, entries, weekStart, weekStartsOn);
        const target = periodTarget(goal, weekStart, weekStartsOn);
        if (target == null || target <= 0) {
          pill = { label: String(total), tone: current ? 'current' : 'plain' };
        } else {
          pill = {
            label: `${total}/${target}`,
            tone: current ? 'current' : total >= target ? 'met' : 'short',
          };
        }
      } else {
        // A monthly count goal's target is per month, so a week only shows its count.
        const count = entries.filter(
          (entry) =>
            entry.goalId === goal.id && entry.entryDate >= weekStart && entry.entryDate <= weekEnd,
        ).length;
        pill = { label: String(count), tone: current ? 'current' : 'plain' };
      }
    }
    rows.push({ weekStart, days, pill });
  }
  return rows;
}

/** The earliest month the calendar can go back to: the month the goal started. */
export function firstMonth(goal: Goal, today: string): string {
  const start = goalStartDate(goal) || today;
  return monthOf(start < today ? start : today);
}

/** Board 7's "This week" card (or "This month" for a monthly goal). */
export type CountCard = {
  label: string;
  done: number;
  target: number | null;
  /** Dots only when the target is small enough to draw one per time (7 or fewer). */
  showDots: boolean;
};

export function countCard(
  goal: Goal,
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): CountCard {
  const done = periodTotal(goal, entries, today, weekStartsOn);
  const target = periodTarget(goal, today, weekStartsOn);
  return {
    label: goal.repeatPeriod === 'month' ? 'This month' : 'This week',
    done,
    target,
    // Up to 7, as on the Summary ring; more would not fit beside the label at 390pt.
    showDots: target != null && target >= 1 && target <= 7,
  };
}

function daysLeftText(lastDay: string, today: string): string | null {
  const days = daysBetween(today, lastDay);
  if (days < 0) {
    return 'Target date passed';
  }
  if (days === 0) {
    return 'Due today';
  }
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
}

/** Board 50's progress card. */
export type AmountCard = {
  big: string;
  /** "of 50 km", "of 20 miles this week", "your estimate". */
  ofLine: string;
  /** 0 to 1, or null for no bar. */
  fraction: number | null;
  /** Where the pace tick sits, 0 to 1, when there is a target date. */
  pace: number | null;
  /** "18 km to go · 5 days left". */
  under: string | null;
  /** The row under the divider, e.g. "This week" / "12 km". */
  row: { label: string; value: string } | null;
};

function joinParts(parts: Array<string | null>): string | null {
  const kept = parts.filter((part): part is string => Boolean(part));
  return kept.length > 0 ? kept.join(' · ') : null;
}

function withUnit(value: number, unit: string | null): string {
  return unit ? `${formatAmount(value)} ${unit}` : formatAmount(value);
}

export function amountCard(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): AmountCard {
  const unit = goal.unit;
  const weekStart = startOfWeek(today, weekStartsOn);
  const weekEnd = endOfWeek(today, weekStartsOn);
  const thisWeek = () => {
    const amounts = dailyAmounts(goal, nodes, entries, weekStart, weekEnd);
    let sum = 0;
    for (const value of amounts.values()) {
      sum += value;
    }
    return sum;
  };

  if (isRepeating(goal)) {
    const daily = isDaily(goal);
    const monthly = goal.repeatPeriod === 'month';
    let done: number;
    let target: number | null;
    let period: string;
    let lastDay: string | null;
    if (daily) {
      const amounts = dailyAmounts(goal, nodes, entries, today, today);
      done = amounts.get(today) ?? 0;
      target = goal.targetAmount != null ? goal.targetAmount / 7 : null;
      period = 'today';
      lastDay = null;
    } else {
      done = periodTotal(goal, entries, today, weekStartsOn);
      target = periodTarget(goal, today, weekStartsOn);
      period = monthly ? 'this month' : 'this week';
      lastDay = monthly ? lastDayOf(monthOf(today)) : weekEnd;
    }
    const ofLine =
      target != null
        ? `of ${withUnit(target, unit)} ${period}`
        : `${unit ?? ''} ${period}`.trim();
    return {
      big: formatAmount(done),
      ofLine,
      fraction: target != null && target > 0 ? Math.min(1, done / target) : null,
      pace: null,
      under: joinParts([
        target != null ? `${withUnit(Math.max(0, target - done), unit)} to go` : null,
        lastDay ? daysLeftText(lastDay, today) : null,
      ]),
      // A weekly goal's card is already this week.
      row: daily || monthly ? { label: 'This week', value: withUnit(thisWeek(), unit) } : null,
    };
  }

  if (isTracked(goal)) {
    const total = rollupTotal(goal, nodes, entries) ?? 0;
    const target = goal.targetAmount;
    const pace = paceInfo(goal, total, today);
    return {
      big: formatAmount(total),
      ofLine: target != null ? `of ${withUnit(target, unit)}` : (unit ?? ''),
      fraction: target != null && target > 0 ? Math.min(1, total / target) : null,
      pace: pace ? Math.max(0, Math.min(1, pace.pctExpected / 100)) : null,
      under: joinParts([
        target != null ? `${withUnit(Math.max(0, target - total), unit)} to go` : null,
        goal.targetEndDate ? daysLeftText(goal.targetEndDate.slice(0, 10), today) : null,
      ]),
      row: { label: 'This week', value: withUnit(thisWeek(), unit) },
    };
  }

  // One time: the percent, from his estimate or from steps.
  const pct = effectivePct(goal, { nodes, entries }) ?? 0;
  const children = buildChildrenMap(nodes).get(goal.id) ?? [];
  const finished = children.filter((child) => child.status === 'done').length;
  return {
    big: `${pct}%`,
    ofLine:
      goal.status === 'done'
        ? 'achieved'
        : children.length > 0 && !isEstimate(goal, nodes)
          ? 'from steps'
          : 'your estimate',
    fraction: pct / 100,
    pace: null,
    under: goal.targetEndDate ? daysLeftText(goal.targetEndDate.slice(0, 10), today) : null,
    row:
      children.length > 0
        ? { label: 'Steps done', value: `${finished} of ${children.length}` }
        : null,
  };
}
