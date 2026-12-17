import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { User } from '@supabase/supabase-js';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { readFreshUser } from '../../lib/accountAuth';
import { loginMethodLabel, loginMethodOf } from '../../lib/loginMethod';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'Login'>;

/**
 * Settings > Login. Email sign-ins (67): the account email and password, each with Change.
 * Apple or Google only (67a): how they sign in and the account email, with no Change (Apple or
 * Google manages both). The account is re-read on each focus, so an email confirmed from the
 * link shows here, and a change waiting for confirmation keeps the old email with a note.
 */
export default function LoginMethodScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { user } = useAuth();
  const [fresh, setFresh] = useState<User | null>(null);
  const method = loginMethodOf(user);
  const provider = loginMethodLabel(method);
  const sessionEmail = user?.email;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void readFreshUser(sessionEmail).then((next) => {
        if (active && next) {
          setFresh(next);
        }
      });
      return () => {
        active = false;
      };
    }, [sessionEmail]),
  );

  // The session's user updates at once after a change that needs no confirmation; the fresh read
  // catches one confirmed from the link. Use whichever is newer.
  const freshIsNewer =
    fresh != null && (user?.updated_at ?? '') < (fresh.updated_at ?? '');
  const account = freshIsNewer ? fresh : (user ?? fresh);
  const email = account?.email ?? '';
  const pendingEmail = account?.new_email?.trim() || null;

  const back = (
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
  );

  if (method === 'email') {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
        {back}
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
        >
          <Text style={styles.title} accessibilityRole="header">
            Login
          </Text>
          <Text style={styles.lead}>You sign in with your email and password.</Text>

          <View style={styles.card}>
            <View style={styles.editRow}>
              <View style={styles.editCopy}>
                <Text style={styles.rowTitle}>Account email</Text>
                <Text style={[styles.rowValue, styles.email]} numberOfLines={1} ellipsizeMode="middle">
                  {email}
                </Text>
              </View>
              <ChangeButton label="Change email" onPress={() => navigation.navigate('ChangeEmail')} />
            </View>
            {pendingEmail ? (
              <Text style={styles.pending} accessibilityLiveRegion="polite">
                Waiting for you to confirm {pendingEmail}. Check your inbox.
              </Text>
            ) : null}
            <View style={styles.divider} />
            <View style={styles.editRow}>
              <View style={styles.editCopy}>
                <Text style={styles.rowTitle}>Password</Text>
                <Text style={styles.rowValue} accessibilityLabel="Hidden">
                  ••••••••
                </Text>
              </View>
              <ChangeButton
                label="Change password"
                onPress={() => navigation.navigate('ChangePassword')}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      {back}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Login
        </Text>
        <Text style={styles.lead}>You sign in with {provider}.</Text>

        <View style={styles.card}>
          <View style={styles.row} accessibilityLabel={`Signed in with, ${provider}`}>
            <Text style={styles.rowTitle}>Signed in with</Text>
            <Text style={styles.rowValue}>{provider}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row} accessibilityLabel={`Account email, ${email}`}>
            <Text style={styles.rowTitle}>Account email</Text>
            <Text style={[styles.rowValue, styles.email]} numberOfLines={1} ellipsizeMode="middle">
              {email}
            </Text>
          </View>
        </View>

        <Text style={styles.note}>Your email and password are managed by {provider}.</Text>
      </ScrollView>
    </View>
  );
}

function ChangeButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={space.sm}
      style={({ pressed }) => [styles.change, pressed && styles.pressed]}
    >
      <Text style={styles.changeText}>Change</Text>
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
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    marginTop: space.xl,
  },
  row: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  editRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingVertical: space.sm,
  },
  editCopy: {
    flex: 1,
    gap: 2,
  },
  change: {
    minHeight: tap,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  changeText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  pending: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    paddingBottom: space.md,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowValue: {
    fontSize: 13,
    color: colors.muted,
  },
  email: {
    flexShrink: 1,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.sm,
    marginLeft: space.xs,
  },
  pressed: {
    opacity: 0.7,
  },
});
