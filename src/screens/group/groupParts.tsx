import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius, space, tap, text } from '../../theme';

/** Shared pieces of the slice 14a group screens (boards Group, GroupGoal, GroupWho). */

export function CircleButton({
  icon,
  label,
  onPress,
  disabled,
  tint = colors.text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Icon color; the admin gear is blue. */
  tint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [parts.circle, pressed && parts.pressed]}
    >
      <Ionicons name={icon} size={22} color={tint} />
    </Pressable>
  );
}

export function PacePill({ onPace }: { onPace: boolean }) {
  return (
    <Text style={[parts.pill, onPace ? parts.pillOn : parts.pillBehind]}>{onPace ? 'On track' : 'Behind'}</Text>
  );
}

/** The pace pill, or nothing when the goal has no pace. */
export function Pace({ onPace }: { onPace: boolean | null }) {
  return onPace == null ? null : <PacePill onPace={onPace} />;
}

/** Marks a group goal draft, which only its creator sees. */
export function DraftPill() {
  return <Text style={[parts.pill, parts.pillDraft]}>Draft</Text>;
}

export function ProgressBar({ pct }: { pct: number }) {
  return (
    <View style={parts.track}>
      <View style={[parts.fill, { width: `${Math.max(0, Math.min(100, pct))}%` }]} />
    </View>
  );
}

export function Initial({ letters, size = 36 }: { letters: string; size?: number }) {
  return (
    <View style={[parts.initial, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[parts.initialText, size < 32 && parts.initialSmall]}>{letters}</Text>
    </View>
  );
}

/** A white row card with an optional left piece, a title and subtitle, and a chevron. */
export function NavRow({
  left,
  title,
  subtitle,
  right,
  onPress,
  label,
  tall,
}: {
  left?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress: () => void;
  label?: string;
  tall?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? (subtitle ? `${title}, ${subtitle}` : title)}
      style={({ pressed }) => [parts.row, tall && parts.rowTall, pressed && parts.pressed]}
    >
      {left}
      <View style={parts.rowText}>
        <Text style={parts.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? <Text style={parts.rowSub}>{subtitle}</Text> : null}
      </View>
      {right}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

export const parts = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    height: tap,
    paddingHorizontal: space.lg + space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  headerSpacer: {
    flex: 1,
  },
  headerNote: {
    ...text.rowSub,
    color: colors.muted,
  },
  content: {
    paddingHorizontal: space.lg + space.xs,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...text.screenTitle,
    color: colors.text,
    marginTop: space.sm,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 6,
  },
  card: {
    marginTop: space.md,
    borderRadius: 24,
    backgroundColor: colors.card,
    padding: space.lg,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    letterSpacing: 0.5,
    color: colors.muted,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bigRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 6,
  },
  big: {
    fontSize: 40,
    lineHeight: 44,
    fontWeight: fonts.bold,
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  bigNote: {
    fontSize: 14,
    color: colors.muted,
  },
  track: {
    marginTop: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.fill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: colors.green,
  },
  pill: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  pillOn: {
    color: colors.greenText,
    backgroundColor: colors.onTargetTint,
  },
  pillBehind: {
    color: colors.amberText,
    backgroundColor: colors.behindTint,
  },
  pillDraft: {
    color: colors.muted,
    backgroundColor: colors.fill,
  },
  initial: {
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: {
    fontSize: 15,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  initialSmall: {
    fontSize: 12,
  },
  row: {
    marginTop: space.sm,
    minHeight: 56,
    paddingLeft: space.md,
    paddingRight: 14,
    paddingVertical: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  rowTall: {
    minHeight: 64,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...text.rowTitle,
    color: colors.text,
  },
  rowSub: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: 2,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.tile,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    ...text.body,
    color: colors.muted,
    marginTop: space.lg,
  },
  retry: {
    minHeight: tap,
    justifyContent: 'center',
  },
  retryText: {
    ...text.rowTitle,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.6,
  },
});
