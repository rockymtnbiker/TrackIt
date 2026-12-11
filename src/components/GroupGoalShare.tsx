import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import { colors } from '../theme';
import {
  getMyConnections,
  getSharesForGoal,
  shareGoal,
  unshareGoal,
} from '../lib/communityApi';
import { groupErrorMessage } from '../lib/groupsApi';

type PartnerRow = { id: string; name: string };

/**
 * "Share with" on a goal's details: one switch per accountability partner. Slice 14b: personal
 * goals are no longer shared with groups, so there are no group rows.
 */
export function ShareWithSection({
  goalId,
  emptyText,
}: {
  goalId: string;
  /** Shown instead of nothing when there is no one to share with. */
  emptyText?: string;
}) {
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [partnerIds, setPartnerIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const [connections, partnerShares] = await Promise.all([
      getMyConnections().catch(() => []),
      getSharesForGoal(goalId).catch(() => []),
    ]);
    const people = connections
      .filter(
        (connection) =>
          connection.status.toLowerCase() === 'accepted' &&
          connection.role !== 'coach' &&
          connection.partnerId != null,
      )
      .map((connection) => ({
        id: connection.partnerId ?? '',
        name: connection.displayName?.trim() || connection.email?.trim() || 'Accountability partner',
      }))
      .filter((person) => person.id.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    setPartners(people);
    setPartnerIds(new Set(partnerShares.map((share) => share.viewerId)));
  }, [goalId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const setShared = (partnerId: string, on: boolean) => {
    setPartnerIds((current) => {
      const copy = new Set(current);
      if (on) {
        copy.add(partnerId);
      } else {
        copy.delete(partnerId);
      }
      return copy;
    });
  };

  const toggle = async (partnerId: string, next: boolean) => {
    if (saving.has(partnerId)) {
      return;
    }
    setShared(partnerId, next);
    setSaving((current) => new Set(current).add(partnerId));
    try {
      await (next ? shareGoal(goalId, partnerId) : unshareGoal(goalId, partnerId));
    } catch (cause) {
      setShared(partnerId, !next);
      Alert.alert('Could not update sharing', groupErrorMessage(cause, 'Sharing was not updated.'));
    } finally {
      setSaving((current) => {
        const copy = new Set(current);
        copy.delete(partnerId);
        return copy;
      });
    }
  };

  if (partners.length === 0) {
    return emptyText ? <Text style={styles.emptyNote}>{emptyText}</Text> : null;
  }

  return (
    <View style={styles.sectionWrap}>
      <Text style={styles.section}>Share with</Text>
      <View style={styles.card}>
        {partners.map((partner, index) => (
          <View key={partner.id} style={[styles.shareRow, index > 0 && styles.rowBorder]}>
            <Text style={styles.shareTitle} numberOfLines={1}>
              {partner.name}
            </Text>
            <Switch
              value={partnerIds.has(partner.id)}
              disabled={saving.has(partner.id)}
              onValueChange={(next) => void toggle(partner.id, next)}
              trackColor={{ false: '#e5e5ea', true: '#34c759' }}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    marginTop: 16,
    marginHorizontal: 12,
  },
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: '#6B6B70',
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    overflow: 'hidden',
  },
  shareRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shareTitle: {
    flex: 1,
    fontSize: 17,
    color: '#111',
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e5ea',
  },
  emptyNote: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.muted,
    paddingVertical: 12,
  },
});
