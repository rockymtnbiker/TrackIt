import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet, SheetPrimaryButton, SheetQuietButton } from '../../components/BottomSheet';
import {
  deleteGroup,
  getGroup,
  groupErrorMessage,
  renameGroup,
  setEveryoneAdmin,
  setShowMemberProgress,
  type GroupDetail,
} from '../../lib/groupsApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap, text } from '../../theme';
import { CircleButton, parts } from './groupParts';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupSettings'>;

const NAME_MAX = 40;

/** Board 21e: group settings, admins only (slice 14b). */
export default function GroupSettingsScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setGroup(await getGroup(groupId));
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load the group settings.'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** Flips a switch at once and puts it back if the server says no. */
  const toggle = async (key: 'showMemberProgress' | 'everyoneAdmin', on: boolean) => {
    if (!group || busy) {
      return;
    }
    const before = group;
    setGroup({ ...group, [key]: on });
    setBusy(true);
    setSaveError(null);
    try {
      await (key === 'showMemberProgress' ? setShowMemberProgress(groupId, on) : setEveryoneAdmin(groupId, on));
    } catch (cause) {
      setGroup(before);
      setSaveError(groupErrorMessage(cause, 'Could not save that change.'));
    } finally {
      setBusy(false);
    }
  };

  const openRename = () => {
    setDraft(group?.name ?? '');
    setSheetError(null);
    setRenameOpen(true);
  };

  const saveName = async () => {
    if (!group || busy) {
      return;
    }
    setBusy(true);
    setSheetError(null);
    try {
      const name = await renameGroup(groupId, draft);
      setGroup({ ...group, name });
      setRenameOpen(false);
    } catch (cause) {
      setSheetError(groupErrorMessage(cause, 'Could not rename the group.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setSheetError(null);
    try {
      await deleteGroup(groupId);
      setDeleteOpen(false);
      navigation.popToTop();
    } catch (cause) {
      setSheetError(groupErrorMessage(cause, 'Could not delete the group.'));
    } finally {
      setBusy(false);
    }
  };

  const admin = group?.role === 'admin';

  return (
    <View style={[parts.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={parts.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
      </View>
      <ScrollView contentContainerStyle={[parts.content, { paddingBottom: tabBarHeight + space.xl }]}>
        <Text style={parts.title} accessibilityRole="header">
          Group settings
        </Text>
        <Text style={parts.subtitle}>Only admins see this screen.</Text>

        {loading && !group ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : error && !group ? (
          <>
            <Text style={parts.error}>{error}</Text>
            <Pressable onPress={() => void load()} style={parts.retry} accessibilityRole="button">
              <Text style={parts.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : !admin ? (
          <Text style={parts.error}>Only admins can change these settings.</Text>
        ) : (
          <>
            <Text style={styles.section}>NAME</Text>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={2}>
                {group?.name ?? ''}
              </Text>
              <Pressable
                onPress={openRename}
                style={({ pressed }) => [styles.edit, pressed && parts.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Edit name"
              >
                <Text style={styles.editText}>Edit</Text>
              </Pressable>
            </View>

            <Text style={styles.section}>INDIVIDUAL PROGRESS</Text>
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Share individual progress</Text>
                <Switch
                  value={group?.showMemberProgress === true}
                  onValueChange={(on) => void toggle('showMemberProgress', on)}
                  disabled={busy}
                  trackColor={{ false: colors.fill, true: colors.green }}
                  accessibilityLabel="Share individual progress"
                />
              </View>
              <Text style={styles.cardText}>
                Members see who logged what on each group goal. When this is off, they see only the group totals and
                their own results.
              </Text>
            </View>

            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Everyone is an admin</Text>
                <Switch
                  value={group?.everyoneAdmin === true}
                  onValueChange={(on) => void toggle('everyoneAdmin', on)}
                  disabled={busy}
                  trackColor={{ false: colors.fill, true: colors.green }}
                  accessibilityLabel="Everyone is an admin"
                />
              </View>
            </View>

            <View style={styles.note}>
              <Text style={styles.noteText}>Everyone is told this setting when they join.</Text>
            </View>
            {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}

            <Pressable
              onPress={() => {
                setSheetError(null);
                setDeleteOpen(true);
              }}
              style={({ pressed }) => [styles.deleteHit, pressed && parts.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.deleteText}>Delete group</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <BottomSheet
        visible={renameOpen}
        people
        avoidKeyboard
        title="Group name"
        onClose={() => (busy ? undefined : setRenameOpen(false))}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          maxLength={NAME_MAX}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void saveName()}
          style={styles.input}
          accessibilityLabel="Group name"
        />
        {sheetError ? <Text style={styles.saveError}>{sheetError}</Text> : null}
        <SheetPrimaryButton label="Save" onPress={() => void saveName()} disabled={busy || !draft.trim()} />
        <SheetQuietButton label="Cancel" onPress={() => (busy ? undefined : setRenameOpen(false))} />
      </BottomSheet>

      <BottomSheet
        visible={deleteOpen}
        people
        title={`Delete ${group?.name ?? 'this group'}?`}
        subtitle="This deletes the group, its chat and its group goals for everyone. It can't be undone."
        onClose={() => (busy ? undefined : setDeleteOpen(false))}
      >
        <SheetPrimaryButton label="Delete group" onPress={() => void remove()} disabled={busy} />
        {sheetError ? <Text style={styles.saveError}>{sheetError}</Text> : null}
        <SheetQuietButton label="Cancel" onPress={() => (busy ? undefined : setDeleteOpen(false))} />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    marginTop: space.xxl,
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    letterSpacing: 0.5,
    color: colors.muted,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  nameRow: {
    minHeight: 56,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  name: {
    ...text.rowTitle,
    flex: 1,
    color: colors.text,
  },
  edit: {
    minHeight: tap,
    minWidth: tap,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  cardGap: {
    marginTop: space.md,
  },
  switchRow: {
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  switchLabel: {
    ...text.rowTitle,
    flex: 1,
    color: colors.text,
  },
  cardText: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.xs,
  },
  note: {
    marginTop: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  noteText: {
    ...text.rowSub,
    color: colors.blueText,
  },
  saveError: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  deleteHit: {
    marginTop: space.xl,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: {
    ...text.rowTitle,
    color: colors.muted,
  },
  input: {
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outline,
    paddingHorizontal: space.md,
    fontSize: 16,
    color: colors.text,
    marginBottom: space.sm,
  },
});
