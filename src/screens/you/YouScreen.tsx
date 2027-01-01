import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { countShownEarned } from '../../constants/badges';
import { appShareText, shareInviteText } from '../../lib/invitesApi';
import { listEarnedBadges } from '../../lib/badges';
import { getAllGoals } from '../../lib/goalTreeApi';
import { isQuestionnaireSubmitted } from '../../lib/questionnaire';
import { useMyIconLetters } from '../../lib/identity';
import { getMyIdentity } from '../../lib/profileApi';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { ComingSoonTag } from './ComingSoonTag';
import { IconSheet } from './IconSheet';
import { listMyPastGroupGoals } from '../../lib/groupsApi';
import { pastGoals } from './pastGoalText';

type Props = NativeStackScreenProps<YouStackParamList, 'YouMain'>;

/** The feedback card's words, before and after the tester questionnaire was first submitted. */
const FEEDBACK_ASK = {
  title: 'Tell me what you think',
  text: '8 questions, about 5 minutes. Your feedback shapes what I build next.',
  button: 'Give feedback',
};
const FEEDBACK_SENT = {
  title: 'Feedback submitted',
  text: 'Thanks! Have something else to tell me?',
  button: 'Give more feedback',
};

/**
 * You (6): the feedback card (the tester questionnaire), then the icon and name.
 * A top-level tab, so no back arrow, and the bottom bar shows with You active. The icon
 * opens Your icon (66), the name opens Screen name (65), then Past goals, Badges, Learn and
 * Settings. Which screens opened from You keep the bar is set in YouStackNavigator.
 */
export default function YouScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const letters = useMyIconLetters(userId);
  const [screenName, setScreenName] = useState('');
  const [pastCount, setPastCount] = useState<number | null>(null);
  const [badgeCount, setBadgeCount] = useState<number | null>(null);
  /** Null until we know whether the questionnaire was submitted, so the wrong card never flashes. */
  const [feedback, setFeedback] = useState<typeof FEEDBACK_ASK | null>(null);
  const [iconOpen, setIconOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        return;
      }
      let live = true;
      void isQuestionnaireSubmitted(userId)
        .then((submitted) => {
          if (live) {
            setFeedback(submitted ? FEEDBACK_SENT : FEEDBACK_ASK);
          }
        })
        .catch(() => {});
      void getMyIdentity()
        .then((identity) => {
          if (live) {
            setScreenName(identity.screenName || identity.displayName);
          }
        })
        .catch(() => {});
      void Promise.all([getAllGoals(userId), listMyPastGroupGoals()])
        .then(([all, groupEntries]) => {
          if (live) {
            setPastCount(pastGoals(all).length + groupEntries.length);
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
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
      >
        {feedback ? (
          <Pressable
            onPress={() => navigation.navigate('TesterQuestionnaire')}
            accessibilityRole="button"
            accessibilityLabel={`${feedback.title}. ${feedback.text} ${feedback.button}`}
            style={({ pressed }) => [styles.feedback, pressed && styles.pressed]}
          >
            <Text style={styles.feedbackTitle}>{feedback.title}</Text>
            <Text style={styles.feedbackText}>{feedback.text}</Text>
            <View style={styles.feedbackButton}>
              <Text style={styles.feedbackButtonText}>{feedback.button}</Text>
            </View>
          </Pressable>
        ) : null}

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
            icon="share-outline"
            title="Invite a friend to TrackIt"
            sub="Share a link to the app"
            onPress={() => void shareInviteText(appShareText())}
          />
          <YouCard
            icon="settings-outline"
            title="Settings"
            sub="Notifications, Ava, privacy, account"
            onPress={() => navigation.navigate('Settings')}
          />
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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.lg,
    // Same top padding as Home.
    paddingTop: space.sm,
  },
  feedback: {
    borderRadius: radius.card,
    backgroundColor: colors.blue,
    padding: space.lg,
    marginBottom: space.xl,
  },
  feedbackTitle: {
    fontSize: 20,
    fontWeight: fonts.bold,
    color: colors.card,
  },
  feedbackText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.card,
    marginTop: space.xs,
  },
  feedbackButton: {
    alignSelf: 'flex-start',
    minHeight: tap,
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    marginTop: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
  },
  feedbackButtonText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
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
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space.lg,
  },
  pressed: {
    opacity: 0.7,
  },
});
