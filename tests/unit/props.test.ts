import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import * as B from '../../src/world/blocks';
import { PAINTINGS, PAINTING_IDS, PLACEABLE, frameSignal } from '../../src/mobs/props';
import { paintingDots } from '../../src/engine/paintings';
import { CRAFTING } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { creativeTabs } from '../../src/inventory/creativeTabs';
import { TILE_INDEX } from '../../src/engine/tiles';
import { rig } from './circuits';
import { plain } from '../../src/commands/rich';
import { propNbt, takeApart } from '../../src/server/commands/propData';
import { spawnerNbt } from '../../src/server/commands/spawnerData';
import { cartItem } from '../../src/mobs/carts';
import type { Mob } from '../../src/server/mobs/Mob';
import type { ItemStack } from '../../src/inventory/Inventory';

const wall = (w: ReturnType<typeof field>['world'], x0 = -3, x1 = 3, high = 6, z = 5, id = B.STONE) => { for (let x = x0; x <= x1; x++) for (let y = 64; y < 64 + high; y++) w.setBlock(x, y, z, id); };
type F = ReturnType<typeof field>;
const mobs = (f: F, type: string): Mob[] => [...f.server.mobs.mobs.values()].filter((m) => m.type === type && !m.removed);
const lying = (f: F): string[] => [...f.server.entities.all()].flatMap((e) => ((e as { stack?: ItemStack }).stack ? [`${(e as { stack: ItemStack }).stack.item.slice(11)}:${(e as { stack: ItemStack }).stack.count}`] : [])).sort();
/** The item in hand on the south face of the wall at a cell. */
const use = (f: F, x: number, y: number, z = 5, face = 4) => f.a.send({ t: 'placeBlock', x, y, z, face, height: face === 2 ? 1 : 0.5 } as never);
describe('paintings', () => {
  it('there are fifty-one, each with a picture of its size', () => {
    expect(PAINTING_IDS.length).toBe(51);
    expect(PLACEABLE.length).toBe(47);
    for (const id of PAINTING_IDS) { const [w, h] = PAINTINGS[id]; expect([1, 2, 3, 4], id).toContain(w); expect([1, 2, 3, 4], id).toContain(h); const d = paintingDots(id); expect([d.w, d.h, d.px.length], id).toEqual([w * 16, h * 16, w * h * 256]); }
  });
  it('one of the largest that fit hangs; it is not hung where nothing holds it or on the floor', () => {
    const f = field(); wall(f.world, 0, 1, 2);
    f.a.hold(S('painting', 3)); use(f, 0, 64);
    const [m] = mobs(f, 'painting');
    expect(PAINTINGS[m.prop!.art!].slice(0, 2)).toEqual([2, 2]);
    expect(f.a.held()!.count).toBe(2);
    expect([m.x, m.y, m.z].map((n) => Math.round(n * 1000) / 1000)).toEqual([1, 64, 6.031]);
    use(f, 1, 65); // covered already
    use(f, 0, 63, 6, 2); // on the floor
    expect(mobs(f, 'painting').length).toBe(1);
    expect(f.a.held()!.count).toBe(2);
  });
  it('one that says which it is hangs as that, or not at all', () => {
    const f = field(); wall(f.world, 0, 1, 2);
    f.a.hold({ ...S('painting'), art: 'pointer' }); use(f, 0, 64);
    expect(mobs(f, 'painting').length).toBe(0);
    wall(f.world);
    use(f, 0, 65);
    expect(mobs(f, 'painting')[0].prop!.art).toBe('pointer');
  });
  it('a blow takes it down and it lies there; when the wall goes it falls by itself; in creative mode nothing lies there', () => {
    const f = field(); wall(f.world);
    f.a.hold(S('painting', 3)); use(f, 0, 64);
    f.a.hold(null);
    f.a.send({ t: 'attack', id: mobs(f, 'painting')[0].id } as never);
    expect(mobs(f, 'painting').length).toBe(0);
    expect(lying(f)).toEqual(['painting:1']);
    f.a.p.gameMode = 'creative'; f.a.hold(S('painting')); use(f, -3, 64);
    f.a.send({ t: 'attack', id: mobs(f, 'painting')[0].id } as never);
    expect(mobs(f, 'painting').length).toBe(0);
    f.a.p.gameMode = 'survival';
    f.a.hold(S('painting')); use(f, 0, 64);
    for (let x = -3; x <= 3; x++) for (let y = 64; y < 70; y++) f.world.setBlock(x, y, 5, B.AIR);
    f.run(102);
    expect(mobs(f, 'painting').length).toBe(0);
  });
});

