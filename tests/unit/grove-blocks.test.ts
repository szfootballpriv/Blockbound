import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { AIR, MODEL_QUADS } from '../../src/world/blocks';
import { ALL_WOODS } from '../../src/world/buildingBlocks';
import { CORALS } from '../../src/world/groveBlocks';
import { Random } from '../../src/world/gen/random';
import { craftingResult, SMELTING, STONECUTTING } from '../../src/inventory/recipes';
import { getItem, creativeItems, TAGS } from '../../src/inventory/items';
import { creativeTabs } from '../../src/inventory/creativeTabs';
import { TILE_NAMES } from '../../src/engine/tiles';
import { paintTiles } from '../../src/engine/TexturePainter';
import { lootFor } from '../../src/interaction/breaking';
import { blockLook, blockWith } from '../../src/world/props';
import { growSapling } from '../../src/server/plants';

const UP = 2, DOWN = 3;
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
const st = <K extends B.StKind>(r: Rig, kind: K, x: number, y: number, z: number): B.StOf<K> => { const s = B.stOf(r.get(x, y, z), kind); if (!s) throw new Error(`${r.name(x, y, z)} at ${x} ${y} ${z} is no ${kind}`); return s; };
const dice = (r: Rig): { next: () => number; nextInt: (n: number) => number } => (r.server.sim as unknown as { rng: Random }).rng;
const craft = (rows: string[], key: Record<string, string>) => {
  const g = Array.from({ length: 9 }, (_, i) => { const c = rows[Math.floor(i / 3)]?.[i % 3]; return c && c !== ' ' ? { item: `blockbound:${key[c]}`, count: 1 } : null; });
  const o = craftingResult(g, 3); return o ? `${o.count} ${o.item.replace('blockbound:', '')}` : null;
};
const drops = (block: number, tool: string | null, rnd: () => number = () => 0.99) => lootFor(block, tool ? { item: `blockbound:${tool}` } : null, rnd).map((s) => `${s.count} ${s.item.replace('blockbound:', '')}`);

