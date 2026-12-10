import { formatAmount } from './goalDetailText';
import { parseLocalDate, todayLocal } from './localDate';
import { addDays } from '../utils/date';
import { supabase } from './supabase';

/**
 * Slice 14a: the group home, group goal and Who did what screens read get_group_week and
 * get_group_goal_weeks (migration 20261211120000_group_week.sql). Totals are sums of what
 * members logged; with several goals the group percent is the average of the goals' percents.
 */

export type GroupWeekMember = {
  userId: string;
  goalId: string;
  screenName: string;
  letters: string | null;
  done: number;
  target: number | null;
  pct: number;
  hit: boolean;
  /** Days logged this week, YYYY-MM-DD, oldest first. */
  days: string[];
};

export type GroupWeekGoal = {
  groupGoalId: string;
  title: string;
  unit: string | null;
  perPersonTarget: number | null;
  repeatPeriod: 'week' | 'month' | null;
  plannedDays: number[] | null;
  totalDone: number;
  totalTarget: number;
  pct: number;
  /** The first week the goal existed, YYYY-MM-DD. */
  firstWeek: string;
  /** Ranked most first. Only your own row when individual progress is off. */
  members: GroupWeekMember[];
};

export type GroupWeek = {
  weekStart: string;
  currentWeekStart: string;
  showMemberProgress: boolean;
  overallPct: number;
  membersActive: number;
  memberCount: number;
  streakWeeks: number;
  goals: GroupWeekGoal[];
};

export type GroupGoalWeekBar = {
  weekStart: string;
  totalDone: number;
  totalTarget: number;
  beforeStart: boolean;
};

type Json = Record<string, unknown>;

function num(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function day(value: unknown): string {
  return str(value).slice(0, 10);
}

function mapMember(row: Json): GroupWeekMember {
  return {
    userId: str(row.user_id),
    goalId: str(row.goal_id),
    screenName: str(row.screen_name) || 'Member',
    letters: typeof row.letters === 'string' && row.letters.trim() ? row.letters.trim() : null,
    done: num(row.done),
    target: numOrNull(row.target),
    pct: num(row.pct),
    hit: row.hit === true,
    days: Array.isArray(row.days) ? row.days.map(day).filter(Boolean) : [],
  };
}

function mapGoal(row: Json): GroupWeekGoal {
  const period = row.repeat_period === 'week' || row.repeat_period === 'month' ? row.repeat_period : null;
  return {
    groupGoalId: str(row.group_goal_id),
    title: str(row.title),
    unit: typeof row.unit === 'string' && row.unit.trim() ? row.unit.trim() : null,
    perPersonTarget: numOrNull(row.per_person_target),
    repeatPeriod: period,
    plannedDays: Array.isArray(row.planned_days) ? row.planned_days.map(num) : null,
    totalDone: num(row.total_done),
    totalTarget: num(row.total_target),
    pct: num(row.pct),
    firstWeek: day(row.first_week),
    members: Array.isArray(row.members) ? (row.members as Json[]).map(mapMember) : [],
  };
}

export async function getGroupWeek(groupId: string, weekStart: string): Promise<GroupWeek> {
  const { data, error } = await supabase.rpc('get_group_week', {
    p_group: groupId,
    p_week_start: weekStart,
  });
  if (error) {
    throw error;
  }
  const row = (data ?? {}) as Json;
  return {
    weekStart: day(row.week_start) || weekStart,
    currentWeekStart: day(row.current_week_start) || weekStart,
    showMemberProgress: row.show_member_progress === true,
    overallPct: num(row.overall_pct),
    membersActive: num(row.members_active),
    memberCount: num(row.member_count),
    streakWeeks: num(row.streak_weeks),
    goals: Array.isArray(row.goals) ? (row.goals as Json[]).map(mapGoal) : [],
  };
}

export async function getGroupGoalWeeks(groupGoalId: string, weeks: number): Promise<GroupGoalWeekBar[]> {
  const { data, error } = await supabase.rpc('get_group_goal_weeks', {
    p_group_goal: groupGoalId,
    p_weeks: weeks,
  });
  if (error) {
    throw error;
  }
  const rows = ((data ?? {}) as Json).weeks;
  return Array.isArray(rows)
    ? (rows as Json[]).map((row) => ({
        weekStart: day(row.week_start),
        totalDone: num(row.total_done),
        totalTarget: num(row.total_target),
        beforeStart: row.before_start === true,
      }))
    : [];
}

/** The word after a count: the goal's own unit, else "times". */
export function unitWord(goal: Pick<GroupWeekGoal, 'unit'>): string {
  return goal.unit ?? 'times';
}

/** "11 of 18 runs". */
export function countText(goal: GroupWeekGoal): string {
  return `${formatAmount(goal.totalDone)} of ${formatAmount(goal.totalTarget)} ${unitWord(goal)}`;
}

/**
 * Pace for the current week, by planned days. Expected so far = the planned days that have
 * started this week (today counts) x (target / planned days), summed over members, rounded
 * down; with every member's target in totalTarget that is floor(started / planned x total).
 * On pace when the group's count is at least that. Null (no pill) when the goal has no planned
 * days or no target. today is the phone's own date (the person's time zone).
 */
export function isOnPace(goal: GroupWeekGoal, weekStart: string, today: string = todayLocal()): boolean | null {
  const planned = new Set(goal.plannedDays ?? []);
  if (planned.size === 0 || goal.totalTarget <= 0) {
    return null;
  }
  let started = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(weekStart, offset);
    if (date <= today && planned.has(parseLocalDate(date).getDay())) {
      started += 1;
    }
  }
  const expected = Math.floor((started * goal.totalTarget) / planned.size);
  return goal.totalDone >= expected;
}

