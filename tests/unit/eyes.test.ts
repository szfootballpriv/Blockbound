import { describe, expect, it } from 'vitest';
import { searchStructure } from '../../src/server/commands/locating';
import type { Thrown } from '../../src/server/thrown';
import { AWAY, endSetup } from './ends';

const EYE = 'blockbound:ender_eye';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function rig() {
  const s = endSetup({ radius: 3 }), { main, join, run } = s, j = join('p', 0.5, 80, 0.5), { p } = j;
  p.inventory.setSlot(0, { item: EYE, count: 5 }); p.inventory.selected = 0;
  // (The world of these tests is empty: which land it is thought to be is up to them.)
  Object.assign(main.land, { version: 5 });
  const search = searchStructure('blockbound:overworld', { seed: main.land.seed, version: 5 }, 'stronghold', 0, 0);
  const nearest = () => { let r = search.next(); while (!r.done) r = search.next(); return r.value!; };
  const eye = (): Thrown | undefined => [...main.entities.all()].find((e): e is Thrown => e.kind === 'thrown' && e.item === EYE);
  const thrown = async () => { j.send({ t: 'useItem', yaw: 0, pitch: 0 }); for (let i = 0; i < 400 && !eye(); i++) { await wait(5); run(1); } return eye(); };
  const eggs = () => [...main.entities.all()].filter((e) => e.kind === 'item' && e.stack.item === EYE);
  return { ...s, ...j, nearest, eye, thrown, dropped: eggs };
}

describe('an eye of ender that is thrown', () => {
  it('goes up and twelve blocks towards the nearest stronghold, and drops there', async () => {
    const r = rig(), [x, , z] = r.nearest(), far = Math.hypot(x, z);
    Object.assign(r.main, { rand: () => 0.5 });
    const e = (await r.thrown())!;
    expect(e).toBeDefined();
    expect(r.p.inventory.slots[0]!.count).toBe(4);
    expect(r.messages.some((m) => m.t === 'sound' && m.name === 'entity.ender_eye.launch')).toBe(true);
    let high = 0;
    for (let i = 0; i < 90 && !e.removed; i++) { r.run(1); high = Math.max(high, e.y); }
    expect(e.removed).toBe(true);
    const gone = Math.hypot(e.x, e.z);
    expect(gone).toBeGreaterThan(5); expect(gone).toBeLessThan(14);
    expect((e.x * x + e.z * z) / (gone * far)).toBeGreaterThan(0.99); // that way
    expect(high).toBeGreaterThan(83);
    expect(r.dropped()).toHaveLength(1);
  });
  it('breaks one time in five, and only then', async () => {
    const r = rig();
    Object.assign(r.main, { rand: () => 0.1 });
    const e = (await r.thrown())!;
    r.run(90);
    expect(e.removed).toBe(true);
    expect(r.dropped()).toHaveLength(0);
    expect(r.messages.some((m) => m.t === 'fx' && m.kind === 'eyeBreaks')).toBe(true);
  });
  it('is thrown once a click, stays in the hand in Creative, and flies on after the world is loaded again', async () => {
    const r = rig();
    r.p.gameMode = 'creative';
    r.send({ t: 'useItem', yaw: 0, pitch: 0 });
    const e = (await r.thrown())!;
    expect([...r.main.entities.all()].filter((q) => q.kind === 'thrown')).toHaveLength(1);
    expect(r.p.inventory.slots[0]!.count).toBe(5);
    r.run(20);
    const { Thrown } = await import('../../src/server/thrown'), again = Thrown.load(1, JSON.parse(JSON.stringify(e.save())))!;
    expect(again.eye).toEqual(e.eye);
    expect(again.state().bob).toBe(e.state().bob);
  });
  it('does nothing where there is no stronghold: it stays in the hand', async () => {
    const r = rig();
    r.main.land.version = undefined; // (superflat: nothing stands there)
    Object.assign(r.main.land, { version: 0 });
    r.send({ t: 'useItem', yaw: 0, pitch: 0 });
    for (let i = 0; i < 60; i++) { await wait(5); r.run(1); }
    expect(r.eye()).toBeUndefined();
    expect(r.p.inventory.slots.reduce((n, s) => n + (s?.item === EYE ? s.count : 0), 0)).toBe(5);
    expect(AWAY).not.toBe(r.p.dimension);
  });
});
