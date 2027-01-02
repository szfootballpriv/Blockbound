import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { rsBlock, type Way } from '../../src/world/blocks';
import type { ItemStack } from '../../src/inventory/Inventory';
import { MOBS } from '../../src/mobs/defs';

const item = (name: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${name}`, count, ...more });
const tools = (r: Rig) => {
  const { server: s, set } = r;
  const put = (kind: 'dispenser' | 'dropper', x: number, y: number, z: number, facing: Way, ...items: ItemStack[]) => {
    set(x, y, z, rsBlock({ kind, facing, triggered: false }));
    const c = s.blockEntities.chestAt(x, y, z)!;
    items.forEach((it, i) => { c.items[i] = it; });
    return c;
  };
  /** A pulse from the block beside it, long enough for it to have its turn. */
  const pulse = (x: number, y: number, z: number) => { set(x, y, z, 'redstone_block'); r.run(5); set(x, y, z, 0); r.run(1); };
  const count = (c: { items: (ItemStack | null)[] }) => c.items.reduce((n, it) => n + (it?.count ?? 0), 0);
  const lying = () => [...s.entities.items.values()].map((e) => `${e.stack.count} ${e.stack.item.slice(11)}`).sort();
  return { s, put, pulse, count, lying };
};

describe('dispensers and droppers', () => {
  it('have their turn four ticks after a signal comes, once for each signal; also for one above them, once they look', () => {
    const r = rig(), { s, put, count } = tools(r), c = put('dispenser', 5, 66, 5, 'east', item('dirt', 5));
    r.set(5, 66, 6, 'redstone_block');
    expect(r.st('dispenser', 5, 66, 5).triggered).toBe(true);
    r.run(3);
    expect(count(c)).toBe(5);
    r.run(1);
    expect(count(c)).toBe(4);
    r.run(40);
    expect(count(c)).toBe(4);
    r.set(5, 66, 6, 0);
    expect(r.st('dispenser', 5, 66, 5).triggered).toBe(false);
    r.run(10);
    expect(count(c)).toBe(4);
    r.set(6, 67, 5, 'redstone_block');
    r.run(10);
    expect(count(c)).toBe(4); // it has not heard of it
    r.set(5, 66, 4, 'stone');
    r.run(5);
    expect(count(c)).toBe(3);
    expect([...s.entities.items.values()].every((e) => e.x > 6)).toBe(true);
  });

  it('take a stack at random, and one of it', () => {
    const r = rig(), { put, pulse, count, lying } = tools(r), c = put('dispenser', 5, 66, 5, 'east', item('dirt', 64), item('stick', 64), item('cobblestone', 64));
    for (let i = 0; i < 60; i++) pulse(5, 66, 6);
    expect(count(c)).toBe(3 * 64 - 60);
    expect(c.items.every((it) => !it || it.count < 60)).toBe(true);
    expect(lying().reduce((n, l) => n + parseInt(l), 0)).toBe(60);
  });

  it('shoot arrows and throw eggs, snowballs and potions', () => {
    for (const [name, vx] of [['arrow', 1.1], ['spectral_arrow', 1.1], ['egg', 1.1], ['snowball', 1.1], ['splash_healing_potion', 1.375], ['experience_bottle', 1.375]] as const) {
      const r = rig(), { s, put, count } = tools(r), c = put('dispenser', 5, 70, 5, 'east', item(name));
      r.set(5, 70, 6, 'redstone_block');
      r.run(4);
      const flying = [...s.entities.arrows.values(), ...s.entities.thrown.values()];
      expect(flying.length, name).toBe(1);
      expect(count(c), name).toBe(0);
      expect(flying[0].vx, name).toBeGreaterThan(vx * 0.85);
      expect(Math.hypot(flying[0].vy, flying[0].vz), name).toBeLessThan(0.3);
      if (name === 'arrow') expect([...s.entities.arrows.values()][0].pickup).toBe('allowed');
      if (name === 'spectral_arrow') expect([...s.entities.arrows.values()][0].spectral).toBe(true);
    }
    // An arrow from one hurts whoever stands there; so does a fire charge, which sets them alight.
    for (const name of ['arrow', 'fire_charge']) {
      const r = rig(), { s, put } = tools(r), cow = s.spawnMob('cow', 9.5, 64, 5.5);
      put('dispenser', 5, 65, 5, 'east', item(name));
      cow.vx = 0;
      r.set(5, 65, 6, 'redstone_block');
      r.run(40);
      expect(cow.health, name).toBeLessThan(cow.maxHealth);
      if (name === 'fire_charge') expect(cow.fire).toBeGreaterThan(0);
    }
    // A wind charge bursts on what is before it and throws whoever is there up.
    {
      const r = rig(), { s, put } = tools(r), cow = s.spawnMob('cow', 9.5, 64, 5.5);
      put('dispenser', 5, 65, 5, 'east', item('wind_charge'));
      cow.noAi = true; // (It stands where the charge comes to.)
      let top = cow.y;
      r.set(5, 65, 6, 'redstone_block');
      for (let i = 0; i < 40; i++) { r.run(1); top = Math.max(top, cow.y); }
      expect(top).toBeGreaterThan(64.5);
    }
  });

  it('fill and empty buckets and bottles', () => {
    const r = rig(), { put, pulse, lying } = tools(r), c = put('dispenser', 5, 66, 5, 'east', item('water_bucket'));
    r.set(6, 65, 5, 'stone');
    pulse(5, 66, 6);
    expect(r.get(6, 66, 5)).toBe(B.WATER);
    expect(c.items[0]).toEqual(item('bucket'));
    pulse(5, 66, 6);
    expect(r.get(6, 66, 5)).not.toBe(B.WATER);
    expect(c.items[0]).toEqual(item('water_bucket'));
    // Crops, dust and torches in the way are washed out of it, and lie there.
    r.set(6, 65, 5, B.FARMLAND[7]); r.set(6, 66, 5, B.WHEAT[7]); pulse(5, 66, 6);
    expect([r.name(6, 66, 5), c.items[0]]).toEqual(['water', item('bucket')]);
    expect(lying().some((l) => l.endsWith(' wheat'))).toBe(true);
    r.server.entities.items.clear(); pulse(5, 66, 6);
    expect(c.items[0]).toEqual(item('water_bucket'));
    // Out of a pile of buckets, the full one goes beside the rest.
    r.run(60);
    c.items[0] = item('bucket', 3);
    r.set(6, 66, 5, B.LAVA);
    pulse(5, 66, 6);
    expect(c.items.slice(0, 2)).toEqual([item('bucket', 2), item('lava_bucket')]);
    // With nothing to fill it, or no room to pour, it is thrown out.
    c.items.fill(null); c.items[0] = item('bucket');
    r.set(6, 66, 5, 0);
    pulse(5, 66, 6);
    expect(lying()).toEqual(['1 bucket']);
    c.items[0] = item('glass_bottle', 2);
    r.set(6, 66, 5, B.WATER);
    pulse(5, 66, 6);
    expect(c.items.slice(0, 2)).toEqual([item('glass_bottle', 1), item('water_potion')]);
    c.items.fill(null); c.items[0] = item('cod_bucket');
    r.set(6, 66, 5, 0);
    pulse(5, 66, 6);
    expect([...r.server.mobs.mobs.values()].map((m) => m.type)).toEqual(['cod']);
    expect(c.items[0]).toEqual(item('bucket'));
  });

  it('light fires, campfires and TNT, and set TNT down lit', () => {
    const r = rig(), { s, put, pulse } = tools(r), c = put('dispenser', 5, 66, 5, 'east', item('flint_and_steel', 1, { damage: 62 }));
    r.set(6, 65, 5, 'netherrack');
    pulse(5, 66, 6);
    expect(B.FIRE_AGE[r.get(6, 66, 5)]).toBeGreaterThanOrEqual(0);
    expect(c.items[0]?.damage).toBe(63);
    r.set(6, 66, 5, 'tnt');
    pulse(5, 66, 6);
    expect(r.get(6, 66, 5)).toBe(0);
    expect(s.entities.falling.size).toBe(1);
    expect(c.items[0]).toBeNull(); // worn out
    for (const e of s.entities.falling.values()) s.entities.remove(e);
    c.items[0] = item('tnt', 2);
    pulse(5, 66, 6);
    expect(c.items[0]?.count).toBe(1);
    expect([...s.entities.falling.values()][0].fuse).toBeGreaterThan(70);
    // What cannot be done is not done, and nothing is thrown out.
    for (const e of s.entities.falling.values()) s.entities.remove(e);
    c.items[0] = item('flint_and_steel');
    r.set(6, 66, 5, 'stone');
    pulse(5, 66, 6);
    expect(c.items[0]).toEqual(item('flint_and_steel'));
    expect(s.entities.items.size).toBe(0);
  });

  it('spread bone meal, hatch eggs, shear sheep and hives, charge anchors', () => {
    const r = rig(), { s, put, pulse, lying } = tools(r), c = put('dispenser', 5, 66, 5, 'east', item('bone_meal', 5));
    r.set(6, 65, 5, B.FARMLAND[7]); r.set(6, 66, 5, B.WHEAT[0]);
    pulse(5, 66, 6);
    expect(B.CROP_AGE[r.get(6, 66, 5)]).toBeGreaterThan(1);
    expect(c.items[0]?.count).toBe(4);
    r.set(6, 66, 5, 0); r.set(6, 65, 5, 0);
    pulse(5, 66, 6);
    expect(c.items[0]?.count).toBe(4); // nothing to feed
    c.items[0] = item('sheep_spawn_egg', 2);
    pulse(5, 66, 6);
    const sheep = [...s.mobs.mobs.values()][0];
    expect([sheep.type, Math.floor(sheep.x), c.items[0]?.count]).toEqual(['sheep', 6, 1]);
    c.items[0] = item('shears');
    sheep.setGrowAge(0); sheep.x = 6.5; sheep.y = 66; sheep.z = 5.5;
    r.set(6, 65, 5, 'stone');
    pulse(5, 66, 6);
    expect(sheep.sheared).toBe(true);
    expect(c.items[0]?.damage).toBe(1);
    expect(lying().some((l) => /white_wool|_wool/.test(l))).toBe(true);
    for (const m of [...s.mobs.mobs.values()]) s.mobs.mobs.delete(m.id);
    r.set(6, 66, 5, B.hiveBlock({ kind: 'beehive', facing: 'south', honey: 5 } as never));
    pulse(5, 66, 6);
    expect(B.HIVE_STATE[r.get(6, 66, 5)]!.honey).toBe(0);
    expect(lying()).toContain('3 honeycomb');
    c.items[0] = item('glowstone', 6);
    r.set(6, 66, 5, B.RESPAWN_ANCHORS[0]);
    for (let i = 0; i < 6; i++) pulse(5, 66, 6);
    expect(B.ANCHOR_CHARGE[r.get(6, 66, 5)]).toBe(4);
    expect(c.items[0]?.count).toBe(2);
    expect(lying()).not.toContain('1 glowstone');
  });

  it('dress whoever stands before them', () => {
    const r = rig(), { s, put, pulse } = tools(r), c = put('dispenser', 5, 65, 5, 'east', item('iron_helmet')), p = r.player(6.5, 64, 5.5).p;
    pulse(5, 65, 6);
    expect(p.inventory.armor[0]?.item).toBe('blockbound:iron_helmet');
    c.items[0] = item('diamond_helmet');
    pulse(5, 65, 6);
    expect(p.inventory.armor[0]?.item).toBe('blockbound:iron_helmet');
    expect(p.inventory.slots.some((it) => it?.item === 'blockbound:diamond_helmet')).toBe(true); // thrown out, and picked up at once
    p.inventory.armor[0] = null;
    c.items[0] = item('creeper_head');
    pulse(5, 65, 6);
    expect((p.inventory.armor[0] as ItemStack | null)?.item).toBe('blockbound:creeper_head');
    c.items[0] = item('shield');
    pulse(5, 65, 6);
    expect(p.inventory.offhand?.item).toBe('blockbound:shield');
    s.removePlayer(p.id);
    const horse = s.spawnMob('horse', 7, 64, 5.5);
    horse.setGrowAge(0); horse.owner = 'p';
    c.items[0] = item('saddle');
    pulse(5, 65, 6);
    expect(horse.steed?.saddle?.item).toBe('blockbound:saddle');
  });

  it('set boats down on the water', () => {
    const r = rig(), { s, put, pulse, lying } = tools(r), c = put('dispenser', 5, 65, 5, 'east', item('motor_boat'));
    for (let x = 6; x < 14; x++) for (let z = 1; z < 10; z++) r.set(x, 64, z, B.WATER);
    pulse(5, 65, 6);
    const boat = [...s.mobs.mobs.values()][0];
    expect(boat?.type).toBe('motor_boat');
    expect(boat.x).toBeGreaterThan(6 + MOBS.motor_boat.width / 2 - 0.3);
    // On land it is only thrown out.
    const d = put('dispenser', -5, 66, 5, 'east', item('motor_boat'));
    pulse(-5, 66, 6);
    expect([c.items[0], d.items[0]]).toEqual([null, null]);
    expect(lying()).toEqual(['1 motor_boat']);
  });

  it('a dropper throws anything out as it is, and puts it into what it points at', () => {
    const r = rig(), { s, put, pulse, count, lying } = tools(r), c = put('dropper', 5, 66, 5, 'east', item('arrow', 3));
    pulse(5, 66, 6);
    expect(lying()).toEqual(['1 arrow']);
    r.set(6, 66, 5, 'chest');
    const to = s.blockEntities.chestAt(6, 66, 5)!;
    pulse(5, 66, 6);
    expect([count(c), count(to)]).toEqual([1, 1]);
    to.items.fill(item('dirt', 64));
    pulse(5, 66, 6);
    expect([count(c), lying()]).toEqual([1, ['1 arrow']]); // full: it keeps it
    // Up a shaft of droppers, driven by a clock of comparators or whatever pulses them.
    const shaft = [70, 71, 72, 73].map((y) => put('dropper', 5, y, 5, 'up'));
    shaft[0].items[0] = item('dirt', 2);
    r.set(5, 74, 5, 'barrel');
    for (let i = 0; i < 12; i++) { for (const y of [70, 71, 72, 73]) r.set(6, y, 5, 'redstone_block'); r.run(5); for (const y of [73, 72, 71, 70]) r.set(6, y, 5, 0); r.run(3); }
    expect(count(s.blockEntities.chestAt(5, 74, 5)!)).toBe(2);
  });

  it('click in vain when there is nothing in them', () => {
    const r = rig(), { put, pulse } = tools(r);
    put('dispenser', 5, 66, 5, 'east');
    const p = r.player(8.5, 64, 8.5);
    pulse(5, 66, 6);
    expect(p.got.filter((m) => m.t === 'sound').map((m) => (m as { name: string }).name)).toContain('block.dispenser.fail');
  });
});
