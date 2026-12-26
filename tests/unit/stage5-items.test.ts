import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP, TILE_NAMES } from '../../src/engine/tiles';
import { lootFor } from '../../src/interaction/breaking';
import { findCraftingRecipe, findSmeltingRecipe, fuelTicks } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { EGG_TYPES, MOB_TYPES } from '../../src/mobs/defs';
import { findPath } from '../../src/server/mobs/pathfinding';
import { Random } from '../../src/world/gen/random';
import type { ClientMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(gameMode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } });
  server.mobs.spawning = false;
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 4.5, gameMode, send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const hold = (item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.select(0); };
  const sim = server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void };
  const randomTicks = (x: number, y: number, z: number, n: number) => { for (let i = 0; i < n; i++) sim.randomTick(x, y, z, world.getBlock(x, y, z)); };
  return { world, server, p, send, hold, randomTicks };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const items = (s: GameServer, item: string) => [...s.entities.items.values()].filter((e) => e.stack.item === `blockbound:${item}`).reduce((n, e) => n + e.stack.count, 0);
const grid3 = (cells: (string | null)[]) => cells.map((c) => (c ? { item: `blockbound:${c}`, count: 1 } : null));
const door = (id: number) => B.DOOR_STATE[id];

describe('wooden doors', () => {
  it('are crafted three at a time from six planks of one wood, and burn as fuel', () => {
    for (const k of B.WOOD_KINDS) {
      const r = findCraftingRecipe(grid3([`${k}_planks`, `${k}_planks`, null, `${k}_planks`, `${k}_planks`, null, `${k}_planks`, `${k}_planks`, null]), 3);
      expect(r?.result).toEqual({ item: `blockbound:${k}_door`, count: 3 });
      expect(fuelTicks(`blockbound:${k}_door`)).toBe(200);
    }
    expect(findCraftingRecipe(grid3(['oak_planks', 'birch_planks', null, 'oak_planks', 'oak_planks', null, 'oak_planks', 'oak_planks', null]), 3)).toBeNull();
  });

  it('register every state: 2 halves x 4 facings x 2 hinges x open/closed per wood, all with textures', () => {
    for (const k of B.WOOD_KINDS) {
      const ids = B.DOOR_STATE.map((s, id) => (s?.kind === k ? id : -1)).filter((id) => id >= 0);
      // (Each of the 32 once more for when a signal holds it.)
      expect(ids.filter((id) => !door(id)!.powered).length).toBe(32);
      expect(ids.length).toBe(64);
      for (const id of ids) expect(B.doorBlock(door(id)!)).toBe(id);
      expect(TILE_NAMES).toContain(`${k}_door_bottom`);
      expect(TILE_NAMES).toContain(`${k}_door_top`);
      expect(getItem(`blockbound:${k}_door`)?.block).toBe(B.doorBlock({ kind: k, half: 'lower', facing: 'north', hinge: 'left', open: false }));
    }
  });

  it('have vanilla shapes: a 3-pixel panel on the facing side, swung against the hinge when open', () => {
    // Closed facing north: the panel lies along the south side (vanilla SOUTH_AABB for a door facing north).
    expect(B.doorBox('north', 'left', false)).toEqual([0, 0, 13 / 16, 1, 1, 1]);
    expect(B.doorBox('east', 'left', false)).toEqual([0, 0, 0, 3 / 16, 1, 1]);
    // Open: rotated a quarter turn, the way the hinge says.
    expect(B.doorBox('north', 'left', true)).toEqual(B.doorBox('east', 'left', false));
    expect(B.doorBox('north', 'right', true)).toEqual(B.doorBox('west', 'left', false));
  });

  it('place both halves facing the look direction, use up one door, and refuse without room or support', () => {
    const { world, p, send, hold } = setup();
    hold('oak_door', 3);
    p.yaw = 0; // looking north
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: FACE_UP });
    const lo = door(world.getBlock(0, 64, 0)), hi = door(world.getBlock(0, 65, 0));
    expect(lo).toMatchObject({ kind: 'oak', half: 'lower', facing: 'north', hinge: 'left', open: false });
    expect(hi).toMatchObject({ kind: 'oak', half: 'upper', facing: 'north', hinge: 'left', open: false });
    expect(p.inventory.slots[0]?.count).toBe(2);
    // No head room.
    world.setBlock(3, 65, 0, B.STONE);
    send({ t: 'placeBlock', x: 3, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(3, 64, 0)).toBe(B.AIR);
    // Looking east faces east.
    p.yaw = -Math.PI / 2;
    send({ t: 'placeBlock', x: -3, y: 63, z: 0, face: FACE_UP });
    expect(door(world.getBlock(-3, 64, 0))?.facing).toBe('east');
    expect(p.inventory.slots[0]?.count).toBe(1);
  });

  it('pick the hinge by vanilla rules: against a wall, and mirrored beside another door to make a double door', () => {
    const { world, p, send, hold } = setup('creative');
    hold('oak_door', 1);
    p.yaw = 0; // north: left is west, right is east
    // A full block to the right (east) puts the hinge on the right.
    world.setBlock(1, 64, 0, B.STONE); world.setBlock(1, 65, 0, B.STONE);
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: FACE_UP });
    expect(door(world.getBlock(0, 64, 0))?.hinge).toBe('right');
    // A door placed to the west of a left-hinged door gets... the existing door is on its right, so it stays left-hinged;
    // a door placed east of a left-hinged one sees it on its left and takes the right hinge (a double door).
    send({ t: 'placeBlock', x: -3, y: 63, z: 0, face: FACE_UP });
    expect(door(world.getBlock(-3, 64, 0))?.hinge).toBe('left');
    send({ t: 'placeBlock', x: -2, y: 63, z: 0, face: FACE_UP });
    expect(door(world.getBlock(-2, 64, 0))?.hinge).toBe('right');
  });

  it('open and close from either half, keeping both halves in step, with a sound', () => {
    const { world, server, p, send, hold } = setup();
    const fx: string[] = [];
    p.send = (m) => { if (m.t === 'fx') fx.push(m.kind); };
    hold('spruce_door', 1);
    p.yaw = 0;
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: FACE_UP });
    p.inventory.setSlot(0, null);
    send({ t: 'placeBlock', x: 0, y: 65, z: 0, face: 4 }); // the upper half
    ticks(server, 1);
    expect(door(world.getBlock(0, 64, 0))?.open).toBe(true);
    expect(door(world.getBlock(0, 65, 0))?.open).toBe(true);
    send({ t: 'placeBlock', x: 0, y: 64, z: 0, face: 4 });
    ticks(server, 1);
    expect(door(world.getBlock(0, 64, 0))?.open).toBe(false);
    expect(door(world.getBlock(0, 65, 0))?.open).toBe(false);
    expect(fx).toContain('doorOpen');
    expect(fx).toContain('doorClose');
    // Sneaking with a block in hand places against the door instead of using it.
    hold('dirt', 1);
    p.sneaking = true;
    send({ t: 'placeBlock', x: 0, y: 64, z: 0, face: 4 });
    expect(door(world.getBlock(0, 64, 0))?.open).toBe(false);
  });

  it('drop one door whichever half is broken, and pop off when the block below goes', () => {
    const { world, server, send, hold, p } = setup();
    hold('birch_door', 2);
    p.yaw = 0;
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: FACE_UP });
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    p.inventory.setSlot(0, { item: 'blockbound:iron_axe', count: 1 });
    // Break the upper half.
    send({ t: 'startBreak', x: 0, y: 65, z: 0 });
    ticks(server, 40);
    send({ t: 'breakBlock', x: 0, y: 65, z: 0 });
    ticks(server, 2);
    expect(world.getBlock(0, 64, 0)).toBe(B.AIR);
    expect(world.getBlock(0, 65, 0)).toBe(B.AIR);
    expect(items(server, 'birch_door')).toBe(1);
    // Take the ground away from the second door.
    world.setBlock(2, 63, 0, B.AIR);
    ticks(server, 2);
    expect(world.getBlock(2, 64, 0)).toBe(B.AIR);
    expect(world.getBlock(2, 65, 0)).toBe(B.AIR);
    expect(items(server, 'birch_door')).toBe(2);
    expect(lootFor(B.doorBlock({ kind: 'oak', half: 'upper', facing: 'north', hinge: 'left', open: false }), null, (() => { const q = new Random(1); return () => q.next(); })())).toEqual([]);
  });

  it('block mobs while closed, let them path through when open, or when they can open doors', () => {
    const world = flatWorld(1, 64);
    // A wall along z = 0 with a door in it at x = 0.
    for (let x = -16; x <= 31; x++) for (let y = 64; y <= 68; y++) world.setBlock(x, y, 0, B.STONE);
    const closed = { kind: 'oak' as const, facing: 'north' as const, hinge: 'left' as const, open: false };
    const put = (open: boolean) => {
      world.setBlock(0, 65, 0, B.doorBlock({ ...closed, open, half: 'upper' }));
      world.setBlock(0, 64, 0, B.doorBlock({ ...closed, open, half: 'lower' }));
    };
    put(false);
    const mob = { x: 0.5, y: 64, z: 3.5, width: 0.6, height: 1.95 };
    const through = (m: typeof mob & { canOpenDoors?: boolean }) => findPath(world, m, 0, 64, -3, 400)?.reached ?? false;
    expect(through(mob)).toBe(false);
    expect(through({ ...mob, canOpenDoors: true })).toBe(true);
    put(true);
    expect(through(mob)).toBe(true);
  });

  it('collide as a thin panel (closed) and swing out of the doorway (open), letting light through', () => {
    const lo = B.doorBlock({ kind: 'oak', half: 'lower', facing: 'north', hinge: 'left', open: false });
    expect(B.BLOCKS[lo].collisionBox).toEqual([0, 0, 13 / 16, 1, 1, 1]);
    expect(B.BLOCKS[lo].opaque).toBe(false); // no suffocation, light passes
    const open = B.doorBlock({ kind: 'oak', half: 'lower', facing: 'north', hinge: 'left', open: true });
    expect(B.BLOCKS[open].collisionBox).toEqual([0, 0, 0, 3 / 16, 1, 1]);
  });
});

