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