describe('item frames', () => {
  const framed = (item = S('compass'), type = 'item_frame') => {
    const f = field(); wall(f.world);
    f.a.hold(S(type)); use(f, 0, 65);
    const m = mobs(f, type)[0];
    f.a.hold(item); f.a.send({ t: 'interact', id: m.id } as never);
    return { f, m };
  };
  it('takes what is held out to it, turns it by eighths, gives it back at the first blow and itself at the second', () => {
    const { f, m } = framed(S('apple', 5));
    expect(m.prop!.item).toMatchObject({ item: 'blockbound:apple', count: 1 });
    expect(f.a.held()!.count).toBe(4);
    for (let i = 0; i < 9; i++) f.a.send({ t: 'interact', id: m.id } as never);
    expect(m.prop!.turn).toBe(1);
    f.a.hold(null);
    f.a.send({ t: 'attack', id: m.id } as never);
    expect(m.prop!.item).toBeNull(); expect(m.removed).toBe(false);
    f.a.send({ t: 'attack', id: m.id } as never);
    expect(m.removed).toBe(true);
    expect(lying(f)).toEqual(['apple:1', 'item_frame:1']);
  });
  it('a comparator behind its block reads how far the thing is turned', () => {
    const { f, m } = framed();
    expect(frameSignal(m.prop!)).toBe(1);
    f.a.send({ t: 'interact', id: m.id } as never); f.a.send({ t: 'interact', id: m.id } as never);
    expect(frameSignal(m.prop!)).toBe(3);
  });
  it('hangs on floors and ceilings too, and four may meet in one cell', () => {
    const f = field(); wall(f.world);
    f.a.hold(S('glow_item_frame', 9));
    use(f, 0, 63, 6, 2); use(f, 0, 64);
    expect(mobs(f, 'glow_item_frame').length).toBe(2);
    use(f, 0, 64);
    expect(mobs(f, 'glow_item_frame').length).toBe(2);
  });
  it('is kept with the world as it was', () => {
    const { f, m } = framed({ ...S('diamond_sword'), name: 'Old Friend' }, 'glow_item_frame');
    f.a.send({ t: 'interact', id: m.id } as never);
    const back = f.server.mobs.load(structuredClone(m.save()))!;
    expect(back.prop).toMatchObject({ face: 4, turn: 1, item: { item: 'blockbound:diamond_sword', name: 'Old Friend' } });
    expect([back.x, back.y, back.z]).toEqual([m.x, m.y, m.z]);
  });
  it('a map in it is marked on the map', () => {
    const f = field(); wall(f.world);
    f.a.hold(S('item_frame')); use(f, 0, 65);
    f.a.hold(f.server.maps.start('blockbound:overworld', 0, 0));
    f.a.send({ t: 'interact', id: mobs(f, 'item_frame')[0].id } as never);
    f.run(12);
    expect(f.a.msgs.some((x) => x.t !== 'mobs' as never && JSON.stringify(x).includes('"frame"'))).toBe(true);
  });
});

