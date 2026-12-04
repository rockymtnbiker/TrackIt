import { Ionicons } from '@expo/vector-icons';
import {
  useFocusEffect,
  useNavigation,
  type NavigationProp,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { countShownEarned } from '../../constants/badges';
import { listEarnedBadges } from '../../lib/badges';
import { getAllGoals } from '../../lib/goalTreeApi';
import { useMyIconLetters } from '../../lib/identity';
import { getMyIdentity } from '../../lib/profileApi';
import type { RootTabParamList } from '../../navigation/TabNavigator';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { ComingSoonTag } from './ComingSoonTag';
import { IconSheet } from './IconSheet';
import { pastGoals } from './pastGoalText';

type Props = NativeStackScreenProps<YouStackParamList, 'YouMain'>;

/**
 * You (6): back arrow and no bottom bar (journey 9). The icon opens Your icon (66), the name opens
 * Screen name (65), then Past goals, Badges, Learn and Settings.
 */
export default function YouScreen({ navigation }: Props) {
  const tabs = useNavigation<NavigationProp<RootTabParamList>>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const letters = useMyIconLetters(userId);
  const [screenName, setScreenName] = useState('');
  const [pastCount, setPastCount] = useState<number | null>(null);
  const [badgeCount, setBadgeCount] = useState<number | null>(null);
  const [iconOpen, setIconOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        return;
      }
      let live = true;
      void getMyIdentity()
        .then((identity) => {
          if (live) {
            setScreenName(identity.screenName || identity.displayName);
          }
        })
        .catch(() => {});
      void getAllGoals(userId)
        .then((all) => {
          if (live) {
            setPastCount(pastGoals(all).length);
          }
        })
        .catch(() => {});
      // Same count as the Badges screen's "{N} earned".
      void listEarnedBadges()
        .then((rows) => {
          if (live) {
            setBadgeCount(countShownEarned(rows.map((row) => row.badgeKey)));
          }
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [userId]),
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => tabs.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Pressable
          onPress={() => setIconOpen(true)}
          disabled={!userId}
          accessibilityRole="button"
          accessibilityLabel={`Your icon, ${letters}. Change`}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
        >
          <Text style={styles.avatarText}>{letters}</Text>
          <View style={styles.editBadge}>
            <Ionicons name="pencil" size={14} color={colors.card} />
          </View>
        </Pressable>

        <Pressable
          onPress={() => navigation.navigate('ScreenName')}
          accessibilityRole="button"
          accessibilityLabel={`Screen name, ${screenName}. Change`}
          style={({ pressed }) => [styles.nameBlock, pressed && styles.pressed]}
        >
          <Text style={styles.name} numberOfLines={1}>
            {screenName || ' '}
          </Text>
          <Text style={styles.nameSub}>Screen name · tap to change</Text>
        </Pressable>

        <View style={styles.cards}>
          <YouCard
            icon="trophy-outline"
            title="Past goals"
            sub="Achieved and closed"
            count={pastCount}
            onPress={() => navigation.navigate('PastGoals')}
          />
          <YouCard
            icon="ribbon-outline"
            title="Badges"
            sub="Earned along the way"
            count={badgeCount}
            onPress={() => navigation.navigate('Badges')}
          />
          <YouCard
            icon="play-circle-outline"
            title="Learn"
            sub="Short videos on setting and reaching goals"
            onPress={() => navigation.navigate('LearnVideos')}
          />
          <YouCard
            icon="settings-outline"
            title="Settings"
            sub="Notifications, Maya, privacy, account"
            onPress={() => navigation.navigate('Settings')}
          />
        </View>

        {/* TEMP: remove when replaced. Version 1's Plan and Reflect, until version 2 replaces them. */}
        <Text style={styles.tempLabel}>TEMP · version 1</Text>
        <View style={styles.tempList}>
          <TempRow label="Plan (version 1)" onPress={() => tabs.navigate('Goals')} />
          <View style={styles.divider} />
          <TempRow label="Reflect (version 1)" onPress={() => tabs.navigate('Dashboard')} />
        </View>
      </ScrollView>
      {userId ? (
        <IconSheet
          visible={iconOpen}
          userId={userId}
          letters={letters}
          onClose={() => setIconOpen(false)}
        />
      ) : null}
    </View>
  );
}

function YouCard({
  icon,
  title,
  sub,
  count,
  comingSoon = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
  count?: number | null;
  comingSoon?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={comingSoon || !onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: comingSoon }}
      accessibilityLabel={`${title}, ${sub}${count != null ? `, ${count}` : ''}${comingSoon ? ', coming soon' : ''}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={comingSoon ? colors.muted : colors.text} />
      <View style={styles.cardText}>
        <Text style={[styles.cardTitle, comingSoon && styles.mutedText]}>{title}</Text>
        <Text style={styles.cardSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {comingSoon ? (
        <ComingSoonTag />
      ) : (
        <>
          {count != null ? <Text style={styles.count}>{count}</Text> : null}
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </>
      )}
    </Pressable>
  );
}

// TEMP: remove when replaced.
function TempRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tempRow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.tempText}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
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
  avatar: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 30,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  editBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.bg,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameBlock: {
    alignItems: 'center',
    minHeight: tap,
    marginTop: space.md,
    marginBottom: space.xl,
  },
  name: {
    fontSize: 26,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  nameSub: {
    fontSize: 14,
    color: colors.muted,
    marginTop: 2,
  },
  cards: {
    gap: space.sm,
  },
  card: {
    height: 64,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  mutedText: {
    color: colors.muted,
  },
  cardSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  count: {
    fontSize: 14,
    color: colors.muted,
  },
  tempLabel: {
    fontSize: 12,
    color: colors.muted,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  tempList: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  tempRow: {
    minHeight: tap + space.sm,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tempText: {
    fontSize: 16,
    color: colors.text,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space.lg,
  },
  pressed: {
    opacity: 0.7,
  },
});
