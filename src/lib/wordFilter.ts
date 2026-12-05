/**
 * Word filter for names people choose (screen names now, group names later). Not applied to icon
 * letters (journey 9). The list itself lives in supabase/functions/_shared/wordFilter.ts so the
 * app and the server functions share one copy; edit it there.
 */
export { containsBlockedWord, messageHasBlockedWord } from '../../supabase/functions/_shared/wordFilter';
