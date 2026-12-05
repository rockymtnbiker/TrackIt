import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { badgeByKey, SHOWN_BADGE_KEYS } from '../../constants/badges';
import { useSettings } from '../../context/SettingsContext';
import { WEEKDAY_NAMES } from '../../lib/goalDetailText';
import type { TodayStackParamList } from '../../navigation/GoalsStackNavigator';
import { colors, fonts, radius, space } from '../../theme';

type Props = NativeStackScreenProps<TodayStackParamList, 'WeekReflected'>;

const TOP_SPACER = 44;
const BUTTON_HEIGHT = 56;

/**
 * Week reflected (board ReflectDone, Maya off): a check, "Week reflected", when the next
 * reflection is, a card for each badge this Finish earned (in place of the usual popup), and Back
 * to Home, which clears the hub and goal screens off the stack.
 */
export default function WeekReflectedScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const day = WEEKDAY_NAMES[settings.reflectionDay] ?? 'Sunday';
  const shown = new Set<string>(SHOWN_BADGE_KEYS);
  const badges = (route.params?.badgeKeys ?? [])
    .filter((key) => shown.has(key))
    .map(badgeByKey)
    .filter((badge) => badge != null);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + TOP_SPACER + 90,
            paddingBottom: BUTTON_HEIGHT + space.xl + insets.bottom + space.lg,
          },
        ]}
      >
        <Ionicons name="checkmark-circle" size={88} color={colors.green} />
        <Text style={styles.title} accessibilityRole="header">
          Week reflected
        </Text>
        <Text style={styles.sub}>
          Your targets are set for the week ahead. See you {day}.
        </Text>
        {badges.map((badge) => (
          <View key={badge.key} style={styles.badgeCard} accessible accessibilityLabel={`New badge, ${badge.name}`}>
            <View style={styles.badgeIcon}>
              <MaterialCommunityIcons name={badge.icon} size={24} color={colors.purpleText} />
            </View>
            <View style={styles.badgeText}>
              <Text style={styles.badgeLabel}>NEW BADGE</Text>
              <Text style={styles.badgeName}>{badge.name}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={[styles.footer, { bottom: insets.bottom + space.xl }]}>
        <Pressable
          onPress={() => navigation.popToTop()}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>Back to Home</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
  },
  title: {
    fontSize: 32,
    fontWeight: fonts.bold,
    color: colors.text,
    marginTop: 24,
  },
  sub: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
    textAlign: 'center',
    maxWidth: 280,
    marginTop: 10,
  },
  badgeCard: {
    alignSelf: 'stretch',
    marginTop: 32,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  badgeIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.purpleTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    flex: 1,
  },
  badgeLabel: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
    letterSpacing: 0.48,
  },
  badgeName: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginTop: 2,
  },
  footer: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
  },
  button: {
    height: BUTTON_HEIGHT,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
