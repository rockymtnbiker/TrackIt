import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { GoalsStackParamList } from '../../navigation/GoalsStackNavigator';
import { leaveGoalFlow } from '../../navigation/leaveGoalFlow';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<GoalsStackParamList, 'GoalClosed'>;

/**
 * Goal closed, with Maya (11b). Shown only after a "stuck" reason and with Maya on; the goal is
 * already closed. Maya's conversation comes in slice 15, so "Talk it through" says Coming soon.
 * Not now (and back) should go to Past goals; until Past goals exists (9b) they go Home.
 */
export default function GoalClosedScreen({ route }: Props) {
  const { title } = route.params;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const insets = useSafeAreaInsets();

  // TODO 9b: go to Past goals instead of Home.
  const toPastGoals = () => leaveGoalFlow(navigation, 'home');

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Pressable
        onPress={toPastGoals}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={22} color={colors.text} />
      </Pressable>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Goal closed
        </Text>
        <Text style={styles.body}>
          {title || 'Untitled'} is in Past goals. Your steps are saved with it.
        </Text>
        <View style={styles.mayaCard}>
          <View style={styles.mayaHeader}>
            <View style={styles.mayaIcon}>
              <Ionicons name="sparkles" size={16} color={colors.purpleText} />
            </View>
            <Text style={styles.mayaName}>Maya</Text>
          </View>
          <Text style={styles.mayaText}>
            {
              "Sometimes finishing a goal just doesn't seem to make sense anymore. Want to talk through what changed or what got in the way? Let's figure out a better path forward."
            }
          </Text>
        </View>
        <Pressable
          onPress={() =>
            Alert.alert('Coming soon', 'Talking it through with Maya comes in a later update.', [
              { text: 'OK', onPress: toPastGoals },
            ])
          }
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        >
          <Text style={styles.primaryText}>Talk it through with Maya</Text>
        </Pressable>
        <Pressable
          onPress={toPastGoals}
          accessibilityRole="button"
          style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
        >
          <Text style={styles.quietText}>Not now</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.lg,
    marginTop: space.sm,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
  },
  title: {
    fontSize: 32,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.muted,
    marginTop: space.sm,
  },
  mayaCard: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    padding: space.lg,
    marginTop: space.xl,
  },
  mayaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: space.sm,
  },
  mayaIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.purpleTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mayaName: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
  },
  mayaText: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  primary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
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
  pressed: {
    opacity: 0.7,
  },
});
