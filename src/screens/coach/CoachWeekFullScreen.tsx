import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { returnToAvaChat } from '../../navigation/avaChatReturn';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, space, text } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachWeekFull'>;

/**
 * Screen 23c: this week's Level up call times are full (coach_week_full). Done returns to People, or to
 * Ava's goal chat.
 * No "Remind me Monday" yet.
 */
export default function CoachWeekFullScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  // Done is the last item in the scroll; the padding clears the floating bar.
  const bottomPadding = (tabBarHeight > 0 ? tabBarHeight : insets.bottom) + space.xl;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.xxl, paddingBottom: bottomPadding },
      ]}
    >
      <Text style={styles.title} accessibilityRole="header">
        Call times are full this week.
      </Text>
      <Text style={styles.line}>New call times open every Monday.</Text>
      <Pressable
        onPress={() => {
          if (!returnToAvaChat(navigation)) {
            navigation.popToTop();
          }
        }}
        accessibilityRole="button"
        style={({ pressed }) => [styles.done, pressed && styles.pressed]}
      >
        <Text style={styles.doneText}>Done</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  title: {
    ...text.screenTitle,
    color: colors.text,
  },
  line: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.muted,
  },
  done: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  doneText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
