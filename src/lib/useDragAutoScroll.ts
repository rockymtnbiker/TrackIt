import { useCallback, useMemo, useRef } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import {
  scrollTo,
  useAnimatedRef,
  useFrameCallback,
  useSharedValue,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';

/** How far from the top or bottom of the visible list scrolling starts. */
const EDGE_ZONE = 110;
/** Points per second at the outer edge of the zone, and right at the list's edge. */
const MIN_SPEED = 40;
const MAX_SPEED = 900;
/** A card picked up near an edge doesn't scroll until the finger has moved this far. */
const START_DISTANCE = 8;
/** Longest step one frame may take, so a slow frame doesn't jump. */
const MAX_FRAME_MS = 34;

/** Scroll speed for a finger at `y`: up is negative, 0 away from both edges. */
export function edgeScrollSpeed(y: number, top: number, bottom: number): number {
  'worklet';
  // On a very short list the two zones never overlap.
  const zone = Math.min(EDGE_ZONE, (bottom - top) / 3);
  if (zone <= 0) {
    return 0;
  }
  const intoTop = (top + zone - y) / zone;
  const intoBottom = (y - (bottom - zone)) / zone;
  const depth = Math.min(1, Math.max(intoTop, intoBottom));
  if (depth <= 0) {
    return 0;
  }
  const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * depth * depth;
  return intoTop > intoBottom ? -speed : speed;
}

/** How far a dragged row may travel up and down before scrolling stops: the ends of its list. */
export type DragRange = { up: number; down: number };

/** What DraggableItem needs to scroll its list while a row is dragged. */
export type DragAutoScroll = {
  /** How far the list has scrolled since this drag began. Added to the dragged row's offset. */
  scrolled: SharedValue<number>;
  begin: (range?: DragRange) => void;
  /** The finger's place in the window, and how far it has moved since the drag began. */
  move: (absoluteY: number, dy: number) => void;
  /** Stops scrolling and returns how far the list scrolled during the drag. */
  finish: () => number;
};

/**
 * Scrolls a list while a DraggableItem is held near its top or bottom edge. The scroll and the
 * dragged row's offset move together on the UI thread, so nothing re-renders during a drag.
 * Put `scrollRef` and `onContentHeight` on the scroll view; `hostRef` is the view it fills.
 */
export function useDragAutoScroll({
  hostRef,
  getOffset,
  bottomInset,
}: {
  hostRef: { readonly current: ViewInstance | null };
  /** The list's scroll position now. */
  getOffset: () => number;
  /** Height covered at the bottom (the floating bar): the bottom zone sits above it. */
  bottomInset: number;
}) {
  const scrollRef = useAnimatedRef<ScrollViewInstance>();
  const contentHeight = useRef(0);
  const latest = useRef({ getOffset, bottomInset });
  latest.current = { getOffset, bottomInset };
  const dragId = useRef(0);
  const armed = useRef(false);

  const active = useSharedValue(false);
  const fingerY = useSharedValue<number | null>(null);
  /** Window positions of the visible list, and its scroll range. Null until measured. */
  const bounds = useSharedValue<{ top: number; bottom: number; max: number } | null>(null);
  const fingerDy = useSharedValue(0);
  const range = useSharedValue<DragRange | null>(null);
  const startOffset = useSharedValue(0);
  const scrolled = useSharedValue(0);

  const onFrame = useCallback(
    (frame: FrameInfo) => {
      'worklet';
      const area = bounds.value;
      const y = fingerY.value;
      if (!active.value || area == null || y == null) {
        return;
      }
      const speed = edgeScrollSpeed(y, area.top, area.bottom);
      if (speed === 0) {
        return;
      }
      const seconds = Math.min(MAX_FRAME_MS, frame.timeSincePreviousFrame ?? 0) / 1000;
      const from = startOffset.value + scrolled.value;
      // Never past the ends, and never a jump if it began past one.
      let to =
        speed < 0
          ? Math.max(Math.min(0, from), from + speed * seconds)
          : Math.min(Math.max(area.max, from), from + speed * seconds);
      // Nor past the ends of the row's own list, when the page holds more than the list.
      if (range.value) {
        const travelled = fingerDy.value + scrolled.value;
        to =
          speed < 0
            ? Math.max(to, from - Math.max(0, travelled + range.value.up))
            : Math.min(to, from + Math.max(0, range.value.down - travelled));
      }
      if (to === from) {
        return;
      }
      scrolled.value = to - startOffset.value;
      scrollTo(scrollRef, 0, to, false);
    },
    [active, bounds, fingerDy, fingerY, range, scrollRef, scrolled, startOffset],
  );
  const loop = useFrameCallback(onFrame, false);

  const autoScroll = useMemo<DragAutoScroll>(
    () => ({
      scrolled,
      begin: (dragRange) => {
        const id = ++dragId.current;
        armed.current = false;
        bounds.value = null;
        fingerY.value = null;
        fingerDy.value = 0;
        range.value = dragRange ?? null;
        scrolled.value = 0;
        startOffset.value = latest.current.getOffset();
        active.value = true;
        loop.setActive(true);
        hostRef.current?.measureInWindow((_x, top, _width, height) => {
          if (dragId.current !== id) {
            return;
          }
          bounds.value = {
            top,
            bottom: top + height - latest.current.bottomInset,
            max: Math.max(0, contentHeight.current - height),
          };
        });
      },
      move: (absoluteY, dy) => {
        if (armed.current || Math.abs(dy) >= START_DISTANCE) {
          armed.current = true;
          fingerDy.value = dy;
          fingerY.value = absoluteY;
        }
      },
      finish: () => {
        dragId.current += 1;
        loop.setActive(false);
        // In one step on the UI thread, so no frame scrolls after the distance is read.
        return runOnUISync(() => {
          'worklet';
          active.value = false;
          return scrolled.value;
        });
      },
    }),
    [active, bounds, fingerDy, fingerY, hostRef, loop, range, scrolled, startOffset],
  );

  const onContentHeight = useCallback((_width: number, height: number) => {
    contentHeight.current = height;
  }, []);

  return { scrollRef, autoScroll, onContentHeight };
}
