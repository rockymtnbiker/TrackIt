import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ONBOARDING } from '../../constants/onboarding';
import { closeUnder13Notice } from '../../lib/ageGate';
import { colors, fonts, space, tap } from '../../theme';

const copy = ONBOARDING.under13;

/**
 * Board 33. Shown after an under-13 birthdate, once the person is already signed out.
 * No retry: Done goes to the sign-in screen, and the birthday step shows this again
 * until the app is closed (lib/ageGate).
 */
export default function Under13Screen() {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.lg },
      ]}
    >
      <View style={styles.body}>
        <Text style={styles.message} accessibilityRole="header">
          {copy.message}
        </Text>
      </View>
      <Pressable
        onPress={closeUnder13Notice}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={copy.done}
      >
        <Text style={styles.linkText}>{copy.done}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: space.xl,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  message: {
    fontFamily: fonts.display.medium,
    fontSize: 24,
    lineHeight: 32,
    color: colors.text,
    textAlign: 'center',
  },
  link: {
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontFamily: fonts.body.semibold,
    fontSize: 17,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.55,
  },
});
