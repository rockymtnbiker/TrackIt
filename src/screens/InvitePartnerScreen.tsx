import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackCircle, PrimaryButton, TextLinkButton } from '../components/InviteParts';
import { KeyboardSafe } from '../components/KeyboardSafe';
import {
  createPartnerInvite,
  openInviteMessage,
  partnerInviteText,
  shareInviteText,
} from '../lib/invitesApi';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors, fonts, space } from '../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'InvitePartner'>;

/**
 * "Invite a partner" (boards InviteSettings and InviteNoMatch, manual parts; InviteText for the
 * message). Task screen: no bar, back circle. Without contacts access the form takes a name and a
 * phone number and opens Messages with the invite. The number is only put in the Messages link and
 * is never stored. "Share an invite link instead" uses the share sheet; the name is optional there.
 */
export default function InvitePartnerScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [focused, setFocused] = useState<'name' | 'phone' | null>(null);
  const [busy, setBusy] = useState<'send' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trimmedName = name.trim();
  const ready = trimmedName.length > 0 && phone.replace(/\D/g, '').length > 0;

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // From the goal share sheet: back to it. Otherwise: People.
  const backToPeople = () =>
    route.params?.returnTo === 'back' ? navigation.goBack() : navigation.popTo('CommunityMain');

  const send = async (how: 'send' | 'share') => {
    if (busy) {
      return;
    }
    setBusy(how);
    setError(null);
    let code: string;
    try {
      code = await createPartnerInvite(trimmedName);
    } catch {
      setError('Could not create the invite. Check your connection and try again.');
      setBusy(null);
      return;
    }
    const text = partnerInviteText(trimmedName, code);
    if (how === 'send') {
      await openInviteMessage(text, phone);
    } else {
      await shareInviteText(text);
    }
    setBusy(null);
    backToPeople();
  };

  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <BackCircle onPress={() => navigation.goBack()} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Invite a partner
        </Text>
        <Text style={styles.lead}>
          Pick someone who supports you, pushes you, and keeps you moving. They see only the goals
          you choose to share.
        </Text>

        <PickFromContactsSlot />

        <Text style={styles.manualLine}>
          Enter their name and phone number, and we will text them the invite.
        </Text>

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

/** Hidden slot: "Pick from my contacts instead" (slice 12f). */
function PickFromContactsSlot() {
  return null;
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
  manualLine: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.xl,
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
