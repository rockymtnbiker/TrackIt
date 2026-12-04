import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space } from '../../theme';

/**
 * The comment at the top of the Reflect hub: a label ("Last week") and one line. With Maya off the
 * line is the plain system line; Maya's recap (slice 15) plugs in here with the same props.
 */
export function ReflectComment({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.card}>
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
