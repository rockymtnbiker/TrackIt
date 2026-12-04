import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { useAuth } from '../../context/AuthContext';
import { sendHelpMessage, type HelpKind } from '../../lib/feedbackApi';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'HelpFeedback'>;

const KINDS: { key: HelpKind; label: string }[] = [
  { key: 'problem', label: 'Problem' },
  { key: 'question', label: 'Question' },
  { key: 'idea', label: 'Idea' },
];

/**
 * Help and feedback (68): Problem, Question or Idea, a message, Send. Saved in public.feedback with
 * the login email to reply to and the app version; Rich reads it in Supabase.
 */
export default function HelpFeedbackScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const email = user?.email ?? null;
  const [kind, setKind] = useState<HelpKind>('problem');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const canSend = message.trim().length > 0 && !sending;

  const send = async () => {
    if (!canSend) {
      return;
    }
    setSending(true);
    try {
      await sendHelpMessage(kind, message, email);
      Alert.alert(
        'Message sent',
        email ? `Thanks. We will reply to ${email}.` : 'Thanks for writing to us.',
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
    } catch (error) {
      Alert.alert(
        'Could not send',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardSafe style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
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
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Help and feedback
        </Text>
        <Text style={styles.helper}>Goes to the TrackIt support team.</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {KINDS.map((item) => {
            const selected = item.key === kind;
            return (
              <Pressable
                key={item.key}
                onPress={() => setKind(item.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.chip,
                  selected && styles.chipOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.label}>Your message</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          textAlignVertical="top"
          maxLength={2000}
          editable={!sending}
          style={styles.input}
          accessibilityLabel="Your message"
        />
        <Text style={styles.note}>
          {email
            ? `We will reply to ${email}. Your app version is included.`
            : 'Your app version is included.'}
        </Text>
        <Pressable
          onPress={() => void send()}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
          style={({ pressed }) => [
            styles.send,
            !canSend && styles.sendOff,
            pressed && styles.pressed,
          ]}
        >
          {sending ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.sendText}>Send</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardSafe>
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
  helper: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.xl,
  },
  chips: {
    flexDirection: 'row',
    gap: space.sm,
    marginBottom: space.xl,
  },
  chip: {
    height: tap,
    borderRadius: 22,
    paddingHorizontal: space.lg,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: colors.blue,
  },
  chipText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  chipTextOn: {
    color: colors.card,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginBottom: space.xs,
  },
  input: {
    height: 200,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.card,
    padding: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  note: {
    fontSize: 13,
    color: colors.muted,
    marginTop: space.sm,
  },
  send: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  sendOff: {
    opacity: 0.4,
  },
  sendText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
