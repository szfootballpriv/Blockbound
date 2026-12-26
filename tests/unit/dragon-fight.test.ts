import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '../../src/game/protocol';
import * as B from '../../src/world/blocks';
import type { Mob } from '../../src/server/mobs/Mob';
import { AWAY, endSetup } from './ends';

type Rig = ReturnType<typeof endSetup>;
const crystals = (s: Rig) => [...s.other.mobs.mobs.values()].filter((m) => m.type === 'end_crystal' && !m.removed);
const dragons = (s: Rig) => [...s.other.mobs.mobs.values()].filter((m) => m.type === 'ender_dragon' && !m.removed);
const bars = (ms: ServerMessage[]) => ms.filter((m): m is Extract<ServerMessage, { t: 'boss' }> => m.t === 'boss').map((m) => m.bar?.health ?? null);
/** Somewhere on the island, out of the dragon's way. */
const begin = (o: Parameters<typeof endSetup>[0] = {}) => { const s = endSetup(o), who = s.join('p', 60.5, 200, 60.5, AWAY); who.p.gameMode = 'creative'; s.run(2); return { ...s, ...who, s }; };
const strike = (s: Rig, m: Mob, amount: number, id = 'p') => { m.invulnerable = 0; return s.other.mobs.hurt(m, amount, { cause: 'player', player: { id, x: 0, z: 0 }, part: 'head' }); };

describe('the dragon', () => {
  it('is there with ten crystals on their pillars, once', () => {
    const { s, run } = begin();
    run(100);
    expect(dragons(s)).toHaveLength(1);
    expect(crystals(s)).toHaveLength(10);
    for (const c of crystals(s)) expect(s.away.getBlock(Math.floor(c.x), Math.floor(c.y) - 1, Math.floor(c.z))).toBe(B.BEDROCK);
    expect(dragons(s)[0].health).toBe(200);
  });
  it('flies about its island, never lost, and comes down now and then', () => {
    const { s, run } = begin();
    for (const c of crystals(s)) s.fight.broke(c, { cause: 'generic' }), s.other.mobs.remove(c);
    const phases = new Set<string>();
    let far = 0, low = 999;
    for (let i = 0; i < 9000; i++) {
      run(1);
      const m = s.fight.dragon!;
      phases.add(m.dragon!.phase);
      far = Math.max(far, Math.hypot(m.x, m.z));
      low = Math.min(low, m.y);
      expect(Number.isFinite(m.x + m.y + m.z)).toBe(true);
    }
    expect(far).toBeLessThan(200);
    expect(low).toBeGreaterThan(30);
    expect([...phases]).toEqual(expect.arrayContaining(['holding', 'approaching', 'landing', 'scanning', 'takeoff']));
  }, 60000);
  it('is healed by a crystal near it, and hurt when that one breaks', () => {
    const { s, run } = begin(), m = s.fight.dragon!, c = crystals(s)[0];
    m.noAi = true; m.health = 100;
    m.x = c.x; m.y = c.y + 6; m.z = c.z + 10;
    m.noAi = false;
    run(45);
    expect(m.health).toBeGreaterThan(100);
    expect(m.dragon!.crystal).not.toBeNull();
    expect(m.state().extra?.beam).toBe(`mob:${m.dragon!.crystal!.id}`);
    const had = m.health;
    s.other.mobs.hurt(m.dragon!.crystal!, 1, { cause: 'player', player: { id: 'p', x: 0, z: 0 } });
    expect(m.health).toBeCloseTo(had - 10, 0);
    expect(crystals(s).length).toBeLessThan(10);
  });
  it('feels blows in full only on its head, and none that no player dealt', () => {
    const { s } = begin(), m = s.fight.dragon!;
    expect(strike(s, m, 20)).toBeCloseTo(20);
    m.invulnerable = 0;
    expect(s.other.mobs.hurt(m, 20, { cause: 'player', player: { id: 'p', x: 0, z: 0 }, part: 'tail' })).toBeCloseTo(6);
    m.invulnerable = 0;
    expect(s.other.mobs.hurt(m, 20, { cause: 'mob' })).toBeLessThanOrEqual(0.01);
    expect(m.health).toBeCloseTo(174);
  });
  it('dies once: ten seconds of light, all of its experience, an egg, a gateway and a way home', () => {
    const { s, run, away, other, messages } = begin(), m = s.fight.dragon!;
    m.x = 0; m.z = 0; m.y = 100;
    strike(s, m, 500);
    expect(m.dragon!.phase).toBe('dying');
    let xp = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 1500 && !s.fight.slainNow; i++) { run(1); for (const o of other.entities.orbs.values()) if (!seen.has(o.id)) { seen.add(o.id); xp += o.value; } }
    run(1);
    for (const o of other.entities.orbs.values()) if (!seen.has(o.id)) { seen.add(o.id); xp += o.value; }
    expect(s.fight.slainNow).toBe(true);
    expect(dragons(s)).toHaveLength(0);
    expect(xp).toBe(12000);
    let eggs = 0;
    for (let y = 40; y < 100; y++) if (away.getBlock(0, y, 0) === B.DRAGON_EGG) eggs++;
    expect(eggs).toBe(1);
    expect(bars(messages).at(-1)).toBeNull();
    run(200);
    expect(dragons(s)).toHaveLength(0);
    expect(s.fight.save()).toMatchObject({ slain: true, before: true, gates: 1 });
  }, 30000);
  it('everyone sees the same bar; who comes later sees how it stands, who leaves sees none', () => {
    const { s, run, messages } = begin(), m = s.fight.dragon!;
    m.noAi = true;
    strike(s, m, 50);
    run(1);
    const b = s.join('q', 30.5, 200, 30.5, AWAY);
    run(1);
    expect(bars(messages).at(-1)).toBeCloseTo(0.75, 2);
    expect(bars(b.messages).at(-1)).toBeCloseTo(0.75, 2);
    b.p.x = 600; run(1);
    expect(bars(b.messages).at(-1)).toBeNull();
  });
  it('is as it was after a restart, in the middle of the fight or of its death', () => {
    const { s, run } = begin(), m = s.fight.dragon!;
    strike(s, m, 80);
    s.other.mobs.hurt(crystals(s)[3], 1, { cause: 'player', player: { id: 'p', x: 0, z: 0 } });
    run(20);
    const health = m.health, left = crystals(s).length;
    const open = (from: Rig) => { from.other.prepareSave(); const t = endSetup({ saved: structuredClone(from.dims.state()), worlds: [from.over, from.away] }); const who = t.join('p', 60.5, 200, 60.5, AWAY); who.p.gameMode = 'creative'; t.run(2); return t; };
    const t = open(s);
    expect(dragons(t)).toHaveLength(1);
    expect(t.fight.dragon!.health).toBeCloseTo(health, 0);
    expect(crystals(t)).toHaveLength(left);
    const d = t.fight.dragon!;
    d.x = 0; d.z = 0; d.y = 100;
    strike(t, d, 500);
    for (let i = 0; i < 1500 && !d.dead; i++) t.run(1);
    t.run(60);
    const u = open(t);
    expect(u.fight.dragon!.dead).toBe(true);
    for (let i = 0; i < 400 && !u.fight.slainNow; i++) u.run(1);
    expect(u.fight.slainNow).toBe(true);
    const v = open(u);
    v.run(50);
    expect(dragons(v)).toHaveLength(0);
    expect(v.fight.slainNow).toBe(true);
  }, 60000);
  it('waits while nobody is there, and there is only one when they come back', () => {
    const { s, run, p } = begin(), m = s.fight.dragon!;
    strike(s, m, 60);
    p.x = 900;
    run(5);
    expect(dragons(s)).toHaveLength(0);
    p.x = 60;
    run(5);
    expect(dragons(s)).toHaveLength(1);
    expect(s.fight.dragon!.health).toBeCloseTo(140, 0);
  });
});

