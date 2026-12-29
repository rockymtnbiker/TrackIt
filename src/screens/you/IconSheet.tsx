import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheet, SheetPrimaryButton, SheetQuietButton } from '../../components/BottomSheet';
import { normalizeIconLetters, setMyIconLetters } from '../../lib/identity';
import { saveIconLetters } from '../../lib/profileApi';
import { colors, fonts, radius, space } from '../../theme';
import { ComingSoonTag } from './ComingSoonTag';

/**
 * Your icon (66): a preview, up to two letters of his choice (letters only, saved uppercase, never
 * blank, no word filter), and the photo and gallery options, which say "Coming soon".
 */
export function IconSheet({
  visible,
  userId,
  letters,
  onClose,
}: {
  visible: boolean;
  userId: string;
  letters: string;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(letters);
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setDraft(letters);
    }
  }, [visible, letters]);

  const done = () => {
    const clean = normalizeIconLetters(draft);
    if (!clean || saving) {
      return;
    }
    if (clean === letters) {
      onClose();
      return;
    }
    setSaving(true);
    void saveIconLetters(clean)
      .then(() => {
        setMyIconLetters(userId, clean);
        onClose();
      })
      .catch((error) => {
        Alert.alert(
          'Could not save your icon',
          error instanceof Error ? error.message : 'Please try again.',
        );
      })
      .finally(() => setSaving(false));
  };

  return (
    <BottomSheet visible={visible} title="Your icon" onClose={onClose} avoidKeyboard>
      <View style={styles.preview} accessibilityLabel={`Icon preview, ${draft || 'empty'}`}>
        <Text style={styles.previewText}>{draft}</Text>
      </View>
      <Text style={styles.label}>Your letters (up to 2)</Text>
      <TextInput
        value={draft}
        onChangeText={(value) => setDraft(normalizeIconLetters(value))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={4}
        returnKeyType="done"
        onSubmitEditing={done}
        style={[styles.input, focused && styles.inputFocused]}
        accessibilityLabel="Your letters, up to 2"
      />
      <ComingSoonRow icon="image-outline" title="Upload a photo" sub="From your phone" message="Uploading a photo comes in a later update." />
      <ComingSoonRow icon="grid-outline" title="TrackIt gallery" sub="Pick an image" message="Picking an image from the TrackIt gallery comes in a later update." />
      <SheetPrimaryButton
        label="Done"
        onPress={done}
        disabled={!normalizeIconLetters(draft) || saving}
        large
      />
      <SheetQuietButton label="Cancel" onPress={onClose} link />
    </BottomSheet>
  );
}

function ComingSoonRow({
  icon,
  title,
  sub,
  message,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
  message: string;
}) {
  return (
    <Pressable
      onPress={() => Alert.alert('Coming soon', message)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityLabel={`${title}, ${sub}, coming soon`}
    >
      <Ionicons name={icon} size={20} color={colors.muted} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      <ComingSoonTag />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  preview: {
    alignSelf: 'center',
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.lg,
    marginBottom: space.lg,
  },
  previewText: {
    fontSize: 34,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    marginBottom: space.xs,
  },
  input: {
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    fontSize: 20,
    color: colors.text,
    marginBottom: space.md,
  },
  inputFocused: {
    borderWidth: 2,
    borderColor: colors.blue,
  },
  row: {
    height: 60,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginBottom: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  rowSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
});
