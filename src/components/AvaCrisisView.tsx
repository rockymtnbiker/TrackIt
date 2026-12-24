import { Ionicons } from '@expo/vector-icons';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVA_CRISIS_COPY } from '../constants/maya/goalChat';
import { colors, fonts, space, tap } from '../theme';
import { showActionSheet } from './showActionSheet';

async function openLink(url: string, fallback: string) {
  try {
    await Linking.openURL(url);
  } catch {
    // No phone or Messages on this device: say what to do instead.
    Alert.alert(fallback);
  }
}

function lifeline() {
  showActionSheet(AVA_CRISIS_COPY.lifeline, ['Call 988', 'Text 988'], (index) => {
    void openLink(index === 0 ? 'tel:988' : 'sms:988', AVA_CRISIS_COPY.lifeline);
  });
}

function textLine() {
  const separator = Platform.OS === 'ios' ? '&' : '?';
  void openLink(`sms:741741${separator}body=HOME`, AVA_CRISIS_COPY.textLine);
}

/** Board 18c: fixed text only, never anything Ava wrote. The chat has ended. */
export function AvaCrisisView({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.name}>
            <Ionicons name="sparkles" size={20} color={colors.purpleText} />
            <Text style={styles.nameText} accessibilityRole="header">
              Ava
            </Text>
          </View>
          <Text style={styles.status}>{AVA_CRISIS_COPY.status}</Text>
        </View>
        <View style={styles.bubble} accessibilityLiveRegion="assertive">
          <Text style={styles.bubbleText}>{AVA_CRISIS_COPY.message}</Text>
        </View>
        <Pressable
          onPress={lifeline}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
        >
          <Text style={[styles.buttonText, styles.primaryText]}>{AVA_CRISIS_COPY.lifeline}</Text>
          <Text style={[styles.buttonSub, styles.primarySub]}>{AVA_CRISIS_COPY.lifelineSub}</Text>
        </Pressable>
        <Pressable
          onPress={textLine}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>{AVA_CRISIS_COPY.textLine}</Text>
          <Text style={styles.buttonSub}>{AVA_CRISIS_COPY.textLineSub}</Text>
        </Pressable>
        <Text style={styles.danger}>{AVA_CRISIS_COPY.danger}</Text>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Text style={styles.backText}>{AVA_CRISIS_COPY.back}</Text>
        </Pressable>
      </ScrollView>
      <View style={[styles.paused, { marginBottom: Math.max(insets.bottom, space.xl) }]}>
        <Text style={styles.pausedText}>{AVA_CRISIS_COPY.paused}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.card,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: space.xl,
    paddingBottom: space.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  nameText: {
    fontSize: 22,
    fontWeight: fonts.bold,
    color: colors.purpleText,
  },
  status: {
    fontSize: 12,
    color: colors.muted,
  },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: 300,
    marginTop: space.md,
    marginBottom: space.xs,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: 20,
    borderBottomLeftRadius: 6,
    backgroundColor: colors.purpleTint,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  button: {
    minHeight: 56,
    marginTop: 10,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.blue,
  },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.outline,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  primaryText: {
    color: colors.card,
  },
  buttonSub: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
  },
  primarySub: {
    color: colors.blueTint,
  },
  danger: {
    marginTop: space.md,
    paddingHorizontal: space.md,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
  },
  back: {
    minHeight: tap,
    marginTop: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    fontSize: 14,
    color: colors.muted,
  },
  paused: {
    minHeight: 52,
    marginHorizontal: 20,
    paddingHorizontal: 18,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  pausedText: {
    fontSize: 15,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