describe('carrots and potatoes', () => {
  it('are food with vanilla nutrition; potatoes bake; poisonous potatoes sometimes poison', () => {
    expect(getItem('blockbound:carrot')?.food).toMatchObject({ nutrition: 3, saturationModifier: 0.6 });
    expect(getItem('blockbound:potato')?.food).toMatchObject({ nutrition: 1, saturationModifier: 0.3 });
    expect(getItem('blockbound:baked_potato')?.food).toMatchObject({ nutrition: 5, saturationModifier: 0.6 });
    expect(getItem('blockbound:poisonous_potato')?.food).toMatchObject({ nutrition: 2, saturationModifier: 0.3 });
    expect(findSmeltingRecipe('blockbound:potato')?.result).toBe('blockbound:baked_potato');
  });

  it('plant on farmland only, grow through 8 ages (4 visible stages) and drop by vanilla loot when ripe', () => {
    const { world, send, hold, randomTicks } = setup();
    world.setBlock(2, 63, 0, B.FARMLAND[7]);
    world.setBlock(3, 63, 0, B.FARMLAND[7]);
    hold('carrot', 3);
    send({ t: 'placeBlock', x: 1, y: 63, z: 1, face: FACE_UP }); // grass: no
    expect(world.getBlock(1, 64, 1)).toBe(B.AIR);
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.CARROTS[0]);
    hold('potato', 1);
    send({ t: 'placeBlock', x: 3, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(3, 64, 0)).toBe(B.POTATOES[0]);
    for (const [x, ages] of [[2, B.CARROTS], [3, B.POTATOES]] as const) {
      const seen = new Set<number>([ages[0]]);
      for (let i = 0; i < 3000 && world.getBlock(x, 64, 0) !== ages[7]; i++) { randomTicks(x, 64, 0, 1); seen.add(world.getBlock(x, 64, 0)); }
      expect(world.getBlock(x, 64, 0)).toBe(ages[7]);
      expect([...seen].sort((a, b) => a - b)).toEqual([...ages]);
    }
    // Loot: unripe gives one; ripe gives 1 + binomial(3, 4/7) (vanilla 2..5 with fortune 0: 1..4).
    expect(lootFor(B.CARROTS[3], null, (() => { const q = new Random(1); return () => q.next(); })())).toEqual([{ item: 'blockbound:carrot', count: 1 }]);
    const rr = new Random(7), r = () => rr.next();
    let total = 0, poison = 0;
    for (let i = 0; i < 4000; i++) {
      const c = lootFor(B.CARROTS[7], null, r).reduce((n, s) => n + s.count, 0);
      expect(c).toBeGreaterThanOrEqual(1);
      expect(c).toBeLessThanOrEqual(4);
      total += c;
      for (const s of lootFor(B.POTATOES[7], null, r)) if (s.item === 'blockbound:poisonous_potato') poison++;
    }
    expect(total / 4000).toBeCloseTo(1 + 3 * 4 / 7, 1);
    expect(poison / 4000).toBeGreaterThan(0.01);
    expect(poison / 4000).toBeLessThan(0.03);
  });

  it('grow with bone meal and pop off when their farmland is trampled into dirt', () => {
    const { world, send, hold } = setup();
    world.setBlock(2, 63, 0, B.FARMLAND[7]);
    world.setBlock(2, 64, 0, B.POTATOES[0]);
    hold('bone_meal', 20);
    for (let i = 0; i < 20 && world.getBlock(2, 64, 0) !== B.POTATOES[7]; i++) send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.POTATOES[7]);
    world.setBlock(2, 63, 0, B.DIRT);
    expect(world.getBlock(2, 64, 0)).toBe(B.AIR);
  });
});

