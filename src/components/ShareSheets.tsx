import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { avatarLetters } from '../lib/partners';
import {
  loadSharingData,
  setShared,
  shareKey,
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
}: {
  visible: boolean;
  goalId: string | null;
  goalTitle: string;
  data: SharingData;
  saving: Set<string>;
  onToggle: (goalId: string, partnerId: string, on: boolean) => void;
  onClose: () => void;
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
        <Text style={styles.empty}>Invite a partner to share goals.</Text>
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
      <View style={styles.done}>
        <SheetPrimaryButton large label="Done" onPress={onClose} />
      </View>
    </BottomSheet>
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
});
