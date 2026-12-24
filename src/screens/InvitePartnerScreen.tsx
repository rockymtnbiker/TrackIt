import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from '../components/BottomSheet';
import { BackCircle, PrimaryButton, TextLinkButton } from '../components/InviteParts';
import { KeyboardSafe } from '../components/KeyboardSafe';
import {
  createPartnerInvite,
  openInviteMessage,
  partnerInviteText,
  shareInviteText,
} from '../lib/invitesApi';
import { showGoalAddedToastWhenActive } from '../lib/goalAddedToast';
import { pickContact, type PickedContact } from '../lib/phoneContacts';
import { useKeyboardOpen } from '../lib/useKeyboardOpen';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'InvitePartner'>;

/**
 * "Invite a partner" (slice 12f; InviteText for the message). Task screen: no bar, back circle.
 * "Pick from my contacts" opens Apple's contact picker, which needs no contacts permission (TrackIt
 * never asks for it) and fills the name (first name) and number. Several numbers: a sheet to choose
 * one. No number: the field stays empty to type in. The number is only put in the Messages link and
 * is never stored. "Share an invite link instead" uses the share sheet; the name is optional there.
 */
export default function InvitePartnerScreen({ navigation, route }: Props) {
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
  const [choosing, setChoosing] = useState<PickedContact | null>(null);
  const trimmedName = name.trim();
  const ready = trimmedName.length > 0 && phone.replace(/\D/g, '').length > 0;

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const addedGoalId = route.params?.addedGoalId;
  useEffect(
    () =>
      addedGoalId
        ? navigation.addListener('beforeRemove', () => showGoalAddedToastWhenActive(addedGoalId))
        : undefined,
    [navigation, addedGoalId],
  );

  const pickFromContacts = async () => {
    const picked = await pickContact();
    if (!picked) {
      return; // Closed the picker: nothing changes, no error.
    }
    setError(null);
    setName(picked.firstName);
    if (picked.numbers.length > 1) {
      setPhone('');
      setChoosing(picked);
    } else {
      setPhone(picked.numbers[0]?.number ?? '');
    }
  };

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
          Invite a partner
        </Text>
        <Text style={styles.lead}>
          Pick someone who supports you, pushes you, and keeps you moving. They see only the goals
          you choose to share.
        </Text>

        <Pressable
          onPress={() => void pickFromContacts()}
          accessibilityRole="button"
          accessibilityLabel="Pick from my contacts"
          style={({ pressed }) => [styles.pick, pressed && styles.pressed]}
        >
          <Ionicons name="person-circle-outline" size={22} color={colors.text} />
          <Text style={styles.pickText}>Pick from my contacts</Text>
        </Pressable>

        <Text style={styles.manualLine}>Or enter their name and number</Text>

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
        <Text style={styles.onlyPicked}>TrackIt only sees the person you pick.</Text>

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

      <BottomSheet
        visible={choosing != null}
        title="Which number?"
        subtitle={choosing ? `${choosing.name} has more than one number.` : undefined}
        onClose={() => setChoosing(null)}
      >
        <View style={styles.numbers}>
          {(choosing?.numbers ?? []).map((item, index) => (
            <Pressable
              key={item.number}
              onPress={() => {
                setPhone(item.number);
                setChoosing(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={item.label ? `${item.label}, ${item.number}` : item.number}
              style={({ pressed }) => [
                styles.numberRow,
                index > 0 && styles.numberLine,
                pressed && styles.pressed,
              ]}
            >
              {item.label ? <Text style={styles.numberLabel}>{item.label}</Text> : null}
              <Text style={styles.number}>{item.number}</Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>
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
  pick: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.outline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.xl,
  },
  pickText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  onlyPicked: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.sm,
  },
  numbers: {
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    paddingHorizontal: space.lg,
    marginTop: space.lg,
  },
  numberRow: {
    minHeight: tap + space.md,
    justifyContent: 'center',
    paddingVertical: space.sm,
  },
  numberLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  numberLabel: {
    fontSize: 12,
    color: colors.muted,
  },
  number: {
    fontSize: 16,
    color: colors.text,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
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
