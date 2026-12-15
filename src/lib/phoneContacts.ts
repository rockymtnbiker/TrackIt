import AsyncStorage from '@react-native-async-storage/async-storage';
import { Contact, ContactField, getPermissionsAsync, requestPermissionsAsync } from 'expo-contacts';

/**
 * Contacts on the invite screen (slice 12f). Everything here stays on the phone: contacts are
 * searched on the device and never uploaded, stored or logged. Only the number the person picks
 * goes into the Messages link, as with a typed number.
 */

/** on: full or limited access (iOS 18 lets people share only some contacts). */
export type ContactsAccess = {
  state: 'on' | 'not-asked' | 'off';
  limited: boolean;
};

async function toAccess(
  response: Awaited<ReturnType<typeof getPermissionsAsync>>,
): Promise<ContactsAccess> {
  if (response.granted) {
    return { state: 'on', limited: response.accessPrivileges === 'limited' };
  }
  if (response.status === 'undetermined' && response.canAskAgain) {
    return { state: 'not-asked', limited: false };
  }
  return { state: 'off', limited: false };
}

export async function getContactsAccess(): Promise<ContactsAccess> {
  try {
    return await toAccess(await getPermissionsAsync());
  } catch {
    return { state: 'off', limited: false };
  }
}

/** The iOS prompt (iOS only asks once). */
export async function askForContacts(): Promise<ContactsAccess> {
  try {
    return await toAccess(await requestPermissionsAsync());
  } catch {
    return { state: 'off', limited: false };
  }
}

/** Limited access: iOS's picker to share more contacts with TrackIt. */
export async function chooseMoreContacts(): Promise<void> {
  try {
    await Contact.presentAccessPicker();
  } catch {
    // Not available before iOS 18, or closed.
  }
}

/** Whether 20d (the in-app ask) has been shown. Not contact data: only that the ask was seen. */
const ASK_SEEN_KEY = 'trackit.contactsAskSeen';

export async function contactsAskSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ASK_SEEN_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function markContactsAskSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(ASK_SEEN_KEY, '1');
  } catch {
    // Shown again next time; harmless.
  }
}

/** One row per phone number: a contact with two numbers is two rows, each with its label. */
export type ContactNumber = {
  key: string;
  name: string;
  firstName: string;
  number: string;
  label: string;
};

const FIELDS = [
  ContactField.GIVEN_NAME,
  ContactField.FAMILY_NAME,
  ContactField.FULL_NAME,
  ContactField.PHONES,
] as const;

/** iOS stores built-in labels as "_$!<Mobile>!$_". */
function cleanLabel(label: string | undefined): string {
  const text = (label ?? '').replace(/^_\$!</, '').replace(/>!\$_$/, '').trim();
  return text.toLowerCase();
}

/** Contacts whose name matches, on the phone. An empty query lists contacts A to Z. */
export async function searchContactNumbers(query: string): Promise<ContactNumber[]> {
  const name = query.trim();
  const details = await Contact.getAllDetails(FIELDS, {
    ...(name ? { name } : {}),
    limit: 200,
  });
  const rows: ContactNumber[] = [];
  for (const contact of details) {
    const given = (contact.givenName ?? '').trim();
    const family = (contact.familyName ?? '').trim();
    const full = (contact.fullName ?? '').trim() || [given, family].filter(Boolean).join(' ');
    if (!full) {
      continue;
    }
    const firstName = given || full.split(/\s+/)[0];
    for (const [index, phone] of (contact.phones ?? []).entries()) {
      const number = (phone.number ?? '').trim();
      if (!number) {
        continue;
      }
      rows.push({
        key: `${contact.id}:${'id' in phone && phone.id ? phone.id : index}`,
        name: full,
        firstName,
        number,
        label: cleanLabel(phone.label),
      });
    }
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}
