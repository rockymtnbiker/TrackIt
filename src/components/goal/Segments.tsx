import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, tap, text } from '../../theme';

/** A full-width choice of two to four words in one gray bar, as the Create sheet's goal type. */
export function Segments<Value extends string>({
  options,
  selected,
  onSelect,
  disabled,
  accessibilityLabel,
}: {
  options: readonly { value: Value; label: string }[];
  selected: Value;
  onSelect: (value: Value) => void;
  /** Values shown grayed out that can't be picked. */
  disabled?: (value: Value) => boolean;
  accessibilityLabel: string;
}) {
  return (
    <View
      style={styles.bar}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const isSelected = option.value === selected;
        const isDisabled = disabled?.(option.value) === true;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!isSelected) {
                onSelect(option.value);
              }
            }}
            disabled={isDisabled}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected, disabled: isDisabled }}
            style={[styles.item, isSelected && styles.itemSelected, isDisabled && styles.disabled]}
          >
            <Text
              style={[styles.text, isSelected && styles.textSelected]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    padding: 2,
  },
  item: {
    flex: 1,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md - 2,
  },
  itemSelected: {
    backgroundColor: colors.card,
  },
  disabled: {
    opacity: 0.4,
  },
  text: {
    ...text.tab,
    color: colors.muted,
  },
  textSelected: {
    color: colors.text,
  },
});
