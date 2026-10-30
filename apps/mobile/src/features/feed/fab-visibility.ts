/** Scroll distance (pt) that counts as a direction change, so tiny jitter does not flicker. */
const THRESHOLD = 8;
/** Near the top the button is always shown. */
const TOP = 24;

/**
 * Whether the feed's "+" button should be hidden after a scroll event: hidden while scrolling
 * down (it would cover "Ver publicação" and the "…" menu of the cards), back on scroll up.
 */
export function nextFabHidden(input: { lastY: number; y: number; hidden: boolean }): boolean {
  const { lastY, y, hidden } = input;
  if (y <= TOP) return false;
  if (y - lastY > THRESHOLD) return true;
  if (lastY - y > THRESHOLD) return false;
  return hidden;
}
