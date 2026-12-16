import { Ionicons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { isBookingConfirmedUrl, isCalHost } from '../lib/calBooking';
import { useKeyboardOpen } from '../lib/useKeyboardOpen';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap, text } from '../theme';

/**
 * A Cal.com page in a WebView under a header ("Level up", or "Next call" for follow-ups):
 * screens 23 and Change time. Stays on
 * cal.com; other links open in Safari. Calls onConfirmed once when the confirmed page
 * (cal.com /booking/<uid>) appears. Never logs a URL.
 */
export function CalPage({
  title,
  url,
  onBack,
  onConfirmed,
  busy = false,
}: {
  /** "Level up" for the first call, "Next call" for a follow-up. */
  title: string;
  /** Null while the URL is being prepared: the spinner shows. */
  url: string | null;
  onBack: () => void;
  onConfirmed: () => void;
  /** Covers the page with a spinner (e.g. while waiting for the row to update). */
  busy?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const keyboardOpen = useKeyboardOpen();
  // The page ends above the floating bar; the bar hides while the keyboard is open.
  const bottomSpace = keyboardOpen ? 0 : tabBarHeight > 0 ? tabBarHeight : insets.bottom;

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const confirmed = useRef(false);

  const onConfirmedUrl = useCallback(
    (next: string) => {
      if (confirmed.current || !isBookingConfirmedUrl(next)) {
        return false;
      }
      confirmed.current = true;
      onConfirmed();
      return true;
    },
    [onConfirmed],
  );

  const onShouldStart = (request: ShouldStartLoadRequest): boolean => {
    const next = request.url;
    if (!request.isTopFrame || next.startsWith('about:') || next.startsWith('blob:')) {
      return true;
    }
    if (onConfirmedUrl(next)) {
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
    onConfirmedUrl(state.url);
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
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          {title}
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
        ) : loading || busy ? (
          <View style={[styles.center, styles.overlay, busy && styles.busy]} pointerEvents="none">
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
  busy: {
    backgroundColor: colors.card,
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
