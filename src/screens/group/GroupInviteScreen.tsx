import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackCircle, PrimaryButton, TextLinkButton } from '../../components/InviteParts';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { createGroupInvite, groupErrorMessage, groupInviteText } from '../../lib/groupsApi';
import { openInviteMessage, shareInviteText } from '../../lib/invitesApi';
import { useKeyboardOpen } from '../../lib/useKeyboardOpen';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, space } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupInvite'>;

/**
 * Invite one person to a group (slice 14c; board 20c with group wording). Admins only: the server
 * refuses anyone else. Each invite is a single-use code that works for 14 days. The phone number is
 * only put in the Messages link and is never stored. Back to Members afterwards.
 */
export default function GroupInviteScreen({ navigation, route }: Props) {
  const { groupId, groupName } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const keyboardOpen = useKeyboardOpen();
  // "Share an invite link instead" sits below Send invite: the padding clears the floating bar
  // (hidden while the keyboard is open), and on iOS the scroll adds the keyboard's height.
  const bottomPadding =
    (keyboardOpen ? 0 : tabBarHeight > 0 ? tabBarHeight : insets.bottom) + space.xl;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [focused, setFocused] = useState<'name' | 'phone' | null>(null);
  const [busy, setBusy] = useState<'send' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trimmedName = name.trim();
  const ready = trimmedName.length > 0 && phone.replace(/\D/g, '').length > 0;

  const send = async (how: 'send' | 'share') => {
    if (busy) {
      return;
    }
    setBusy(how);
    setError(null);
    let code: string;
    try {
      code = (await createGroupInvite(groupId, trimmedName)).code;
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not create the invite. Check your connection and try again.'));
      setBusy(null);
      return;
    }
    const text = groupInviteText(trimmedName, groupName, code);
    if (how === 'send') {
      await openInviteMessage(text, phone);
    } else {
      await shareInviteText(text);
    }
    setBusy(null);
    navigation.goBack();
  };

  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0} enabled={Platform.OS !== 'ios'}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <BackCircle onPress={() => navigation.goBack()} />
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          {`Invite to ${groupName}`}
        </Text>
        <Text style={styles.lead}>Enter their name and phone number, and we will text them the invite.</Text>

        <Text style={styles.label}>NAME</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          onFocus={() => setFocused('name')}
          onBlur={() => setFocused(null)}
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="givenName"
          returnKeyType="next"
          maxLength={60}
          accessibilityLabel="Name"
          style={[styles.field, focused === 'name' && styles.fieldFocused]}
        />

        <Text style={styles.label}>PHONE NUMBER</Text>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          onFocus={() => setFocused('phone')}
          onBlur={() => setFocused(null)}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          accessibilityLabel="Phone number"
          style={[styles.field, focused === 'phone' && styles.fieldFocused]}
        />

        <PrimaryButton
          label={trimmedName ? `Send invite to ${trimmedName}` : 'Send invite'}
          onPress={() => void send('send')}
          disabled={!ready || busy === 'share'}
          busy={busy === 'send'}
          style={styles.send}
        />
        <Text style={styles.note}>The number is only used to open your message.</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TextLinkButton
          label="Share an invite link instead"
          onPress={() => void send('share')}
          disabled={busy != null}
        />
      </ScrollView>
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
  label: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  field: {
    height: 52,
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
  send: {
    marginTop: space.xl,
  },
  note: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  error: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
});
