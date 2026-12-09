import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PINNED_BOTTOM, PrimaryButton } from '../../components/InviteParts';
import { TimePickerModal } from '../../components/TimePickerModal';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { clockFromDate, dateAtClock } from '../../lib/clock';
import { ensureNotificationPermission, markEveningPromptAsked } from '../../lib/reminders';
import { finishOnboarding } from '../../navigation/onboardingHandoff';
import type { OnboardingStackParamList } from '../../navigation/OnboardingStackNavigator';
import { colors, fonts, space, tap } from '../../theme';
import { formatTime } from '../../utils/formatTime';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'NotifyAsk'>;

/** The ask suggests 8:00 PM; it is saved as the evening check-in time. */
const SUGGESTED_TIME = '20:00:00';

/**
 * Board NotifyAsk, after the first goal (and Share goals for an invited friend). It always shows
 * for a new account; the phone's permission state never decides that. The reminder is
 * the evening check-in (settings checkinTime). "Yes" asks iOS and saves the time even if the
 * person declines, so reminders work once they allow notifications; "Not now" turns it off.
 * Either way Home's own nudge card is marked as asked, so it isn't offered again.
 */
export default function NotifyAskScreen({ route }: Props) {
  const { goalId } = route.params;
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { updateSettings } = useSettings();
  const [time, setTime] = useState(SUGGESTED_TIME);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const bottom = Math.max(insets.bottom, PINNED_BOTTOM);

  const finish = async (remind: boolean) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      if (user?.id) {
        await markEveningPromptAsked(user.id);
      }
      if (remind) {
        // Asks only while the phone's choice is still open: allowed or denied before, no prompt.
        await ensureNotificationPermission();
      }
      await updateSettings({ checkinTime: remind ? time : null });
    } catch (error) {
      console.warn('Could not save the evening reminder', error);
    }
    finishOnboarding(goalId);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.circle}>
            <Ionicons name="notifications-outline" size={44} color={colors.card} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Want a gentle evening nudge?
          </Text>
          <Text style={styles.body}>
            If something&apos;s left on your list, we&apos;ll remind you at the end of the day. You
            can change this anytime.
          </Text>
        </View>
        <Pressable
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={`Reminder time, ${formatTime(dateAtClock(time, 20, 0))}`}
          style={({ pressed }) => [styles.timeRow, pressed && styles.pressed]}
        >
          <Text style={styles.timeLabel}>Reminder time</Text>
          <Text style={styles.timeValue}>{formatTime(dateAtClock(time, 20, 0))}</Text>
        </Pressable>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: bottom }]}>
        <PrimaryButton label="Yes, remind me" onPress={() => void finish(true)} busy={busy} />
        <Pressable
          onPress={() => void finish(false)}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.notNow, pressed && styles.pressed]}
        >
          <Text style={styles.notNowText}>Not now</Text>
        </Pressable>
        <Text style={styles.confirm}>Your phone will ask you to confirm.</Text>
      </View>

      {picking ? (
        <TimePickerModal
          title="Reminder time"
          value={dateAtClock(time, 20, 0)}
          onCancel={() => setPicking(false)}
          onConfirm={(date) => {
            setPicking(false);
            setTime(clockFromDate(date));
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.lg + space.xs,
    paddingTop: tap + 90,
    paddingBottom: space.xl,
  },
  hero: {
    alignItems: 'center',
    paddingHorizontal: space.md,
  },
  circle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 28,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    marginTop: 10,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
    textAlign: 'center',
  },
  timeRow: {
    marginTop: 28,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timeLabel: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  timeValue: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blue,
  },
  footer: {
    paddingHorizontal: space.lg + space.xs,
  },
  notNow: {
    height: 48,
    marginTop: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notNowText: {
    fontSize: 15,
    color: colors.muted,
  },
  confirm: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
