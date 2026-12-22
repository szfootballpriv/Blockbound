import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOB_ROLLED, itemActsOnMob } from '../../src/mobs/defs';
import { spawnsOn } from '../../src/server/mobs/spawner';
import { craftingResult } from '../../src/inventory/recipes';
import { buildModel } from '../../src/engine/mobs/model';
import { wolfArmorModel } from '../../src/engine/mobs/armadillo';
import { wolfModel } from '../../src/engine/mobs/wolf';
import type { ItemStack } from '../../src/inventory/Inventory';
import { flatWorld } from './helpers';

function setup(o: { x?: number; z?: number; gameMode?: 'survival' | 'creative' } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(18000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: 64, z: o.z ?? 0.5, gameMode: o.gameMode ?? 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p };
}
type S = ReturnType<typeof setup>;
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const items = (s: GameServer) => [...s.entities.items.values()].map((e) => e.stack);
const count = (s: GameServer, id: string) => items(s).filter((t) => t.item === `blockbound:${id}`).reduce((n, t) => n + t.count, 0);
const hold = (s: S, item: string, damage?: number) => s.p.inventory.setSlot(s.p.inventory.selected, { item: `blockbound:${item}`, count: 1, ...(damage ? { damage } : {}) });
const dillo = (s: GameServer, x = 0.5, z = 0.5) => s.mobs.spawn('armadillo', x, 64, z);

describe('curling up', () => {
  it('from a runner, but not someone walking up; opens again once they have gone', () => {
    const { server, p } = setup({ x: 6.5 });
    const m = dillo(server);
    ticks(server, 40);
    expect(m.roll).toBe('idle');
    p.sprinting = true;
    ticks(server, 6);
    expect(m.roll).toBe('rolling');
    expect(m.flags & MOB_ROLLED).toBeTruthy();
    ticks(server, 12);
    expect(m.roll).toBe('scared');
    const at = [m.x, m.z];
    ticks(server, 200);
    expect(m.roll).toBe('scared');
    expect([m.x, m.z]).toEqual(at);
    p.sprinting = false; p.x = 40;
    let opening = 0;
    ticks(server, 130, () => { if (m.roll === 'unrolling') opening++; });
    expect(opening).toBeGreaterThanOrEqual(28);
    expect(opening).toBeLessThanOrEqual(32);
    expect(m.roll).toBe('idle');
  });

  it('from the undead within 7 blocks, not from other monsters', () => {
    for (const [type, x, curls] of [['zombie', 6, true], ['skeleton', 6, true], ['zombie', 11, false], ['spider', 4, false]] as const) {
      const { server } = setup();
      const m = dillo(server);
      server.mobs.spawn(type, x, 64, 0.5).noAi = true;
      m.noActionTime = 0;
      let curled = false;
      // Hold it in place: it may wander nearer.
      ticks(server, 20, () => { if (m.roll !== 'idle') curled = true; });
      expect(curled, `${type} at ${x}`).toBe(curls);
    }
  });

  it('takes half of what is left after 1 while shut, and will not eat', () => {
    const { server, p } = setup({ x: 3.5 });
    const m = dillo(server);
    const src = { cause: 'player' as const, player: { id: 'p', x: p.x, z: p.z } };
    server.mobs.hurt(m, 3, src);
    expect(m.health).toBe(9);
    ticks(server, 25);
    expect(m.roll).toBe('scared'); // whoever hit it is still near
    server.mobs.hurt(m, 7, src);
    expect(m.health).toBe(6);
    expect(server.mobs.feed(m, 'p')).toBe(false);
    m.fire = 100;
    server.tick();
    expect(m.roll).toBe('idle'); // on fire it opens and runs
  });
});

