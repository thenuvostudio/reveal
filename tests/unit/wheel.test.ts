import { describe, expect, it } from "vitest";
import { wheelState, wheelStep } from "@/lib/wheel";

/** Feeds [delta, time] events and returns the total steps taken. */
const run = (events: [number, number][], mode = 0) => {
  const s = wheelState();
  return events.reduce((sum, [d, t]) => sum + wheelStep(s, d, mode, t), 0);
};

describe("wheelStep", () => {
  it("moves one book per wheel click, however big the click", () => {
    expect(run([[120, 0]])).toBe(1);
    expect(run([[240, 0]])).toBe(1);
    expect(run([[-100, 0]])).toBe(-1);
    expect(run([[3, 0]], 1)).toBe(1); // lines (Firefox)
  });

  it("separate clicks each move one book", () => {
    expect(run([[120, 0], [120, 300], [120, 600]])).toBe(3);
  });

  it("a fast spin moves one book per click, but not faster than the click limit", () => {
    expect(run([[120, 0], [120, 100], [120, 200], [120, 300]])).toBe(4);
    expect(run([[120, 0], [120, 20], [120, 40], [120, 60]])).toBe(1);
  });

  it("a trackpad swipe, coasting included, moves one book", () => {
    const swipe: [number, number][] = [];
    let t = 0;
    for (const d of [2, 6, 14, 30, 55, 80, 70, 52, 38, 26, 18, 12, 8, 5, 3, 2, 1]) swipe.push([d, (t += 16)]);
    expect(run(swipe)).toBe(1);
  });

  it("a tiny brush does nothing until it adds up", () => {
    expect(run([[3, 0], [4, 16]])).toBe(0);
    expect(run([[10, 0], [10, 16], [10, 32]])).toBe(1);
  });

  it("a pause or a turn back starts a new gesture", () => {
    expect(run([[30, 0], [30, 16], [30, 200]])).toBe(2);
    expect(run([[120, 0], [-120, 20]])).toBe(0);
  });
});
