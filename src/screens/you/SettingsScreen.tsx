import { Ionicons } from '@expo/vector-icons';
import {
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Constants from 'expo-constants';
import { Fragment, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { mayaLevelLabel } from './mayaLevel';

type Props = NativeStackScreenProps<YouStackParamList, 'Settings'>;

const APP_VERSION = Constants.expoConfig?.version ?? '';

/** How he signs in, from the auth provider (Login row, 67 and 67a). */
function loginMethod(provider: unknown): string {
  if (provider === 'apple') {
    return 'Apple';
  }
  if (provider === 'google') {
    return 'Google';
  }
  return 'Email';
}

type Row = {
  title: string;
  value?: string;
  /** No chevron and no tap (Login, until the Login screen exists). */
  onPress?: () => void;
};

/**
 * Settings (28): Account, Preferences, Support and About, then Log out and Delete account.
 * Screen name lives on You; birthday, week start and What's coming are gone (journey 9).
 */
export default function SettingsScreen({ navigation }: Props) {
  // Loosely typed: the TEMP Notifications row opens a screen inside version 1's Plan stack.
  const tabs = useNavigation<NavigationProp<ParamListBase>>();
  const insets = useSafeAreaInsets();
  // This screen keeps the bottom bar (YouStackNavigator), so content clears it.
  const tabBarHeight = useFloatingTabBarHeight();
  const { user, signOut } = useAuth();
  const { settings } = useSettings();
  const [signingOut, setSigningOut] = useState(false);

  const comingSoon = (title: string) =>
    Alert.alert(title, 'Coming soon. It will open here once it is published.');

  const confirmLogout = () => {
    if (signingOut) {
      return;
    }
    Alert.alert('Log out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        onPress: () => {
          void (async () => {
            setSigningOut(true);
            const result = await signOut();
            if (result.error) {
              setSigningOut(false);
              Alert.alert('Log out failed', result.error);
            }
          })();
        },
      },
    ]);
  };

  const sections: { header: string; rows: Row[] }[] = [
    {
      header: 'ACCOUNT',
      rows: [
        { title: 'Login', value: loginMethod(user?.app_metadata?.provider) },
        { title: 'Blocked people', onPress: () => navigation.navigate('Blocked') },
      ],
    },
    {
      header: 'PREFERENCES',
      rows: [
        {
          title: 'Notifications',
          // TEMP: version 1's settings screen until the Notifications slice (17).
          onPress: () =>
            tabs.navigate('Goals', {
              state: { routes: [{ name: 'GoalsList' }, { name: 'Profile' }] },
            }),
        },
        {
          title: 'Maya',
          value: mayaLevelLabel(settings.mayaLevel),
          onPress: () => navigation.navigate('MayaLevel'),
        },
      ],
    },
    {
      header: 'SUPPORT',
      rows: [{ title: 'Help and feedback', onPress: () => navigation.navigate('HelpFeedback') }],
    },
    {
      header: 'ABOUT',
      rows: [
        { title: 'Privacy policy', onPress: () => comingSoon('Privacy policy') },
        { title: 'Terms', onPress: () => comingSoon('Terms') },
      ],
    },
  ];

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
          Settings
        </Text>
        {sections.map((section) => (
          <Fragment key={section.header}>
            <Text style={styles.header}>{section.header}</Text>
            <Card>
              {section.rows.map((row, index) => (
                <Fragment key={row.title}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <SettingsRow row={row} />
                </Fragment>
              ))}
            </Card>
            {section.header === 'ABOUT' && APP_VERSION ? (
              <Text style={styles.version}>Version {APP_VERSION}</Text>
            ) : null}
          </Fragment>
        ))}

        <View style={styles.logoutCard}>
          <Pressable
            onPress={confirmLogout}
            disabled={signingOut}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            {signingOut ? (
              <ActivityIndicator color={colors.blue} />
            ) : (
              <Text style={styles.rowTitle}>Log out</Text>
            )}
          </Pressable>
        </View>
        <Pressable
          onPress={() => navigation.navigate('DeleteAccount')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
        >
          <Text style={styles.deleteText}>Delete account</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function SettingsRow({ row }: { row: Row }) {
  const body = (
    <>
      <Text style={styles.rowTitle}>{row.title}</Text>
      <View style={styles.rowEnd}>
        {row.value ? <Text style={styles.rowValue}>{row.value}</Text> : null}
        {row.onPress ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
      </View>
    </>
  );
  if (!row.onPress) {
    return (
      <View style={styles.row} accessibilityLabel={`${row.title}, ${row.value ?? ''}`}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={row.onPress}
      accessibilityRole="button"
      accessibilityLabel={row.value ? `${row.title}, ${row.value}` : row.title}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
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
    marginBottom: space.sm,
  },
  header: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginTop: space.xl,
    marginBottom: space.sm,
    marginLeft: space.xs,
  },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
  },
  row: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  rowValue: {
    fontSize: 13,
    color: colors.muted,
  },
  version: {
    fontSize: 12,
    color: colors.muted,
    marginTop: space.sm,
    marginLeft: space.xs,
  },
  logoutCard: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    marginTop: space.xl,
  },
  deleteLink: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  deleteText: {
    fontSize: 14,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
