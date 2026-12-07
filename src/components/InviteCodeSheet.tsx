import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardSafe } from './KeyboardSafe';
import { createPartnerInvite, sharePartnerInvite } from '../lib/invitesApi';

export function InviteCodeSheet({
  title,
  goalId,
  goalTitle,
  onClose,
}: {
  title: string;
  goalId?: string | null;
  goalTitle?: string | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createPartnerInvite(name, goalId);
      setCode(created);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'Could not create an invite.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!code) {
      return;
    }
    try {
      const Clipboard = await import('expo-clipboard');
      await Clipboard.setStringAsync(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy needs an updated app. Use Share invite for now.');
    }
  };

  const share = () => {
    if (!code) {
      return;
    }
    void sharePartnerInvite({
      name,
      goalTitle: goalTitle ?? null,
      code,
    });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardSafe style={styles.overlay} keyboardVerticalOffset={0}>
        <Pressable style={styles.dismissArea} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.title}>{title}</Text>
          {code ? (
            <>
              <Text style={styles.code}>{code}</Text>
              <Text style={styles.expires}>Expires in 14 days</Text>
              <Pressable
                onPress={share}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Share invite"
              >
                <Text style={styles.primaryText}>Share invite</Text>
              </Pressable>
              <Pressable
                onPress={() => void copy()}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Copy code"
              >
                <Text style={styles.secondaryText}>{copied ? 'Copied' : 'Copy code'}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.label}>Who are you inviting?</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="First name"
                autoCapitalize="words"
                autoCorrect={false}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => void create()}
                style={styles.input}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                onPress={() => void create()}
                disabled={busy}
                style={({ pressed }) => [
                  styles.primary,
                  busy && styles.disabled,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Create invite"
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>Create invite</Text>
                )}
              </Pressable>
            </>
          )}
        </View>
      </KeyboardSafe>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111',
  },
  label: {
    fontSize: 17,
    color: '#111',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 17,
    color: '#111',
  },
  code: {
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    color: '#111',
    marginTop: 8,
  },
  expires: {
    fontSize: 15,
    color: '#6B6B70',
    textAlign: 'center',
    marginBottom: 8,
  },
  primary: {
    backgroundColor: '#007aff',
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
  },
  secondary: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: '#007aff',
    fontSize: 17,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
  error: {
    fontSize: 14,
    color: '#c62828',
  },
  pressed: {
    opacity: 0.55,
  },
});
