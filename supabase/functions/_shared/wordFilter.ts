/**
 * The one word list. The app imports it (src/lib/wordFilter.ts re-exports it for screen names)
 * and the Edge Functions import it (send-partner-message for messages). Plain TypeScript with no
 * imports, so it runs in both the app and Deno.
 *
 * To extend it, add lowercase words below. Matching ignores case, underscores, spaces and common
 * number swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s).
 */

/** Profanity, slurs and hate: blocked anywhere inside a name, and inside any word of a message. */
const OFFENSIVE_WORDS: readonly string[] = [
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
];

/** Pretending to be TrackIt or its staff: blocked inside names only (fine in a message). */
const IMPERSONATION_WORDS: readonly string[] = ['trackit', 'admin', 'moderator', 'official'];

const BLOCKED_WORDS: readonly string[] = [...OFFENSIVE_WORDS, ...IMPERSONATION_WORDS];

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

/**
 * Blocked in a message only as a whole word. "kill", "dick" and the staff names are left out:
 * "kill this workout" and a friend called Dick are ordinary messages.
 */
const BLOCKED_WHOLE_MESSAGE_WORDS: readonly string[] = ['rape', 'rapist', 'cock'];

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

/** True when a name (screen name, later group name) contains a blocked word. */
export function containsBlockedWord(text: string): boolean {
  const plain = normalize(text);
  if (!plain) {
    return false;
  }
  return BLOCKED_WHOLE_NAMES.includes(plain) || BLOCKED_WORDS.some((word) => plain.includes(word));
}

/**
 * True when a message contains a blocked word. Each word is checked on its own, so words are
 * never joined across a space ("his hit" is not "shit"), and only offensive words count.
 */
export function messageHasBlockedWord(text: string): boolean {
  const words = text
    .split(/\s+/)
    .map(normalize)
    .filter((word) => word.length > 0);
  return words.some(
    (word) =>
      BLOCKED_WHOLE_MESSAGE_WORDS.includes(word) || OFFENSIVE_WORDS.some((bad) => word.includes(bad)),
  );
}
