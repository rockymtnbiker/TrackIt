import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAYA_DISCOVER } from '../constants/maya/discover';
import { groupErrorMessage } from '../lib/groupsApi';
import { ageRangeFromChoice, saveAgeRange } from '../lib/profileApi';

const AGE_NODE = MAYA_DISCOVER.nodes.find((node) => node.id === 'age');

export function GroupAgeSheet({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const options = AGE_NODE?.options ?? [];

  const choose = async (id: string, label: string) => {
    if (busy) {
      return;
    }
    const stored = ageRangeFromChoice(id) ?? ageRangeFromChoice(label);
    if (!stored) {
      return;
    }
    setBusy(true);
    try {
      await saveAgeRange(stored);
      onSaved();
    } catch (error) {
      Alert.alert('Could not save your age range', groupErrorMessage(error, 'Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} onPress={() => undefined}>
          <Text style={styles.title}>{AGE_NODE?.text ?? "First, a little about you. What's your age range?"}</Text>
          {options.map((option) => (
            <Pressable
              key={option.id}
              onPress={() => void choose(option.id, option.label)}
              disabled={busy}
              style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={option.label}
            >
              <Text style={styles.choiceText}>{option.label}</Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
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
  choice: {
    minHeight: 48,
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e5ea',
  },
  choiceText: {
    fontSize: 17,
    color: '#111',
  },
  pressed: {
    opacity: 0.55,
  },
});
