import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, space, tap } from '../theme';

/**
 * The version 2 bottom sheet (boards 11, 62, 63, 64): white, radius 28 on top, a 40% scrim,
 * a 40x5 grab bar, a 24/700 title and a 14 muted line under it.
 */
export function BottomSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
  scroll = false,
  scrimOpacity = 0.4,
  avoidKeyboard = false,
  people = false,
  share = false,
}: {
  visible: boolean;
  /** Empty for a sheet that starts with its own content (ChatMessageSheet). */
  title: string;
  subtitle?: string;
  /** Scrim tap and the hardware back. */
  onClose: () => void;
  children: ReactNode;
  /** For a tall sheet (the Close reasons) on a short phone. */
  scroll?: boolean;
  /** Sheet 55 uses a 45% scrim. */
  scrimOpacity?: number;
  /** For a sheet with a text field (Your icon): the sheet rises above the keyboard. */
  avoidKeyboard?: boolean;
  /** The People boards' sheets (PartnerBlock, ReportPerson): a 22/700 title, a 36x5 grab bar and a 14/22 line. */
  people?: boolean;
  /** Board SharePick: a 1px line along the top edge and 12/20 padding. */
  share?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const body = (
    <>
      {title ? (
        <Text style={[styles.title, people && styles.titlePeople]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {subtitle ? <Text style={[styles.subtitle, people && styles.subtitlePeople]}>{subtitle}</Text> : null}
      {children}
    </>
  );
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={avoidKeyboard && Platform.OS === 'ios' ? 'padding' : undefined}
        enabled={avoidKeyboard}
      >
        <Pressable style={[styles.scrim, { opacity: scrimOpacity }]} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[
            styles.sheet,
            share && styles.sheetShare,
            { paddingBottom: insets.bottom + (share ? space.xl : space.lg) },
          ]}
        >
          <View style={[styles.grabBar, people && styles.grabBarPeople]} />
          {scroll ? (
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {body}
            </ScrollView>
          ) : (
            body
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Filled blue pill, 52 tall (the sheet's main button); 56 tall with `large` (sheet 55). */
export function SheetPrimaryButton({
  label,
  onPress,
  disabled = false,
  large = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  large?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.primary,
        large && styles.large,
        disabled && styles.primaryDisabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.primaryText, large && styles.largeText]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Plain 14 muted text button, 44 tall ("Not yet", "Keep it", "Cancel"); with `link`, 14/600 blue
 * (the Cancel on Your icon, 66).
 */
export function SheetQuietButton({
  label,
  onPress,
  link = false,
}: {
  label: string;
  onPress: () => void;
  link?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
    >
      <Text style={[styles.quietText, link && styles.quietLink]}>{label}</Text>
    </Pressable>
  );
}

/** Gray pill, 56 tall, dark 16/600 text: the second choice on sheet 55 ("Not yet"). */
export function SheetSecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
    >
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

/**
 * A radio row (boards 11, 16, 62): 52 tall, radius 16, 1px line border; selected = inset fill,
 * outline border and a blue filled 24px circle with a check.
 */
export function RadioRow({
  label,
  sub,
  selected,
  disabled = false,
  onPress,
}: {
  label: string;
  sub?: string;
  selected: boolean;
  /** Shown dimmed and can't be picked. */
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      style={({ pressed }) => [
        styles.radioRow,
        selected && styles.radioRowSelected,
        disabled && styles.radioDisabled,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.radioText}>
        <Text style={styles.radioLabel} numberOfLines={2}>
          {label}
        </Text>
        {sub ? <Text style={styles.radioSub}>{sub}</Text> : null}
      </View>
      <View style={[styles.radioCircle, selected && styles.radioCircleOn]}>
        {selected ? <Ionicons name="checkmark" size={16} color={colors.card} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.text,
  },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.card,
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
  },
  sheetShare: {
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.line,
    paddingTop: space.md,
    paddingHorizontal: 20,
  },
  grabBar: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.outline,
    marginBottom: space.xl,
  },
  title: {
    fontSize: 24,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  titlePeople: {
    fontSize: 22,
  },
  subtitlePeople: {
    lineHeight: 22,
  },
  grabBarPeople: {
    width: 36,
  },
  subtitle: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.sm,
    marginBottom: space.xl,
  },
  primary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  large: {
    height: 56,
    borderRadius: 28,
  },
  largeText: {
    fontSize: 16,
  },
  secondary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  secondaryText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  primaryDisabled: {
    opacity: 0.4,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  quiet: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xs,
  },
  quietText: {
    fontSize: 14,
    color: colors.muted,
  },
  quietLink: {
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  radioRow: {
    minHeight: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space.sm,
  },
  radioRowSelected: {
    backgroundColor: colors.fill,
    borderColor: colors.outline,
  },
  radioText: {
    flex: 1,
    marginRight: space.md,
  },
  radioLabel: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  radioSub: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  radioDisabled: {
    opacity: 0.4,
  },
  radioCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  pressed: {
    opacity: 0.7,
  },
});
