import { supabase } from './supabase';

/**
 * Slice B: one-time notices for a partner when a goal shared with them takes its group goal's
 * name, goes back to its own name, or the group goal is renamed by an admin. Never says which group.
 */
export type GoalNameNotice = {
  id: string;
  kind: 'connected' | 'disconnected' | 'group_renamed';
  goalId: string;
  ownerName: string;
  oldTitle: string;
  newTitle: string;
};

type NoticeRow = {
  id?: string;
  kind?: string;
  goal_id?: string;
  owner_name?: string;
  old_title?: string;
  new_title?: string;
};

/** Unseen notices, oldest first. Empty before the migration is run. */
export async function getGoalNameNotices(): Promise<GoalNameNotice[]> {
  const { data, error } = await supabase.rpc('get_goal_name_notices');
  if (error || !Array.isArray(data)) {
    return [];
  }
  return (data as NoticeRow[])
    .filter(
      (row): row is Required<NoticeRow> =>
        Boolean(row.id && row.goal_id) &&
        (row.kind === 'connected' || row.kind === 'disconnected' || row.kind === 'group_renamed'),
    )
    .map((row) => ({
      id: row.id,
      kind: row.kind as GoalNameNotice['kind'],
      goalId: row.goal_id,
      ownerName: row.owner_name || 'Your partner',
      oldTitle: row.old_title ?? '',
      newTitle: row.new_title ?? '',
    }));
}

export async function markGoalNameNoticesSeen(ids: string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  const { error } = await supabase.rpc('mark_goal_name_notices_seen', { p_ids: ids });
  if (error) {
    console.warn('Goal name notices not marked seen', error.message);
  }
}

/** The notice's words. */
export function goalNameNoticeText(notice: GoalNameNotice): string {
  const { ownerName, oldTitle, newTitle } = notice;
  if (notice.kind === 'connected') {
    return `${ownerName} changed the name of their goal from "${oldTitle}" to "${newTitle}". It's now a group goal.`;
  }
  if (notice.kind === 'group_renamed') {
    return `${ownerName}'s group goal was renamed from "${oldTitle}" to "${newTitle}".`;
  }
  return `${ownerName}'s goal "${oldTitle}" is back to its own name, "${newTitle}". It's no longer a group goal.`;
}
