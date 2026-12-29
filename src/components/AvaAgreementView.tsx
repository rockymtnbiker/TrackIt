import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVA_AGREEMENT_COPY } from '../constants/maya/goalChat';
import { colors, fonts, space, tap, text } from '../theme';

type Props = {
  onAgree: () => void;
  /** Continue without Ava: the form. */
  onForm: () => void;
};

/** In place of Ava's chat until he agrees to it going to OpenAI (slice 15a2-12). */
export function AvaAgreementView({ onAgree, onForm }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, space.xl) + space.sm },
      ]}
    >
      <View style={styles.name}>
        <Ionicons name="sparkles" size={20} color={colors.purpleText} />
        <Text style={styles.nameText}>Ava</Text>
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {AVA_AGREEMENT_COPY.title}
      </Text>
      {AVA_AGREEMENT_COPY.body.map((paragraph) => (
        <Text key={paragraph} style={styles.body}>
          {paragraph}
        </Text>
      ))}
      <Pressable
        onPress={onAgree}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
      >
        <Text style={[styles.buttonText, styles.primaryText]}>{AVA_AGREEMENT_COPY.agree}</Text>
      </Pressable>
      <Pressable
        onPress={onForm}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>{AVA_AGREEMENT_COPY.without}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.card,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
  },
  // Where the chat has it, so it stays put when the chat opens.
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: tap + space.xs,
  },
  nameText: {
    fontSize: 22,
    fontWeight: fonts.bold,
    color: colors.purpleText,
  },
  title: {
    ...text.screenTitle,
    marginTop: space.lg,
    color: colors.text,
  },
  body: {
    marginTop: space.md,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  button: {
    minHeight: 56,
    marginTop: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    marginTop: space.xl,
    backgroundColor: colors.blue,
  },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.outline,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  primaryText: {
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
