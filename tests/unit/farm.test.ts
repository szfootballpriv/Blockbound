import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import type { Mob } from '../../src/server/mobs/Mob';
import { CHICK_OF, EGG_OF, MOBS, farmVariantFor, frogVariantFor, itemActsOnMob, type MobType } from '../../src/mobs/defs';
import { modelFor, skinOf } from '../../src/engine/mobs/MobRenderer';
import { craftingResult } from '../../src/inventory/recipes';
import type { ClientMessage } from '../../src/game/protocol';

type Field = ReturnType<typeof field>;
const put = (f: Field, t: MobType, z = 5.5): Mob => { const m = f.server.mobs.spawn(t, 0.5, 64, z); m.noAi = true; return m; };
const click = (f: Field, m: Mob): void => f.a.send({ t: 'interact', id: m.id });
const ride = (f: Field, n: number): void => { for (let i = 0; i < n; i++) { f.a.send({ t: 'ride', forward: 0, strafe: 0, yaw: 0, pitch: 0 } as ClientMessage); f.run(1); } };

describe('a pig', () => {
  it('is saddled, sat on and led by a carrot on a stick, which a wave wears by seven', () => {
    const f = field(), m = put(f, 'pig');
    f.a.p.z = 7;
    expect(itemActsOnMob(null, 'pig')).toBe(false);
    f.a.hold(null as never); click(f, m);
    expect(f.a.p.riding).toBeNull();
    f.a.hold(S('saddle')); click(f, m);
    expect([m.steed!.saddle?.item, f.a.held()]).toEqual(['blockbound:saddle', null]);
    expect(itemActsOnMob(null, 'pig', { saddled: true })).toBe(true);
    click(f, m);
    expect(f.a.p.riding).toBe(m.id);
    m.noAi = false;
    f.a.hold(S('carrot_on_a_stick'));
    ride(f, 20);
    expect([m.lured, m.ridden]).toEqual([true, true]);
    let z = m.z; ride(f, 40); const plain = z - m.z;
    // (vanilla Pig.getRiddenSpeed: 0.25 x 0.225 a tick, under two and a half blocks a second.)
    expect(plain).toBeGreaterThan(2.5); expect(plain).toBeLessThan(6);
    f.a.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(f.a.held()!.damage).toBe(7);
    f.a.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(f.a.held()!.damage).toBe(7);
    m.spurtFor = 60; z = m.z; ride(f, 40);
    expect(z - m.z).toBeGreaterThan(plain * 1.3);
    f.a.hold({ ...S('carrot_on_a_stick'), damage: 20 }); m.spurt = m.spurtFor = 0; f.run(1);
    f.a.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(f.a.held()).toEqual(S('fishing_rod'));
    f.run(2);
    expect(m.ridden).toBe(false);
  });
  it('keeps its saddle through a save, and leaves it when it dies or is shorn of it', () => {
    const f = field(), m = put(f, 'pig');
    m.steed!.saddle = S('saddle');
    const saved = JSON.parse(JSON.stringify(m.save()));
    f.server.mobs.remove(m);
    const back = f.server.mobs.load(saved)!;
    expect([back.steed!.saddle?.item, back.maxHealth]).toEqual(['blockbound:saddle', 10]);
    back.noAi = true;
    f.a.p.z = 7; f.a.hold(S('shears')); click(f, back);
    expect([back.steed!.saddle, f.a.held()!.damage]).toEqual([null, 1]);
    const lying = (): number => [...f.server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:saddle').length + f.a.p.inventory.slots.filter((s) => s?.item === 'blockbound:saddle').length;
    expect(lying()).toBe(1);
    back.steed!.saddle = S('saddle');
    f.server.mobs.hurt(back, 1000, { cause: 'generic' });
    f.run(25);
    expect(lying()).toBe(2);
  });
  it('still loves carrots, and follows the stick', () => {
    const f = field(), x = put(f, 'pig'), y = put(f, 'pig', 6);
    f.a.hold(S('carrot', 2)); f.a.p.z = 7.5;
    click(f, x); click(f, y);
    expect([x.inLove > 0, y.inLove > 0, f.a.held()]).toEqual([true, true, null]);
    expect(f.server.mobs.canMate(x, y)).toBe(true);
    expect(MOBS.pig.tempt).toContain('blockbound:carrot_on_a_stick');
    expect(craftingResult([S('fishing_rod'), null, null, S('carrot')], 2)).toEqual(S('carrot_on_a_stick'));
  });
});

describe('farm animals of warm and cold lands', () => {
  it('are of the kind of their land', () => {
    expect(['plains', 'forest', 'desert', 'bamboo_jungle', 'savanna_plateau', 'wooded_badlands', 'mangrove_swamp', 'lukewarm_ocean', 'taiga', 'snowy_plains', 'grove', 'windswept_hills', 'windswept_savanna', 'cherry_grove', 'old_growth_birch_forest', 'deep_dark', 'dappled_forest'].map(farmVariantFor))
      .toEqual(['temperate', 'temperate', 'warm', 'warm', 'warm', 'warm', 'warm', 'warm', 'cold', 'cold', 'cold', 'cold', 'warm', 'temperate', 'temperate', 'cold', 'cold']);
    expect(['taiga', 'mangrove_swamp', 'grove', 'nether_wastes', 'end_highlands', 'lukewarm_ocean'].map(frogVariantFor)).toEqual(['temperate', 'warm', 'cold', 'warm', 'cold', 'temperate']);
  });
  it('hens lay eggs of their own colour, and those hatch chicks of that kind', () => {
    const f = field();
    for (const v of ['temperate', 'warm', 'cold']) {
      for (const e of [...f.server.entities.items.values()]) f.server.entities.remove(e);
      const hen = put(f, 'chicken'); hen.variant = v; hen.eggTime = 1;
      f.run(2);
      const egg = EGG_OF[v] ?? 'blockbound:egg';
      expect([...f.server.entities.items.values()].map((e) => e.stack.item)).toContain(egg);
      f.server.mobs.remove(hen);
      expect(CHICK_OF[egg]).toBe(v);
      f.a.hold({ item: egg, count: 16 });
      let chick: Mob | undefined;
      for (let i = 0; i < 120 && !chick; i++) { f.a.held()!.count = 16; f.a.send({ t: 'useItem', yaw: 0, pitch: -1.2 }); f.run(8); chick = [...f.server.mobs.mobs.values()].find((m) => m.type === 'chicken'); }
      expect([chick?.baby, chick?.variant]).toEqual([true, v]);
      for (const m of [...f.server.mobs.mobs.values()]) f.server.mobs.remove(m);
    }
  });
  it('have young like one of the two, and are kept as they are; those of old worlds are plain', () => {
    const f = field(), x = put(f, 'cow'), y = put(f, 'cow', 6);
    x.variant = 'warm'; y.variant = 'cold';
    f.a.hold(S('wheat', 2)); f.a.p.z = 7.5; click(f, x); click(f, y);
    x.noAi = y.noAi = false;
    f.run(160);
    const calf = [...f.server.mobs.mobs.values()].find((m) => m.baby)!;
    expect(['warm', 'cold']).toContain(calf.variant);
    const s = JSON.parse(JSON.stringify(x.save()));
    f.server.mobs.remove(x);
    expect(f.server.mobs.load(s)!.variant).toBe('warm');
    const { variant: _v, ...old } = s;
    expect(f.server.mobs.load({ ...old, variant: undefined })!.variant).toBe('temperate');
    expect([skinOf('cow', 0, null), skinOf('pig', 0, { variant: 'cold' }), skinOf('chicken', 0, { variant: 'nonsense' })]).toEqual(['temperate', 'cold', 'temperate']);
    for (const t of ['pig', 'cow', 'chicken'] as MobType[]) expect(new Set(['temperate', 'warm', 'cold'].map((k) => modelFor(t, k))).size).toBe(3);
  });
});
