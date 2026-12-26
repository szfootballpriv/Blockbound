import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { AIR } from '../../src/world/blocks';
import { SPIKES } from '../../src/world/caveBlocks';
import { MODEL_QUADS } from '../../src/world/blocks';
import { growAzalea } from '../../src/world/gen/features/lush';
import { placeDripleaf, placeSpike } from '../../src/world/growths';
import { Random } from '../../src/world/gen/random';
import { STONECUTTING, craftingResult } from '../../src/inventory/recipes';
import { getItem, creativeItems } from '../../src/inventory/items';
import { creativeTabs } from '../../src/inventory/creativeTabs';
import { TILE_NAMES } from '../../src/engine/tiles';
import { paintTiles } from '../../src/engine/TexturePainter';
import { lootFor } from '../../src/interaction/breaking';
import { CLIMBABLE } from '../../src/player/physics';
import { blockLook, blockWith } from '../../src/world/props';

const EAST = 0, UP = 2, DOWN = 3;
const id = (n: string) => B.blockByName(`blockbound:${n}`)!.id;
function hands(r: Rig, mode: 'survival' | 'creative' = 'survival', x = 8.5, y = 64, z = 5.5) {
  const w = r.player(x, y, z, mode);
  let n = 0;
  return {
    ...w,
    click: (x: number, y: number, z: number, face = UP) => { w.send({ t: 'placeBlock', seq: ++n, x, y, z, face, height: 0.5 } as never); },
    useAt: (x: number, y: number, z: number) => { const dx = x - w.p.x, dy = y - (w.p.y + 1.62), dz = z - w.p.z; w.send({ t: 'useItem', yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / Math.hypot(dx, dy, dz)) } as never); },
    count: (item: string) => w.p.inventory.slots.reduce((a, s) => a + (s?.item === `blockbound:${item}` ? s.count : 0), 0),
  };
}
const st = <K extends B.StKind>(r: Rig, kind: K, x: number, y: number, z: number): B.StOf<K> => { const s = B.stOf(r.get(x, y, z), kind); if (!s) throw new Error(`${r.name(x, y, z)}, not a ${kind}`); return s; };
const spike = (of: (typeof SPIKES)[number], way: 'up' | 'down', part: 'tip' | 'frustum' | 'middle' | 'base' = 'tip') => B.stBlock({ kind: 'spike', of, way, part, wet: false });
const always = (r: Rig, v: number) => { (r.server.sim as unknown as { rng: Random }).rng.next = () => v; (r.server.sim as unknown as { rng: Random }).rng.nextInt = (n: number) => Math.floor(v * n); };

