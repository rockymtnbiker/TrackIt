import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { useAuth } from '../../context/AuthContext';
import { calBookingUrl, isBookingConfirmedUrl, isCalHost } from '../../lib/calBooking';
import { getMyProfile } from '../../lib/profileApi';
import { useKeyboardOpen } from '../../lib/useKeyboardOpen';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap, text } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachPickTime'>;

/**
 * Screen 23: pick a day and time on the Cal.com Level up page, in a WebView. The page gets the
 * name, the account email and the pending row id (trackit_ref), nothing else. The WebView stays
 * on cal.com; other links open in Safari. The confirmed page (/booking/ in the path) replaces
 * this screen with CoachBooked. Back leaves the pending row; the next 23b Continue replaces it.
 */
export default function CoachPickTimeScreen({ navigation, route }: Props) {
  const { bookingId } = route.params;
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const tabBarHeight = useFloatingTabBarHeight();
  const keyboardOpen = useKeyboardOpen();
  // The page ends above the floating bar; the bar hides while the keyboard is open.
  const bottomSpace = keyboardOpen ? 0 : tabBarHeight > 0 ? tabBarHeight : insets.bottom;

  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const confirmed = useRef(false);

  // Name from the profile; the page still opens without it (he types it there).
  useEffect(() => {
    let active = true;
    const email = user?.email ?? '';
    getMyProfile()
      .then((profile) => profile.displayName)
      .catch(() => '')
      .then((name) => {
        if (active) {
          setUrl(calBookingUrl({ bookingId, name, email }));
        }
      });
    return () => {
      active = false;
    };
  }, [bookingId, user?.email]);

  const onConfirmed = useCallback(
    (next: string) => {
      if (confirmed.current || !isBookingConfirmedUrl(next)) {
        return false;
      }
      confirmed.current = true;
      navigation.replace('CoachBooked', { bookingId });
      return true;
    },
    [bookingId, navigation],
  );

  const onShouldStart = (request: ShouldStartLoadRequest): boolean => {
    const next = request.url;
    if (!request.isTopFrame || next.startsWith('about:') || next.startsWith('blob:')) {
      return true;
    }
    if (onConfirmed(next)) {
      return false;
    }
    if (isCalHost(next)) {
      return true;
    }
    if (/^(https?|mailto|tel):/i.test(next)) {
      void Linking.openURL(next).catch(() => undefined);
    }
    return false;
  };

  // The page moves between steps without a full load, so watch the address too.
  const onNavigation = (state: WebViewNavigation) => {
    onConfirmed(state.url);
  };

  const retry = () => {
    setFailed(false);
    setLoading(true);
    setAttempt((value) => value + 1);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          Level up
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={[styles.body, { marginBottom: bottomSpace }]}>
        {url && !failed ? (
          <WebView
            key={attempt}
            source={{ uri: url }}
            originWhitelist={['https://*']}
            onShouldStartLoadWithRequest={onShouldStart}
            onNavigationStateChange={onNavigation}
            onOpenWindow={(event) => {
              const next = event.nativeEvent.targetUrl;
              if (/^(https?|mailto|tel):/i.test(next)) {
                void Linking.openURL(next).catch(() => undefined);
              }
            }}
            onLoadEnd={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setFailed(true);
            }}
            onHttpError={(event) => {
              if (event.nativeEvent.statusCode >= 500) {
                setLoading(false);
                setFailed(true);
              }
            }}
            style={styles.web}
          />
        ) : null}

        {failed ? (
          <View style={styles.center}>
            <Text style={styles.failedText}>The booking page didn't load.</Text>
            <Pressable
              onPress={retry}
              accessibilityRole="button"
              style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : loading ? (
          <View style={[styles.center, styles.overlay]} pointerEvents="none">
            <ActivityIndicator color={colors.blue} />
          </View>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  headerSpacer: {
    width: tap,
  },
  body: {
    flex: 1,
    backgroundColor: colors.card,
  },
  web: {
    flex: 1,
    backgroundColor: colors.card,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
    gap: space.sm,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  failedText: {
    ...text.body,
    color: colors.text,
    textAlign: 'center',
  },
  retry: {
    minHeight: tap,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
  },
  retryText: {
    ...text.pill,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.7,
  },
});
