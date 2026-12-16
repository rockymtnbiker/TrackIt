import { Alert } from 'react-native';
import type { Goal } from '../types/goal';
import { buildChildrenMap } from './goalTree';

export function descendantIds(rootId: string, nodes: Goal[]): string[] {
  const childrenMap = buildChildrenMap(nodes);
  const ids: string[] = [];
  const seen = new Set<string>();
  const stack = [...(childrenMap.get(rootId) ?? [])];

  while (stack.length > 0) {
    const child = stack.pop();
    if (!child || seen.has(child.id)) {
      continue;
    }
    seen.add(child.id);
    ids.push(child.id);
    for (const grandchild of childrenMap.get(child.id) ?? []) {
      stack.push(grandchild);
    }
  }

  return ids;
}

export function deleteMessage(count: number, isStep = false): string {
  const noun = isStep ? 'This step' : 'This goal';
  if (count <= 0) {
    return `${noun} will be deleted.`;
  }
  if (count === 1) {
    return `${noun} and 1 sub-step will be deleted.`;
  }
  return `${noun} and ${count} sub-steps will be deleted.`;
}

/** Same dialog the Plan list uses for swipe-to-delete. A step asks "Delete this step?". */
export function confirmDeleteGoal(count: number, onDelete: () => void, isStep = false): void {
  Alert.alert(isStep ? 'Delete this step?' : 'Delete goal?', deleteMessage(count, isStep), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onDelete },
  ]);
}
