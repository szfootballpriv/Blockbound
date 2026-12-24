import { describe, expect, it } from 'vitest';
import { Pace, PACE_STEPS } from '../../src/engine/Pace';

/** A screen of `hz`, a card that needs `card` ms for the full picture (and `fixed` whatever its size), a game that needs `own`. */
function play(p: Pace, seconds: number, { card, fixed = 1, own = 4, hz = 60 }: { card: number; fixed?: number; own?: number; hz?: number }): { fps: number; changes: number; scales: number[] } {
  let t = 0, frames = 0, changes = 0; const scales: number[] = [];
  while (t < seconds * 1000) {
    const need = Math.max(own, fixed + card * p.scale ** 2, 1000 / hz);
    t += need; frames++;
    if (p.frame(need, own)) { changes++; scales.push(p.scale); }
  }
  return { fps: frames / seconds, changes, scales };
}

describe('dynamic resolution', () => {
  it('leaves a fast card alone', () => {
    const p = new Pace(), r = play(p, 60, { card: 9 });
    expect(r.changes).toBe(0); expect(p.scale).toBe(1);
  });
  it('gets a slow card from 30 pictures a second to 60', () => {
    const p = new Pace();
    play(p, 5, { card: 32 });
    expect(p.scale).toBe(0.64);
    expect(play(p, 5, { card: 32 }).fps).toBeGreaterThan(58);
  });
  it('gives the pixels back when the scene gets easier, and does not go to and fro', () => {
    const p = new Pace();
    play(p, 5, { card: 40 }); expect(p.scale).toBeLessThan(1);
    play(p, 60, { card: 8 }); expect(p.scale).toBe(1);
    // Just too much for the full size: tries it now and then, ever less often.
    const r = play(new Pace(), 600, { card: 20 });
    expect(r.changes).toBeLessThan(20); expect(r.fps).toBeGreaterThan(58);
  });
  it('keeps the full picture where fewer pixels would not help', () => {
    // Low power mode: 30 a second at any size.
    const p = new Pace(); play(p, 6, { card: 5, hz: 30 });
    expect(p.scale).toBe(1);
    expect(play(p, 50, { card: 5, hz: 30 }).changes).toBe(0);
    // The game itself is what takes the time.
    const q = new Pace(); expect(play(q, 30, { card: 5, own: 40 }).changes).toBe(0);
  });
  it('ignores pauses and never goes below half', () => {
    const p = new Pace();
    for (let i = 0; i < 100; i++) p.frame(900, 2);
    expect(p.scale).toBe(1);
    const r = play(p, 30, { card: 200 });
    expect(Math.min(...r.scales)).toBe(PACE_STEPS.at(-1)); expect(p.scale).toBe(0.5);
  });
});

describe('what it remembers and tells', () => {
  it('begins where it had got to, and still finds its way back up', () => {
    const p = new Pace(); play(p, 5, { card: 32 });
    const q = new Pace(); q.take(p.kept);
    expect(q.scale).toBe(0.64);
    expect(play(q, 3, { card: 32 }).fps).toBeGreaterThan(58);
    play(q, 60, { card: 8 }); expect(q.scale).toBe(1);
    for (const junk of [null, '', 'x', '9,40', '2', '2,5', '-1,40', 'NaN,NaN']) { const r = new Pace(); r.take(junk); expect(r.scale).toBe(1); }
  });
  it('says so when the browser gives 30 pictures a second and no more', () => {
    const p = new Pace(); play(p, 6, { card: 5, hz: 30 }); expect(p.capped).toBe(true);
    play(p, 3, { card: 5 }); expect(p.capped).toBe(false);
    const slow = new Pace(); play(slow, 12, { card: 200 }); expect(slow.capped).toBe(false);
    const steady = new Pace(); play(steady, 12, { card: 0, fixed: 45 }); expect(steady.capped).toBe(false);
  });
});
