import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * Opens one modal only after another has finished closing (iOS cannot present a modal while one
 * is still going away). Pass `onDismiss` to the closing Modal and `queue` what comes next; a short
 * timer runs it anyway in case onDismiss does not fire on this platform.
 */
export function useAfterDismiss(): { queue: (next: () => void) => void; onDismiss: () => void } {
  const next = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onDismiss = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const run = next.current;
    next.current = null;
    run?.();
  }, []);

  const queue = useCallback(
    (action: () => void) => {
      next.current = action;
      if (timer.current) {
        clearTimeout(timer.current);
      }
      timer.current = setTimeout(onDismiss, Platform.OS === 'ios' ? 700 : 350);
    },
    [onDismiss],
  );

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  return { queue, onDismiss };
}
