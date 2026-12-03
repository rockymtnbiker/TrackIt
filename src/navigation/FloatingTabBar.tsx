import { BlurView } from 'expo-blur';
import { CommonActions } from '@react-navigation/native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Keyboard, Platform, Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, tap } from '../theme';

/** Capsule height: one 44pt circle plus 10pt above and below. */
export const FLOATING_TAB_PILL_HEIGHT = 64;
/** Space between the capsule and the screen edges. */
export const FLOATING_TAB_EDGE = 16;
/** Space between the capsule and the home indicator. */
export const FLOATING_TAB_GAP = 8;

/** Pill plus the gap above the home indicator. Screens pad by this much. */
export function floatingTabBarHeight(bottomInset: number): number {
  return FLOATING_TAB_PILL_HEIGHT + FLOATING_TAB_GAP + bottomInset;
}

const FloatingTabBarHeightContext = createContext(0);

/** Present only around the tab pager, so screens outside the tabs add nothing. */
export function FloatingTabBarHeightProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <FloatingTabBarHeightContext.Provider value={floatingTabBarHeight(insets.bottom)}>
      {children}
    </FloatingTabBarHeightContext.Provider>
  );
}

export function useFloatingTabBarHeight(): number {
  return useContext(FloatingTabBarHeightContext);
}

type Props = Omit<BottomTabBarProps, 'insets'>;

/**
 * Version 2 bottom bar: one floating frosted capsule of identical 44pt circles, icons only.
 * Only routes with a tabBarIcon get a circle. The focused one is a blue circle with a white icon.
 * Hidden while the keyboard is open so it does not ride up with the window.
 */
export function FloatingTabBar({ state, navigation, descriptors }: Props) {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const covered = (event: { endCoordinates: { screenY: number } }) =>
      Math.max(0, Dimensions.get('screen').height - event.endCoordinates.screenY) > 0;
    if (Platform.OS === 'ios') {
      const change = Keyboard.addListener('keyboardWillChangeFrame', (event) => {
        setKeyboardOpen(covered(event));
      });
      const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
      return () => {
        change.remove();
        hide.remove();
      };
    }
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardOpen) {
    return null;
  }

  // Frosted glass tints, kept from version 1's capsule (translucent, not theme colors).
  const fallback = dark ? 'rgba(28,28,30,0.78)' : 'rgba(245,245,247,0.78)';
  const border = dark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.7)';

  const items = state.routes.filter((route) => descriptors[route.key]?.options.tabBarIcon);

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { bottom: insets.bottom + FLOATING_TAB_GAP }]}>
      <View style={styles.shadow}>
        <View style={[styles.pill, { borderColor: border }]}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fallback }]} />
          <BlurView
            pointerEvents="none"
            intensity={80}
            tint={dark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.row}>
            {items.map((route) => {
              const { options } = descriptors[route.key];
              const focused = state.routes[state.index]?.key === route.key;
              const color = focused
                ? (options.tabBarActiveTintColor ?? colors.card)
                : (options.tabBarInactiveTintColor ?? colors.text);
              const rawLabel = options.tabBarLabel;
              const label = typeof rawLabel === 'string' ? rawLabel : (options.title ?? route.name);
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  onPress={() => {
                    const event = navigation.emit({
                      type: 'tabPress',
                      target: route.key,
                      canPreventDefault: true,
                    });
                    if (focused || event.defaultPrevented) {
                      return;
                    }
                    navigation.dispatch({
                      ...CommonActions.navigate(route.name),
                      target: state.key,
                    });
                  }}
                  onLongPress={() => {
                    navigation.emit({ type: 'tabLongPress', target: route.key });
                  }}
                  style={[styles.circle, focused ? styles.circleActive : null]}
                >
                  {options.tabBarIcon?.({ focused, color, size: 22 })}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: FLOATING_TAB_EDGE,
    right: FLOATING_TAB_EDGE,
    alignItems: 'center',
    zIndex: 20,
  },
  shadow: {
    borderRadius: radius.pill,
    shadowColor: colors.text,
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  pill: {
    height: FLOATING_TAB_PILL_HEIGHT,
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: (FLOATING_TAB_PILL_HEIGHT - tap) / 2,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActive: {
    backgroundColor: colors.blue,
  },
});