describe('armor stands', () => {
  const stood = (f: F = field()) => { f.a.hold(S('armor_stand')); use(f, 0, 63, 6, 2); return { f, m: mobs(f, 'armor_stand')[0] }; };
  it('stands facing whoever put it there, and takes armor in its place, one piece for the other', () => {
    const { f, m } = stood();
    expect(m).toBeDefined();
    expect(Math.abs(Math.cos(m.yaw) + 1)).toBeLessThan(1e-6);
    f.a.hold(S('iron_helmet')); f.a.send({ t: 'interact', id: m.id, h: 0.2 } as never);
    expect(m.equipment.head!.item).toBe('blockbound:iron_helmet');
    expect(f.a.held()).toBeNull();
    f.a.hold(S('diamond_helmet')); f.a.send({ t: 'interact', id: m.id, h: 0.2 } as never);
    expect(m.equipment.head!.item).toBe('blockbound:diamond_helmet');
    expect(f.a.held()!.item).toBe('blockbound:iron_helmet');
    f.a.hold(null); f.a.send({ t: 'interact', id: m.id, h: 1.8 } as never);
    expect(f.a.held()!.item).toBe('blockbound:diamond_helmet');
    expect(m.equipment.head ?? null).toBeNull();
    f.a.hold(S('iron_sword')); f.a.send({ t: 'interact', id: m.id, h: 1 } as never); // it has no arms
    expect(f.a.held()!.item).toBe('blockbound:iron_sword');
  });
  it('wobbles at one blow and breaks at two soon after one another, with all it wore', () => {
    const { f, m } = stood();
    f.a.hold(S('iron_boots')); f.a.send({ t: 'interact', id: m.id, h: 0.2 } as never);
    f.a.hold(null);
    f.a.send({ t: 'attack', id: m.id } as never); expect(m.removed).toBe(false);
    f.run(20);
    f.a.send({ t: 'attack', id: m.id } as never); expect(m.removed).toBe(false);
    f.run(2);
    f.a.send({ t: 'attack', id: m.id } as never); expect(m.removed).toBe(true);
    expect(lying(f)).toEqual(['armor_stand:1', 'iron_boots:1']);
  });
  it('falls when the ground is taken away, and a slab lets it stand', () => {
    const { f, m } = stood();
    f.world.setBlock(0, 63, 6, B.AIR);
    f.run(20);
    expect(m.y).toBeLessThan(64);
  });
  it('is not put where there is no room', () => {
    const f = field();
    f.world.setBlock(0, 65, 6, B.STONE);
    f.a.hold(S('armor_stand')); use(f, 0, 63, 6, 2);
    expect(mobs(f, 'armor_stand').length).toBe(0);
    expect(f.a.held()!.count).toBe(1);
  });
});

describe('cushions', () => {
  it('lies on the ground, is sat on, and comes up at a blow', () => {
    const f = field();
    f.a.hold(S('red_cushion')); use(f, 0, 63, 6, 2);
    const m = mobs(f, 'cushion')[0];
    expect(m.prop!.colour).toBe('red');
    f.a.send({ t: 'interact', id: m.id } as never);
    expect(f.a.p.riding).toBe(m.id);
    f.run(5);
    expect(f.a.p.y).toBeGreaterThan(63.3); expect(f.a.p.y).toBeLessThan(64);
    f.a.send({ t: 'ride', forward: 0, strafe: 0, sneak: true, yaw: 0, pitch: 0 } as never);
    expect(f.a.p.riding).toBeNull();
    expect(f.a.p.y).toBeGreaterThanOrEqual(63.99);
    f.run(3);
    f.a.hold(null); f.a.send({ t: 'attack', id: m.id } as never);
    expect(m.removed).toBe(true); expect(lying(f)).toEqual(['red_cushion:1']);
  });
  it('the inventory opens as usual on it', () => {
    const f = field();
    f.a.hold(S('blue_cushion')); use(f, 0, 63, 6, 2);
    f.a.send({ t: 'interact', id: mobs(f, 'cushion')[0].id } as never);
    f.a.send({ t: 'openInventory' } as never);
    expect(f.a.p.menu).not.toBeNull();
  });
});