describe('blocks of caves', () => {
  it('every one has its textures painted, a model that names real tiles, a name with states, and a place in the creative menu', () => {
    const tiles = paintTiles(), known = new Set<string>(TILE_NAMES), wrong: string[] = [];
    const first = id('sulfur');
    for (const b of B.BLOCKS) {
      if (b.id < first) continue;
      for (const t of Object.values(b.textures)) if (!known.has(t) || !tiles.has(t)) wrong.push(`${b.name}: ${t}`);
      for (const q of MODEL_QUADS[b.id] ?? []) if (!known.has(q.tile as never) || !tiles.has(q.tile as string)) wrong.push(`${b.name}: ${q.tile}`);
      const p = blockLook(b.id);
      if (blockWith(p.name, p.props) !== b.id) wrong.push(`${b.name}: ${p.name} ${JSON.stringify(p.props)}`);
    }
    expect(wrong).toEqual([]);
    for (const n of ['sulfur', 'potent_sulfur', 'sulfur_brick_stairs', 'chiseled_cinnabar', 'pointed_dripstone', 'icicle', 'ice_crystal', 'budding_amethyst', 'small_amethyst_bud', 'moss_block', 'moss_carpet', 'azalea', 'big_dripleaf', 'small_dripleaf', 'spore_blossom', 'glow_lichen', 'glow_berries', 'amethyst_shard', 'calibrated_sculk_sensor', 'tinted_glass', 'rooted_dirt', 'hanging_roots', 'snow_bricks', 'calcite_pillar', 'brittle_ice']) {
      expect(getItem(`blockbound:${n}`), n).toBeDefined();
      expect(creativeTabs(`blockbound:${n}`), n).not.toEqual([]);
    }
    expect(creativeItems().filter((i) => /(tip|middle|frustum|base|_wet)$|cave_vines_/.test(i.id) && i.block !== null && i.block >= first)).toEqual([]);
  });

  it('spikes go up or down by how one looks, grow thicker towards their root, and join where two tips meet', () => {
    const r = rig(), h = hands(r);
    r.set(8, 70, 8, 'stone');
    h.hold('pointed_dripstone', 10);
    h.p.pitch = -0.5;
    for (let y = 63; y < 67; y++) h.click(8, y, 8);
    expect([64, 65, 66, 67].map((y) => st(r, 'spike', 8, y, 8).part)).toEqual(['base', 'middle', 'frustum', 'tip']);
    h.p.pitch = 0.5; // (looking up)
    h.click(8, 70, 8, DOWN);
    expect(st(r, 'spike', 8, 69, 8)).toMatchObject({ way: 'down', part: 'tip' });
    h.click(8, 69, 8, DOWN);
    expect(st(r, 'spike', 8, 68, 8)).toMatchObject({ way: 'down', part: 'tip_merge' });
    expect(st(r, 'spike', 8, 67, 8).part).toBe('tip_merge');
    expect(h.count('pointed_dripstone')).toBe(4);
  });

  it('a hanging spike whose hold is broken comes down, hurts whoever is under it, and lies there to be picked up', () => {
    const r = rig(), h = hands(r, 'survival', 8.5, 64, 8.5);
    r.set(8, 74, 8, 'stone');
    placeSpike(r.world, (x, y, z, b) => r.world.setBlock(x, y, z, b), 8, 73, 8, 'pointed_dripstone', 'down', 3, false);
    const hp = h.p.stats.health;
    r.set(8, 74, 8, AIR);
    r.run(60);
    expect(r.get(8, 73, 8)).toBe(AIR);
    expect(h.p.stats.health).toBeLessThan(hp);
    const lying = [...r.server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:pointed_dripstone').reduce((a, e) => a + e.stack.count, 0);
    expect(lying + h.count('pointed_dripstone')).toBe(3);
  });

  it('falling on a standing spike hurts far more than the ground would', () => {
    const hurt = (tip: boolean) => {
      const r = rig();
      if (tip) r.set(8, 64, 8, spike('pointed_dripstone', 'up'));
      const m = r.server.mobs.spawnFinalized('pig', 8.5, 70, 8.5, 0, 'command');
      m.noAi = true;
      const hp = m.health;
      let low = hp;
      for (let i = 0; i < 60; i++) { r.run(1); low = Math.min(low, m.health); }
      return hp - low;
    };
    const plain = hurt(false), on = hurt(true);
    expect(plain).toBe(3);
    expect(on).toBeGreaterThanOrEqual(8);
  });

  it('dripstone under water grows, and water dripping through it fills a cauldron', () => {
    const r = rig();
    r.set(8, 74, 8, 'dripstone_block'); r.set(8, 75, 8, B.WATER);
    r.set(8, 73, 8, spike('pointed_dripstone', 'down'));
    always(r, 0);
    r.server.sim.caves.randomTick(8, 73, 8, r.get(8, 73, 8));
    expect(st(r, 'spike', 8, 72, 8).part).toBe('tip');
    expect(st(r, 'spike', 8, 73, 8).part).toBe('frustum');
    r.set(8, 66, 8, B.CAULDRONS[0]);
    for (let i = 0; i < 3; i++) r.server.sim.caves.randomTick(8, 73, 8, r.get(8, 73, 8));
    expect(B.CAULDRON_LEVEL[r.get(8, 66, 8)]).toBe(3);
  });

  it('mud over a block that a spike hangs from dries to clay', () => {
    const r = rig();
    r.set(8, 74, 8, 'dripstone_block'); r.set(8, 75, 8, 'mud');
    r.set(8, 73, 8, spike('pointed_dripstone', 'down'));
    always(r, 0);
    r.server.sim.caves.randomTick(8, 73, 8, r.get(8, 73, 8));
    expect(r.get(8, 75, 8)).toBe(B.CLAY);
    expect(st(r, 'spike', 8, 73, 8).part).toBe('tip');
  });

  it('budding amethyst grows buds in four steps up to a cluster, which gives shards', () => {
    const r = rig();
    r.set(8, 66, 8, 'budding_amethyst');
    always(r, 0);
    const kinds: string[] = [];
    for (let i = 0; i < 6; i++) { r.server.sim.caves.randomTick(8, 66, 8, B.BUDDING_AMETHYST); kinds.push(st(r, 'crystal', 9, 66, 8).of); }
    expect(kinds).toEqual(['small_amethyst_bud', 'medium_amethyst_bud', 'large_amethyst_bud', 'amethyst_cluster', 'amethyst_cluster', 'amethyst_cluster']);
    expect(st(r, 'crystal', 9, 66, 8).facing).toBe('east');
    const got = (n: string, tool: string | null, enchants?: Record<string, number>) => lootFor(id(n), tool ? ({ item: `blockbound:${tool}`, count: 1, ...(enchants ? { ench: enchants } : {}) } as never) : null, () => 0.99).map((s) => `${s.count} ${s.item.slice(11)}`).join();
    const cluster = B.BLOCKS[r.get(9, 66, 8)].name.slice(11);
    expect(got(cluster, 'iron_pickaxe')).toBe('4 amethyst_shard');
    expect(got(cluster, null)).toBe('2 amethyst_shard');
    expect(got(cluster, 'iron_pickaxe', { silk_touch: 1 })).toBe('1 amethyst_cluster');
    expect(got('budding_amethyst', 'iron_pickaxe', { silk_touch: 1 })).toBe('');
    r.set(8, 66, 8, AIR); r.run(3);
    expect(r.get(9, 66, 8)).toBe(AIR);
  });

  it('a big dripleaf gives way under whoever stands on it, and comes back up; a signal keeps it level', () => {
    const r = rig(), h = hands(r, 'survival', 8.5, 66.9375, 8.5);
    placeDripleaf(r.world, (x, y, z, b) => r.world.setBlock(x, y, z, b), 8, 64, 8, 3, 'north');
    expect(st(r, 'dripleaf', 8, 66, 8).tilt).toBe('none');
    h.p.onGround = true;
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) { h.p.onGround = i < 3; r.run(1); const t = st(r, 'dripleaf', 8, 66, 8).tilt; if (seen.at(-1) !== t) seen.push(t); }
    expect(seen).toEqual(['unstable', 'partial', 'full']);
    r.run(100);
    expect(st(r, 'dripleaf', 8, 66, 8).tilt).toBe('none');
    r.set(9, 66, 8, 'redstone_block');
    h.p.onGround = true; r.run(20);
    expect(st(r, 'dripleaf', 8, 66, 8).tilt).toBe('none');
    // Its foot gone, all of it goes.
    r.set(8, 64, 8, AIR); r.run(5);
    expect([65, 66].map((y) => r.get(8, y, 8))).toEqual([AIR, AIR]);
  });

  it('small dripleaves stand on clay, or on earth under water, and bone meal makes big ones of them', () => {
    const r = rig(), h = hands(r);
    h.hold('small_dripleaf', 5);
    r.set(8, 63, 8, 'stone');
    h.click(8, 63, 8);
    expect(r.get(8, 64, 8)).toBe(AIR);
    r.set(8, 63, 8, 'clay');
    h.click(8, 63, 8);
    expect(st(r, 'small_dripleaf', 8, 64, 8).upper).toBe(false);
    expect(st(r, 'small_dripleaf', 8, 65, 8).upper).toBe(true);
    h.hold('bone_meal', 1);
    h.click(8, 64, 8);
    let top = 64;
    while (B.stOf(r.get(8, top, 8), 'dripleaf_stem')) top++;
    expect(st(r, 'dripleaf', 8, top, 8).tilt).toBe('none');
    expect(top).toBeGreaterThanOrEqual(65);
    expect([...r.server.entities.items.values()]).toHaveLength(0);
  });

  it('cave vines hang, grow, are climbed, and give their berries by hand', () => {
    const r = rig(), h = hands(r);
    r.set(8, 68, 8, 'stone');
    h.hold('glow_berries', 2);
    h.click(8, 68, 8, DOWN);
    expect(st(r, 'cave_vines', 8, 67, 8)).toMatchObject({ part: 'tip', berries: false });
    expect(CLIMBABLE[r.get(8, 67, 8)]).toBe(1);
    always(r, 0);
    for (let y = 67; y > 65; y--) r.server.sim.caves.randomTick(8, y, 8, r.get(8, y, 8));
    expect([67, 66, 65].map((y) => st(r, 'cave_vines', 8, y, 8).part === 'plant')).toEqual([true, true, false]);
    r.world.setBlock(8, 65, 8, B.stBlock({ ...st(r, 'cave_vines', 8, 65, 8), berries: false }));
    h.hold('bone_meal', 1); h.click(8, 65, 8);
    expect(st(r, 'cave_vines', 8, 65, 8).berries).toBe(true);
    expect(B.BLOCKS[r.get(8, 65, 8)].lightEmission).toBe(14);
    h.hold('stick', 1); h.click(8, 65, 8);
    expect(st(r, 'cave_vines', 8, 65, 8).berries).toBe(false);
    r.run(40);
    expect(h.count('glow_berries') + [...r.server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:glow_berries').length).toBeGreaterThanOrEqual(1);
    r.set(8, 68, 8, AIR); r.run(6);
    expect([67, 66, 65].map((y) => r.get(8, y, 8))).toEqual([AIR, AIR, AIR]);
  });

  it('lichen takes more sides of one cell, spreads with bone meal, and only shears bring it home', () => {
    const r = rig(), h = hands(r);
    r.set(9, 64, 8, 'stone');
    h.hold('glow_lichen', 4);
    h.click(8, 63, 8);
    expect(st(r, 'growth', 8, 64, 8).faces).toBe(1 << DOWN);
    h.click(9, 64, 8, 1);
    expect(st(r, 'growth', 8, 64, 8).faces).toBe(1 << DOWN | 1 << EAST);
    expect(h.count('glow_lichen')).toBe(2);
    const lichen = r.get(8, 64, 8);
    expect(lootFor(lichen, null, () => 0)).toEqual([]);
    expect(lootFor(lichen, { item: 'blockbound:shears' }, () => 0)).toMatchObject([{ item: 'blockbound:glow_lichen', count: 2 }]);
    r.set(9, 64, 8, AIR); r.run(3);
    expect(st(r, 'growth', 8, 64, 8).faces).toBe(1 << DOWN);
    h.hold('bone_meal', 1); h.click(8, 64, 8);
    let n = 0;
    for (let x = 6; x < 11; x++) for (let z = 6; z < 11; z++) if (B.stOf(r.get(x, 64, z), 'growth')) n++;
    expect(n).toBe(2);
  });

  it('water goes into spikes, crystals and leaves and out again, and does not wash them away', () => {
    const r = rig(), h = hands(r);
    h.p.pitch = -0.5;
    h.hold('pointed_dripstone', 1); h.click(8, 63, 8);
    h.hold('water_bucket'); h.useAt(8.5, 64.3, 8.5);
    expect(st(r, 'spike', 8, 64, 8).wet).toBe(true);
    expect(h.p.inventory.slots[0]?.item).toBe('blockbound:bucket');
    r.run(10);
    expect(B.FLUID_KIND[r.get(9, 64, 8)]).toBe(B.FLUID_WATER);
    h.useAt(8.5, 64.3, 8.5);
    expect(st(r, 'spike', 8, 64, 8).wet).toBe(false);
    r.run(100);
    expect(st(r, 'spike', 8, 64, 8).wet).toBe(false);
    // One that stood in water leaves water behind.
    r.world.setBlock(8, 64, 8, B.WET_OF.get(r.get(8, 64, 8))!);
    r.set(8, 63, 8, AIR); r.run(2);
    expect(B.FLUID_KIND[r.get(8, 64, 8)]).toBe(B.FLUID_WATER);
  });

  it('moss spreads with bone meal, and an azalea grows to a tree with roots under it', () => {
    const r = rig(), h = hands(r);
    for (let x = 4; x < 13; x++) for (let z = 4; z < 13; z++) r.set(x, 63, z, 'stone');
    r.set(8, 63, 8, 'moss_block');
    h.hold('bone_meal', 1); h.click(8, 63, 8);
    let moss = 0;
    for (let x = 4; x < 13; x++) for (let z = 4; z < 13; z++) if (r.get(x, 63, z) === B.MOSS_BLOCK) moss++;
    expect(moss).toBeGreaterThan(8);
    const g = { get: (x: number, y: number, z: number) => r.get(x, y, z), set: (x: number, y: number, z: number, b: number) => r.world.setBlock(x, y, z, b) };
    r.set(8, 63, 8, 'grass_block'); r.set(8, 64, 8, AIR);
    expect(growAzalea(g, 8, 64, 8, new Random(5))).toBe(true);
    expect(r.name(8, 63, 8)).toMatch(/rooted_dirt$/);
    let logs = 0, leaves = 0, flowers = 0;
    for (let x = 0; x < 17; x++) for (let y = 64; y < 76; y++) for (let z = 0; z < 17; z++) { const b = r.get(x, y, z); if (b === B.OAK_LOG) logs++; if (b === B.AZALEA_LEAVES) leaves++; if (b === B.FLOWERING_AZALEA_LEAVES) flowers++; }
    expect(logs).toBeGreaterThanOrEqual(5);
    expect(leaves).toBeGreaterThan(flowers);
    expect(flowers).toBeGreaterThan(3);
  });

  it('brittle ice cracks under whoever stands on it and breaks; it holds one who walks on', () => {
    const r = rig(), h = hands(r, 'survival', 8.5, 65, 8.5);
    r.set(8, 64, 8, 'brittle_ice'); r.set(8, 63, 8, AIR);
    const stage = () => B.stOf(r.get(8, 64, 8), 'brittle')?.age ?? -1;
    for (let i = 0; i < 5; i++) { h.p.onGround = true; r.run(1); }
    h.p.onGround = false; r.run(30);
    const held = stage();
    expect(held).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 80 && stage() >= 0; i++) { h.p.onGround = true; r.run(1); }
    expect(r.get(8, 64, 8)).toBe(AIR);
  });

  it('potent sulfur: dry, wet under water, a spring over magma, blowing without end over lava, and its gas makes one sick', () => {
    const r = rig(), h = hands(r, 'survival', 9.5, 65, 8.5);
    const state = () => st(r, 'potent', 8, 64, 8).state;
    for (const [x, z] of [[7, 8], [9, 8], [8, 7], [8, 9]]) { r.set(x, 65, z, 'stone'); r.set(x, 64, z, 'stone'); }
    r.set(8, 64, 8, 'potent_sulfur'); r.run(2);
    expect(state()).toBe('dry');
    r.set(8, 65, 8, B.WATER); r.run(2);
    expect(state()).toBe('wet');
    r.run(25);
    expect(h.p.stats.effects.has('nausea')).toBe(true);
    r.set(8, 63, 8, 'magma_block'); r.run(2);
    expect(state()).toBe('dormant');
    h.p.x = 8.5; h.p.y = 65.8; h.p.z = 8.5;
    const before = h.got.length;
    r.run(905);
    expect(state()).toBe('erupting');
    r.run(20);
    expect(h.got.slice(before).some((m) => m.t === 'knockback' && m.vy > 0.8)).toBe(true);
    r.run(120);
    expect(state()).toBe('dormant');
    r.set(8, 63, 8, B.LAVA); r.run(2);
    expect(state()).toBe('continuous');
  });

  it('a calibrated sensor hears only the sound its signal asks for', () => {
    const heard = (signal: boolean, kind: string) => {
      const r = rig(), h = hands(r, 'creative', 7.5, 64, 10.5);
      h.p.yaw = 0;
      h.hold('calibrated_sculk_sensor', 1); h.click(8, 63, 8);
      const f = st(r, 'calibrated', 8, 64, 8).facing, [dx, dz] = B.FACING_STEP[f];
      if (signal) r.set(8 - dx, 64, 8 - dz, 'redstone_block');
      r.run(5);
      h.hold(kind, 1); h.click(10, 63, 12);
      let on = 0;
      for (let i = 0; i < 30; i++) { r.run(1); on = Math.max(on, B.stOf(r.get(8, 64, 8), 'calibrated')?.power ?? 0); }
      return on;
    };
    expect(heard(false, 'stone')).toBeGreaterThan(0);
    expect(heard(true, 'stone')).toBe(0); // (the signal is 15; a block put down is another)
  });

  it('recipes: sulfur, cinnabar, ice, snow and calcite in all their shapes, shards, moss and dripstone', () => {
    const c = (grid: (string | null)[], w = 2) => { const r = craftingResult(grid.map((g) => (g ? { item: `blockbound:${g}`, count: 1 } : null)), w); return r ? `${r.count} ${r.item.slice(11)}` : null; };
    const four = (s: string) => [s, s, s, s];
    expect(c(four('sulfur'))).toBe('4 polished_sulfur');
    expect(c(four('polished_sulfur'))).toBe('4 sulfur_bricks');
    expect(c(four('sulfur_spike'))).toBe('1 sulfur');
    expect(c(four('pointed_dripstone'))).toBe('1 dripstone_block');
    expect(c(four('amethyst_shard'))).toBe('1 amethyst_block');
    expect(c(four('packed_ice'))).toBe('4 packed_ice_bricks');
    expect(c(four('snow_block'))).toBe('4 snow_bricks');
    expect(c(Array(9).fill('sulfur'), 3)).toBe('1 potent_sulfur');
    expect(c(['calcite', null, 'calcite', null])).toBe('2 calcite_pillar');
    expect(c([null, 'amethyst_shard', null, 'amethyst_shard', 'sculk_sensor', 'amethyst_shard', null, null, null], 3)).toBe('1 calibrated_sculk_sensor');
    expect(c([null, 'amethyst_shard', null, 'amethyst_shard', 'glass', 'amethyst_shard', null, 'amethyst_shard', null], 3)).toBe('2 tinted_glass');
    expect(c(['moss_block', 'moss_block', null, null])).toBe('3 moss_carpet');
    expect(c(['cobblestone', 'moss_block', null, null])).toBe('1 mossy_cobblestone');
    expect(STONECUTTING['blockbound:cinnabar']).toContain('blockbound:chiseled_cinnabar');
  });
});
