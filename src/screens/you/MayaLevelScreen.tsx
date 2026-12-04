import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../../context/SettingsContext';
import type { MayaLevel } from '../../lib/settingsApi';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { MAYA_LEVELS } from './mayaLevel';

type Props = NativeStackScreenProps<YouStackParamList, 'MayaLevel'>;

/** Maya (board SettingsMaya): Off, Occasional or Lots, saved as soon as he picks one. */
export default function MayaLevelScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  // This screen keeps the bottom bar (YouStackNavigator), so content clears it.
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings, updateSettings } = useSettings();

  const choose = (mayaLevel: MayaLevel) => {
    if (mayaLevel === settings.mayaLevel) {
      return;
    }
    void updateSettings({ mayaLevel }).catch((error: unknown) => {
      Alert.alert(
        'Could not save',
        error instanceof Error ? error.message : 'Please try again.',
      );
    });
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Maya
        </Text>
        <Text style={styles.helper}>How often should Maya chime in?</Text>
        <View style={styles.cards} accessibilityRole="radiogroup">
          {MAYA_LEVELS.map((level) => {
            const selected = settings.mayaLevel === level.value;
            return (
              <Pressable
                key={level.value}
                onPress={() => choose(level.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${level.label}, ${level.sub}`}
                style={({ pressed }) => [
                  styles.card,
                  selected && styles.cardSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.cardText}>
                  <Text style={styles.cardTitle}>{level.label}</Text>
                  <Text style={styles.cardSub}>{level.sub}</Text>
                </View>
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <Ionicons name="checkmark" size={16} color={colors.card} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.footer}>
          Maya only sees your goals and progress. She never sees chats with people, and her chats are
          not saved.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space.lg,
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  helper: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.xl,
  },
  cards: {
    gap: space.sm,
  },
  card: {
    height: 72,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  cardSelected: {
    backgroundColor: colors.fill,
    borderColor: colors.outline,
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  cardSub: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.blue,
    backgroundColor: colors.blue,
  },
  footer: {
    fontSize: 12,
    color: colors.muted,
    marginTop: space.xl,
  },
  pressed: {
    opacity: 0.7,
  },
});