describe('woods, plants and seas', () => {
  it('every block has painted textures, a model of real tiles, a name with states and a place in the creative menu', () => {
    const tiles = paintTiles(), known = new Set<string>(TILE_NAMES), wrong: string[] = [];
    const first = id('cherry_log');
    for (const b of B.BLOCKS) {
      if (b.id < first) continue;
      for (const t of Object.values(b.textures)) if (!known.has(t) || !tiles.has(t)) wrong.push(`${b.name}: ${t}`);
      for (const q of MODEL_QUADS[b.id] ?? []) if (!known.has(q.tile as never) || !tiles.has(q.tile as string)) wrong.push(`${b.name}: ${q.tile}`);
      const p = blockLook(b.id);
      if (blockWith(p.name, p.props) !== b.id) wrong.push(`${b.name}: ${p.name} ${JSON.stringify(p.props)}`);
    }
    expect(wrong.slice(0, 40)).toEqual([]);
    const listed = creativeItems().filter((i) => i.block !== null && i.block >= first);
    expect(listed.length).toBeGreaterThan(140);
    expect(listed.filter((i) => !creativeTabs(i.id).length).map((i) => i.id)).toEqual([]);
    expect(listed.filter((i) => i.icon && !known.has(i.icon)).map((i) => i.id)).toEqual([]);
    expect(listed.filter((i) => /_(wet|upper|still|tip|\d+)$/.test(i.id)).map((i) => i.id)).toEqual([]);
    for (const n of ['cherry_log', 'pale_oak_planks', 'mangrove_roots', 'red_poplar_leaves', 'poplar_sapling', 'bamboo_mosaic_stairs', 'cherry_hanging_sign', 'pale_oak_shelf', 'mangrove_trapdoor', 'resin_brick_wall', 'creaking_heart', 'sea_pickle', 'horn_coral_fan', 'dead_tube_coral_block', 'powder_snow_bucket', 'dried_kelp', 'resin_brick', 'shelf_mushroom', 'sunflower', 'bamboo_door'])
      expect(getItem(`blockbound:${n}`), n).toBeDefined();
  });

  it('every wood makes planks, sticks, and all that is made of planks', () => {
    for (const w of ['cherry', 'pale_oak', 'mangrove', 'poplar', 'bamboo']) {
      const k = { '#': `${w}_planks`, L: w === 'bamboo' ? 'bamboo_block' : `${w}_log`, S: 'stick', D: w === 'bamboo' ? 'stripped_bamboo_block' : `stripped_${w}_log`, C: 'iron_chain' };
      expect(craft(['L'], k), w).toBe(`${w === 'bamboo' ? 2 : 4} ${w}_planks`);
      expect(craft(['##', '##', '##'], k)).toBe(`3 ${w}_door`);
      expect(craft(['#S#', '#S#'], k)).toBe(`3 ${w}_fence`);
      expect(craft(['S#S', 'S#S'], k)).toBe(`1 ${w}_fence_gate`);
      expect(craft(['###', '###'], k)).toBe(`2 ${w}_trapdoor`);
      expect(craft(['###'], k)).toBe(`6 ${w}_slab`);
      expect(craft(['#  ', '## ', '###'], k)).toBe(`4 ${w}_stairs`);
      expect(craft(['#'], k)).toBe(`1 ${w}_button`);
      expect(craft(['##'], k)).toBe(`1 ${w}_pressure_plate`);
      expect(craft(['###', '###', ' S '], k)).toBe(`3 ${w}_sign`);
      expect(craft(['C C', 'DDD', 'DDD'], k)).toBe(`6 ${w}_hanging_sign`);
      expect(craft(['##', '##'], k)).toBe('1 crafting_table');
      expect(craft(['# #', '###'], k) ?? 'nothing').not.toContain('bed');
      expect(ALL_WOODS).toContain(w);
    }
    for (const w of ['cherry', 'pale_oak', 'mangrove', 'poplar']) expect(craft(['##', '##'], { '#': `${w}_log` })).toBe(`3 ${w}_wood`);
    expect(craft(['###', '###', '###'], { '#': 'bamboo' })).toBe('1 bamboo_block');
    expect(craft(['#', '#'], { '#': 'bamboo_slab' })).toBe('1 bamboo_mosaic');
    expect(craft(['###'], { '#': 'bamboo_mosaic' })).toBe('6 bamboo_mosaic_slab');
    expect(craft(['#', '#'], { '#': 'bamboo' })).toBe('1 stick');
    expect(craft(['MR'], { M: 'mud', R: 'mangrove_roots' })).toBe('1 muddy_mangrove_roots');
    expect(craft(['L', 'R', 'L'], { L: 'pale_oak_log', R: 'resin_block' })).toBe('1 creaking_heart');
    expect(craft(['###', '###', '###'], { '#': 'resin_clump' })).toBe('1 resin_block');
    expect(craft(['##', '##'], { '#': 'resin_brick' })).toBe('1 resin_bricks');
    expect(craft(['###', '#X#', '###'], { '#': 'gold_nugget', X: 'dandelion' })).toBe('1 golden_dandelion');
    expect(craft(['#'], { '#': 'dried_kelp_block' })).toBe('9 dried_kelp');
    for (const [from, to] of [['pink_petals', '1 pink_dye'], ['wildflowers', '1 yellow_dye'], ['sunflower', '2 yellow_dye'], ['closed_eyeblossom', '1 gray_dye'], ['open_eyeblossom', '1 orange_dye'], ['torchflower', '1 orange_dye'], ['wither_rose', '1 black_dye'], ['cactus_flower', '1 pink_dye']]) expect(craft(['#'], { '#': from }), from).toBe(to);
    const melts = (n: string) => SMELTING.find((s) => s.input === `blockbound:${n}` || (s.input.startsWith('#') && TAGS[s.input.slice(1).replace('blockbound:', '')]?.includes(`blockbound:${n}`)))?.result;
    expect(['kelp', 'resin_clump', 'sea_pickle', 'cherry_leaves', 'poplar_log'].map(melts)).toEqual(['dried_kelp', 'resin_brick', 'lime_dye', 'leaf_litter', 'charcoal'].map((n) => `blockbound:${n}`));
    expect(JSON.stringify(STONECUTTING)).toContain('resin_brick_wall');
  });

  it('drops what Java drops', () => {
    expect(drops(B.stBlock({ kind: 'petals', of: 'pink_petals', facing: 'north', amount: 3 }), null)).toEqual(['3 pink_petals']);
    expect(drops(B.stBlock({ kind: 'pickle', count: 4, wet: true }), null)).toEqual(['4 sea_pickle']);
    expect(drops(id('red_poplar_leaves'), null, () => 0)).toContain('1 poplar_sapling');
    expect(drops(id('mangrove_leaves'), null, () => 0).join()).not.toContain('sapling');
    expect(drops(id('mangrove_leaves'), 'shears')).toEqual(['1 mangrove_leaves']);
    expect(drops(id('tube_coral'), null)).toEqual([]);
    expect(drops(id('tube_coral_block'), 'iron_pickaxe')).toEqual(['1 dead_tube_coral_block']);
    expect(drops(id('mycelium'), 'iron_shovel')).toEqual(['1 dirt']);
    expect(drops(id('bush'), null)).toEqual([]);
    expect(drops(id('bush'), 'shears')).toEqual(['1 bush']);
    const heart = B.BLOCKS.find((b) => B.ST_STATE[b.id]?.kind === 'heart')!.id;
    expect(drops(heart, 'iron_axe', () => 0)[0]).toMatch(/resin_clump$/);
  });

  it('petals and pickles gather in one place, four at most', () => {
    const r = rig(), h = hands(r);
    r.set(8, 63, 8, 'grass_block');
    h.hold('pink_petals', 10);
    for (let i = 0; i < 6; i++) h.click(8, i ? 64 : 63, 8);
    expect(st(r, 'petals', 8, 64, 8).amount).toBe(4);
    expect(h.count('pink_petals')).toBe(6);
  });

  it('kelp grows through water up to the top, and stands on what is below it', () => {
    const r = rig(), h = hands(r);
    r.set(8, 63, 8, 'sand');
    for (let y = 64; y < 68; y++) r.set(8, y, 8, 'water');
    h.hold('bone_meal', 10);
    r.set(8, 64, 8, B.stBlock({ kind: 'kelp', part: 'tip' }) as never);
    dice(r).nextInt = (n) => Math.min(1, n - 1);
    h.click(8, 64, 8);
    h.click(8, 64, 8);
    expect([64, 65, 66].map((y) => st(r, 'kelp', 8, y, 8).part)).toEqual(['plant', 'plant', 'tip']);
    r.set(8, 64, 8, 'water');
    r.run(4);
    expect(B.stOf(r.get(8, 65, 8), 'kelp')).toBeUndefined();
    expect(B.FLUID_KIND[r.get(8, 65, 8)], r.name(8, 65, 8)).toBe(B.FLUID_WATER);
  });

  it('coral dies when no water touches it, all kinds of it', () => {
    const r = rig();
    const at = (i: number) => (i ? 4 + i * 2 : 2);
    CORALS.forEach((c, i) => r.set(at(i), 64, 8, `${c}_coral_block`));
    for (const [x, z] of [[3, 7], [3, 9], [4, 8]]) r.set(x, 64, z, x === 4 ? 'glass' : 'stone');
    r.set(3, 64, 8, 'water');
    r.run(120);
    expect(CORALS.map((_, i) => st(r, 'coral_block', at(i), 64, 8).dead).slice(1)).toEqual([true, true, true, true]);
    expect(st(r, 'coral_block', 2, 64, 8).dead).toBe(false);
  });

  it('eyeblossoms open at night and close by day, those beside them after them', () => {
    const r = rig();
    r.set(8, 63, 8, 'grass_block'); r.set(10, 63, 8, 'grass_block');
    r.set(8, 64, 8, 'closed_eyeblossom'); r.set(10, 64, 8, 'closed_eyeblossom');
    r.server.sim.time.day = 18000;
    r.server.sim.groves.randomTick(8, 64, 8, r.get(8, 64, 8), 0);
    expect(r.name(8, 64, 8)).toBe('open_eyeblossom');
    r.run(40);
    expect(r.name(10, 64, 8)).toBe('open_eyeblossom');
    r.server.sim.time.day = 1000;
    r.server.sim.groves.randomTick(10, 64, 8, r.get(10, 64, 8), 0);
    r.run(40);
    expect([r.name(8, 64, 8), r.name(10, 64, 8)]).toEqual(['closed_eyeblossom', 'closed_eyeblossom']);
  });

  it('a creaking heart between two pale oak logs sleeps by day and wakes at night', () => {
    const r = rig();
    const heart = B.BLOCKS.find((b) => { const s = B.ST_STATE[b.id]; return s?.kind === 'heart' && s.axis === 'y' && s.state === 'uprooted' && !s.grown; })!.id;
    r.server.sim.time.day = 1000;
    r.set(8, 64, 8, 'pale_oak_log'); r.set(8, 66, 8, 'pale_oak_log'); r.set(8, 65, 8, heart as never);
    r.run(3);
    expect(st(r, 'heart', 8, 65, 8).state).toBe('dormant');
    r.server.sim.time.day = 18000;
    r.run(25);
    expect(st(r, 'heart', 8, 65, 8).state).toBe('awake');
    r.set(8, 66, 8, 'air');
    r.run(3);
    expect(st(r, 'heart', 8, 65, 8).state).toBe('uprooted');
  });

  it('bone meal: petals thicken, propagules ripen, mangrove leaves bear, bushes spread, dry grass shoots up, pale moss spreads', () => {
    const r = rig(), h = hands(r);
    h.hold('bone_meal', 64);
    r.set(8, 63, 8, 'grass_block');
    r.set(8, 64, 8, B.stBlock({ kind: 'petals', of: 'wildflowers', facing: 'east', amount: 1 }) as never);
    h.click(8, 64, 8);
    expect(st(r, 'petals', 8, 64, 8).amount).toBe(2);
    r.set(8, 64, 8, 'air');
    r.set(8, 67, 8, B.PERSISTENT_LEAVES.mangrove as never);
    h.click(8, 67, 8, DOWN);
    expect(st(r, 'propagule', 8, 66, 8)).toMatchObject({ hanging: true, age: 0 });
    for (let i = 0; i < 6; i++) h.click(8, 66, 8);
    expect(st(r, 'propagule', 8, 66, 8).age).toBe(4);
    r.set(9, 63, 8, 'sand'); r.set(9, 64, 8, 'short_dry_grass');
    h.click(9, 64, 8);
    expect(r.name(9, 64, 8)).toBe('tall_dry_grass');
    for (let x = 5; x < 12; x++) for (let z = 6; z < 12; z++) { r.set(x, 64, z, 'air'); r.set(x, 63, z, 'stone'); }
    r.set(8, 63, 8, 'pale_moss_block');
    h.click(8, 63, 8);
    let moss = 0;
    for (let x = 5; x < 12; x++) for (let z = 6; z < 12; z++) if (r.name(x, 63, z) === 'pale_moss_block') moss++;
    expect(moss).toBeGreaterThan(8);
  });

  it('trees grow from every new sapling', () => {
    const r = rig();
    const grown = (kind: 'cherry' | 'poplar' | 'mangrove' | 'pale_oak') => {
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 64; y < 90; y++) if (r.get(x, y, z) !== AIR) r.set(x, y, z, 'air');
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) r.set(x, 63, z, 'grass_block');
      const s = B.SAPLINGS[kind][1];
      const at = kind === 'pale_oak' ? [[8, 8], [9, 8], [8, 9], [9, 9]] : [[8, 8]];
      for (const [x, z] of at) r.set(x, 64, z, s as never);
      for (let i = 0; i < 40; i++) if (growSapling(r.server.world, 8, 64, 8, new Random(i + 1))) break;
      let logs = 0, leaves = 0;
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 64; y < 92; y++) { const n = r.name(x, y, z); if (n.includes('_log') || n.includes('_wood')) logs++; if (n.endsWith('_leaves')) leaves++; }
      return { logs, leaves };
    };
    for (const k of ['cherry', 'poplar', 'mangrove', 'pale_oak'] as const) { const g = grown(k); expect(g.logs, `${k} logs`).toBeGreaterThan(4); expect(g.leaves, `${k} leaves`).toBeGreaterThan(20); }
  });

  it('water poured from a bottle on earth makes mud', () => {
    const r = rig(), h = hands(r);
    r.set(8, 63, 8, 'dirt');
    h.hold('water_potion', 1);
    h.click(8, 63, 8);
    expect(r.name(8, 63, 8)).toBe('mud');
    expect(h.count('glass_bottle')).toBe(1);
  });

  it('powder snow: a bucket lifts it and puts it back, it freezes whoever stands in it, and leather keeps the cold off', () => {
    const r = rig(), h = hands(r);
    r.set(8, 64, 7, 'powder_snow');
    h.hold('bucket', 1);
    h.useAt(8.5, 64.5, 7.5);
    expect(r.name(8, 64, 7)).toBe('air');
    expect(h.count('powder_snow_bucket')).toBe(1);
    h.click(8, 63, 7);
    expect(r.name(8, 64, 7)).toBe('powder_snow');
    expect(h.count('bucket')).toBe(1);
    h.p.stats.food = 10;
    r.set(8, 64, 5, 'powder_snow'); r.set(8, 65, 5, 'powder_snow');
    r.run(139);
    expect(h.p.stats.health).toBe(20);
    expect(h.p.stats.speedFactor()).toBeLessThan(0.6);
    r.run(85);
    expect(h.p.stats.health).toBe(18);
    h.p.inventory.armor[3] = { item: 'blockbound:leather_boots', count: 1 };
    r.run(100);
    expect(h.p.stats.cold).toBe(0);
  });

  it('a skeleton left in powder snow becomes a stray', () => {
    const r = rig();
    r.player(2.5, 64, 2.5, 'creative');
    r.set(8, 64, 8, 'powder_snow'); r.set(8, 65, 8, 'powder_snow');
    const m = r.server.mobs.spawn('skeleton', 8.5, 64, 8.5, 0);
    m.noAi = true; m.persistent = true;
    r.run(450);
    const now = [...r.server.mobs.mobs.values()].filter((x) => Math.hypot(x.x - 8.5, x.z - 8.5) < 2).map((x) => x.type);
    expect(now).toContain('stray');
  });
});
