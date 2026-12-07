import { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  InviteFunctionsMissing,
  lookupPartnerInvite,
  normalizeInviteCode,
  redeemPartnerInvite,
  type InviteLookup,
} from '../lib/invitesApi';
import { colors, fonts, space } from '../theme';
import { inviteCodeError, PINNED_BOTTOM, PrimaryButton, TextLinkButton } from './InviteParts';

/**
 * A failed check: a network failure reads as such; a server error shows its own reason, so a
 * problem in the database isn't mistaken for a bad connection.
 */
function checkFailed(cause: unknown): string {
  const detail =
    cause && typeof cause === 'object' && 'message' in cause && typeof cause.message === 'string'
      ? cause.message.trim()
      : '';
  if (!detail || /network request failed|fetch/i.test(detail)) {
    return 'Could not check the code. Check your connection and try again.';
  }
  return `Could not check the code (${detail}).`;
}

export type InviteCodeResult =
  /** The code is good: show the accept screen. */
  | { kind: 'found'; code: string; lookup: InviteLookup }
  /** Before the 12d migration: the build 3 redeem already connected the two people. */
  | { kind: 'connected'; inviterName: string | null };

/**
 * Board InviteCode: "Got an invite code?" with the code field, Paste, Continue and "I do not have
 * a code". Reusable: People's code screen uses it now and the onboarding screen (slice 5) can too.
 * The parent draws the back circle (if any) above it and handles the result.
 */
export function InviteCodeForm({
  onResult,
  onNoCode,
}: {
  onResult: (result: InviteCodeResult) => void;
  onNoCode: () => void;
}) {
  const insets = useSafeAreaInsets();
  const input = useRef<TextInputInstance>(null);
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const ready = code.replace(/[^A-Z0-9]/g, '').length === 6;

  const change = (value: string) => {
    setCode(normalizeInviteCode(value));
    setMessage(null);
    setPasteNote(null);
  };

  const paste = async () => {
    try {
      const Clipboard = await import('expo-clipboard');
      const text = await Clipboard.getStringAsync();
      if (!text.trim()) {
        setPasteNote('Nothing to paste. Type the code instead.');
        return;
      }
      change(text);
    } catch {
      setPasteNote('Paste needs an updated app. Type the code instead.');
    }
  };

  const submit = async () => {
    if (!ready || busy) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const lookup = await lookupPartnerInvite(code);
      if (lookup.status === 'ok') {
        onResult({ kind: 'found', code, lookup });
      } else {
        setMessage(inviteCodeError(lookup.status, lookup.inviterName));
      }
    } catch (cause) {
      if (cause instanceof InviteFunctionsMissing) {
        // Before the 12d migration there is no look-up: the build 3 redeem connects at once.
        try {
          const redeemed = await redeemPartnerInvite(code);
          if (redeemed.status === 'ok') {
            onResult({ kind: 'connected', inviterName: redeemed.inviterName ?? null });
          } else {
            setMessage(inviteCodeError(redeemed.status, redeemed.inviterName ?? null));
          }
        } catch (redeemCause) {
          setMessage(checkFailed(redeemCause));
        }
      } else {
        setMessage(checkFailed(cause));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Got an invite code?
        </Text>
        <Text style={styles.lead}>A friend invited you to be partners. Enter their code to connect.</Text>

        <Text style={styles.label}>Invite code</Text>
        <Pressable
          onPress={() => input.current?.focus()}
          style={[styles.field, focused && styles.fieldFocused]}
          accessible={false}
        >
          <TextInput
            ref={input}
            value={code}
            onChangeText={change}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="ABC-123"
            placeholderTextColor={colors.outline}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            maxLength={7}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
            accessibilityLabel="Invite code"
            style={styles.codeInput}
          />
          <Pressable
            onPress={() => void paste()}
            accessibilityRole="button"
            accessibilityLabel="Paste"
            hitSlop={8}
            style={({ pressed }) => [styles.paste, pressed && styles.pressed]}
          >
            <Text style={styles.pasteText}>Paste</Text>
          </Pressable>
        </Pressable>
        {message ? (
          <Text style={styles.message} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
        <Text style={styles.helper}>
          {pasteNote ?? 'It is in the text your friend sent. Tap Paste if you copied it.'}
        </Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, PINNED_BOTTOM) }]}>
        <TextLinkButton label="I do not have a code" muted onPress={onNoCode} />
        <View style={styles.footerGap} />
        <PrimaryButton label="Continue" onPress={() => void submit()} disabled={!ready} busy={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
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
  label: {
    fontSize: 12,
    color: colors.muted,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  field: {
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  fieldFocused: {
    borderWidth: 1.5,
    borderColor: colors.blue,
  },
  codeInput: {
    flex: 1,
    height: '100%',
    fontSize: 26,
    fontWeight: fonts.bold,
    letterSpacing: 4,
    color: colors.text,
  },
  paste: {
    minHeight: 44,
    paddingHorizontal: space.sm,
    justifyContent: 'center',
  },
  pasteText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    marginTop: space.sm,
  },
  helper: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.sm,
  },
  footer: {
    paddingHorizontal: space.lg,
  },
  footerGap: {
    height: 4,
  },
  pressed: {
    opacity: 0.7,
  },
});
