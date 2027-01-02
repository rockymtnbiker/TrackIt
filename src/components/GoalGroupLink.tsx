import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { isFinished } from '../lib/goalStatus';
import { formatAmount } from '../lib/goalDetailText';
import { getAllGoals } from '../lib/goalTreeApi';
import { canConnect, type ConnectTarget } from '../lib/groupGoalShape';
import {
  connectGoalToGroupGoal,
  disconnectGoal,
  groupErrorMessage,
  listGroupGoals,
  listMyGroups,
} from '../lib/groupsApi';
import { getGroupWeek, memberDoneText } from '../lib/groupWeekApi';
import { todayLocal } from '../lib/localDate';
import { startOfWeek } from '../lib/week';
import { colors, radius, space, tap, text } from '../theme';
import type { Goal } from '../types/goal';
import { ConnectPickSheet, DisconnectSheet, type ConnectOption } from './GroupConnectSheets';
import { useGroupGoalLabels } from './GroupGoalTag';

/**
 * The Group goal row on a goal's Details (board 9c, slice 14e).
 * - A group copy: the group's name, as before.
 * - Connected (21i): my goal's name, "Connected · 2 of 3 this week" and Disconnect (21j sheet).
 * - Neither: "Not connected" with a chevron, opening "Connect to a group goal".
 */
export function GoalGroupLink({
  goal,
  onChanged,
  labelLeft = false,
}: {
  goal: Goal;
  onChanged: () => void;
  /** "Group goal" inside the row, to the left of its value (Details), instead of above it. */
  labelLeft?: boolean;
}) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const labels = useGroupGoalLabels([goal.groupGoalId]);
  const label = goal.groupGoalId ? labels.get(goal.groupGoalId) : undefined;
  const connected = goal.groupGoalId != null && goal.groupLink === 'connected';
  const [weekLine, setWeekLine] = useState<string | null>(null);
  const [groupGoalTitle, setGroupGoalTitle] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [options, setOptions] = useState<ConnectOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groupId = label?.groupId ?? null;
  const loadWeek = useCallback(async () => {
    if (!connected || !groupId || !goal.groupGoalId) {
      setWeekLine(null);
      return;
    }
    try {
      const week = await getGroupWeek(groupId, startOfWeek(todayLocal(), settings.weekStart));
      const entry = week.goals.find((item) => item.groupGoalId === goal.groupGoalId);
      const mine = entry?.members.find((member) => member.userId === user?.id);
      setGroupGoalTitle(entry?.title ?? null);
      if (!entry || !mine) {
        setWeekLine('Connected');
        return;
      }
      setWeekLine(
        entry.kind === 'once'
          ? `Connected · ${memberDoneText(mine)}`
          : entry.kind === 'addsUp'
            ? `Connected · ${formatAmount(mine.done)}${mine.target ? ` of ${formatAmount(mine.target)}` : ''} so far`
            : `Connected · ${formatAmount(mine.done)} of ${formatAmount(mine.target ?? 0)} this week`,
      );
    } catch {
      setWeekLine('Connected');
    }
  }, [connected, groupId, goal.groupGoalId, settings.weekStart, user?.id]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  const openConnect = async () => {
    setError(null);
    setOptions([]);
    setConnectOpen(true);
    try {
      const [mine, groups] = await Promise.all([getAllGoals(), listMyGroups()]);
      const lists = await Promise.all(
        groups.map((group) =>
          listGroupGoals(group.id)
            .then((goals) => goals.map((item) => ({ item, groupName: group.name })))
            .catch(() => []),
        ),
      );
      const self = mine.find((item) => item.id === goal.id) ?? goal;
      const next: ConnectOption[] = [];
      for (const { item, groupName } of lists.flat()) {
        const unit = item.unit?.trim() ? item.unit : null;
        const target: ConnectTarget = {
          kind: item.plannedDays == null ? (unit == null ? 'once' : 'addsUp') : 'repeats',
          unit,
        };
        if (canConnect(self, target, mine)) {
          next.push({ id: item.id, title: item.title.trim() || 'Untitled', sub: groupName });
        }
      }
      setOptions(next);
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load your group goals.'));
    }
  };

  const connect = async (groupGoalId: string) => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await connectGoalToGroupGoal(goal.id, groupGoalId);
      setConnectOpen(false);
      onChanged();
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not connect the goal.'));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await disconnectGoal(goal.id);
      setDisconnectOpen(false);
      onChanged();
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not disconnect the goal.'));
    } finally {
      setBusy(false);
    }
  };

  const goalTitle = goal.title.trim() || 'Untitled';
  const labelAbove = labelLeft ? null : <Text style={styles.label}>Group goal</Text>;
  const labelInside = labelLeft ? <Text style={styles.leftLabel}>Group goal</Text> : null;

  if (goal.groupGoalId && !connected) {
    return (
      <>
        {labelAbove}
        <View style={styles.row}>
          {labelInside}
          <Text style={[styles.value, styles.flex, styles.padded]} numberOfLines={2}>
            {label?.name ?? 'Group goal'}
          </Text>
        </View>
      </>
    );
  }

  if (connected) {
    return (
      <>
        {labelAbove}
        <View style={styles.row}>
          {labelInside}
          <View style={[styles.flex, styles.padded]}>
            <Text style={styles.value} numberOfLines={2}>
              {goalTitle}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {weekLine ?? 'Connected'}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setError(null);
              setDisconnectOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Disconnect ${goalTitle}`}
            style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
          >
            <Text style={styles.link}>Disconnect</Text>
          </Pressable>
        </View>
        <DisconnectSheet
          visible={disconnectOpen}
          goalTitle={goal.ownTitle?.trim() || goalTitle}
          groupGoalTitle={groupGoalTitle ?? goalTitle}
          busy={busy}
          error={error}
          onDisconnect={() => void disconnect()}
          onClose={() => setDisconnectOpen(false)}
        />
      </>
    );
  }

  if (goal.parentId != null || isFinished(goal)) {
    return null;
  }

  return (
    <>
      {labelAbove}
      <Pressable
        onPress={() => void openConnect()}
        accessibilityRole="button"
        accessibilityLabel="Group goal, not connected"
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        {labelInside}
        <Text style={[styles.value, styles.muted, styles.flex, styles.padded]}>Not connected</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} style={styles.chevron} />
      </Pressable>
      <ConnectPickSheet
        visible={connectOpen}
        title="Connect to a group goal"
        lead={`Progress you log on ${goalTitle} also counts toward the group goal, so you only log once. Progress from before today stays only on your goal.`}
        options={options}
        confirmLabel={() => 'Connect'}
        emptyText="None of your group goals can connect to this goal."
        busy={busy}
        error={error}
        onConfirm={(id) => void connect(id)}
        onClose={() => setConnectOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  leftLabel: {
    ...text.body,
    color: colors.muted,
    width: 104,
    paddingLeft: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    minHeight: tap,
  },
  flex: {
    flex: 1,
  },
  padded: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  value: {
    ...text.body,
    color: colors.text,
  },
  muted: {
    color: colors.muted,
  },
  sub: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: 2,
  },
  chevron: {
    marginRight: space.md,
  },
  linkButton: {
    minHeight: tap,
    minWidth: tap,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    ...text.pill,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.6,
  },
});
