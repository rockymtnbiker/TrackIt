import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PrimaryButton, TextLinkButton } from '../../components/InviteParts';
import { createGoal } from '../../lib/goalTreeApi';
import { newGoalDraft, newGoalFields, WHY_START } from '../../lib/newGoal';
import { markOnboarded } from '../../lib/profileApi';
import { finishOnboarding, getGroupLanding, getPartnerLanding } from '../../navigation/onboardingHandoff';
import type { OnboardingStackParamList } from '../../navigation/OnboardingStackNavigator';
import { colors, fonts, space } from '../../theme';
import { AuthFrame, authText } from '../auth/AuthParts';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'FirstGoal'>;

/** Fixed ideas for now; Maya AI suggestions come later. */
const IDEAS = ['keep up with my kids', 'finish a 10K', 'feel strong and energized'];

/**
 * Boards FirstGoal and FirstGoalInvited: one form for the first goal. The goal is saved the way
 * the Create sheet saves a goal with only a name (repeats weekly, once a week). A new user goes
 * on to the Notification ask; an invited friend to Share goals first. "Skip for now" finishes
 * onboarding with no goal.
 */
export default function FirstGoalScreen({ navigation }: Props) {
  const partner = getPartnerLanding();
  // Slice 14c: a new user who joined a group goes on to the notification ask, then its home.
  const joinedGroup = getGroupLanding();
  const invited = partner != null || joinedGroup != null;
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState(WHY_START);
  const [whyFocused, setWhyFocused] = useState(false);
  const [busy, setBusy] = useState<'create' | 'skip' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canCreate = title.trim().length > 0 && busy == null;

  useLayoutEffect(() => {
    // The invite is already accepted, so an invited friend can't swipe back to Accept either.
    navigation.setOptions({ gestureEnabled: !invited });
  }, [navigation, invited]);

  const pickIdea = (idea: string) => {
    // An idea finishes the sentence: it replaces whatever follows the starting words.
    setWhy(why.startsWith(WHY_START) ? `${WHY_START}${idea}` : `${why.trimEnd()} ${idea}`);
    setMessage(null);
  };

  const create = async () => {
    if (!canCreate) {
      return;
    }
    setBusy('create');
    setMessage(null);
    try {
      const goal = await createGoal(newGoalFields({ ...newGoalDraft(), title, why }));
      await markOnboarded();
      // Reset so back can't return to this form and make the goal twice.
      navigation.reset({
        index: 0,
        routes: [
          partner?.partnerId
            ? {
                name: 'ShareGoals',
                params: { partnerId: partner.partnerId, name: partner.name, goalId: goal.id },
              }
            : { name: 'NotifyAsk', params: { goalId: goal.id } },
        ],
      });
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : 'Could not create that goal.');
      setBusy(null);
    }
  };

  const skip = async () => {
    if (busy != null) {
      return;
    }
    setBusy('skip');
    setMessage(null);
    try {
      await markOnboarded();
      if (joinedGroup) {
        navigation.reset({ index: 0, routes: [{ name: 'NotifyAsk', params: { goalId: null } }] });
        return;
      }
      finishOnboarding(null);
    } catch {
      setMessage('Could not continue. Check your connection and try again.');
      setBusy(null);
    }
  };

  const mayaText = partner
    ? `I'm Maya, your automated assistant. Make your first goal and, if you like, share it with ${partner.name}. A strong reason behind it makes it much easier to stick with.`
    : "I'm Maya, your automated assistant. I'll help you set up this goal so it's clear and doable. A strong reason behind it makes it much easier to stick with.";

  return (
    <AuthFrame
      // The invite is already accepted, so an invited friend can't go back to Accept.
      onBack={!invited && navigation.canGoBack() ? () => navigation.goBack() : undefined}
      footer={
        <View>
          <TextLinkButton
            label="Skip for now"
            muted
            onPress={() => void skip()}
            disabled={busy != null}
          />
          <View style={styles.footerGap} />
          <PrimaryButton
            label="Create goal"
            onPress={() => void create()}
            disabled={!canCreate}
            busy={busy === 'create'}
          />
        </View>
      }
    >
      <Text style={authText.title} accessibilityRole="header">
        What&apos;s one thing you want to work on?
      </Text>

      <View style={styles.maya}>
        <Ionicons name="sparkles" size={16} color={colors.purpleText} style={styles.mayaIcon} />
        <Text style={styles.mayaText}>{mayaText}</Text>
      </View>

      <Text style={[styles.label, styles.firstLabel]}>Your goal</Text>
      <TextInput
        value={title}
        onChangeText={(value) => {
          setTitle(value);
          setMessage(null);
        }}
        placeholder="Run 4 times a week"
        placeholderTextColor={colors.muted}
        returnKeyType="next"
        accessibilityLabel="Your goal"
        style={styles.goalField}
      />

      <Text style={[styles.label, styles.whyLabel]}>Why does this matter? Finish this sentence</Text>
      <TextInput
        value={why}
        onChangeText={setWhy}
        onFocus={() => setWhyFocused(true)}
        onBlur={() => setWhyFocused(false)}
        multiline
        accessibilityLabel="Why does this matter? Finish this sentence"
        style={[styles.whyField, whyFocused && styles.whyFocused]}
      />

      <View style={styles.ideasHead}>
        <Ionicons name="sparkles" size={16} color={colors.purpleText} />
        <Text style={styles.ideasLabel}>Ideas from Maya</Text>
      </View>
      <View style={styles.chips}>
        {IDEAS.map((idea) => (
          <Pressable
            key={idea}
            onPress={() => pickIdea(idea)}
            accessibilityRole="button"
            accessibilityLabel={`Use: ${idea}`}
            style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
          >
            <Text style={styles.chipText}>{idea}</Text>
          </Pressable>
        ))}
      </View>

      {message ? (
        <Text style={authText.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  maya: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 14,
    backgroundColor: colors.purpleTint,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderBottomLeftRadius: 6,
    paddingVertical: space.md,
    paddingHorizontal: 14,
  },
  mayaIcon: {
    marginTop: 2,
  },
  mayaText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginBottom: 5,
  },
  firstLabel: {
    marginTop: space.lg,
  },
  whyLabel: {
    marginTop: 14,
  },
  goalField: {
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  whyField: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingTop: 14,
    paddingBottom: 14,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    textAlignVertical: 'top',
  },
  whyFocused: {
    borderWidth: 1.5,
    borderColor: colors.blue,
  },
  ideasHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: space.md,
  },
  ideasLabel: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: 6,
  },
  chip: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
    color: colors.text,
  },
  footerGap: {
    height: 4,
  },
  pressed: {
    opacity: 0.7,
  },
});
