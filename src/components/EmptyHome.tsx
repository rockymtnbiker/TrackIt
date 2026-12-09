import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getScreenName } from '../lib/profileApi';
import {
  FLOATING_TAB_EDGE,
  FLOATING_TAB_GAP,
  FLOATING_TAB_PILL_HEIGHT,
} from '../navigation/FloatingTabBar';
import { colors, fonts, space, tap } from '../theme';

/** The bar's layout (FloatingTabBar): 4 items (Home, People, +, You) spaced evenly. */
const BAR_ITEMS = 4;
const PLUS_INDEX = 2;
const BAR_ROW_PADDING = 8;
const BAR_ITEM_WIDTH = 64;

/** Where the + sits across the screen, so the arrow points at it. */
function plusCenter(width: number): number {
  const inner = width - FLOATING_TAB_EDGE * 2 - BAR_ROW_PADDING * 2 - 2;
  const item = Math.max(tap, Math.min(BAR_ITEM_WIDTH, Math.floor(inner / BAR_ITEMS)));
  const around = (inner - item * BAR_ITEMS) / BAR_ITEMS;
  return FLOATING_TAB_EDGE + 1 + BAR_ROW_PADDING + around * (PLUS_INDEX + 0.5) + item * (PLUS_INDEX + 0.5);
}

/** Board EmptyHome: Home before the first goal. */
export function EmptyHome() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [name, setName] = useState('');

  useEffect(() => {
    let live = true;
    getScreenName()
      .then((value) => {
        if (live) {
          setName(value);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const arrowBottom = insets.bottom + FLOATING_TAB_GAP + FLOATING_TAB_PILL_HEIGHT + space.lg;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + tap }]}>
      <Text style={styles.welcome} accessibilityRole="header">
        {name ? `Welcome, ${name}` : 'Welcome'}
      </Text>
      <View style={styles.middle}>
        <View style={styles.circle}>
          <Ionicons name="add" size={40} color={colors.blue} />
        </View>
        <Text style={styles.title}>Add your first goal</Text>
        <Text style={styles.body}>Tap the + below to get started.</Text>
      </View>
      <View
        pointerEvents="none"
        style={[styles.arrow, { bottom: arrowBottom, left: plusCenter(width) - 14 }]}
      >
        <Ionicons name="arrow-down" size={28} color={colors.blue} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: space.lg + space.xs,
  },
  welcome: {
    marginTop: space.lg,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  middle: {
    marginTop: 150,
    alignItems: 'center',
    paddingHorizontal: space.xl,
  },
  circle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: space.xl,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    marginTop: space.sm,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
    textAlign: 'center',
  },
  arrow: {
    position: 'absolute',
    width: 28,
    height: 28,
  },
});
