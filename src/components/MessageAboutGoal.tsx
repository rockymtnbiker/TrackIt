import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { getGoalShareTargets, type GoalShareTarget } from '../lib/messagesApi';
import type { ChatParams } from '../navigation/GoalsStackNavigator';
import { BottomSheet, SheetQuietButton, SheetSecondaryButton } from './BottomSheet';

/**
 * Messaging a partner about a goal or step: the chat opens with an "About: <title>" chip that tags
 * the next message. The people offered are the accepted partners the goal is shared with (or its
 * owner, on a partner's goal), minus anyone blocked either way. With several, a picker sheet comes
 * first.
 */
function useGoalMessage(goalId: string, isStep: boolean) {
  const navigation = useNavigation<NativeStackNavigationProp<{ Chat: ChatParams }>>();
  const [targets, setTargets] = useState<GoalShareTarget[]>([]);
  const [ready, setReady] = useState(false);
  const [picking, setPicking] = useState(false);
  const about = isStep ? 'about this step' : 'about this goal';

  const load = useCallback(async () => {
    try {
      setTargets(await getGoalShareTargets(goalId));
    } catch {
      setTargets([]);
    } finally {
      setReady(true);
    }
  }, [goalId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const open = (target: GoalShareTarget) => {
    setPicking(false);
    navigation.navigate('Chat', {
      connectionId: target.id,
      otherId: target.otherId,
      otherName: target.otherName,
      role: target.role,
      goalId,
    });
  };

  const start = () => {
    if (targets.length === 1) {
      open(targets[0]);
      return;
    }
    setPicking(true);
  };

  const picker: ReactNode = (
    <BottomSheet visible={picking} people title={`Message ${about}`} onClose={() => setPicking(false)}>
      {targets.map((target) => (
        <SheetSecondaryButton key={target.otherId} label={target.otherName} onPress={() => open(target)} />
      ))}
      <SheetQuietButton label="Cancel" onPress={() => setPicking(false)} />
    </BottomSheet>
  );

  const only = targets.length === 1 ? targets[0] : null;
  return { visible: ready && targets.length > 0, only, about, start, picker };
}

/** The white button on the version 1 goal and step screens ("Message Sam about this step"). */
export function MessageAboutGoal({ goalId, isStep = false }: { goalId: string; isStep?: boolean }) {
  const { visible, only, about, start, picker } = useGoalMessage(goalId, isStep);
  if (!visible) {
    return null;
  }
  const label = only ? `Message ${only.otherName} ${about}` : `Message ${about}`;
  return (
    <>
      <Pressable
        onPress={start}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      {picker}
    </>
  );
}

/**
 * The "Message" link beside Manage on the "Sam sees this goal" row (version 2 goal screen), in
 * the caller's link style. Draws nothing when there is no one to message.
 */
export function MessageGoalLink({
  goalId,
  buttonStyle,
  textStyle,
}: {
  goalId: string;
  buttonStyle: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
}) {
  const { visible, only, about, start, picker } = useGoalMessage(goalId, false);
  if (!visible) {
    return null;
  }
  return (
    <>
      <Pressable
        onPress={start}
        accessibilityRole="button"
        accessibilityLabel={only ? `Message ${only.otherName} ${about}` : `Message ${about}`}
        style={({ pressed }) => [buttonStyle, pressed && styles.pressed]}
      >
        <Text style={textStyle}>Message</Text>
      </Pressable>
      {picker}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: '#fff',
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 17,
    fontWeight: '600',
    color: '#007aff',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.55,
  },
});