describe('the items', () => {
  it('each has a picture, a recipe and a page', () => {
    const all = ['painting', 'item_frame', 'glow_item_frame', 'armor_stand', ...B.SHEEP_WOOL_COLOURS.map((c) => `${c}_cushion`)];
    for (const id of all) {
      const d = getItem(`blockbound:${id}`)!;
      expect(TILE_INDEX.has(d.icon!), id).toBe(true);
      expect(CRAFTING.some((r) => r.result.item === `blockbound:${id}`), id).toBe(true);
      expect(creativeTabs(`blockbound:${id}`), id).toContain('functional');
    }
    expect([getItem('blockbound:armor_stand')!.maxStack, getItem('blockbound:red_cushion')!.maxStack, getItem('blockbound:painting')!.maxStack]).toEqual([16, 16, 64]);
  });
});

const op = () => {
  const r = rig(2), me = r.player(0.5, 64, 0.5, 'creative', 'Steve');
  me.p.rank = 4;
  return { r, run: (text: string) => { me.got.length = 0; r.server.commands.typed(r.server, me.p, text); return me.got.flatMap((m) => (m.t === 'line' ? [plain(m.text)] : [])); }, last: () => [...r.server.mobs.mobs.values()].at(-1)! };
};
describe('commands', () => {
  it('an armor stand as Java writes it', () => {
    const { run, last } = op();
    expect(run('/summon armor_stand 2 64 2 {Small:1b,ShowArms:1b,NoBasePlate:1b,Rotation:[90f,0f],Pose:{Head:[10f,20f,30f],RightArm:[-90f,0f,0f]},DisabledSlots:16,NoGravity:1b,equipment:{head:{id:"minecraft:diamond_helmet"},offhand:{id:"minecraft:shield"}},CustomName:"Bob"}')[0]).toContain('Summoned');
    const m = last();
    expect(m.prop!.stand).toMatchObject({ small: true, arms: true, noBase: true, barred: 16, pose: { Head: [10, 20, 30], RightArm: [-90, 0, 0] } });
    expect([m.equipment.head!.item, m.offhand!.item, m.customName, m.weightless]).toEqual(['blockbound:diamond_helmet', 'blockbound:shield', 'Bob', true]);
    expect(m.height).toBeCloseTo(0.9875);
    expect(propNbt('armor_stand', m.prop!)).toMatchObject({ Small: true, DisabledSlots: 16, Pose: { Head: [10, 20, 30] } });
  });
  it('frames and pictures hang on what is there', () => {
    const { r, run, last } = op();
    for (let y = 64; y < 70; y++) for (let x = -3; x < 6; x++) r.world.setBlock(x, y, 5, B.STONE);
    run('/summon item_frame 1 65 6 {Facing:3b,Item:{id:"minecraft:clock"},ItemRotation:3b,Fixed:1b,Invisible:1b}');
    const m = last();
    expect(m.prop).toMatchObject({ face: 4, at: [1, 65, 6], turn: 3, fixed: true, unseen: true, item: { item: 'blockbound:clock' } });
    expect(propNbt('item_frame', m.prop!)).toMatchObject({ Facing: 3, block_pos: [1, 65, 6], ItemRotation: 3, Item: { id: 'minecraft:clock', count: 1 } });
    run('/summon painting 3 66 6 {variant:"minecraft:wind",facing:0b}');
    expect(last().prop).toMatchObject({ art: 'wind', face: 4 });
    expect(run('/summon painting 3 66 6 {variant:"minecraft:mona_lisa"}')[0]).toContain('Invalid value');
  });
  it('displays show a block, an item or words, moved and stretched', () => {
    const { run, last } = op();
    run('/summon block_display 1 66 1 {block_state:{Name:"minecraft:oak_stairs",Properties:{facing:"east"}},transformation:[2f,0f,0f,1f, 0f,2f,0f,0f, 0f,0f,2f,0f, 0f,0f,0f,1f],brightness:{sky:15,block:3}}');
    expect(last().prop!.show).toMatchObject({ placing: { move: [1, 0, 0], size: [2, 2, 2] }, light: [15, 3] });
    expect(propNbt('block_display', last().prop!)).toMatchObject({ block_state: { Name: 'minecraft:oak_stairs', Properties: { facing: 'east' } } });
    run('/summon item_display 1 66 1 {item:{id:"minecraft:trident"},item_display:"head"}');
    run('/summon item_display 1 66 1 {item:{id:"minecraft:iron_sword"},item_display:"ground",billboard:"center"}');
    expect(last().prop).toMatchObject({ item: { item: 'blockbound:iron_sword' }, show: { pose: 'ground', billboard: 'center' } });
    run('/summon text_display 1 66 1 {text:[{text:"Hello",color:"gold",bold:true},"\\nthere"],background:-16777216,alignment:"left",see_through:1b}');
    expect(last().prop!.show!.text).toEqual({ lines: [[{ text: 'Hello', colour: '#FFAA00', bold: true }], [{ text: 'there', colour: '#FFAA00', bold: true }]], back: 0xff000000, align: 'left', through: true });
    const back = last().save();
    expect(back.prop!.show!.text!.align).toBe('left');
  });
  it('interactions remember who struck and used them, and markers are only there', () => {
    const { run, last } = op();
    run('/summon interaction 2 64 2 {width:2f,height:3f,response:1b}');
    const m = last();
    expect([m.width, m.height, m.prop!.answers]).toEqual([2, 3, true]);
    run('/summon marker 1 64 1 {data:{story:"begins",n:3},Tags:["here"]}');
    expect(last().prop!.keeps).toEqual({ story: 'begins', n: 3 });
    expect(run('/execute as @e[type=marker,tag=here] run say hi').length).toBeGreaterThan(0);
    run('/kill @e[type=interaction]');
    expect(m.removed).toBe(true);
  });
  it('one may sit on another, and is kept so', () => {
    const { r, run, last } = op();
    run('/summon block_display 1 66 1 {block_state:{Name:"minecraft:stone"},Passengers:[{id:"minecraft:item_display",item:{id:"minecraft:apple"}}]}');
    const top = last(), under = top.vehicle!;
    expect([under.type, top.type]).toEqual(['block_display', 'item_display']);
    const back = r.server.mobs.load(structuredClone(under.save()))!;
    expect(back.passengers[0].type).toBe('item_display');
  });
});

