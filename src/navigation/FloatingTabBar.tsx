import { CommonActions } from '@react-navigation/native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, tap } from '../theme';

/** Bar height (board Main/DateReachedSheet). */
export const FLOATING_TAB_PILL_HEIGHT = 64;
/** Space between the bar and the screen's left and right edges. */
export const FLOATING_TAB_EDGE = 20;
/** The + circle: its own 64pt blue circle to the right of the pill. */
export const FLOATING_PLUS_SIZE = 64;
/** The pill stops this far from the right edge, leaving room for the + (20 + 64 + 10). */
const PILL_RIGHT = 94;
/** The route drawn as the + circle instead of an item in the pill. */
const PLUS_ROUTE = 'Create';

/** Where the + circle's center sits across a screen of this width (the empty Home arrow). */
export function plusCenterX(width: number): number {
  return width - FLOATING_TAB_EDGE - FLOATING_PLUS_SIZE / 2;
}

/** Space between the bar and the bottom safe area (the home indicator). */
export const FLOATING_TAB_GAP = 24;
/** Padding inside the bar at each end. */
const ROW_PADDING = 8;
/** Each item's touch box: 64 wide (narrower only on a very small phone) and 52 tall. */
const ITEM_WIDTH = 64;
const ITEM_HEIGHT = 52;

/** Bar plus the gap above the home indicator. Screens pad by this much. */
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
 * Version 2 bottom bar (board Main/DateReachedSheet): a white bar with a 1px border, a row of
 * 64x52 touch boxes spaced evenly, each with a 44pt circle. The focused one is a blue circle with
 * a white icon. Only routes with a tabBarIcon get an item. A route with a tabBarBadge shows a
 * blue dot (People's new activity). Hidden while the keyboard is open so it does not ride up.
 */
export function FloatingTabBar({ state, navigation, descriptors }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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

  const withIcon = state.routes.filter((route) => descriptors[route.key]?.options.tabBarIcon);
  const items = withIcon.filter((route) => route.name !== PLUS_ROUTE);
  const plus = withIcon.find((route) => route.name === PLUS_ROUTE) ?? null;
  // On a very small phone the touch boxes get narrower; the 44pt circles never shrink.
  const inner = width - FLOATING_TAB_EDGE - PILL_RIGHT - ROW_PADDING * 2 - 2;
  const itemWidth = Math.max(tap, Math.min(ITEM_WIDTH, Math.floor(inner / Math.max(1, items.length))));
  const bottom = insets.bottom + FLOATING_TAB_GAP;

  const press = (route: (typeof state.routes)[number], focused: boolean) => {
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
  };

  return (
    <>
    <View pointerEvents="box-none" style={[styles.bar, { bottom }]}>
      {items.map((route) => {
        const { options } = descriptors[route.key];
        const focused = state.routes[state.index]?.key === route.key;
        const color = focused
          ? (options.tabBarActiveTintColor ?? colors.card)
          : (options.tabBarInactiveTintColor ?? colors.text);
        const rawLabel = options.tabBarLabel;
        const label = typeof rawLabel === 'string' ? rawLabel : (options.title ?? route.name);
        const badged = options.tabBarBadge != null;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
            accessibilityHint={badged ? 'New activity' : undefined}
            onPress={() => press(route, focused)}
            onLongPress={() => {
              navigation.emit({ type: 'tabLongPress', target: route.key });
            }}
            style={[styles.item, { width: itemWidth }]}
          >
            <View style={[styles.circle, focused ? styles.circleActive : null]}>
              {options.tabBarIcon?.({ focused, color, size: 22 })}
            </View>
            {badged ? <View style={styles.badge} /> : null}
          </Pressable>
        );
      })}
    </View>
    {plus ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          descriptors[plus.key].options.tabBarAccessibilityLabel ??
          (typeof descriptors[plus.key].options.tabBarLabel === 'string'
            ? (descriptors[plus.key].options.tabBarLabel as string)
            : 'Create a goal')
        }
        onPress={() => press(plus, false)}
        style={({ pressed }) => [styles.plus, { bottom }, pressed && styles.pressed]}
      >
        {descriptors[plus.key].options.tabBarIcon?.({
          focused: false,
          color: colors.card,
          size: 28,
        })}
      </Pressable>
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: FLOATING_TAB_EDGE,
    right: PILL_RIGHT,
    height: FLOATING_TAB_PILL_HEIGHT,
    borderRadius: FLOATING_TAB_PILL_HEIGHT / 2,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: ROW_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    zIndex: 20,
    // A very faint lift; the board has the border only.
    shadowColor: colors.text,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  // The + : a 64pt blue circle with a white +, at the bar's bottom.
  plus: {
    position: 'absolute',
    right: FLOATING_TAB_EDGE,
    width: FLOATING_PLUS_SIZE,
    height: FLOATING_PLUS_SIZE,
    borderRadius: FLOATING_PLUS_SIZE / 2,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    shadowColor: colors.text,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pressed: {
    opacity: 0.8,
  },
  item: {
    height: ITEM_HEIGHT,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: tap / 2,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActive: {
    backgroundColor: colors.blue,
  },
  // People's new-activity dot: top 2, right 10 of the touch box.
  badge: {
    position: 'absolute',
    top: 2,
    right: 10,
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    borderWidth: 2,
    borderColor: colors.card,
  },
});
