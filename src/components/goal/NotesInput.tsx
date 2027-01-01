import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { colors } from '../../theme';

/** Notes. "Optional" shows only while the field is empty and he isn't in it, as GoalNameInput. */
export function NotesInput({ onFocus, onBlur, ...props }: Omit<TextInputProps, 'placeholder'>) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      {...props}
      multiline
      placeholder={focused ? undefined : 'Optional'}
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
