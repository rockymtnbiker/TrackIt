import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { NavigationContainer } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BadgeCelebrationHost, BadgeStartup } from './src/components/BadgeCelebration';
import { ReminderSync } from './src/components/ReminderSync';
import { AuthProvider } from './src/context/AuthContext';
import { CoachRequestProvider } from './src/context/CoachRequestContext';
import { SettingsProvider } from './src/context/SettingsContext';
import { navigationRef } from './src/navigation/navigationRef';
import RootNavigator from './src/navigation/RootNavigator';

// Keep the splash screen up until the fonts are ready. Not awaited, per the Expo docs.
SplashScreen.preventAutoHideAsync().catch(() => {});

// If fonts take longer than this, show the app anyway on the system font.
const FONT_WAIT_MS = 4000;

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  const [waitedTooLong, setWaitedTooLong] = useState(false);
  const ready = fontsLoaded || !!fontError || waitedTooLong;

  useEffect(() => {
    const timer = setTimeout(() => setWaitedTooLong(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AuthProvider>
          <SettingsProvider>
            <CoachRequestProvider>
              <NavigationContainer ref={navigationRef}>
                <RootNavigator />
                <ReminderSync />
                <BadgeStartup />
                <BadgeCelebrationHost />
                <StatusBar style="auto" />
              </NavigationContainer>
            </CoachRequestProvider>
          </SettingsProvider>
        </AuthProvider>
        <DevBadge />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function DevBadge() {
  if (!__DEV__) {
    return null;
  }
  return <DevBadgeMarker />;
}

function DevBadgeMarker() {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={[styles.devBadge, { top: insets.top, right: Math.max(insets.right, 8) }]}
    >
      <Text style={styles.devBadgeText}>DEV</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  devBadge: {
    position: 'absolute',
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: 'orange',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  devBadgeText: {
    color: 'white',
    fontSize: 11,
    fontWeight: 'bold',
  },
});
