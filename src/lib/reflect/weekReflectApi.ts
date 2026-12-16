import type { Goal, GoalEntry } from '../../types/goal';
import { getAllGoals, getEntries } from '../goalTreeApi';
import { todayLocal, toLocalDateString } from '../localDate';
import { listReflectionHistory, type WeekReview } from '../reviewApi';
import { getActiveSettings } from '../settingsApi';
import { getWeekReflection, type SavedReflection, type WeekReflection } from './weekReflect';

export function savedReflectionsOf(reviews: WeekReview[]): SavedReflection[] {
  return reviews.map((review) => ({
    weekStart: review.weekStart,
    goalIds: review.goalCheckins.map((checkin) => checkin.goal_id),
    savedOn: review.completedAt ? toLocalDateString(new Date(review.completedAt)) : null,
    changes: Object.fromEntries(
      review.goalCheckins
        .filter((checkin) => checkin.changes != null)
        .map((checkin) => [checkin.goal_id, checkin.changes ?? []]),
    ),
  }));
}

export type ReflectData = {
  goals: Goal[];
  entries: GoalEntry[];
  reflections: SavedReflection[];
};

/** His goals, every entry and his saved reflections (the Progress tab and the reflect screen). */
export async function loadReflectData(userId: string): Promise<ReflectData> {
  const [goals, reviews] = await Promise.all([getAllGoals(userId), listReflectionHistory()]);
  const entries = await getEntries(goals.map((goal) => goal.id));
  return { goals, entries, reflections: savedReflectionsOf(reviews) };
}

/** Loads his goals, entries and saved reflections, then builds the reflect screen for one week. */
export async function loadWeekReflection(
  userId: string,
  weekStart: string | null,
): Promise<WeekReflection> {
  const data = await loadReflectData(userId);
  return getWeekReflection({
    userId,
    ...data,
    weekStart,
    today: todayLocal(),
    weekStartsOn: getActiveSettings().weekStart,
  });
}
