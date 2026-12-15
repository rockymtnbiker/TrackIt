import { presentContactPickerAsync } from 'expo-contacts/legacy';

/**
 * "Pick from my contacts" on the invite screen (slice 12f). Apple's system contact picker runs
 * outside TrackIt, so TrackIt never asks for contacts permission and only sees the one person
 * picked. This uses the legacy picker on purpose: it reads the name and numbers from the person
 * Apple hands back. The newer Contact.presentPicker returns only an id, and reading details from
 * that id needs contacts permission. Nothing here is uploaded, stored or logged; the first name
 * goes with the invite like a typed name, and the number only into the Messages link.
 */
export type PickedNumber = { number: string; label: string };

export type PickedContact = {
  name: string;
  firstName: string;
  numbers: PickedNumber[];
};

/** null: the picker was closed. */
export async function pickContact(): Promise<PickedContact | null> {
  let contact: Awaited<ReturnType<typeof presentContactPickerAsync>>;
  try {
    contact = await presentContactPickerAsync();
  } catch {
    return null;
  }
  if (!contact) {
    return null;
  }
  const given = (contact.firstName ?? '').trim();
  const full =
    (contact.name ?? '').trim() ||
    [given, (contact.lastName ?? '').trim()].filter(Boolean).join(' ');
  const name = full || (contact.nickname ?? '').trim();
  const numbers: PickedNumber[] = [];
  for (const phone of contact.phoneNumbers ?? []) {
    const number = (phone.number ?? '').trim();
    if (number && !numbers.some((item) => item.number === number)) {
      numbers.push({ number, label: (phone.label ?? '').trim().toLowerCase() });
    }
  }
  return { name, firstName: given || name.split(/\s+/)[0] || '', numbers };
}
