/**
 * Google sign-in needs its iOS URL scheme (the reversed iOS client ID, from Google Cloud).
 * Until GOOGLE_IOS_URL_SCHEME is set, the Google plugin is left out so the config still loads;
 * a build made without it has no working Google sign-in.
 */
const googleIosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;

module.exports = {
  expo: {
    name: process.env.APP_DISPLAY_NAME ?? 'TrackIt Dev',
    slug: 'trackit',
    owner: 'blue_sky_development',
    version: '1.0.1',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.turleystudios.trackit',
      usesAppleSignIn: true,
      config: {
        usesNonExemptEncryption: false,
      },
    },
    android: {
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      '@react-native-community/datetimepicker',
      'expo-status-bar',
      'expo-font',
      'expo-apple-authentication',
      // TrackIt never asks for contacts permission (Apple's picker needs none), so this text is
      // never shown. It stays because expo-contacts links the Contacts permission API, and App
      // Store Connect rejects an upload that links it with no purpose string (ITMS-90683).
      [
        'expo-contacts',
        {
          contactsPermission:
            'TrackIt uses your contacts so you can pick a friend to invite. Your contacts stay on your phone and are never uploaded.',
        },
      ],
      ...(googleIosUrlScheme
        ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosUrlScheme }]]
        : []),
    ],
    extra: {
      eas: {
        projectId: '7e58c847-230c-4e14-b28c-e7d3838534ea',
      },
    },
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: {
      url: 'https://u.expo.dev/7e58c847-230c-4e14-b28c-e7d3838534ea',
    },
  },
};
