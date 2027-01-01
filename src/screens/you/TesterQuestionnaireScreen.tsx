import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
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
 * Settings > Tester questionnaire: the Google Form in a WebView, with Done to go back to Settings.
 * The form stays here; any other link opens in Safari (Google refuses sign-in inside a WebView).
 */
export default function TesterQuestionnaireScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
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
          accessibilityLabel="Done, back to Settings"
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
            originWhitelist={['https://*']}
            onShouldStartLoadWithRequest={onShouldStart}
            onOpenWindow={(event) => openOutside(event.nativeEvent.targetUrl)}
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
