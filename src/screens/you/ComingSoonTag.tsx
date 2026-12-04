import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space } from '../../theme';

/** The small gray "Coming soon" tag (boards 6 and 66). */
export function ComingSoonTag() {
  return (
    <View style={styles.tag}>
      <Text style={styles.text}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    borderRadius: radius.pill,
    backgroundColor: colors.line,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
  text: {
    fontSize: 11,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
});