describe('dyes and wool', () => {
  it('there are 16 dyes and 16 wools in vanilla colour order', () => {
    expect(B.DYE_COLOURS.length).toBe(16);
    for (const c of B.DYE_COLOURS) {
      expect(getItem(`blockbound:${c}_dye`)).toBeTruthy();
      expect(B.BLOCKS[B.WOOL[c]].name).toBe(`blockbound:${c}_wool`);
      expect(TILE_NAMES).toContain(`${c}_wool`);
      expect(TILE_NAMES).toContain(`${c}_dye`);
    }
  });

  it('come from flowers, bone meal, lapis and cactus, and mix like vanilla', () => {
    const one = (item: string) => findCraftingRecipe(grid3([item, null, null, null, null, null, null, null, null]), 3)?.result;
    expect(one('poppy')).toEqual({ item: 'blockbound:red_dye', count: 1 });
    expect(one('dandelion')).toEqual({ item: 'blockbound:yellow_dye', count: 1 });
    expect(one('bone_meal')).toEqual({ item: 'blockbound:white_dye', count: 1 });
    expect(one('lapis_lazuli')).toEqual({ item: 'blockbound:blue_dye', count: 1 });
    expect(one('rose_bush')).toEqual({ item: 'blockbound:red_dye', count: 2 });
    expect(findSmeltingRecipe('blockbound:cactus')?.result).toBe('blockbound:green_dye');
    const mix = (...cells: string[]) => findCraftingRecipe(grid3([...cells, ...Array(9 - cells.length).fill(null)]), 3)?.result;
    expect(mix('red_dye', 'yellow_dye')).toEqual({ item: 'blockbound:orange_dye', count: 2 });
    expect(mix('blue_dye', 'red_dye')).toEqual({ item: 'blockbound:purple_dye', count: 2 });
    expect(mix('blue_dye', 'red_dye', 'red_dye', 'white_dye')).toEqual({ item: 'blockbound:magenta_dye', count: 4 });
  });

  it('dye any wool with one dye', () => {
    const r = findCraftingRecipe(grid3(['white_wool', 'lime_dye', null, null, null, null, null, null, null]), 3);
    expect(r?.result).toEqual({ item: 'blockbound:lime_wool', count: 1 });
    const r2 = findCraftingRecipe(grid3([null, null, null, null, 'black_dye', null, null, 'pink_wool', null]), 3);
    expect(r2?.result).toEqual({ item: 'blockbound:black_wool', count: 1 });
  });
});

