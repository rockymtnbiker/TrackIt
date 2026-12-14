/** Achieved is stored as 'done' for now; see src/lib/goalStatus.ts. */
export type GoalStatus = 'pending' | 'active' | 'achieved' | 'closed';

/** Close sheet reasons (11), stored in goals.close_reason. */
export type CloseReason = 'not_important' | 'no_progress' | 'no_path' | 'life' | 'replaced' | 'other';

export type RepeatPeriod = 'week' | 'month';

/** One version of a repeating step's target, in effect from effectiveFrom. */
export type GoalTarget = {
  id: string;
  goalId: string;
  userId: string;
  effectiveFrom: string;
  targetAmount: number | null;
  repeatPeriod: RepeatPeriod | null;
  plannedDays: number[] | null;
  timesPerDay: number;
  createdAt: string;
};

export type Goal = {
  id: string;
  userId: string;
  parentId: string | null;
  title: string;
  description: string | null;
  why: string | null;
  category: string | null;
  sortOrder: number;
  status: GoalStatus;
  targetStartDate: string | null;
  targetEndDate: string | null;
  actualStartDate: string | null;
  actualEndDate: string | null;
  createdDate: string;
  unit: string | null;
  targetAmount: number | null;
  repeatPeriod: RepeatPeriod | null;
  plannedDays: number[] | null;
  /** Stored 1–12. Only Daily yes/no steps use a value above 1. */
  timesPerDay: number;
  /** Local time `HH:MM:SS`, or null when this step has no reminder. */
  reminderTime: string | null;
  /** Starter that prefilled this goal, or null when it was written by hand. */
  starterKey: string | null;
  /** One-time progress, 0–100. Null when unset. Repeating steps leave this null. */
  progressPct: number | null;
  /** Oldest first. Absent until the goal tree has been loaded. */
  targetHistory?: GoalTarget[];
  /** Set when this goal tracks a group goal, either as a copy or a connected personal goal. */
  groupGoalId: string | null;
  /** copy = the automatic group copy. connected = a personal goal linked to the group. */
  groupLink: 'copy' | 'connected' | null;
  /** Slice B: the member's own name, kept while the goal is connected (it shows the group's name). */
  ownTitle?: string | null;
  /** Entries on or after this time count toward the group. Null when the goal is not linked. */
  connectedAt: string | null;
  /** When the goal was closed, and why (private to him). Null unless Closed. */
  closedAt: string | null;
  closeReason: CloseReason | null;
  /** Progress % when it was closed (Past goal detail). */
  progressAtClose: number | null;
  /** Set on a step marked "No longer needed" when its goal was achieved. */
  skippedOn: string | null;
};

export type GoalEntry = {
  id: string;
  goalId: string;
  entryDate: string;
  value: number | null;
  createdAt: string;
};
