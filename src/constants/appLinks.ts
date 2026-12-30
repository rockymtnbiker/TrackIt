/** Where to get the app, in every partner and group invite. The public TestFlight link for now. */
export const APP_DOWNLOAD_LINK = 'https://testflight.apple.com/join/CUTBY943';

/**
 * Base of the invite link added to the partner invite text, such as "link.trackit.app" (slice 12f).
 * While it is null the invites use APP_DOWNLOAD_LINK.
 */
export const INVITE_LINK_BASE: string | null = null;
