import { describe, expect, it } from 'vitest';
import { WheelSteps } from '../../src/input/wheel';

/** Scrolling along the hotbar with a clicking wheel, and with an Apple mouse or a trackpad that glides. */

const run = (events: [delta: number, ms: number][], sensitivity = 1, deltaMode = 0) => {
  const w = new WheelSteps();
  let t = 1000, n = 0;
  for (const [deltaY, ms] of events) { t += ms; n += w.steps({ deltaY, deltaMode, timeStamp: t }, sensitivity); }
  return n;
};
const clicks = (n: number, d = 100, ms = 40) => Array.from({ length: n }, (): [number, number] => [d, ms]);
/** A swipe: the finger speeds up and slows, then the surface coasts on for over a second. */
const swipe = (top: number): [number, number][] => [
  ...[0.1, 0.3, 0.6, 1, 0.9, 0.7].map((f): [number, number] => [top * f, 16]),
  ...Array.from({ length: 80 }, (_, i): [number, number] => [Math.max(1, Math.round(top * 0.6 * 0.94 ** i)), 16]),
];

describe('a wheel that clicks', () => {
  it('moves one slot a click, both ways, however it is counted', () => {
    expect(run(clicks(5))).toBe(5);
    expect(run(clicks(5, -120))).toBe(-5);
    expect(run(clicks(4, 3), 1, 1)).toBe(4); // Firefox, in lines
    expect(run(clicks(4, 4.000244140625))).toBe(4); // Chrome on a Mac
    expect(run([[100, 40], [-100, 40], [-100, 40]])).toBe(-1);
  });

  it('takes more clicks or fewer as set, and none at all when off', () => {
    expect(run(clicks(6), 0.5)).toBe(3);
    expect(run(clicks(3), 2)).toBe(6);
    expect(run(clicks(10), 0.1)).toBe(1);
    expect(run(clicks(20), 0)).toBe(0);
  });
});

describe('one that glides', () => {
  it('goes a few slots with a swipe of dozens of events, and stops when the finger does', () => {
    expect(swipe(40).length).toBe(86); // which used to be as many slots
    const n = run(swipe(40));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(4);
    expect(run(swipe(150))).toBeLessThanOrEqual(8);
  });

  it('does nothing when only brushed', () => {
    expect(run([[1, 16], [2, 16], [3, 16], [2, 16], [1, 16]])).toBe(0);
    // Not even when brushed again and again.
    expect(run(Array.from({ length: 30 }, (): [number, number] => [10, 700]))).toBe(0);
  });

  it('counts a second swipe while the first still coasts', () => {
    expect(run([...swipe(40).slice(0, 30), ...swipe(40)])).toBeGreaterThan(run(swipe(40)));
  });

  it('follows the setting, and is off at 0', () => {
    expect(run(swipe(40), 0.3)).toBeLessThan(run(swipe(40), 1));
    expect(run(swipe(40), 3)).toBeGreaterThan(run(swipe(40), 1));
    expect(run(swipe(200), 0)).toBe(0);
  });
});
