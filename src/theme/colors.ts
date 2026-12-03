// TrackIt version 2 colors. No red anywhere; purple is only for Maya and reflection.
export const colors = {
  bg: '#F3F3F5',
  card: '#FFFFFF',
  text: '#0B0B0C',
  muted: '#6A6A72',
  line: '#E4E4E8',
  fill: '#EBEBEF',

  blue: '#3478F6',
  blueText: '#1F5FD6',
  blueTint: '#E7F0FE',
  blueBorder: '#C5D8FB',

  green: '#1E9E5A',
  greenText: '#167A47',

  amber: '#C9A227',
  amberText: '#9A6700',

  purple: '#A99BFF',
  purpleText: '#5B4BC4',
  purpleTint: '#EFEBFF',
} as const;

export type ColorName = keyof typeof colors;
