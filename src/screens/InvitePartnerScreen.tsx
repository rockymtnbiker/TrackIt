import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
import {
  askForContacts,
  chooseMoreContacts,
  contactsAskSeen,
  getContactsAccess,
  markContactsAskSeen,
  searchContactNumbers,
  type ContactNumber,
  type ContactsAccess,
} from '../lib/phoneContacts';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap } from '../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'InvitePartner'>;

/**
 * loading: checking contacts access. ask: 20d, the in-app ask before the iOS prompt (first time
 * only). search: 20, with 20b when nothing matches. manual: 20c, name and number typed in.
 */
type Mode = 'loading' | 'ask' | 'search' | 'manual';

const NOT_ASKED: ContactsAccess = { state: 'not-asked', limited: false };

/**
 * "Invite a partner" (boards 20, 20b to 20e; InviteText for the message). Contacts are searched on
 * the phone and never uploaded, stored or logged; the chosen or typed number only goes into the
 * Messages link. "Share an invite link instead" uses the share sheet; the name is optional there.
 */
export default function InvitePartnerScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('loading');
  const [access, setAccess] = useState<ContactsAccess>(NOT_ASKED);
  const [settingsSheet, setSettingsSheet] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ContactNumber[]>([]);
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<ContactNumber | null>(null);
  const [focused, setFocused] = useState<'name' | 'phone' | 'search' | null>(null);
  const [busy, setBusy] = useState<'send' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openedSettings = useRef(false);
  const searchRun = useRef(0);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // First open: search if contacts are on; 20d if iOS hasn't asked and 20d hasn't shown; else 20c.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const current = await getContactsAccess();
      if (cancelled) {
        return;
      }
      setAccess(current);
      if (current.state === 'on') {
        setMode('search');
      } else if (current.state === 'not-asked' && !(await contactsAskSeen())) {
        if (!cancelled) {
          void markContactsAskSeen();
          setMode('ask');
        }
      } else if (!cancelled) {
        setMode('manual');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Back from Settings (20e): show search if Contacts is now on.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || !openedSettings.current) {
        return;
      }
      openedSettings.current = false;
      void getContactsAccess().then((current) => {
        setAccess(current);
        if (current.state === 'on') {
          setSettingsSheet(false);
          setMode('search');
        }
      });
    });
    return () => subscription.remove();
  }, []);

  const runSearch = useCallback(async (text: string) => {
    const run = ++searchRun.current;
    let found: ContactNumber[] = [];
    try {
      found = await searchContactNumbers(text);
    } catch {
      found = [];
    }
    if (run !== searchRun.current) {
      return;
    }
    setRows(found);
    setSearched(true);
    setSelected((current) => (current && found.some((row) => row.key === current.key) ? current : null));
  }, []);

  useEffect(() => {
    if (mode !== 'search') {
      return;
    }
    const timer = setTimeout(() => void runSearch(query), 150);
    return () => clearTimeout(timer);
  }, [mode, query, runSearch]);

  // From the goal share sheet: back to it. Otherwise: People.
  const backToPeople = () =>
    route.params?.returnTo === 'back' ? navigation.goBack() : navigation.popTo('CommunityMain');

  const allowContacts = async () => {
    const current = await askForContacts();
    setAccess(current);
    setMode(current.state === 'on' ? 'search' : 'manual');
  };

  // 20c's link: the iOS prompt if iOS hasn't asked yet, otherwise 20e.
  const pickFromContacts = async () => {
    const current = await getContactsAccess();
    setAccess(current);
    if (current.state === 'on') {
      setMode('search');
    } else if (current.state === 'not-asked') {
      await allowContacts();
    } else {
      setSettingsSheet(true);
    }
  };

  const openSettings = () => {
    openedSettings.current = true;
    void Linking.openSettings();
  };

  const moreContacts = async () => {
    await chooseMoreContacts();
    void runSearch(query);
  };

  const trimmedQuery = query.trim();
  const noMatch = mode === 'search' && searched && trimmedQuery.length > 0 && rows.length === 0;

  // Who the invite goes to, from whichever form is showing.
  let inviteName = '';
  let inviteNumber = '';
  if (mode === 'manual') {
    inviteName = name.trim();
    inviteNumber = phone;
  } else if (selected) {
    inviteName = selected.firstName;
    inviteNumber = selected.number;
  } else if (noMatch) {
    inviteName = trimmedQuery;
    inviteNumber = phone;
  }
  const ready = inviteName.length > 0 && inviteNumber.replace(/\D/g, '').length > 0;
  const firstName = selected ? selected.firstName : inviteName.split(/\s+/)[0] ?? '';

  const send = async (how: 'send' | 'share') => {
    if (busy) {
      return;
    }
    setBusy(how);
    setError(null);
    let code: string;
    try {
      code = await createPartnerInvite(inviteName);
    } catch {
      setError('Could not create the invite. Check your connection and try again.');
      setBusy(null);
      return;
    }
    const text = partnerInviteText(inviteName, code);
    if (how === 'send') {
      await openInviteMessage(text, inviteNumber);
    } else {
      await shareInviteText(text);
    }
    setBusy(null);
    backToPeople();
  };

  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
      <BackCircle onPress={() => navigation.goBack()} />
    </View>
  );

  if (mode === 'loading') {
    return <View style={styles.screen}>{topBar}</View>;
  }

  if (mode === 'ask') {
    return (
      <View style={styles.screen}>
        {topBar}
        <View style={[styles.ask, { paddingBottom: insets.bottom + space.xl }]}>
          <View style={styles.askBody}>
            <View style={styles.askIcon}>
              <Ionicons name="person" size={36} color={colors.blueText} />
            </View>
            <Text style={styles.askTitle} accessibilityRole="header">
              Pick a partner from your contacts
            </Text>
            <Text style={styles.askText}>
              Select a friend from your contacts to be your accountability partner. Your contacts
              stay on your phone and are never uploaded.
            </Text>
          </View>
          <PrimaryButton label="Yes, use my contacts" onPress={() => void allowContacts()} />
          <TextLinkButton label="I will type a number instead" onPress={() => setMode('manual')} />
          <Text style={styles.note}>Your phone will ask you to confirm.</Text>
        </View>
      </View>
    );
  }

  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      {topBar}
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

        {mode === 'search' ? (
          <>
            <View style={[styles.search, focused === 'search' && styles.fieldFocused]}>
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                onFocus={() => setFocused('search')}
                onBlur={() => setFocused(null)}
                placeholder="Search contacts"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search contacts"
                style={styles.searchInput}
              />
              {query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
                >
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>

            {noMatch ? (
              <>
                <Text style={styles.manualLine}>
                  No contacts named {trimmedQuery}. Add their number and we will text them the
                  invite.
                </Text>
                <PhoneField
                  value={phone}
                  onChangeText={setPhone}
                  focused={focused === 'phone'}
                  onFocus={() => setFocused('phone')}
                  onBlur={() => setFocused(null)}
                />
                <Text style={styles.smallNote}>
                  Contacts are matched on your phone and never uploaded. The number is only used
                  to open your message.
                </Text>
              </>
            ) : (
              <>
                {rows.length > 0 ? (
                  <View style={styles.card}>
                    {rows.map((row, index) => (
                      <ContactRow
                        key={row.key}
                        row={row}
                        query={trimmedQuery}
                        selected={selected?.key === row.key}
                        first={index === 0}
                        onPress={() =>
                          setSelected((current) => (current?.key === row.key ? null : row))
                        }
                      />
                    ))}
                  </View>
                ) : null}
                <Text style={styles.smallNote}>
                  Contacts are matched on your phone and never uploaded.
                </Text>
              </>
            )}
            {access.limited ? (
              <TextLinkButton label="Choose more contacts" onPress={() => void moreContacts()} />
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.manualLine}>
              Enter their name and phone number, and we will text them the invite.
            </Text>
            <TextLinkButton
              label="Pick from my contacts instead"
              onPress={() => void pickFromContacts()}
            />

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
            <PhoneField
              value={phone}
              onChangeText={setPhone}
              focused={focused === 'phone'}
              onFocus={() => setFocused('phone')}
              onBlur={() => setFocused(null)}
            />
          </>
        )}

        <PrimaryButton
          label={firstName ? `Send invite to ${firstName}` : 'Send invite'}
          onPress={() => void send('send')}
          disabled={!ready || busy === 'share'}
          busy={busy === 'send'}
          style={styles.send}
        />
        {mode === 'manual' ? (
          <Text style={styles.note}>The number is only used to open your message.</Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TextLinkButton
          label="Share an invite link instead"
          onPress={() => void send('share')}
          disabled={busy != null}
        />
      </ScrollView>

      <BottomSheet
        visible={settingsSheet}
        title="Turn on Contacts"
        subtitle="Your phone only asks once. To pick from your contacts, open Settings, tap TrackIt, and switch on Contacts. Then come back here."
        onClose={() => setSettingsSheet(false)}
      >
        <PrimaryButton label="Open Settings" onPress={openSettings} style={styles.sheetButton} />
        <TextLinkButton label="Not now" muted onPress={() => setSettingsSheet(false)} />
      </BottomSheet>
    </KeyboardSafe>
  );
}

function PhoneField({
  value,
  onChangeText,
  focused,
  onFocus,
  onBlur,
}: {
  value: string;
  onChangeText: (text: string) => void;
  focused: boolean;
  onFocus: () => void;
  onBlur: () => void;
}) {
  return (
    <>
      <Text style={styles.label}>PHONE NUMBER</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        accessibilityLabel="Phone number"
        style={[styles.field, focused && styles.fieldFocused]}
      />
    </>
  );
}

/** Board 20's row: initial avatar, name with the typed part bold, number, round select mark. */
function ContactRow({
  row,
  query,
  selected,
  first,
  onPress,
}: {
  row: ContactNumber;
  query: string;
  selected: boolean;
  first: boolean;
  onPress: () => void;
}) {
  const detail = row.label ? `${row.label} · ${row.number}` : row.number;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${row.name}, ${detail}`}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.row, !first && styles.rowLine, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{row.name.charAt(0).toUpperCase()}</Text>
      </View>
      <View style={styles.rowText}>
        <MatchedName name={row.name} query={query} />
        <Text style={styles.rowNumber} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <View style={[styles.mark, selected && styles.markOn]}>
        {selected ? <Ionicons name="checkmark" size={16} color={colors.card} /> : null}
      </View>
    </Pressable>
  );
}

function MatchedName({ name, query }: { name: string; query: string }) {
  const at = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) {
    return (
      <Text style={styles.rowName} numberOfLines={1}>
        {name}
      </Text>
    );
  }
  return (
    <Text style={styles.rowName} numberOfLines={1}>
      {name.slice(0, at)}
      <Text style={styles.rowNameMatch}>{name.slice(at, at + query.length)}</Text>
      {name.slice(at + query.length)}
    </Text>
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
  search: {
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingLeft: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xl,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 16,
    color: colors.text,
  },
  clear: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    marginTop: space.md,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  rowLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  rowText: {
    flex: 1,
  },
  rowName: {
    fontSize: 15,
    color: colors.text,
  },
  rowNameMatch: {
    fontWeight: fonts.bold,
  },
  rowNumber: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  mark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  smallNote: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.sm,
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
  ask: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
  askBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.blueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
    marginTop: space.xl,
  },
  askText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.md,
  },
  sheetButton: {
    marginTop: space.xl,
  },
  pressed: {
    opacity: 0.7,
  },
});
