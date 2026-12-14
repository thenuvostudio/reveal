/** Turns wheel events into ruler steps: one book per mouse-wheel click, one per trackpad swipe.
 *
 *  Counting distance (a step every N pixels) moved two books for one click when the click was bigger than N,
 *  and a trackpad swipe kept stepping while it coasted after the finger lifted. So a step is a gesture:
 *  the first event that means it moves one book, and the rest of the gesture is ignored until the wheel goes
 *  quiet or turns back. A mouse wheel spun fast still moves one book per click: its clicks all have the
 *  same size, unlike a trackpad's coasting, whose steps shrink. */
export const WHEEL = {
  /** No wheel event for this long ends a gesture. */
  QUIET_MS: 120,
  /** A wheel event at least this big (in pixels) is a click of a mouse wheel. */
  CLICK_MIN: 50,
  /** Within one gesture, wheel clicks step at most this often. */
  CLICK_MS: 90,
  /** Small (trackpad) movement adds up to this before it moves a book. */
  NUDGE: 24,
};

export interface WheelState { acc: number; locked: boolean; lastT: number; lastDir: number; lastMag: number; lastStepT: number }
export const wheelState = (): WheelState => ({ acc: 0, locked: false, lastT: -Infinity, lastDir: 0, lastMag: 0, lastStepT: -Infinity });

/** Feeds one wheel event (its main delta, deltaMode, time in ms). Returns the step to take: -1, 0 or 1. */
export function wheelStep(s: WheelState, delta: number, deltaMode: number, t: number): -1 | 0 | 1 {
  if (!delta) return 0;
  const dir = delta > 0 ? 1 : -1;
  const mag = Math.abs(delta);
  const click = deltaMode !== 0 || mag >= WHEEL.CLICK_MIN; // lines or pages are always clicks
  if (t - s.lastT >= WHEEL.QUIET_MS || dir !== s.lastDir) { s.locked = false; s.acc = 0; }
  const sameSize = Math.abs(mag - s.lastMag) < 1;
  s.lastT = t; s.lastDir = dir; s.lastMag = mag;
  if (s.locked) {
    if (!(click && sameSize && t - s.lastStepT >= WHEEL.CLICK_MS)) return 0;
  } else if (!click) {
    s.acc += delta;
    if (Math.abs(s.acc) < WHEEL.NUDGE) return 0;
  }
  s.locked = true; s.acc = 0; s.lastStepT = t;
  return dir;
}
