import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { NAME_EXAMPLE } from '../../lib/newGoal';
import { colors } from '../../theme';

/** A goal's name. The example shows only while the field is empty and he isn't in it. */
export function GoalNameInput({ onFocus, onBlur, ...props }: Omit<TextInputProps, 'placeholder'>) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      {...props}
      placeholder={focused ? undefined : NAME_EXAMPLE}
      placeholderTextColor={colors.muted}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
    />
  );
}
