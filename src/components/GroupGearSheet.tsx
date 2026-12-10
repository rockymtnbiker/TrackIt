import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  deleteGroup,
  groupErrorMessage,
  renameGroup,
  resetInviteCode,
  setChatAdminsOnly,
  setEveryoneAdmin,
  setShowMemberProgress,
  shareGroupInvite,
  type GroupDetail,
} from '../lib/groupsApi';
import { KeyboardSafe } from './KeyboardSafe';

type Gear = 'menu' | 'rename' | 'code' | 'delete';

/**
 * The version 1 group settings sheet (rename, invite code, the three switches, delete), moved
 * out of GroupScreen in slice 14a so the group home can open it. Slice 14b restyles it.
 */
export function GroupGearSheet({
  group,
  visible,
  onClose,
  onChanged,
  onDeleted,
}: {
  group: GroupDetail | null;
  visible: boolean;
  onClose: () => void;
  /** After a change that needs the group reloaded. */
  onChanged: (next?: Partial<GroupDetail>) => void;
  onDeleted: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [gear, setGear] = useState<Gear>('menu');
  const [rename, setRename] = useState('');
  const [deleteText, setDeleteText] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gearError, setGearError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setGear('menu');
      setRename(group?.name ?? '');
      setDeleteText('');
      setGearError(null);
      setCode(group?.inviteCode ?? null);
    }
    // Reset only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const groupId = group?.id ?? '';

  const saveRename = async () => {
    if (!group || busy) {
      return;
    }
    setBusy(true);
    setGearError(null);
    try {
      const next = await renameGroup(groupId, rename);
      onChanged({ name: next });
      onClose();
    } catch (cause) {
      setGearError(groupErrorMessage(cause, 'Could not rename the group.'));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (run: () => Promise<void>) => {
    if (!group || busy) {
      return;
    }
    setBusy(true);
    setGearError(null);
    try {
      await run();
      onChanged();
    } catch (cause) {
      setGearError(groupErrorMessage(cause, 'Could not update the group.'));
    } finally {
      setBusy(false);
    }
  };

  const resetCode = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setGearError(null);
    try {
      const next = await resetInviteCode(groupId);
      setCode(next);
      onChanged({ inviteCode: next });
    } catch (cause) {
      setGearError(groupErrorMessage(cause, 'Could not reset the invite code.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!group || busy || deleteText.trim() !== group.name) {
      return;
    }
    setBusy(true);
    setGearError(null);
    try {
      await deleteGroup(groupId);
      setBusy(false);
      onClose();
      onDeleted();
    } catch (cause) {
      setGearError(groupErrorMessage(cause, 'Could not delete the group.'));
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardSafe style={styles.overlay} keyboardVerticalOffset={0}>
        <Pressable style={styles.dismiss} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          {gear === 'menu' ? (
            <>
              <Pressable
                onPress={() => {
                  setGearError(null);
                  setGear('rename');
                }}
                style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Rename group"
              >
                <Text style={styles.sheetLabel}>Rename group</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setGearError(null);
                  setGear('code');
                }}
                style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Invite code"
              >
                <Text style={styles.sheetLabel}>Invite code</Text>
              </Pressable>
              <View style={styles.sheetRow}>
                <Text style={styles.sheetLabel}>Everyone is an admin</Text>
                <Switch
                  value={group?.everyoneAdmin === true}
                  onValueChange={(on) => void toggle(() => setEveryoneAdmin(groupId, on))}
                  disabled={busy}
                  accessibilityLabel="Everyone is an admin"
                />
              </View>
              <View style={styles.sheetRow}>
                <View style={styles.sheetCopy}>
                  <Text style={styles.sheetSwitchLabel}>Show each member's progress</Text>
                  <Text style={styles.sheetHint}>
                    Members can see each other's progress on group goals. When off, only group totals are shown.
                  </Text>
                </View>
                <Switch
                  value={group?.showMemberProgress === true}
                  onValueChange={(on) => void toggle(() => setShowMemberProgress(groupId, on))}
                  disabled={busy}
                  accessibilityLabel="Show each member's progress"
                />
              </View>
              <View style={styles.sheetRow}>
                <Text style={styles.sheetLabel}>Only admins can post</Text>
                <Switch
                  value={group?.chatAdminsOnly === true}
                  onValueChange={(on) => void toggle(() => setChatAdminsOnly(groupId, on))}
                  disabled={busy}
                  accessibilityLabel="Only admins can post"
                />
              </View>
              <Pressable
                onPress={() => {
                  setDeleteText('');
                  setGearError(null);
                  setGear('delete');
                }}
                style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Delete group"
              >
                <Text style={styles.destructive}>Delete group</Text>
              </Pressable>
              {gearError ? <Text style={styles.error}>{gearError}</Text> : null}
            </>
          ) : null}
          {gear === 'rename' ? (
            <>
              <Text style={styles.sheetTitle}>Rename group</Text>
              <TextInput value={rename} onChangeText={setRename} maxLength={40} autoFocus style={styles.input} />
              {gearError ? <Text style={styles.error}>{gearError}</Text> : null}
              <Pressable
                onPress={() => void saveRename()}
                disabled={busy || rename.trim().length === 0}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Rename group"
              >
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Rename group</Text>}
              </Pressable>
            </>
          ) : null}
          {gear === 'code' ? (
            <>
              <Text style={styles.sheetTitle}>Invite code</Text>
              <Text style={styles.code}>{code ?? ''}</Text>
              {gearError ? <Text style={styles.error}>{gearError}</Text> : null}
              <Pressable
                onPress={() => {
                  if (group && code) {
                    void shareGroupInvite(group.name, code);
                  }
                }}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Share invite"
              >
                <Text style={styles.primaryText}>Share invite</Text>
              </Pressable>
              <Pressable
                onPress={() => void resetCode()}
                disabled={busy}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Reset code"
              >
                <Text style={styles.secondaryText}>Reset code</Text>
              </Pressable>
            </>
          ) : null}
          {gear === 'delete' && group ? (
            <>
              <Text style={styles.sheetTitle}>Delete group</Text>
              <Text style={styles.hint}>Type {group.name} to confirm.</Text>
              <TextInput
                value={deleteText}
                onChangeText={setDeleteText}
                autoFocus
                autoCapitalize="none"
                style={styles.input}
              />
              {gearError ? <Text style={styles.error}>{gearError}</Text> : null}
              <Pressable
                onPress={() => void confirmDelete()}
                disabled={busy || deleteText.trim() !== group.name}
                style={({ pressed }) => [
                  styles.danger,
                  (busy || deleteText.trim() !== group.name) && styles.disabled,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Delete group"
              >
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Delete group</Text>}
              </Pressable>
            </>
          ) : null}
        </View>
      </KeyboardSafe>
    </Modal>
  );
}

// Version 1 styles, moved unchanged from GroupScreen. Slice 14b restyles this sheet.
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  dismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 8,
  },
  sheetRow: {
    minHeight: 48,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetCopy: {
    flex: 1,
    paddingVertical: 8,
  },
  sheetLabel: {
    flex: 1,
    fontSize: 17,
    color: '#111',
  },
  sheetSwitchLabel: {
    fontSize: 17,
    color: '#111',
  },
  sheetHint: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: '#6B6B70',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  destructive: {
    fontSize: 17,
    color: '#ff3b30',
  },
  hint: {
    fontSize: 15,
    color: '#6B6B70',
    paddingHorizontal: 20,
  },
  input: {
    marginHorizontal: 20,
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
    marginVertical: 8,
  },
  primary: {
    marginHorizontal: 20,
    marginTop: 12,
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
  danger: {
    marginHorizontal: 20,
    marginTop: 12,
    backgroundColor: '#ff3b30',
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  error: {
    fontSize: 14,
    color: '#c62828',
    paddingHorizontal: 20,
  },
  pressed: {
    opacity: 0.55,
  },
});
