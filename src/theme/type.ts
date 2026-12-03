// Font family names, exactly as App.tsx registers them with useFonts.
// If a font fails to load, the app falls back to the system font.
export const fonts = {
  body: {
    regular: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semibold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
  },
  display: {
    medium: 'SpaceGrotesk_500Medium',
    bold: 'SpaceGrotesk_700Bold',
  },
} as const;

/**
 * Type scale, taken from the Home and Goal boards on the canvas. It may be extended as more
 * screens are built. Spread a token into a style: { ...text.rowTitle, color: colors.text }.
 */
export const text = {
  screenTitle: { fontFamily: fonts.display.bold, fontSize: 28, lineHeight: 32 },
  bigNumber: { fontFamily: fonts.display.bold, fontSize: 48 },
  statNumber: { fontFamily: fonts.display.bold, fontSize: 22 },
  dayNumber: { fontFamily: fonts.display.bold, fontSize: 18, lineHeight: 22 },
  rowTitle: { fontFamily: fonts.body.semibold, fontSize: 15, lineHeight: 20 },
  body: { fontFamily: fonts.body.medium, fontSize: 14, lineHeight: 19 },
  rowSub: { fontFamily: fonts.body.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.body.medium, fontSize: 12, lineHeight: 16 },
  tab: { fontFamily: fonts.body.semibold, fontSize: 13 },
  button: { fontFamily: fonts.body.semibold, fontSize: 16 },
  pill: { fontFamily: fonts.body.semibold, fontSize: 14 },
} as const;