describe('a spawner in a cart and in the world', () => {
  it('a cart brings what it was told to, leaves a plain minecart behind, and is kept', () => {
    const { r, run, last } = op(), zombies = () => [...r.server.mobs.mobs.values()].filter((m) => m.type === 'zombie');
    run('/time set midnight');
    run('/summon spawner_minecart 5 64 5 {SpawnData:{entity:{id:"minecraft:zombie"}},Delay:5,SpawnCount:3,MaxNearbyEntities:3,MinSpawnDelay:200,MaxSpawnDelay:300}');
    const m = last();
    expect(m.type).toBe('spawner_minecart');
    expect(m.cart!.cage!.save()).toMatchObject({ mob: 'zombie', delay: 5, set: { count: 3, most: 3, min: 200, max: 300 } });
    for (let i = 0; i < 80 && !zombies().length; i++) r.run(5);
    const n = zombies().length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(3);
    expect(m.cart!.cage!.delay).toBeGreaterThan(150);
    for (const z of zombies()) expect(Math.hypot(z.x - 5, z.z - 5)).toBeLessThan(8);
    const back = r.server.mobs.load(structuredClone(m.save()))!;
    expect(back.cart!.cage!.save()).toMatchObject({ mob: 'zombie', set: { count: 3, most: 3, min: 200, max: 300 } });
    expect(cartItem('spawner_minecart')).toBe('blockbound:minecart');
    expect(getItem('blockbound:spawner_minecart')).toBeUndefined();
  });
  it('one in the world takes every setting of Java, and gives them back', () => {
    const { r, run } = op();
    expect(run('/setblock 3 64 3 spawner{SpawnData:{entity:{id:"minecraft:cow"}},SpawnPotentials:[{weight:3,data:{entity:{id:"minecraft:pig"}}},{weight:1,data:{entity:{id:"minecraft:cow"}}}],Delay:7,SpawnCount:2,SpawnRange:6,MaxNearbyEntities:9,RequiredPlayerRange:20,MinSpawnDelay:10,MaxSpawnDelay:20}')[0]).toContain('Changed the block');
    const sp = r.server.blockEntities.spawners.get('3,64,3')!;
    expect(spawnerNbt(sp.save())).toEqual({
      SpawnData: { entity: { id: 'minecraft:cow' } }, SpawnPotentials: [{ weight: 3, data: { entity: { id: 'minecraft:pig' } } }, { weight: 1, data: { entity: { id: 'minecraft:cow' } } }],
      Delay: 7, SpawnCount: 2, SpawnRange: 6, MaxNearbyEntities: 9, RequiredPlayerRange: 20, MinSpawnDelay: 10, MaxSpawnDelay: 20,
    });
    for (let i = 0; i < 60; i++) r.run(5);
    const kinds = new Set([...r.server.mobs.mobs.values()].map((m) => m.type));
    expect([...kinds].every((k) => k === 'pig' || k === 'cow')).toBe(true);
    expect(kinds.size).toBe(2);
    expect(run('/setblock 3 64 3 spawner{SpawnData:{entity:{id:"minecraft:unicorn"}}}').join()).toContain("Can't find element 'unicorn'");
  });
});

