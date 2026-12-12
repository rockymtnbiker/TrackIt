import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackCircle, PINNED_BOTTOM, PRIMARY_HEIGHT, PrimaryButton } from '../../components/InviteParts';
import { GroupAgeSheet } from '../../components/GroupSheets';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { groupErrorMessage, isAgeRangeMissing, startGroup } from '../../lib/groupsApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, space } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'StartGroup'>;

const NAME_MAX = 40;

/**
 * Board 22 (slice 14d): a group name, then Create group. People are invited later from Members
 * (contact search and chips come with the native build). People checks the age range first.
 */
export default function StartGroupScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, PINNED_BOTTOM);
  const [name, setName] = useState('');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ageOpen, setAgeOpen] = useState(false);
  const trimmed = name.trim();

  const create = async () => {
    if (busy || !trimmed) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const group = await startGroup(trimmed);
      navigation.replace('GroupReady', { groupId: group.id, groupName: group.name });
    } catch (cause) {
      if (isAgeRangeMissing(cause)) {
        // People asks first; this covers an age range cleared since then.
        setAgeOpen(true);
        setBusy(false);
        return;
      }
      setError(groupErrorMessage(cause, 'Could not create the group. Check your connection and try again.'));
      setBusy(false);
    }
  };

  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <BackCircle onPress={() => navigation.goBack()} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Start a group
        </Text>
        <Text style={styles.lead}>Invite only. Up to 25 people. You will be the admin.</Text>
        <TextInput
          value={name}
          onChangeText={(value) => {
            setName(value);
            if (error) {
              setError(null);
            }
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="Group name"
          placeholderTextColor={colors.muted}
          maxLength={NAME_MAX}
          autoFocus
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={() => void create()}
          accessibilityLabel="Group name"
          style={[styles.field, focused && styles.fieldFocused]}
        />
        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom }]}>
        <PrimaryButton label="Create group" onPress={() => void create()} disabled={!trimmed} busy={busy} />
      </View>
      <GroupAgeSheet
        visible={ageOpen}
        onClose={() => setAgeOpen(false)}
        onSaved={() => {
          setAgeOpen(false);
          void create();
        }}
      />
    </KeyboardSafe>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: PRIMARY_HEIGHT + space.xl,
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  lead: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.sm,
  },
  field: {
    height: 52,
    marginTop: space.xl,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.text,
  },
  fieldFocused: {
    borderWidth: 1.5,
    borderColor: colors.blue,
  },
  error: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.sm,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
});
