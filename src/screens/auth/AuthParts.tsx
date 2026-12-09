import { useState, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackCircle, PINNED_BOTTOM } from '../../components/InviteParts';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { colors, fonts, space } from '../../theme';

/** Shared pieces of the sign-up and log-in screens (boards SignUp and EmailSignUp). */

/** The "TrackIt" wordmark: 20 bold, blue on Sign up, ink on the screen-name step. */
export function Wordmark({ tone = 'blue' }: { tone?: 'blue' | 'ink' }) {
  return (
    <Text
      style={[styles.wordmark, { color: tone === 'blue' ? colors.blue : colors.text }]}
      accessibilityRole="header"
    >
      TrackIt
    </Text>
  );
}

/** A labeled field from the EmailSignUp board: label 12 muted, field 56 high, radius 16. */
export function AuthField({
  label,
  ...input
}: { label: string } & Omit<TextInputProps, 'style'>) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...input}
        onFocus={(event) => {
          setFocused(true);
          input.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          input.onBlur?.(event);
        }}
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        style={[styles.field, focused && styles.fieldFocused]}
      />
    </View>
  );
}

/**
 * Task-screen frame for the auth screens: an optional back circle, scrolling content and the
 * buttons pinned at the bottom (above the keyboard when it is open).
 */
export function AuthFrame({
  onBack,
  children,
  footer,
}: {
  onBack?: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        {onBack ? <BackCircle onPress={onBack} /> : <View style={styles.topSpacer} />}
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {children}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, PINNED_BOTTOM) }]}>
        {footer}
      </View>
    </KeyboardSafe>
  );
}

export const authText = StyleSheet.create({
  title: {
    fontSize: 28,
    lineHeight: 32,
    fontWeight: fonts.bold,
    color: colors.text,
    marginTop: space.lg,
  },
  lead: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 6,
  },
  note: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.md,
  },
  /** A problem or notice: ink, never red. */
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    marginTop: space.md,
  },
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg + space.xs,
  },
  topSpacer: {
    height: 44,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: space.lg + space.xs,
    paddingBottom: space.xl,
  },
  footer: {
    paddingHorizontal: space.lg + space.xs,
  },
  wordmark: {
    fontSize: 20,
    fontWeight: fonts.bold,
    marginTop: space.lg + space.xs,
  },
  fieldWrap: {
    marginTop: space.lg,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginBottom: 6,
  },
  field: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  fieldFocused: {
    borderWidth: 1.5,
    borderColor: colors.blue,
  },
});
