/**
 * Saves still on their way (the goal Details tab saves when he leaves it). Screens that reload
 * goals on return wait for these first, so Back shows the new name at once. A failed save still
 * settles, so a reload never waits forever on it; the save shows its own "Try again" alert.
 */
const pending = new Set<Promise<unknown>>();

export function trackGoalSave<T>(save: Promise<T>): Promise<T> {
  const settled = save.then(
    () => undefined,
    () => undefined,
  );
  pending.add(settled);
  void settled.then(() => pending.delete(settled));
  return save;
}

/**
 * Resolves once every save started so far has finished or failed. Waits one tick first, so a
 * save started by the screen being left (its blur) is counted even if this screen's focus ran first.
 */
export async function waitForGoalSaves(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  while (pending.size > 0) {
    await Promise.all([...pending]);
  }
}