describe('spawn eggs', () => {
  it('exist for every mob, each with its own icon', () => {
    // (Vanilla has none for illusioners and giants.)
    expect(MOB_TYPES.filter((t) => !EGG_TYPES.includes(t))).toEqual(['illusioner', 'giant']);
    for (const t of EGG_TYPES) {
      expect(getItem(`blockbound:${t}_spawn_egg`)?.spawns).toBe(t);
      expect(TILE_NAMES).toContain(`${t}_spawn_egg`);
    }
  });

  it('spawn their mob on the clicked face and are used up outside creative', () => {
    const { server, p, send, hold } = setup();
    hold('pig_spawn_egg', 2);
    send({ t: 'placeBlock', x: 0, y: 63, z: 2, face: FACE_UP });
    const pigs = [...server.mobs.mobs.values()].filter((m) => m.type === 'pig');
    expect(pigs.length).toBe(1);
    expect(pigs[0].x).toBeCloseTo(0.5);
    expect(pigs[0].y).toBe(64);
    expect(p.inventory.slots[0]?.count).toBe(1);
    p.gameMode = 'creative';
    send({ t: 'placeBlock', x: 0, y: 63, z: 2, face: FACE_UP });
    expect([...server.mobs.mobs.values()].filter((m) => m.type === 'pig').length).toBe(2);
    expect(p.inventory.slots[0]?.count).toBe(1);
  });
});
