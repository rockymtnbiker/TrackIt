/** Less than this below the screen counts as the bottom. */
const AT_BOTTOM = 8;
/** Between the header and the top of her message. */
const TOP_GAP = 8;

/**
 * The scroll offset for a new turn of hers, used by both chats: the top of its first message, or the
 * bottom of the thread when everything from there on fits on the screen.
 */
export function turnOffset(top: number, content: number, view: number) {
  const bottom = Math.max(0, content - view);
  return top >= bottom ? { y: bottom, fits: true } : { y: Math.max(0, top), fits: false };
}

/**
 * Where Ava's goal chat scrolls (slice 15a2-8). No React here, so it can be checked offline.
 *
 * - open: show the end once, then leave the scroll alone.
 * - end: his message is waiting for an answer, so follow the end.
 * - reply: her message is in the thread, but the scroll view doesn't have its new size yet.
 * - still: nothing that is added or changes in the thread moves the scroll.
 */
export function createChatAnchor(options: {
  scrollTo: (y: number) => void;
  /** Whether the ↓ button shows. Called only when it changes. */
  onMore: (more: boolean) => void;
}) {
  let mode: 'open' | 'end' | 'reply' | 'still' = 'open';
  let y = 0;
  let view = 0;
  let content = 0;
  let replyTop: number | null = null;
  /** Where the last scroll is headed, until it gets there or he drags. */
  let goal: number | null = null;
  let moving = false;
  /** His finger is on the thread: nothing else moves it. */
  let dragging = false;
  let more = false;

  const bottom = () => Math.max(0, content - view);
  const ready = () => view > 0 && content > 0;

  const report = () => {
    const from = moving && goal !== null ? goal : y;
    const next = mode === 'still' && ready() && bottom() - from > AT_BOTTOM;
    if (next !== more) {
      more = next;
      options.onMore(next);
    }
  };
  const go = (to: number) => {
    if (dragging) {
      goal = null;
      moving = false;
      return;
    }
    goal = Math.abs(to - y) > 1 ? to : null;
    moving = goal !== null;
    options.scrollTo(to);
  };
  const toEnd = () => {
    if (ready()) {
      go(bottom());
      if (mode === 'open') {
        mode = 'still';
      }
    }
  };
  const placeReply = () => {
    if (replyTop !== null && ready()) {
      const to = turnOffset(replyTop - TOP_GAP, content, view).y;
      replyTop = null;
      mode = 'still';
      go(to);
    }
  };
  const resized = (wasAtBottom: boolean) => {
    if (mode === 'reply') {
      placeReply();
    } else if (mode !== 'still') {
      toEnd();
    } else if (wasAtBottom || (goal ?? y) > bottom()) {
      toEnd();
    }
  };

  return {
    /** He sent something, or it needs his attention: follow the end. */
    follow: () => {
      mode = 'end';
      replyTop = null;
      toEnd();
      report();
    },
    /** Her message is in the thread. Nothing moves until replyAt has measured it. */
    expectReply: () => {
      mode = 'reply';
      replyTop = null;
      goal = null;
      report();
    },
    /** The top of her message, and the height of the whole thread with it. */
    replyAt: (top: number, height: number) => {
      if (mode === 'reply') {
        replyTop = top;
        // Otherwise the scroll view's new size is still on its way.
        if (Math.abs(height - content) <= 1) {
          placeReply();
        }
        report();
      }
    },
    /** Stop following: he is editing or saving the summary. */
    hold: () => {
      mode = 'still';
      replyTop = null;
      goal = null;
      report();
    },
    /** editing: a line of the summary is open, and only revealBy moves the scroll. */
    onContent: (height: number, editing = false) => {
      content = height;
      if (!editing) {
        // At the bottom or not: what is added there waits below.
        resized(false);
      }
      report();
    },
    onViewport: (height: number, editing = false) => {
      const wasAtBottom = ready() && bottom() - (goal ?? y) <= AT_BOTTOM;
      view = height;
      if (!editing) {
        resized(wasAtBottom);
      }
      report();
    },
    onScroll: (to: number) => {
      y = to;
      if (goal !== null && Math.abs(to - goal) <= 1) {
        goal = null;
      }
      report();
    },
    onScrollEnd: () => {
      moving = false;
      report();
    },
    onDrag: () => {
      dragging = true;
      goal = null;
      moving = false;
      if (mode !== 'reply') {
        mode = 'still';
      }
      report();
    },
    onDragEnd: () => {
      dragging = false;
    },
    /** The keyboard is up: finish a scroll that the shrinking screen cut short. */
    settle: () => {
      if (mode === 'end') {
        toEnd();
      } else if (goal !== null) {
        go(Math.min(goal, bottom()));
      }
      report();
    },
    revealBy: (move: number) => {
      go(Math.max(0, y + move));
      report();
    },
    jump: () => {
      dragging = false;
      mode = 'still';
      toEnd();
      report();
    },
  };
}
