// TrackIt version 2 colors. No red anywhere; purple is only for Maya and reflection.
export const colors = {
  bg: '#F3F3F5',
  card: '#FFFFFF',
  text: '#0B0B0C',
  muted: '#6A6A72',
  line: '#E4E4E8',
  /** Open circles and dashed add rows (boards 8, 51). */
  outline: '#C9C9CF',
  fill: '#EBEBEF',
  /** Between rows inside one card (board ReflectWrapOff). */
  divider: '#F0F0F3',

  blue: '#3478F6',
  blueText: '#1F5FD6',
  blueTint: '#E7F0FE',
  blueBorder: '#C5D8FB',
  /** Person avatars (People and Partner boards). */
  avatar: '#CFE0FD',
  /** Your own row on Who did what (board GroupWho). */
  youTint: '#EEF4FF',

  green: '#1E9E5A',
  greenText: '#167A47',
  /** Week pill when the target was met (board 7). */
  greenTint: '#E6F6EC',
  /** On target pill on the Reflect hub (board ReflectOff), with greenText. */
  onTargetTint: '#E3F4EA',

  amber: '#C9A227',
  amberText: '#9A6700',
  /** Week pill when a finished week fell short (board 7). */
  amberTint: '#FFF3D9',
  /** Behind pill on the Reflect hub (board ReflectOff), with amberText. */
  behindTint: '#FDF3DC',

  purple: '#A99BFF',
  purpleText: '#5B4BC4',
  purpleTint: '#EFEBFF',
  /** Reflect mode (boards ReflectGoalOff, ReflectGoalSteps): page, band pill and card border. */
  reflectBg: '#F1EFFA',
  reflectBand: '#E6E0FF',
  reflectBorder: '#D9D2FF',
  /** Progress bar fill below target (board ReflectGoalOff). */
  amberFill: '#F2B84B',
} as const;

export type ColorName = keyof typeof colors;
