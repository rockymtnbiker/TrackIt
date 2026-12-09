import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShareToggle, useSharing } from '../components/ShareSheets';
import { shareKey } from '../lib/sharing';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap } from '../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'ShareGoals'>;

const DONE_HEIGHT = 56;
const DONE_BOTTOM = 24;

/**
 * Per-partner share screen (board ShareGoals): my Active and Not started goals, each with a toggle
 * that writes at once. From "Change what you share with Sam" it is titled "What you share with Sam"; the
 * first time a partner connects (slice 12d) it is "Share with Sam?" and can offer "Share nothing for
 * now". Task screen: no bar, back circle, Done pinned at the bottom.
 */
export default function ShareGoalsScreen({ navigation, route }: Props) {
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  return (
    <ShareGoalsView
      {...route.params}
      onBack={() => navigation.goBack()}
      onDone={() => navigation.goBack()}
    />
  );
}

/**
 * The share screen itself, shared by People (above) and onboarding. Without onBack there is no
 * back circle (onboarding, board ShareGoals). Done and "Share nothing for now" both call onDone.
 */
export function ShareGoalsView({
  partnerId,
  name,
  firstTime = false,
  showShareNothing = false,
  onBack,
  onDone,
}: {
  partnerId: string;
  name: string;
  firstTime?: boolean;
  showShareNothing?: boolean;
  onBack?: () => void;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { data, loading, loadError, saving, toggle } = useSharing();
  const partner = data.partners.find((item) => item.id === partnerId);
  const blocked = partner?.blockedByMe === true;
  const bottom = Math.max(insets.bottom, DONE_BOTTOM);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottom + DONE_HEIGHT + space.xl + (showShareNothing ? tap : 0) },
        ]}
      >
        <Text style={styles.title} accessibilityRole="header">
          {firstTime ? `Share with ${name}?` : `What you share with ${name}`}
        </Text>
        <Text style={styles.lead}>
          {name} will see only what you switch on. {name} can support you and chat with you. You can
          change this any time.
        </Text>

        <Text style={styles.section}>YOUR GOALS</Text>
        {loading ? <ActivityIndicator color={colors.muted} style={styles.spinner} /> : null}
        {loadError ? <Text style={styles.empty}>{loadError}</Text> : null}
        {!loading && !loadError && data.goals.length === 0 ? (
          <Text style={styles.empty}>Add a goal to share it.</Text>
        ) : null}
        {data.goals.map((goal) => {
          const key = shareKey(goal.id, partnerId);
          return (
            <View key={goal.id} style={styles.row}>
              <Text style={styles.goalTitle} numberOfLines={2}>
                {goal.title || 'Untitled'}
              </Text>
              <ShareToggle
                value={data.shared.has(key)}
                disabled={blocked || saving.has(key)}
                label={`Share ${goal.title || 'Untitled'} with ${name}`}
                onChange={(next) => void toggle(goal.id, partnerId, next)}
              />
            </View>
          );
        })}
        <Text style={styles.footer}>{name} shares goals with you the same way.</Text>
      </ScrollView>

      <View style={[styles.doneWrap, { bottom }]}>
        <Pressable
          onPress={onDone}
          accessibilityRole="button"
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
        {showShareNothing ? (
          <Pressable
            onPress={onDone}
            accessibilityRole="button"
            style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
          >
            <Text style={styles.skipText}>Share nothing for now</Text>
          </Pressable>
        ) : null}
      </View>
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
  spacer: {
    height: tap,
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
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.sm,
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
    marginTop: space.xl,
    marginBottom: space.xs,
    marginLeft: space.xs,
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
    minHeight: 64,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  goalTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  footer: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.lg,
    marginHorizontal: space.xs,
  },
  doneWrap: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
  },
  done: {
    height: DONE_HEIGHT,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  skip: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 14,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
