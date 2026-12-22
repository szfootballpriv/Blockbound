import { describe, expect, it } from 'vitest';
import { duel, idle } from './duel';
import type { BotClient, Player } from '../../src/bot/BotClient';

/** Clicking as fast as one can, as in Java: every click swings, one lands each half second, and it does little. */

/** Presses the button every `every` ticks for one tick, looking away for the clicks in `miss`; `hold` never lets go. */
function clicker(every: number, miss: (n: number) => boolean, hold = false): Player & { clicks: number } {
  let t = 0;
  return {
    clicks: 0,
    play(me: BotClient) {
      const r = [...me.rivals.values()][0];
      if (!r) return;
      const n = Math.floor(t / every), down = t++ % every === 0;
      me.yaw = Math.atan2(-(r.x - me.physics.x), -(r.z - me.physics.z)) + (miss(n) ? Math.PI / 2 : 0);
      me.pitch = miss(n) ? 0.4 : -0.15;
      me.input.forward = !miss(n) && Math.hypot(r.x - me.physics.x, r.z - me.physics.z) > 1.5 ? 1 : 0;
      me.input.attack = hold || down;
      if (down) { me.input.press('attack'); this.clicks++; }
    },
  };
}

/** When the clicker's attacks were sent and what each did, over `ticks` ticks of being in reach. */
function spar(p: Player, ticks: number) {
  const d = duel({ sword: 'diamond', armor: 'none', shield: false }, p, idle);
  const sent: number[] = [], swings: number[] = [], hurts: { at: number; amount: number }[] = [];
  const handle = d.server.handle.bind(d.server);
  let at = 0;
  d.server.handle = (id, m) => { if (id === 'a' && m.t === 'attack') sent.push(at); if (id === 'a' && m.t === 'swing') swings.push(at); handle(id, m); };
  const run = (n: number) => { for (let i = 0; i < n; i++) { at++; d.step(); } };
  for (let i = 0; i < 600 && !sent.length; i++) run(1);
  const b = d.b.player;
  run(20);
  sent.length = swings.length = 0;
  for (let i = 0; i < ticks; i++) { b.stats.health = 20; run(1); if (b.stats.health < 20) hurts.push({ at, amount: 20 - b.stats.health }); }
  return { sent, swings, hurts };
}

describe('spam clicking', () => {
  it('ten clicks a second: each is sent, one in half a second lands, for a fraction of the damage', () => {
    const { sent, hurts } = spar(clicker(2, () => false), 200);
    expect(sent.length).toBeGreaterThan(60);
    expect(hurts.length).toBeGreaterThanOrEqual(12);
    for (let i = 1; i < hurts.length; i++) expect(hurts[i].at - hurts[i - 1].at).toBeGreaterThanOrEqual(10);
    for (const h of hurts) { expect(h.amount).toBeGreaterThan(1.3); expect(h.amount).toBeLessThan(2.5); } // a full blow is 7
  });

  it('a click into the air does not swallow the ones after it', () => {
    const { sent, swings } = spar(clicker(3, (n) => n % 2 === 1), 240);
    expect(swings.length).toBeGreaterThan(30);
    // Every click that was on target went out, though each came three ticks after a miss.
    expect(sent.length).toBeGreaterThan(swings.length * 0.6);
  });
});
