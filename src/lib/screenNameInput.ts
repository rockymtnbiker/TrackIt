/**
 * What the screen-name field keeps as the person types: everything but spaces (a screen name has
 * none). Letters, digits and underscores always stay; scripts/check-screen-name-input.mjs checks it.
 */
export function cleanScreenNameInput(value: string): string {
  return value.replace(/\s/g, '');
}
