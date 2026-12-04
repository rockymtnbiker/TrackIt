import type { ComponentProps } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export type BadgeIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type BadgeDefinition = {
  key: string;
  name: string;
  hint: string;
  icon: BadgeIcon;
};

export const BADGES: BadgeDefinition[] = [
  {
    key: 'first_step',
    name: 'First log',
    hint: 'First log of anything',
    icon: 'shoe-print',
  },
  {
    key: 'reviewer',
    name: 'Reviewer',
    hint: 'First completed weekly review',
    icon: 'clipboard-check-outline',
  },
  {
    key: 'steady_4',
    name: 'Reflected 4 weeks',
    hint: 'Weekly reviews 4 weeks in a row',
    icon: 'calendar-week',
  },
  {
    key: 'committed_12',
    name: 'Committed',
    hint: 'Weekly reviews 12 weeks in a row',
    icon: 'medal-outline',
  },
  {
    key: 'perfect_week',
    name: 'Perfect Week',
    hint: 'Any week at 100% done',
    icon: 'star-circle',
  },
  {
    key: 'on_a_roll',
    name: '4 weeks on target',
    hint: '4 weeks in a row at 80%+',
    icon: 'target',
  },
  {
    key: 'finisher',
    name: 'Goal achieved',
    hint: 'First goal achieved',
    icon: 'flag-checkered',
  },
  {
    key: 'partnered_up',
    name: 'First partner',
    hint: 'First accepted partner',
    icon: 'account-multiple-check',
  },
  {
    key: 'streak_7',
    name: '7 day streak',
    hint: 'Logged 7 days in a row',
    icon: 'fire',
  },
];

/**
 * The badges version 2 shows (Badges screen and the You card count), in board order. Reviewer,
 * Committed and Perfect Week are still awarded and kept in user_badges, but not shown.
 */
export const SHOWN_BADGE_KEYS = [
  'first_step',
  'streak_7',
  'on_a_roll',
  'steady_4',
  'partnered_up',
  'finisher',
] as const;

/** Days in a row of logging that earn the 7 day streak badge. */
export const DAY_STREAK_BADGE_DAYS = 7;

const BY_KEY = new Map(BADGES.map((badge) => [badge.key, badge]));

/** The shown badges, in board order. */
export function shownBadges(): BadgeDefinition[] {
  return SHOWN_BADGE_KEYS.map((key) => BY_KEY.get(key)).filter(
    (badge): badge is BadgeDefinition => badge != null,
  );
}

/** How many shown badges are earned: the Badges screen's "{N} earned" and the You card count. */
export function countShownEarned(earnedKeys: Iterable<string>): number {
  const earned = new Set(earnedKeys);
  return SHOWN_BADGE_KEYS.filter((key) => earned.has(key)).length;
}

export function badgeByKey(key: string): BadgeDefinition | null {
  return BY_KEY.get(key) ?? null;
}
