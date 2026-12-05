import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCommunity } from '../../context/CommunityContext';
import { listBlockedMembers, unblockMember, type BlockedMember } from '../../lib/blocksApi';
import { avatarLetters, blockedSubLine } from '../../lib/partners';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'Blocked'>;

/**
 * Blocked people (board BlockedPeople), from Settings: everyone I blocked, partners and group
 * members alike (user_blocks is shared), each with Unblock. Browse screen: the bar stays, with a
 * back arrow.
 */
export default function BlockedPeopleScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { refreshConnections } = useCommunity();
  const [people, setPeople] = useState<BlockedMember[]>([]);
  const [partnerIds, setPartnerIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [blocked, connections] = await Promise.all([
        listBlockedMembers(),
        refreshConnections().catch(() => []),
      ]);
      setPeople(blocked);
      setPartnerIds(
        new Set(
          connections
            .filter((connection) => connection.status.toLowerCase() === 'accepted')
            .map((connection) => connection.partnerId)
            .filter((id): id is string => id != null),
        ),
      );
    } catch {
      setLoadError("Couldn't load blocked people.");
    } finally {
      setLoading(false);
    }
  }, [refreshConnections]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const unblock = async (person: BlockedMember) => {
    if (busyId) {
      return;
    }
    setBusyId(person.userId);
    try {
      await unblockMember(person.userId);
      setPeople((current) => current.filter((item) => item.userId !== person.userId));
      void refreshConnections().catch(() => undefined);
    } catch (error) {
      Alert.alert(
        'Could not unblock',
        error instanceof Error && error.message ? error.message : 'Please try again.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const today = new Date();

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
          Blocked people
        </Text>
        {loading ? <ActivityIndicator color={colors.muted} style={styles.spinner} /> : null}
        {loadError ? <Text style={styles.empty}>{loadError}</Text> : null}
        {!loading && !loadError && people.length === 0 ? (
          <Text style={styles.empty}>You haven't blocked anyone.</Text>
        ) : null}
        {people.map((person) => {
          const sub = blockedSubLine(partnerIds.has(person.userId), person.createdAt, today);
          return (
            <View
              key={person.userId}
              style={styles.row}
              accessible={false}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {avatarLetters(person.iconLetters, person.displayName)}
                </Text>
              </View>
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>
                  {person.displayName}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {sub}
                </Text>
              </View>
              <Pressable
                onPress={() => void unblock(person)}
                disabled={busyId != null}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${person.displayName}`}
                style={({ pressed }) => [styles.pillTap, (pressed || busyId === person.userId) && styles.pressed]}
              >
                <View style={styles.pill}>
                  <Text style={styles.pillText}>Unblock</Text>
                </View>
              </Pressable>
            </View>
          );
        })}
        <Text style={styles.footer}>
          Unblocking turns messages and sharing back on. Only you can unblock someone you blocked.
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
    marginBottom: space.md,
  },
  spinner: {
    marginVertical: space.lg,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.sm,
    marginLeft: space.xs,
  },
  row: {
    height: 64,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.md,
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: fonts.bold,
    color: colors.muted,
  },
  rowText: {
    flex: 1,
  },
  name: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  sub: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  pillTap: {
    height: tap,
    justifyContent: 'center',
  },
  pill: {
    height: 32,
    borderRadius: 16,
    paddingHorizontal: 14,
    backgroundColor: colors.blueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  footer: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.lg,
    marginHorizontal: space.xs,
  },
  pressed: {
    opacity: 0.7,
  },
});
