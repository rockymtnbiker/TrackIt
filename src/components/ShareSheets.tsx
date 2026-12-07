import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { avatarLetters } from '../lib/partners';
import {
  loadSharingData,
  setShared,
  shareKey,
  type SharePartner,
  type SharingData,
} from '../lib/sharing';
import { colors, fonts, space } from '../theme';
import { BottomSheet, SheetPrimaryButton } from './BottomSheet';

/** Sharing pieces for slice 12c (boards Sharing, SharePick, ShareGoals). */

const EMPTY: SharingData = { goals: [], partners: [], shared: new Set() };

/**
 * The sharing data, reloaded on focus, with an immediate-write toggle. The toggle flips at once and
 * flips back if the write fails.
 */
export function useSharing() {
  const [data, setData] = useState<SharingData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<Set<string>>(new Set());

  const reload = useCallback(async () => {
    try {
      setData(await loadSharingData());
      setLoadError(null);
    } catch {
      setLoadError("Couldn't load sharing.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const toggle = useCallback(
    async (goalId: string, partnerId: string, on: boolean) => {
      const key = shareKey(goalId, partnerId);
      if (saving.has(key)) {
        return;
      }
      const flip = (value: boolean) =>
        setData((current) => {
          const shared = new Set(current.shared);
          if (value) {
            shared.add(key);
          } else {
            shared.delete(key);
          }
          return { ...current, shared };
        });
      setSaving((current) => new Set(current).add(key));
      flip(on);
      try {
        await setShared(goalId, partnerId, on);
      } catch (error) {
        flip(!on);
        Alert.alert(
          'Could not update sharing',
          error instanceof Error && error.message ? error.message : 'Please try again.',
        );
      } finally {
        setSaving((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    },
    [saving],
  );

  return { data, loading, loadError, saving, toggle, reload };
}

/** The share toggle (boards SharePick, ShareGoals): 50x30, radius 15, 26 knob. */
export function ShareToggle({
  value,
  disabled = false,
  label,
  onChange,
}: {
  value: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      hitSlop={7}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      style={[styles.track, value ? styles.trackOn : styles.trackOff, disabled && styles.disabled]}
    >
      <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

/**
 * Per-goal share sheet (board SharePick): one row per accepted partner with a toggle that writes
 * at once. A partner I blocked keeps the row, with the toggle disabled and "Blocked" under the
 * name (the share is paused, never deleted).
 */
export function GoalShareSheet({
  visible,
  goalId,
  goalTitle,
  data,
  saving,
  onToggle,
  onClose,
  onInvite,
}: {
  visible: boolean;
  goalId: string | null;
  goalTitle: string;
  data: SharingData;
  saving: Set<string>;
  onToggle: (goalId: string, partnerId: string, on: boolean) => void;
  onClose: () => void;
  /** The last row, "+ Invite a partner" (no board yet): opens Invite a partner. */
  onInvite?: () => void;
}) {
  return (
    <BottomSheet
      visible={visible}
      title={goalTitle || 'Untitled'}
      subtitle="Who can see this goal?"
      onClose={onClose}
      scroll
      share
    >
      <Text style={styles.section}>PARTNERS</Text>
      {data.partners.length === 0 ? (
        <Text style={styles.empty}>
          {onInvite ? "You don't have any partners yet." : 'Invite a partner to share goals.'}
        </Text>
      ) : null}
      {goalId
        ? data.partners.map((partner) => {
            const key = shareKey(goalId, partner.id);
            return (
              <View key={partner.id} style={styles.partnerRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{avatarLetters(partner.letters, partner.name)}</Text>
                </View>
                <View style={styles.partnerText}>
                  <Text style={styles.partnerName} numberOfLines={1}>
                    {partner.name}
                  </Text>
                  {partner.blockedByMe ? <Text style={styles.blocked}>Blocked</Text> : null}
                </View>
                <ShareToggle
                  value={data.shared.has(key)}
                  disabled={partner.blockedByMe || saving.has(key)}
                  label={`Share with ${partner.name}`}
                  onChange={(next) => onToggle(goalId, partner.id, next)}
                />
              </View>
            );
          })
        : null}
      {onInvite ? (
        <Pressable
          onPress={onInvite}
          accessibilityRole="button"
          accessibilityLabel="Invite a partner"
          style={({ pressed }) => [styles.partnerRow, pressed && styles.pressed]}
        >
          <View style={[styles.avatar, styles.inviteAvatar]}>
            <Ionicons name="add" size={20} color={colors.blueText} />
          </View>
          <Text style={styles.inviteText}>Invite a partner</Text>
        </Pressable>
      ) : null}
      <View style={styles.done}>
        <SheetPrimaryButton large label="Done" onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

/**
 * Opening Invite a partner from the share sheet: call the returned function before navigating;
 * when this screen is focused again, onReturn reopens the sheet.
 */
export function useInviteFromSheet(onReturn: () => void): () => void {
  const pending = useRef(false);
  const latest = useRef(onReturn);
  latest.current = onReturn;
  useFocusEffect(
    useCallback(() => {
      if (pending.current) {
        pending.current = false;
        latest.current();
      }
    }, []),
  );
  return useCallback(() => {
    pending.current = true;
  }, []);
}

/** The text of the Summary share row, with names in 600: "Sam sees this goal" and so on. */
function SeesLine({ names }: { names: string[] }) {
  const name = (value: string) => <Text style={styles.goalRowName}>{value}</Text>;
  if (names.length === 1) {
    return <>{name(names[0])} sees this goal</>;
  }
  if (names.length === 2) {
    return (
      <>
        {name(names[0])} and {name(names[1])} see this goal
      </>
    );
  }
  const others = names.length - 2;
  return (
    <>
      {name(names[0])}, {name(names[1])} and {others} {others === 1 ? 'other' : 'others'} see this
      goal
    </>
  );
}

/**
 * The goal Summary's share row (board Goal): "Sam sees this goal" with up to two avatars, Message
 * and Manage; or "Share this goal" with a "+" circle and Share when no partner sees it. The row and
 * its link both open the share sheet.
 */
export function GoalShareRow({
  partners,
  onOpen,
  messageLink,
}: {
  /** The partners who see this goal, by name. */
  partners: SharePartner[];
  onOpen: () => void;
  /** The 12b-4 Message link, drawn before Manage. */
  messageLink?: (style: { button: object; text: object }) => ReactNode;
}) {
  const shared = partners.length > 0;
  const action = shared ? 'Manage' : 'Share';
  const names = partners.map((partner) => partner.name);
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={shared ? `${names.join(', ')}: see this goal. Manage` : 'Share this goal'}
      style={({ pressed }) => [styles.goalRow, pressed && styles.pressed]}
    >
      {shared ? (
        <View style={styles.stack}>
          {partners.slice(0, 2).map((partner, index) => (
            <View
              key={partner.id}
              style={[styles.avatar, styles.stackAvatar, index > 0 && styles.stackOverlap]}
            >
              <Text style={styles.avatarText}>{avatarLetters(partner.letters, partner.name)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={[styles.avatar, styles.addAvatar]}>
          <Ionicons name="add" size={20} color={colors.muted} />
        </View>
      )}
      <Text style={styles.goalRowText} numberOfLines={2}>
        {shared ? <SeesLine names={names} /> : 'Share this goal'}
      </Text>
      {shared && messageLink
        ? messageLink({ button: styles.goalRowLink, text: styles.goalRowLinkText })
        : null}
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={action}
        style={({ pressed }) => [styles.goalRowLink, pressed && styles.pressed]}
      >
        <Text style={styles.goalRowLinkText}>{action}</Text>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 50,
    height: 30,
    borderRadius: 15,
    padding: 2,
    justifyContent: 'center',
  },
  trackOn: {
    backgroundColor: colors.blue,
    alignItems: 'flex-end',
  },
  trackOff: {
    backgroundColor: colors.line,
    alignItems: 'flex-start',
  },
  knob: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  knobOn: {
    backgroundColor: colors.bg,
  },
  knobOff: {
    backgroundColor: colors.muted,
  },
  disabled: {
    opacity: 0.4,
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
    marginBottom: space.xs,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    marginVertical: space.sm,
  },
  partnerRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  partnerText: {
    flex: 1,
  },
  partnerName: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  blocked: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  done: {
    marginTop: space.lg,
  },
  inviteAvatar: {
    backgroundColor: colors.blueTint,
  },
  inviteText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.7,
  },
  goalRow: {
    marginTop: space.md,
    height: 64,
    paddingHorizontal: space.lg,
    borderRadius: 20,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  stack: {
    flexDirection: 'row',
  },
  stackAvatar: {
    borderWidth: 2,
    borderColor: colors.card,
  },
  stackOverlap: {
    marginLeft: -8,
  },
  addAvatar: {
    backgroundColor: colors.fill,
  },
  goalRowText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  goalRowName: {
    fontWeight: fonts.semibold,
  },
  goalRowLink: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  goalRowLinkText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
});
