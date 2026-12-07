import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GoalShareSheet, useInviteFromSheet, useSharing } from '../components/ShareSheets';
import { shareKey } from '../lib/sharing';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'Sharing'>;

/**
 * Sharing (board Sharing), from People's Sharing pill: each Active or Not started goal with who
 * sees it. A row opens the per-goal share sheet. Browse screen: the bar stays, with a back circle.
 */
export default function SharingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { data, loading, loadError, saving, toggle } = useSharing();
  const [openGoalId, setOpenGoalId] = useState<string | null>(null);
  // "+ Invite a partner" in the sheet: back from Invite a partner, the same goal's sheet opens again.
  const inviteGoalId = useRef<string | null>(null);
  const markInvite = useInviteFromSheet(() => setOpenGoalId(inviteGoalId.current));

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const openGoal = data.goals.find((goal) => goal.id === openGoalId) ?? null;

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
          Sharing
        </Text>
        <Text style={styles.lead}>Choose who can see each of your goals.</Text>

        {loading ? <ActivityIndicator color={colors.muted} style={styles.spinner} /> : null}
        {loadError ? <Text style={styles.empty}>{loadError}</Text> : null}

        {!loading && data.partners.length === 0 ? (
          <View style={styles.inviteRow}>
            <Text style={styles.inviteText}>Invite a partner to share goals.</Text>
            <Pressable
              onPress={() => navigation.navigate('InvitePartner')}
              accessibilityRole="button"
              accessibilityLabel="Invite a partner"
              style={({ pressed }) => [styles.pillTap, pressed && styles.pressed]}
            >
              <View style={styles.pill}>
                <Text style={styles.pillText}>Invite</Text>
              </View>
            </Pressable>
          </View>
        ) : null}
        {!loading && !loadError && data.goals.length === 0 ? (
          <Text style={styles.empty}>Add a goal to share it.</Text>
        ) : null}

        {data.goals.map((goal) => {
          const names = data.partners
            .filter((partner) => data.shared.has(shareKey(goal.id, partner.id)))
            .map((partner) => partner.name);
          const who = names.length > 0 ? names.join(', ') : 'Not shared';
          return (
            <Pressable
              key={goal.id}
              onPress={() => setOpenGoalId(goal.id)}
              accessibilityRole="button"
              accessibilityLabel={`${goal.title || 'Untitled'}, ${who}`}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.rowText}>
                <Text style={styles.goalTitle} numberOfLines={2}>
                  {goal.title || 'Untitled'}
                </Text>
                <Text style={styles.who} numberOfLines={1}>
                  {who}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          );
        })}
      </ScrollView>

      <GoalShareSheet
        visible={openGoal != null}
        goalId={openGoal?.id ?? null}
        goalTitle={openGoal?.title ?? ''}
        data={data}
        saving={saving}
        onToggle={(goalId, partnerId, on) => void toggle(goalId, partnerId, on)}
        onClose={() => setOpenGoalId(null)}
        onInvite={() => {
          inviteGoalId.current = openGoalId;
          markInvite();
          setOpenGoalId(null);
          navigation.navigate('InvitePartner', { returnTo: 'back' });
        }}
      />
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
  lead: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 6,
    marginBottom: space.sm,
  },
  spinner: {
    marginVertical: space.lg,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.sm,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xs,
  },
  inviteText: {
    flex: 1,
    fontSize: 14,
    color: colors.muted,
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
  row: {
    minHeight: 64,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  rowText: {
    flex: 1,
  },
  goalTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  who: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
