export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
  // Goal cards on Home.
  card: 20,
  // Day tiles in the Home day strip.
  tile: 14,
} as const;

// Minimum tap target for anything pressable.
export const tap = 44 as const;