describe('scutes', () => {
  it('are shed every 5-10 minutes by grown ones, and brushed off for 16 of 64 uses', () => {
    const s = setup({ x: 2.5 });
    const { server, p } = s;
    const m = dillo(server), kid = dillo(server, 1.5);
    kid.setGrowAge(-24000);
    expect(m.scuteTime).toBeGreaterThanOrEqual(6000); expect(m.scuteTime).toBeLessThan(12000);
    m.scuteTime = 2; kid.scuteTime = 2;
    ticks(server, 4);
    expect(count(server, 'armadillo_scute')).toBe(1);
    expect(m.scuteTime).toBeGreaterThan(5000);
    expect(server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.scuteTime).toBe(m.scuteTime);
    hold(s, 'brush');
    expect(itemActsOnMob('blockbound:brush', 'armadillo')).toBe(true);
    expect(itemActsOnMob('blockbound:brush', 'armadillo', { baby: true })).toBe(false);
    expect(server.interactEntity(p, kid.id)).toBe(false);
    const before = count(server, 'armadillo_scute') + p.inventory.count('blockbound:armadillo_scute');
    for (let i = 1; i <= 4; i++) {
      expect(server.interactEntity(p, m.id)).toBe(true);
      expect(p.inventory.selectedStack()?.damage).toBe(i < 4 ? i * 16 : undefined);
    }
    expect(p.inventory.selectedStack()).toBeNull();
    expect(count(server, 'armadillo_scute') + p.inventory.count('blockbound:armadillo_scute') - before).toBe(4);
    expect(server.mobs.loot(m, true)).toEqual([]);
  });

  it('make wolf armor; feather, copper and stick make a brush; homes are dry', () => {
    const g = (rows: string[], key: Record<string, string>) => rows.flatMap((r) => [...r].map((c): ItemStack | null => (key[c] ? { item: `blockbound:${key[c]}`, count: 1 } : null)));
    expect(craftingResult(g(['X  ', 'XXX', 'X X'], { X: 'armadillo_scute' }), 3)?.item).toBe('blockbound:wolf_armor');
    expect(craftingResult(g([' f ', ' c ', ' s '], { f: 'feather', c: 'copper_ingot', s: 'stick' }), 3)?.item).toBe('blockbound:brush');
    expect([B.GRASS_BLOCK, B.RED_SAND, B.TERRACOTTA_BLOCK, B.SAND].map((b) => spawnsOn('armadillo', b))).toEqual([true, true, true, false]);
  });
});

describe('wolf armor', () => {
  const pet = (s: S) => { const w = s.server.mobs.spawn('wolf', 1.5, 64, 0.5); s.server.mobs.tame(w, 'p'); w.health = w.maxHealth; w.orderedToSit = true; w.noAi = true; return w; };

  it('goes on your own grown wolf, takes blows for it and cracks, but not drowning', () => {
    const s = setup({ x: 0.5 });
    const w = pet(s);
    hold(s, 'wolf_armor');
    w.owner = 'someone';
    expect(s.server.interactEntity(s.p, w.id)).toBe(false);
    w.owner = 'p';
    expect(s.server.interactEntity(s.p, w.id)).toBe(true);
    expect(s.p.inventory.selectedStack()).toBeNull();
    expect(w.extra()!.equip!.chest).toBe('blockbound:wolf_armor');
    const full = w.health;
    const hit = (n: number, cause: 'mob' | 'drown' = 'mob') => { w.invulnerable = 0; return s.server.mobs.hurt(w, n, { cause }); };
    expect(hit(4.5)).toBeGreaterThan(0);
    expect(w.health).toBe(full);
    expect(w.wolfArmor!.damage).toBe(5);
    expect(w.armorCrack).toBe(1);
    hit(16); expect(w.armorCrack).toBe(2);
    hit(23); expect([w.armorCrack, w.extra()!.armorCrack]).toEqual([3, 3]);
    hit(2, 'drown');
    expect(w.health).toBe(full - 2);
    const back = s.server.mobs.load(JSON.parse(JSON.stringify(w.save())))!;
    expect(back.wolfArmor!.damage).toBe(44);
    hit(30);
    expect(w.wolfArmor).toBeNull();
    expect(w.health).toBe(full - 2); // the last blow is taken whole
    hit(3);
    expect(w.health).toBe(full - 5);
  });

  it('is mended with scutes while it sits and cut off with shears, worn as it was; dropped on death', () => {
    const s = setup({ x: 0.5 });
    const w = pet(s);
    w.setEquip('chest', { item: 'blockbound:wolf_armor', count: 1, damage: 20 });
    s.p.inventory.setSlot(s.p.inventory.selected, { item: 'blockbound:armadillo_scute', count: 3 });
    expect(s.server.interactEntity(s.p, w.id)).toBe(true);
    expect(w.wolfArmor!.damage).toBe(12);
    expect(s.p.inventory.selectedStack()!.count).toBe(2);
    hold(s, 'shears');
    expect(s.server.interactEntity(s.p, w.id)).toBe(true);
    expect(w.wolfArmor).toBeNull();
    expect(s.p.inventory.selectedStack()!.damage).toBe(1);
    expect(items(s.server)).toEqual([{ item: 'blockbound:wolf_armor', count: 1, damage: 12 }]);
    hold(s, 'wolf_armor', 12);
    s.server.interactEntity(s.p, w.id);
    expect(w.wolfArmor!.damage).toBe(12);
    s.server.mobs.hurt(w, 1000, { cause: 'outOfWorld' });
    expect(items(s.server).filter((i) => i.item === 'blockbound:wolf_armor' && i.damage === 12)).toHaveLength(2);
  });

  it('is modelled on the wolf’s own bones', () => {
    const names = (m: ReturnType<typeof buildModel>) => m.parts.map((p) => p.name);
    for (const k of [0, 1, 2, 3]) expect(names(buildModel(wolfArmorModel(k)))).toEqual(names(buildModel(wolfModel('pale', false))));
  });
});
