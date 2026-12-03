import type { TextStyle } from 'react-native';

// Dec 3: the app uses the iOS system font (not Inter or Space Grotesk). No fontFamily is set
// anywhere; weight comes from fontWeight. Spread a weight into a style: { fontWeight: fonts.semibold }.
export const fonts = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

/**
 * Type scale, taken from the Home and Goal boards on the canvas (sizes, weights and line heights
 * only; the boards' fonts are not used). It may be extended as more screens are built.
 * Spread a token into a style: { ...text.rowTitle, color: colors.text }.
 * Number tokens use tabular digits so they do not shift as they change.
 */
export const text = {
  screenTitle: { fontWeight: fonts.bold, fontSize: 28, lineHeight: 32 },
  bigNumber: { fontWeight: fonts.bold, fontSize: 48, fontVariant: ['tabular-nums'] },
  statNumber: { fontWeight: fonts.bold, fontSize: 22, fontVariant: ['tabular-nums'] },
  dayNumber: {
    fontWeight: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    fontVariant: ['tabular-nums'],
  },
  rowTitle: { fontWeight: fonts.semibold, fontSize: 15, lineHeight: 20 },
  body: { fontWeight: fonts.medium, fontSize: 14, lineHeight: 19 },
  rowSub: { fontWeight: fonts.regular, fontSize: 13, lineHeight: 18 },
  label: { fontWeight: fonts.medium, fontSize: 12, lineHeight: 16 },
  tab: { fontWeight: fonts.semibold, fontSize: 13 },
  button: { fontWeight: fonts.semibold, fontSize: 16 },
  pill: { fontWeight: fonts.semibold, fontSize: 14 },
} satisfies Record<string, TextStyle>;
