import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { countShownEarned, shownBadges } from '../../constants/badges';
import { listEarnedBadges } from '../../lib/badges';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'Badges'>;

const SIDE = 20;
const GAP = 10;
const COLUMNS = 3;

/**
 * Badges: the board's six badges, three across. Earned ones are green; the rest are gray at 55%.
 * Only lists badges; they are awarded where logs, reviews and partners are saved.
 */
export default function BadgesScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  // This screen keeps the bottom bar (YouStackNavigator), so content clears it.
  const tabBarHeight = useFloatingTabBarHeight();
  const { width } = useWindowDimensions();
  const [earned, setEarned] = useState<Set<string> | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void listEarnedBadges()
        .then((rows) => {
          if (live) {
            setEarned(new Set(rows.map((row) => row.badgeKey)));
          }
        })
        .catch((error: unknown) => {
          console.warn('Failed to load badges', error);
          if (live) {
            setEarned((current) => current ?? new Set());
          }
        });
      return () => {
        live = false;
      };
    }, []),
  );

  const tileWidth = Math.floor((width - SIDE * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const badges = shownBadges();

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
          Badges
        </Text>
        <Text style={styles.sub}>{earned ? `${countShownEarned(earned)} earned` : ' '}</Text>
        {earned ? (
          <View style={styles.grid}>
            {badges.map((badge) => {
              const isEarned = earned.has(badge.key);
              return (
                <View
                  key={badge.key}
                  accessible
                  accessibilityLabel={`${badge.name}, ${isEarned ? 'earned' : 'not earned yet'}`}
                  style={[styles.tile, { width: tileWidth }, !isEarned && styles.tileLocked]}
                >
                  <View style={[styles.circle, isEarned ? styles.circleEarned : styles.circleLocked]}>
                    <MaterialCommunityIcons
                      name={badge.icon}
                      size={28}
                      color={isEarned ? colors.card : colors.muted}
                    />
                  </View>
                  <Text style={styles.label} numberOfLines={2}>
                    {badge.name}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <ActivityIndicator style={styles.loading} color={colors.muted} />
        )}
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
    paddingHorizontal: SIDE,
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
    paddingHorizontal: SIDE,
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  sub: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.xl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    alignItems: 'center',
    paddingTop: space.lg,
    paddingBottom: space.md,
    paddingHorizontal: space.sm,
    minHeight: 124,
  },
  tileLocked: {
    opacity: 0.55,
  },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleEarned: {
    backgroundColor: colors.green,
  },
  circleLocked: {
    backgroundColor: colors.line,
  },
  label: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
    marginTop: space.sm,
  },
  loading: {
    marginTop: space.xl,
  },
  pressed: {
    opacity: 0.7,
  },
});
