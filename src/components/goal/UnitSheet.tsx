import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DETAILS_UNITS } from '../../constants';
import { colors, radius, space, tap, text } from '../../theme';
import { BottomSheet, SheetQuietButton } from '../BottomSheet';

/** The unit dropdown on Details: the known units as plain rows, and a field to type another. */
export function UnitSheet({
  visible,
  unit,
  onPick,
  onClose,
}: {
  visible: boolean;
  unit: string;
  onPick: (unit: string) => void;
  onClose: () => void;
}) {
  const current = unit.trim() || 'times';
  const listed = DETAILS_UNITS.includes(current);
  const [own, setOwn] = useState('');

  useEffect(() => {
    if (visible) {
      setOwn(listed ? '' : current);
    }
  }, [visible, listed, current]);

  const typed = own.trim();

  return (
    <BottomSheet visible={visible} title="Unit" onClose={onClose} avoidKeyboard>
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {DETAILS_UNITS.map((option) => {
          const selected = option === current;
          return (
            <Pressable
              key={option}
              onPress={() => onPick(option)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text style={styles.rowText}>{option}</Text>
              {selected ? <Ionicons name="checkmark" size={20} color={colors.blue} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.ownRow}>
        <TextInput
          value={own}
          onChangeText={setOwn}
          placeholder="Type your own"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={() => {
            if (typed) {
              onPick(typed);
            }
          }}
          style={styles.ownInput}
          accessibilityLabel="Type your own unit"
        />
        <Pressable
          onPress={() => onPick(typed)}
          disabled={!typed}
          accessibilityRole="button"
          accessibilityState={{ disabled: !typed }}
          style={({ pressed }) => [styles.use, !typed && styles.disabled, pressed && styles.pressed]}
        >
          <Text style={styles.useText}>Use</Text>
        </Pressable>
      </View>
      <SheetQuietButton label="Cancel" onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    flexGrow: 0,
    flexShrink: 1,
    marginTop: space.md,
  },
  row: {
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  rowText: {
    ...text.body,
    fontSize: 16,
    color: colors.text,
  },
  ownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
  },
  ownInput: {
    flex: 1,
    minHeight: tap,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  use: {
    minHeight: tap,
    minWidth: tap,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useText: {
    ...text.pill,
    color: colors.blueText,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
