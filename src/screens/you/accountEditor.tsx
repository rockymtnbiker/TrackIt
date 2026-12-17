import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, space, tap } from '../../theme';

/** Shared frame for Change email and Change password: the back button over the content. */
export function EditorShell({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[editorStyles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={editorStyles.topBar}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [editorStyles.back, pressed && editorStyles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      {children}
    </View>
  );
}

/** The primary button, last in the scroll content (CLAUDE.md). */
export function SaveButton({
  label,
  enabled,
  onPress,
  busy,
}: {
  label: string;
  enabled: boolean;
  onPress: () => void;
  busy?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled, busy: busy != null }}
      style={({ pressed }) => [
        editorStyles.save,
        !enabled && editorStyles.saveOff,
        pressed && editorStyles.pressed,
      ]}
    >
      {busy ?? (
        <Text style={[editorStyles.saveText, !enabled && editorStyles.saveTextOff]}>{label}</Text>
      )}
    </Pressable>
  );
}

export const editorStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space.lg,
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  helper: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.xl,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginBottom: space.xs,
  },
  labelGap: {
    marginTop: space.lg,
  },
  current: {
    fontSize: 16,
    color: colors.text,
    marginBottom: space.xl,
  },
  input: {
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.blue,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  inputProblem: {
    borderColor: colors.amber,
  },
  message: {
    fontSize: 13,
    color: colors.muted,
    marginTop: space.sm,
  },
  messageProblem: {
    color: colors.amberText,
  },
  done: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  save: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  saveOff: {
    backgroundColor: colors.line,
  },
  saveText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  saveTextOff: {
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