/** "Each person aims for 3 a week." */
export function perPersonText(goal: GroupWeekGoal): string | null {
  const amount = goal.perPersonTarget;
  const unit = goal.unit ? ` ${goal.unit}` : '';
  if (goal.repeatPeriod == null) {
    return null;
  }
  if (goal.unit == null && (amount == null || amount <= 0) && goal.plannedDays?.length === 7) {
    return 'Each person aims for every day.';
  }
  const per = goal.repeatPeriod === 'month' ? 'a month' : 'a week';
  const count = amount != null && amount > 0 ? amount : (goal.plannedDays?.length ?? 0);
  if (count <= 0) {
    return null;
  }
  return `Each person aims for ${formatAmount(count)}${unit} ${per}.`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Nov 2". */
export function shortDate(date: string): string {
  const value = parseLocalDate(date);
  return `${MONTHS[value.getMonth()] ?? ''} ${value.getDate()}`;
}

/** "Nov 23 to 29", or "Nov 30 to Dec 6" across a month. */
export function weekRangeText(weekStart: string): string {
  const start = parseLocalDate(weekStart);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const head = `${MONTHS[start.getMonth()] ?? ''} ${start.getDate()}`;
  const tail =
    end.getMonth() === start.getMonth() ? String(end.getDate()) : `${MONTHS[end.getMonth()] ?? ''} ${end.getDate()}`;
  return `${head} to ${tail}`;
}

/** "Mon, Wed, Thu", or "Not yet this week". */
export function daysText(days: string[], current: boolean): string {
  if (days.length === 0) {
    return current ? 'Not yet this week' : 'Nothing logged';
  }
  return days.map((value) => DAYS[parseLocalDate(value).getDay()] ?? '').join(', ');
}

/** One or two letters for an initial circle. */
export function initials(member: Pick<GroupWeekMember, 'letters' | 'screenName'>): string {
  if (member.letters) {
    return member.letters.slice(0, 2).toUpperCase();
  }
  return (member.screenName.trim()[0] ?? '?').toUpperCase();
}
