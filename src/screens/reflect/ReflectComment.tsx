import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space } from '../../theme';

/**
 * The comment card at the top of the Reflect hub, reflect mode and Wrap up: a label ("Last week") and one line. With Maya off the
 * line is the plain system line; Maya's recap (slice 15) plugs in here with the same props.
 */
export function ReflectComment({
  label,
  text,
  bordered = false,
  tight = false,
}: {
  label: string;
  text: string;
  /** Reflect mode's goal comment: a lavender border and padding 14/16. */
  bordered?: boolean;
  /** Wrap up's comment: padding 14/16, no border. */
  tight?: boolean;
}) {
  return (
    <View style={[styles.card, (bordered || tight) && styles.tight, bordered && styles.bordered]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    padding: space.lg,
  },
  tight: {
    paddingVertical: 14,
    paddingHorizontal: space.lg,
  },
  bordered: {
    borderWidth: 1,
    borderColor: colors.reflectBorder,
  },
  label: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
    marginTop: space.xs,
  },
});
