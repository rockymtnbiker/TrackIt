import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { loginMethodLabel, loginMethodOf } from '../../lib/loginMethod';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'Login'>;

/**
 * Login (67a) for someone who signs in with Apple or Google only: how they sign in and the
 * account email, with no Change buttons (Apple or Google manages both).
 */
export default function LoginMethodScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { user } = useAuth();
  const provider = loginMethodLabel(loginMethodOf(user));
  const email = user?.email ?? '';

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
