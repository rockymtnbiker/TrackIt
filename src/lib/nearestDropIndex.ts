/**
 * Where a dragged card lands: the slot nearest to where it was let go. `heights` include the gap
 * between cards. Passing a neighbor moves the card by that neighbor's height, so cards of very
 * different heights still land under the finger.
 */
export function nearestDropIndex(from: number, dy: number, heights: number[]): number {
  let to = from;
  let left = Math.abs(dy);
  const step = dy < 0 ? -1 : 1;
  while (to + step >= 0 && to + step < heights.length) {
    const height = heights[to + step];
    if (left <= height / 2) {
      break;
    }
    left -= height;
    to += step;
  }
  return to;
}