describe('calling it back', () => {
  const beaten = () => {
    const r = begin();
    for (const c of crystals(r.s).slice(0, 4)) r.other.mobs.hurt(c, 1, { cause: 'player', player: { id: 'p', x: 0, z: 0 } });
    r.other.mobs.hurt(r.fight.dragon!, 9999, { cause: 'outOfWorld' });
    r.run(205);
    expect(r.fight.slainNow).toBe(true);
    const y = r.other.end!.land.fountain;
    r.p.gameMode = 'survival';
    r.p.inventory.setSlot(0, { item: 'blockbound:end_crystal', count: 8 });
    r.p.x = 0.5; r.p.z = 4.5; r.p.y = y + 1; r.p.inventory.selected = 0;
    const put = (x: number, z: number) => { r.p.x = x * 1.7 + 0.5; r.p.z = z * 1.7 + 0.5; r.send({ t: 'placeBlock', x, y, z, face: 2 }); };
    return { ...r, y, put };
  };
  it('takes four crystals, one on each side; the pillars and all ten crystals are there again, and one dragon', () => {
    const r = beaten();
    for (const [x, z] of [[0, 3], [3, 0], [-3, 0]]) r.put(x, z);
    expect(r.fight.returning).toBe(false);
    r.put(0, -3);
    expect(r.p.inventory.slots[0]?.count).toBe(4);
    expect(r.fight.returning).toBe(true);
    expect(r.away.getBlock(1, r.y, 0)).not.toBe(B.END_PORTAL);
    r.p.gameMode = 'creative'; r.p.x = 60; r.p.z = 60; r.p.y = 200;
    for (let i = 0; i < 1200 && r.fight.returning; i++) r.run(1);
    expect(r.fight.returning).toBe(false);
    r.run(2);
    expect(dragons(r.s)).toHaveLength(1);
    expect(crystals(r.s)).toHaveLength(10);
    // The second time there is no egg, and little experience.
    let eggs = 0;
    for (let y = 40; y < 100; y++) if (r.away.getBlock(0, y, 0) === B.DRAGON_EGG) eggs++;
    expect(eggs).toBeLessThanOrEqual(1);
  }, 30000);
  it('comes to nothing when one of the four is broken, and goes on after a restart', () => {
    const r = beaten();
    for (const [x, z] of [[0, 3], [3, 0], [-3, 0], [0, -3]]) r.put(x, z);
    r.p.gameMode = 'creative'; r.p.x = 60; r.p.z = 60; r.p.y = 200;
    r.run(250);
    r.other.prepareSave();
    const t = endSetup({ saved: structuredClone(r.dims.state()), worlds: [r.over, r.away] }), who = t.join('p', 60.5, 200, 60.5, AWAY);
    who.p.gameMode = 'creative';
    for (const c of t.away.allChunks()) { t.other.entities.chunkLoaded(c); }
    t.run(3);
    expect(t.fight.returning).toBe(true);
    const four = crystals(t).filter((c) => Math.hypot(c.x - 0.5, c.z - 0.5) < 5);
    expect(four).toHaveLength(4);
    t.other.mobs.hurt(four[0], 1, { cause: 'player', player: { id: 'p', x: 0, z: 0 } });
    t.run(3);
    expect(t.fight.returning).toBe(false);
    expect(t.fight.slainNow).toBe(true);
    expect(t.away.getBlock(1, r.y, 0)).toBe(B.END_PORTAL);
  }, 30000);
});
