import { describe, expect, it, vi } from 'vitest';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { MateTalk } from '../../src/pvp/mateTalk';
import { startOf } from '../../src/pvp/arena';
import { brawl, idle } from './duel';

/** Talking to the bots on one's own side in Bot PvP. */
vi.setConfig({ testTimeout: 60_000 });

function team(mates: number, foes: number, setup = {}, foe: 'hard' | typeof idle = idle) {
  const d = brawl({ rounds: 3, ...setup }, [idle, ...Array.from({ length: mates }, () => 'hard' as const)], Array.from({ length: foes }, () => foe)), said: { at: number; from: string; text: string; asks: boolean }[] = [];
  let now = 0;
  const you = () => d.a[0].client.player, talk = new MateTalk(d.match, you, d.a.slice(1).map((f) => ({ client: f.client, brain: f.brain })), d.b.map((f, i) => ({ id: f.id, name: `Hard Bot${foes > 1 ? ` ${i + 1}` : ''}` })), (from, text, asks) => said.push({ at: now, from, text, asks }));
  const run = (n: number, each?: () => void) => { for (let i = 0; i < n; i++) { now++; talk.tick(); each?.(); d.run(1); } };
  const far = (k: number) => { const p = d.a[k].client.player; return Math.hypot(p.x - you().x, p.z - you().z); };
  return { d, talk, said, run, you, far, say: (t: string) => { const n = said.length; talk.heard(t); run(50); return said.slice(n); } };
}

describe('mates in Bot PvP', () => {
  it('come along, hold a place, get back, and go for the one they are told to', () => {
    const t = team(1, 2), { d, you, far, run } = t, mate = d.a[1].client.player, full = () => { for (const f of d.all) f.client.player.stats.health = 20; };
    run(COUNTDOWN_TICKS + 2);
    t.talk.heard('be quiet');
    d.server.teleport(you(), 8, you().y, 6, 0);
    t.talk.heard('follow me');
    run(120, full);
    expect(far(1)).toBeLessThan(6);
    t.talk.heard('stay here');
    const at = { x: mate.x, z: mate.z };
    d.server.teleport(you(), -9, you().y, 8, 0);
    let away = 0;
    run(100, () => { full(); away = Math.max(away, Math.hypot(mate.x - at.x, mate.z - at.z)); });
    expect(away).toBeLessThan(6);
    // Off it goes, for the second of the two and not for the first.
    const lost = [0, 0];
    t.talk.heard('attack bot 2');
    run(400, () => { d.b.forEach((f, i) => { lost[i] += 20 - f.client.player.stats.health; }); full(); });
    expect(lost[1]).toBeGreaterThan(0);
    expect(lost[1]).toBeGreaterThan(lost[0]);
    t.talk.heard('get back!');
    const base = startOf(0, 1);
    let least = 99;
    run(150, () => { full(); least = Math.min(least, Math.hypot(mate.x - base.x, mate.z - base.z)); });
    expect(least).toBeLessThan(3);
  });
  it('answer with one voice, never one line right upon another', () => {
    const t = team(2, 2);
    t.run(20);
    const hp = t.say('hp?');
    expect(hp.length).toBe(1);
    expect(hp[0].text).toMatch(/^I have 10 hearts, A\d 10\.$/);
    expect(t.say('where are you?')[0].text).toMatch(/^I am .+, A\d .+\.$/);
    expect(t.say('teammate').length).toBeLessThanOrEqual(1);
    expect(t.say('fill the wool')[0].text).toMatch(/arena/);
    t.run(COUNTDOWN_TICKS);
    for (const s of ['follow me', 'push!', 'help']) expect(t.say(s).length).toBe(1);
    for (let i = 1; i < t.said.length; i++) expect(t.said[i].at - t.said[i - 1].at).toBeGreaterThanOrEqual(30);
  });
  it('ask for something themselves now and then, and take yes and no for an answer', () => {
    const t = team(1, 2, {}, 'hard'), kinds = () => new Set(t.talk.asked);
    for (let k = 0; k < 40 && kinds().size < 2; k++) {
      const n = t.said.length;
      t.run(100, () => { if (t.d.match.state.phase === 'fight' && !t.you().stats.dead) { const m = t.d.a[1].client.player; t.you().stats.health = k % 3 === 2 ? 6 : 20; if (k % 2) { t.you().x = m.x; t.you().z = m.z; } } });
      if (t.said.slice(n).some((l) => l.asks)) t.talk.heard(k % 2 ? 'yes' : 'no');
    }
    expect(kinds().size).toBeGreaterThanOrEqual(2);
    expect(t.said.some((l) => l.asks)).toBe(true);
  });
});
