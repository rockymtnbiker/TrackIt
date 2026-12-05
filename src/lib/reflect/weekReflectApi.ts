import { getAllGoals, getEntries } from '../goalTreeApi';
import { todayLocal, toLocalDateString } from '../localDate';
import { listReflectionHistory } from '../reviewApi';
import { getActiveSettings } from '../settingsApi';
import { getWeekReflection, type WeekReflection } from './weekReflect';

/** Loads his goals, entries and saved reflections, then builds the hub for one week. */
export async function loadWeekReflection(
  userId: string,
  weekStart: string | null,
): Promise<WeekReflection> {
  const [goals, reviews] = await Promise.all([getAllGoals(userId), listReflectionHistory()]);
  const entries = await getEntries(goals.map((goal) => goal.id));
  return getWeekReflection({
    userId,
    goals,
    entries,
    reflections: reviews.map((review) => ({
      weekStart: review.weekStart,
      goalIds: review.goalCheckins.map((checkin) => checkin.goal_id),
      savedOn: review.completedAt ? toLocalDateString(new Date(review.completedAt)) : null,
      changes: Object.fromEntries(
        review.goalCheckins
          .filter((checkin) => checkin.changes != null)
          .map((checkin) => [checkin.goal_id, checkin.changes ?? []]),
      ),
    })),
    weekStart,
    today: todayLocal(),
    weekStartsOn: getActiveSettings().weekStart,
  });
}
