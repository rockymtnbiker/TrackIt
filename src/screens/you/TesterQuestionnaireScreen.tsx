import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { useAuth } from '../../context/AuthContext';
import { finishQuestionnaire } from '../../lib/reminders';
import { useKeyboardOpen } from '../../lib/useKeyboardOpen';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, space, tap, text } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'TesterQuestionnaire'>;

const FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSeAQw3j05nKTeBYFC2kKwjDtPk2nrV4yctWFTTpnxBtnpB2OQ/viewform';

function openOutside(url: string) {
  if (/^(https?|mailto|tel):/i.test(url)) {
    void Linking.openURL(url).catch(() => undefined);
  }
}

/**
 * The feedback card on You, and its reminders: the Google Form in a WebView, with Done to go back
 * to You. Once the page Google shows after Submit (/formResponse) loads, the card
 * says it was submitted and the reminders are gone for good. It can be sent again any time: each
 * open is a new WebView on the empty form, with nothing kept from the last one (incognito).
 * The form stays here; any other link opens in Safari (Google refuses sign-in inside a WebView).
 */
export default function TesterQuestionnaireScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const submitted = useRef(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const onShouldStart = (request: ShouldStartLoadRequest): boolean => {
    const next = request.url;
    if (
      !request.isTopFrame ||
      next.startsWith('about:') ||
      next.startsWith('https://docs.google.com/forms/')
    ) {
      return true;
    }
    openOutside(next);
    return false;
  };

  // Only a page that loaded counts: a submit that failed leaves the card and the reminders as they were.
  const onLoaded = (url: string) => {
    if (userId && !submitted.current && url.includes('/formResponse')) {
      submitted.current = true;
      void finishQuestionnaire(userId);
    }
  };

  const fail = () => {
    setLoading(false);
    setFailed(true);
  };

  const retry = () => {
    setFailed(false);
    setLoading(true);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerSide} />
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
          Tester questionnaire
        </Text>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Done, back to You"
          style={({ pressed }) => [styles.headerSide, styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <View style={[styles.body, { marginBottom: keyboardOpen ? 0 : insets.bottom }]}>
        {failed ? (
          <View style={styles.center}>
            <Text style={styles.failedText}>The questionnaire didn't load.</Text>
            <Pressable
              onPress={retry}
              accessibilityRole="button"
              style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <WebView
            source={{ uri: FORM_URL }}
            incognito
            originWhitelist={['https://*']}
            onShouldStartLoadWithRequest={onShouldStart}
            onOpenWindow={(event) => openOutside(event.nativeEvent.targetUrl)}
            onLoad={(event) => onLoaded(event.nativeEvent.url)}
            onLoadEnd={() => setLoading(false)}
            onError={fail}
            onHttpError={(event) => {
              if (event.nativeEvent.statusCode >= 500) {
                fail();
              }
            }}
            style={styles.web}
          />
        )}
        {loading ? (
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
  headerSide: {
    width: 56,
    minHeight: tap,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  done: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  doneText: {
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.blueText,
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
