/**
 * Word filter for names people choose: screen names now, group names and messages later.
 * Not applied to icon letters (journey 9).
 *
 * To extend it, add lowercase words to BLOCKED_WORDS (blocked anywhere in the name) or
 * BLOCKED_WHOLE_NAMES (blocked only as the whole name). Matching ignores case, underscores,
 * spaces and common number swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s), and looks for
 * each word anywhere inside the name. That catches "xx_b4dword_xx" but can also catch an
 * innocent name that happens to contain a blocked word; keep the list to words where that is rare.
 *
 * This runs in the app only. A server-side check comes later.
 */
const BLOCKED_WORDS: readonly string[] = [
  // Profanity
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'pussy',
  'whore',
  'slut',
  'porn',
  // Slurs and hate
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'nazi',
  'hitler',
  // Pretending to be TrackIt or its staff
  'trackit',
  'admin',
  'moderator',
  'official',
];

/**
 * Blocked only when the whole name is this word, because each is also part of real names
 * or ordinary words (Maya is a real first name; "rape" is inside "grape", "kill" inside "skill").
 */
const BLOCKED_WHOLE_NAMES: readonly string[] = [
  'maya',
  'mayaai',
  'coach',
  'achievementcoach',
  'support',
  'trackitsupport',
  'rape',
  'rapist',
  'kill',
  'killer',
  'dick',
  'cock',
];

const SWAPS: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .split('')
    .map((char) => SWAPS[char] ?? char)
    .join('')
    .replace(/[^a-z]/g, '');
}

/** True when the text contains a blocked word. */
export function containsBlockedWord(text: string): boolean {
  const plain = normalize(text);
  if (!plain) {
    return false;
  }
  return BLOCKED_WHOLE_NAMES.includes(plain) || BLOCKED_WORDS.some((word) => plain.includes(word));
}
