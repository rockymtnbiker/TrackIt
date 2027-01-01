import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useUnder13Notice } from '../lib/ageGate';
import { getMyProfile } from '../lib/profileApi';
import Under13Screen from '../screens/onboarding/Under13Screen';
import { openDoToday, openTappedQuestionnaire } from '../lib/reminders';
import { getMyConnections } from '../lib/communityApi';
import { CommonActions } from '@react-navigation/native';
import {
  clearOnboardingHandoff,
  setOnboardingFinishedHandler,
  takeFreshGoalId,
  takeGroupLanding,
  takePartnerLanding,
  type PartnerLanding,
} from './onboardingHandoff';
import { navigationRef } from './navigationRef';
import AuthStackNavigator from './AuthStackNavigator';
import OnboardingStackNavigator from './OnboardingStackNavigator';
import TabNavigator from './TabNavigator';

type Gate = {
  userId: string;
  onboarded: boolean;
};

export default function RootNavigator() {
  const { session, loading } = useAuth();
  const userId = session?.user.id ?? null;
  const [gate, setGate] = useState<Gate | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const under13Notice = useUnder13Notice();

  useEffect(() => {
    if (!userId) {
      clearOnboardingHandoff();
      setGate(null);
      setProfileError(null);
      return;
    }

    let cancelled = false;
    setProfileError(null);
    getMyProfile()
      .then((profile) => {
        if (cancelled) {
          return;
        }
        setGate((current) => {
          if (current?.userId === userId && current.onboarded) {
            return current;
          }
          return { userId, onboarded: profile.onboardedAt != null };
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setProfileError(error instanceof Error && error.message ? error.message : 'Could not load your profile.');
      });

    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  useEffect(() => {
    if (!userId) {
      setOnboardingFinishedHandler(null);
      return;
    }
    setOnboardingFinishedHandler(() => {
      setGate({ userId, onboarded: true });
    });
    return () => {
      setOnboardingFinishedHandler(null);
    };
  }, [userId]);

  if (loading || (userId && !profileError && gate?.userId !== userId)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#007aff" />
      </View>
    );
  }

  // Screen 33 covers everything after an under-13 birthdate (the person is already signed out).
  if (under13Notice) {
    return <Under13Screen />;
  }

  if (!session) {
    return <AuthStackNavigator />;
  }

  if (profileError && gate?.userId !== userId) {
    return (
      <View style={styles.loading}>
        <Text style={styles.error}>{profileError}</Text>
        <Pressable
          onPress={() => setReloadKey((key) => key + 1)}
          style={styles.retry}
          accessibilityRole="button"
          accessibilityLabel="Try again"
        >
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (!gate?.onboarded) {
    return <OnboardingStackNavigator />;
  }

  return <OnboardedApp />;
}

function OnboardedApp() {
  useEffect(() => {
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      if (cancelled) {
        return;
      }
      openLanding();
      openTappedQuestionnaire();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, []);

  return <TabNavigator />;
}

/** Where onboarding ends, when it just did. */
function openLanding(): void {
  const group = takeGroupLanding();
  if (group) {
    // Slice 14c: a new user who joined a group ends onboarding on its home.
    takeFreshGoalId();
    openGroup(group.groupId);
    return;
  }
  const landing = takePartnerLanding();
  if (landing) {
    // An invited friend's onboarding ends on their new partner's screen.
    takeFreshGoalId();
    void openPartner(landing);
    return;
  }
  const goalId = takeFreshGoalId();
  if (goalId) {
    openDoToday(goalId);
  }
}

/** People, then the home of the group joined during onboarding. */
function openGroup(groupId: string): void {
  if (!navigationRef.isReady()) {
    return;
  }
  navigationRef.dispatch(
    CommonActions.navigate({
      name: 'Community',
      params: { screen: 'Group', initial: false, params: { groupId } },
    }),
  );
}

/** People, then the Partner screen for the partner accepted during onboarding. */
async function openPartner(landing: PartnerLanding): Promise<void> {
  const connections = await getMyConnections().catch(() => []);
  const connection = connections.find(
    (item) => item.status.toLowerCase() === 'accepted' && item.partnerId === landing.partnerId,
  );
  if (!navigationRef.isReady()) {
    return;
  }
  navigationRef.dispatch(
    CommonActions.navigate({
      name: 'Community',
      params: connection
        ? {
            screen: 'Partner',
            initial: false,
            params: {
              connectionId: connection.id,
              name: landing.name,
              partnerId: connection.partnerId,
            },
          }
        : { screen: 'CommunityMain' },
    }),
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f2f2f7',
    padding: 24,
  },
  error: {
    fontSize: 15,
    lineHeight: 21,
    color: '#c62828',
    textAlign: 'center',
    marginBottom: 16,
  },
  retry: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#007aff',
  },
  retryText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
});