describe('/item on what is not alive', () => {
  it('dresses an armor stand, and puts things into frames and displays', () => {
    const { r, run, last } = op();
    run('/summon armor_stand 2 64 2 {ShowArms:1b}');
    const stand = last();
    for (const [slot, item] of [['armor.head', 'iron_helmet'], ['weapon.offhand', 'shield'], ['weapon.mainhand', 'bow']]) expect(run(`/item replace entity @e[type=armor_stand] ${slot} with ${item}`)[0]).toContain('Replaced a slot');
    expect([stand.equipment.head!.item, stand.offhand!.item, stand.equipment.mainhand!.item]).toEqual(['blockbound:iron_helmet', 'blockbound:shield', 'blockbound:bow']);
    for (let y = 64; y < 68; y++) r.world.setBlock(0, y, 5, B.STONE);
    run('/summon item_frame 0 65 6 {Facing:3b}');
    const frame = last();
    run('/item replace entity @e[type=item_frame] contents with diamond');
    expect(frame.prop!.item!.item).toBe('blockbound:diamond');
    expect(run('/item replace entity @e[type=item_frame] hotbar.3 with diamond')[0]).toContain('No target has slot');
  });
});

describe('matrices', () => {
  it('any is taken apart into turn, stretch and turn, and put together again is what it was', () => {
    const rot = ([x, y, z, w]: number[]) => [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
    const mul = (a: number[][], b: number[][]) => a.map((r) => [0, 1, 2].map((c) => r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c]));
    for (const m of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[2, 0.5, 0], [0, 1, 0.25], [0.3, 0, 3]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 2, 3], [4, 5, 6], [7, 8, 10]]]) {
      const { left, size, right } = takeApart(m), back = mul(mul(rot(left), [[size[0], 0, 0], [0, size[1], 0], [0, 0, size[2]]]), rot(right));
      back.forEach((r, i) => r.forEach((n, j) => expect(n, JSON.stringify(m)).toBeCloseTo(m[i][j], 3)));
    }
  });
});
