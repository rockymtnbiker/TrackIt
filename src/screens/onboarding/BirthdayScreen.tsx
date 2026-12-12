import DateTimePicker from '@react-native-community/datetimepicker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ONBOARDING } from '../../constants/onboarding';
import { useAuth } from '../../context/AuthContext';
import {
  ageOn,
  ageRangeForAge,
  blockUnder13ForSession,
  isUnder13BlockedThisSession,
} from '../../lib/ageGate';
import { saveBirthdate } from '../../lib/profileApi';
import type { OnboardingStackParamList } from '../../navigation/OnboardingStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { toDateString } from '../../utils/date';
import { OnboardingButton, OnboardingFrame } from './OnboardingFrame';
import {
  clearOnboardingHandoff,
  getPendingGroupInvite,
  getPendingInvite,
} from '../../navigation/onboardingHandoff';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Birthday'>;

const copy = ONBOARDING.birthday;

const EARLIEST = new Date(1900, 0, 1);
// The wheel starts here but Continue stays off until the person moves it,
// so nobody signs up with a date they didn't choose.
const START = new Date(new Date().getFullYear() - 20, 0, 1);

/**
 * Board 32. Neutral: no age cutoff is mentioned before asking.
 * Under 13: nothing is saved, the person is signed out and screen 33 shows (see lib/ageGate).
 */
export default function BirthdayScreen({ navigation }: Props) {
  const { signOut } = useAuth();
  const [date, setDate] = useState(START);
  const [picked, setPicked] = useState(false);
  const [androidOpen, setAndroidOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = new Date();

  const stopUnder13 = () => {
    blockUnder13ForSession();
    // Under 13 never reaches Accept: drop any invite code held from the step before.
    clearOnboardingHandoff();
    // TODO slice 16: delete this auth user when the delete-account function exists.
    void signOut();
  };

  // While the app stays open after an under-13 date, this step shows screen 33 again.
  useEffect(() => {
    if (isUnder13BlockedThisSession()) {
      stopUnder13();
    }
    // Runs once when the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (next: Date | undefined) => {
    if (!next) {
      return;
    }
    setDate(next);
    setPicked(true);
    setError(null);
  };

  const save = async () => {
    if (!picked || saving) {
      return;
    }
    const age = ageOn(date, today);
    if (age < 13) {
      stopUnder13();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveBirthdate(
        toDateString(date.getFullYear(), date.getMonth(), date.getDate()),
        ageRangeForAge(age),
      );
      // An invited friend accepts next (How it works is skipped for them).
      navigation.navigate(
        getPendingInvite() ? 'InviteAccept' : getPendingGroupInvite() ? 'GroupJoin' : 'HowItWorks',
      );
    } catch {
      setError(copy.saveError);
    } finally {
      setSaving(false);
    }
  };

  const label = date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <OnboardingFrame
      step={1}
      footer={
        <OnboardingButton
          label={copy.next}
          onPress={() => void save()}
          disabled={!picked || saving}
        />
      }
    >
      <View style={styles.body}>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.reason}>{copy.reason}</Text>
        {Platform.OS === 'ios' ? (
          <View style={styles.wheelCard}>
            <DateTimePicker
              value={date}
              mode="date"
              display="spinner"
              themeVariant="light"
              textColor={colors.text}
              minimumDate={EARLIEST}
              maximumDate={today}
              onChange={(_event, next) => choose(next)}
              accessibilityLabel={copy.choose}
            />
          </View>
        ) : (
          <>
            <Pressable
              onPress={() => setAndroidOpen(true)}
              style={styles.androidField}
              accessibilityRole="button"
              accessibilityLabel={copy.choose}
            >
              <Text style={[styles.androidText, !picked && styles.androidPlaceholder]}>
                {picked ? label : copy.choose}
              </Text>
            </Pressable>
            {androidOpen ? (
              <DateTimePicker
                value={date}
                mode="date"
                display="spinner"
                minimumDate={EARLIEST}
                maximumDate={today}
                onChange={(event, next) => {
                  setAndroidOpen(false);
                  if (event.type === 'set') {
                    choose(next);
                  }
                }}
              />
            ) : null}
          </>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {saving ? <ActivityIndicator color={colors.blue} /> : null}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: space.md,
  },
  title: {
    fontWeight: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text,
    textAlign: 'center',
  },
  reason: {
    fontWeight: fonts.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: space.sm,
  },
  wheelCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    alignItems: 'center',
    overflow: 'hidden',
  },
  androidField: {
    minHeight: tap + 6,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.md + 2,
    justifyContent: 'center',
  },
  androidText: {
    fontWeight: fonts.regular,
    fontSize: 17,
    color: colors.text,
  },
  androidPlaceholder: {
    color: colors.muted,
  },
  error: {
    fontWeight: fonts.medium,
    fontSize: 14,
    color: colors.amberText,
    textAlign: 'center',
  },
});
