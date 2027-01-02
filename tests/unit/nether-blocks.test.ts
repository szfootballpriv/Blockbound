import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { BLOCKS, blockIdByName, getBlock } from '../../src/world/blocks';
import { boundsOf, shapeAt, stairShape, wallShape, INNER_LEFT, OUTER_RIGHT, STRAIGHT } from '../../src/world/shapes';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { findPath } from '../../src/server/mobs/pathfinding';
import { lootFor, breakTicks, canHarvest } from '../../src/interaction/breaking';
import { ITEMS, getItem } from '../../src/inventory/items';
import { STONECUTTING, craftingResult, cutCount, findSmeltingRecipe, fuelTicks } from '../../src/inventory/recipes';
import type { ItemStack } from '../../src/inventory/Inventory';
import { FACE_TILES, LAYER_ANIM } from '../../src/engine/tiles';
import { itemForBlock } from '../../src/inventory/items';
import { flatWorld } from './helpers';

const bb = (n: string) => `blockbound:${n}`, id = (n: string) => blockIdByName(bb(n));
const EAST = 0, WEST = 1, UP = 2, DOWN = 3, SOUTH = 4;
/** Yaws: 0 looks north. */
const NORTH_YAW = 0, SOUTH_YAW = Math.PI, EAST_YAW = -Math.PI / 2;

function setup(gameMode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5 });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const hold = (item: string | null, count = 1) => p.inventory.setSlot(p.inventory.selected, item ? { item: bb(item), count } : null);
  const held = () => p.inventory.selectedStack()?.count ?? 0;
  const click = (x: number, y: number, z: number, face: number, height?: number, yaw = p.yaw) => { p.yaw = yaw; send({ t: 'placeBlock', x, y, z, face, ...(height === undefined ? {} : { height }) }); };
  const run = (n: number) => { for (let i = 0; i < n; i++) server.tick(); };
  const at = (x: number, y: number, z: number) => getBlock(world.getBlock(x, y, z)).name.slice(11);
  return { world, server, p, messages, send, hold, held, click, run, at };
}
const grid = (...rows: string[][]): (ItemStack | null)[] => [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => (rows[y]?.[x] ? { item: bb(rows[y][x]), count: 1 } : null)));

describe('the blocks of the Nether', () => {
  it('all have an item to hold or belong to one, and a texture on every side', () => {
    const first = id('netherrack');
    for (const b of BLOCKS.slice(first)) {
      if (['soul_fire', 'nether_portal', 'nether_portal_z', 'bubble_column_up', 'bubble_column_down', 'moving_piston', 'end_portal', 'end_gateway', 'airdrop_crate'].includes(b.name.slice(11))) { expect(b.item, b.name).toBeNull(); continue; }
      expect(itemForBlock(b.id), b.name).toBeTruthy();
    }
    expect(B.BLOCK_COUNT).toBeLessThan(B.ROOM); // (what the tables have room for)
    expect(LAYER_ANIM[FACE_TILES[B.MAGMA_BLOCK * 6]]).toBeGreaterThan(0);
  });

  it('are as hard, as tough and as bright as in Java, and ask for the right tool', () => {
    const facts: [string, number, number, number, string | null][] = [ // hardness, blast resistance, light, weakest tool that gets it
      ['netherrack', 0.4, 0.4, 0, 'wooden_pickaxe'], ['nether_bricks', 2, 6, 0, 'wooden_pickaxe'], ['blackstone', 1.5, 6, 0, 'wooden_pickaxe'], ['basalt', 1.25, 4.2, 0, 'wooden_pickaxe'],
      ['ancient_debris', 30, 1200, 0, 'diamond_pickaxe'], ['netherite_block', 50, 1200, 0, 'diamond_pickaxe'], ['crying_obsidian', 50, 1200, 10, 'diamond_pickaxe'], ['gold_block', 3, 6, 0, 'iron_pickaxe'],
      ['magma_block', 0.5, 0.5, 3, 'wooden_pickaxe'], ['shroomlight', 1, 1, 15, null], ['crimson_planks', 2, 3, 0, null], ['soul_soil', 0.5, 0.5, 0, null], ['soul_torch', 0, 0, 10, null], ['nether_quartz_ore', 3, 3, 0, 'wooden_pickaxe'],
    ];
    for (const [n, hardness, resistance, light, tool] of facts) {
      const b = getBlock(id(n));
      expect([n, b.hardness, b.resistance, b.lightEmission]).toEqual([n, hardness, resistance, light]);
      expect(canHarvest(b.id, null), n).toBe(tool === null);
      if (tool) expect(canHarvest(b.id, getItem(bb(tool))), n).toBe(true);
    }
    expect(canHarvest(B.ANCIENT_DEBRIS, getItem(bb('iron_pickaxe')))).toBe(false);
    // Netherite is the quickest there is: speed 9 against 8.
    expect(breakTicks(B.ANCIENT_DEBRIS, 'survival', true, false, bb('netherite_pickaxe'))).toBe(100);
    expect(breakTicks(B.ANCIENT_DEBRIS, 'survival', true, false, bb('diamond_pickaxe'))).toBe(113);
  });

  it('drop what they do in Java', () => {
    const rolls = (block: number, tool: Parameters<typeof lootFor>[1], n = 4000) => { let s = 7; const rand = () => (s = (s * 16807) % 2147483647) / 2147483647; const out: Record<string, number> = {}; for (let i = 0; i < n; i++) for (const d of lootFor(block, tool, rand)) out[d.item.slice(11)] = (out[d.item.slice(11)] ?? 0) + d.count; for (const k in out) out[k] /= n; return out; };
    const pick = bb('diamond_pickaxe'), silk = { item: pick, ench: { silk_touch: 1 } };
    expect(rolls(B.NETHER_GOLD_ORE, pick).gold_nugget).toBeCloseTo(4, 0);
    expect(rolls(B.NETHER_GOLD_ORE, silk)).toEqual({ nether_gold_ore: 1 });
    expect(rolls(B.NETHER_QUARTZ_ORE, pick)).toEqual({ quartz: 1 });
    expect(rolls(B.CRIMSON.nylium, pick)).toEqual({ netherrack: 1 });
    expect(rolls(B.CRIMSON.nylium, silk)).toEqual({ crimson_nylium: 1 });
    const gilded = rolls(B.GILDED_BLACKSTONE, pick);
    expect(gilded.gilded_blackstone).toBeCloseTo(0.9, 1);
    expect(gilded.gold_nugget).toBeCloseTo(0.35, 1);
    expect(rolls(B.WEEPING_VINES.plant, null).weeping_vines).toBeCloseTo(0.33, 1);
    expect(rolls(B.TWISTING_VINES.tip, bb('shears'))).toEqual({ twisting_vines: 1 });
    expect(rolls(B.NETHER_SPROUTS, null)).toEqual({});
    expect(rolls(B.NETHER_SPROUTS, bb('shears'))).toEqual({ nether_sprouts: 1 });
    expect(rolls(id('blackstone_slab_double'), pick)).toEqual({ blackstone_slab: 2 });
    expect(rolls(id('blackstone_stairs_west_top'), pick)).toEqual({ blackstone_stairs: 1 });
    expect(rolls(B.SPAWNER, silk)).toEqual({});
  });
});

describe('making them', () => {
  it('stems to planks to everything wooden, without giving fuel', () => {
    expect(craftingResult(grid(['crimson_hyphae']), 3)).toEqual({ item: bb('crimson_planks'), count: 4 });
    const p = 'warped_planks', s = 'stick';
    for (const [rows, out, n] of [
      [[[p, p, p]], 'warped_slab', 6], [[[p, '', ''], [p, p, ''], [p, p, p]], 'warped_stairs', 4], [[[p, s, p], [p, s, p]], 'warped_fence', 3], [[[s, p, s], [s, p, s]], 'warped_fence_gate', 1],
      [[[p, p], [p, p], [p, p]], 'warped_door', 3], [[[p, p, p], [p, p, p]], 'warped_trapdoor', 2], [[[p]], 'warped_button', 1], [[[p, p]], 'warped_pressure_plate', 1],
    ] as [string[][], string, number][]) expect(craftingResult(grid(...rows), 3), out).toEqual({ item: bb(out), count: n });
    // A crafting table takes them like any planks.
    expect(craftingResult(grid([p, p], [p, 'crimson_planks']), 3)?.item).toBe(bb('crafting_table'));
    for (const i of ITEMS.keys()) if (/crimson|warped/.test(i)) expect(fuelTicks(i), i).toBe(0);
    expect(findSmeltingRecipe(bb('crimson_stem'))).toBeNull();
  });
  it('stone tools of blackstone, bricks from smelted netherrack, and two slabs from the stonecutter', () => {
    expect(craftingResult(grid(['blackstone', 'blackstone', 'blackstone'], ['', 'stick'], ['', 'stick']), 3)?.item).toBe(bb('stone_pickaxe'));
    expect(findSmeltingRecipe(bb('netherrack'))?.result).toBe(bb('nether_brick'));
    expect(craftingResult(grid(['nether_brick', 'nether_brick'], ['nether_brick', 'nether_brick']), 3)?.item).toBe(bb('nether_bricks'));
    expect(craftingResult(grid(['nether_brick', 'nether_wart'], ['nether_wart', 'nether_brick']), 3)?.item).toBe(bb('red_nether_bricks'));
    expect(STONECUTTING[bb('blackstone')]).toContain(bb('polished_blackstone_brick_wall'));
    expect(cutCount(bb('quartz_slab'))).toBe(2);
    for (const [from, to] of Object.entries(STONECUTTING)) for (const i of [from, ...to]) expect(getItem(i), i).toBeTruthy();
  });
  it('netherite: four scrap and four gold to an ingot, templates copied with diamonds', () => {
    const n = 'netherite_scrap', g = 'gold_ingot';
    expect(craftingResult(grid([n, n, n], [n, g, g], [g, g]), 3)).toEqual({ item: bb('netherite_ingot'), count: 1 });
    const d = 'diamond', t = 'netherite_upgrade_smithing_template';
    expect(craftingResult(grid([d, t, d], [d, 'netherrack', d], [d, d, d]), 3)).toEqual({ item: bb(t), count: 2 });
    const sword = getItem(bb('netherite_sword'))!, chest = getItem(bb('netherite_chestplate'))!;
    expect([sword.tool!.attackDamage, sword.maxDamage, sword.fireproof]).toEqual([8, 2031, true]);
    expect([chest.armor!.defense, chest.armor!.toughness, chest.armor!.steady, chest.maxDamage]).toEqual([8, 3, 0.1, 592]);
  });
});

describe('slabs and stairs', () => {
  it('go in the half that was clicked, and two halves of a kind make one block', () => {
    const { hold, held, click, at, world } = setup();
    hold('blackstone_slab', 5);
    click(2, 63, 0, UP); expect(at(2, 64, 0)).toBe('blackstone_slab');
    click(2, 64, 0, UP, 0.5); expect(at(2, 64, 0)).toBe('blackstone_slab_double');
    world.setBlock(0, 65, -3, B.STONE);
    click(0, 65, -3, SOUTH, 0.8); expect(at(0, 65, -2)).toBe('blackstone_slab_top');
    world.setBlock(0, 65, -2, B.AIR);
    click(0, 65, -3, SOUTH, 0.2); expect(at(0, 65, -2)).toBe('blackstone_slab');
    // Clicked in the open upper half from the side it is filled up; another kind of slab goes beside it.
    click(0, 65, -2, SOUTH, 0.7); expect(at(0, 65, -2)).toBe('blackstone_slab_double');
    expect(held()).toBe(0);
    world.setBlock(-2, 64, 0, id('quartz_slab'));
    hold('blackstone_slab', 1);
    click(-2, 64, 0, UP, 0.5); expect(at(-2, 64, 0)).toBe('quartz_slab'); expect(at(-2, 65, 0)).toBe('blackstone_slab');
  });
  it('are walked onto without a jump and never placed through whoever stands there', () => {
    const { hold, click, at } = setup();
    hold('crimson_slab', 2);
    click(0, 63, 0, UP); expect(at(0, 64, 0)).toBe('air');
  });
  it('stairs rise away from whoever puts them down, upside down under a ceiling, and turn at corners', () => {
    const { hold, click, at, world } = setup('creative');
    hold('nether_brick_stairs');
    click(2, 63, 0, UP, undefined, EAST_YAW); expect(at(2, 64, 0)).toBe('nether_brick_stairs_east');
    world.setBlock(0, 66, 2, B.STONE);
    click(0, 66, 2, DOWN, undefined, SOUTH_YAW); expect(at(0, 65, 2)).toBe('nether_brick_stairs_south_top');
    // Two flights at a corner: the lower one runs round the outside or the inside of it.
    const N = id('nether_brick_stairs'), E = id('nether_brick_stairs_east');
    const beside = (set: Record<string, number>) => (dx: number, dy: number, dz: number) => set[`${dx},${dy},${dz}`] ?? 0;
    expect(stairShape(N, beside({}))).toBe(STRAIGHT);
    expect(stairShape(N, beside({ '0,0,-1': E }))).toBe(OUTER_RIGHT);
    expect(stairShape(N, beside({ '0,0,1': id('nether_brick_stairs_west') }))).toBe(INNER_LEFT);
    expect(stairShape(N, beside({ '0,0,1': id('nether_brick_stairs_west_top') }))).toBe(STRAIGHT);
    world.setBlock(5, 64, 5, N); world.setBlock(5, 64, 4, E);
    expect(shapeAt(world, N, 5, 64, 5, true)).toEqual([[0, 0, 0, 1, 0.5, 1], [0.5, 0.5, 0, 1, 1, 0.5]]);
    expect(boundsOf(shapeAt(world, E, 5, 64, 4, false))).toEqual([0, 0, 0, 1, 1, 1]);
  });
});

describe('walls, gates and trapdoors', () => {
  it('walls have a post at ends and corners and none in a straight run; they stand a block and a half high', () => {
    const { world } = setup();
    const W = id('blackstone_wall'), look = (x: number, y: number, z: number) => wallShape(W, (dx, dy, dz) => world.getBlock(x + dx, y + dy, z + dz));
    for (let x = 4; x <= 6; x++) world.setBlock(x, 64, 4, W);
    expect(look(5, 64, 4)).toBe(3);
    expect(look(4, 64, 4)).toBe(1 | 256);
    world.setBlock(5, 65, 4, W);
    expect(look(5, 64, 4) & 256).toBe(256); // a lone wall on top asks for a post
    world.setBlock(5, 65, 4, B.STONE);
    expect(look(5, 64, 4)).toBe(3 | 3 << 4);
    expect(shapeAt(world, W, 5, 64, 4, true)[0][4]).toBe(1.5);
    // Walls and fences of either kind do not join each other.
    const F = B.NETHER_BRICK_FENCE;
    world.setBlock(4, 64, 8, F); world.setBlock(5, 64, 8, B.CRIMSON.fence);
    expect(shapeAt(world, F, 4, 64, 8, false)).toHaveLength(1);
    expect(shapeAt(world, F, 4, 64, 8, false)[0][3]).toBe(10 / 16);
  });
  it('a gate opens away from whoever uses it, and mobs only get through an open one', () => {
    const { hold, click, at, world } = setup('creative');
    hold('crimson_fence_gate');
    click(0, 63, -2, UP, undefined, NORTH_YAW); expect(at(0, 64, -2)).toBe('crimson_fence_gate_north');
    hold(null);
    click(0, 64, -2, SOUTH, 0.5, NORTH_YAW); expect(at(0, 64, -2)).toBe('crimson_fence_gate_north_open');
    click(0, 64, -2, SOUTH, 0.5, NORTH_YAW); expect(at(0, 64, -2)).toBe('crimson_fence_gate_north');
    click(0, 64, -2, SOUTH, 0.5, SOUTH_YAW); expect(at(0, 64, -2)).toBe('crimson_fence_gate_south_open');
    // A row of fences with the gate in it.
    for (let x = -32; x <= 47; x++) if (x) world.setBlock(x, 64, -2, B.CRIMSON.fence);
    const zombie = { x: 0.5, y: 64, z: 0.5, width: 0.6, height: 1.95 };
    expect(findPath(world, zombie, 0, 64, -5)?.reached).toBe(true);
    click(0, 64, -2, SOUTH, 0.5, SOUTH_YAW);
    expect(findPath(world, zombie, 0, 64, -5)?.reached ?? false).toBe(false);
  });
  it('trapdoors lie low or high in the cell and stand up against the side they hang on', () => {
    const { hold, click, at, world } = setup('creative');
    world.setBlock(2, 64, 0, B.STONE);
    hold('warped_trapdoor');
    click(2, 64, 0, WEST, 0.9); expect(at(1, 64, 0)).toBe('warped_trapdoor_top_west');
    hold(null);
    click(1, 64, 0, WEST, 0.9); expect(at(1, 64, 0)).toBe('warped_trapdoor_top_west_open');
    expect(getBlock(world.getBlock(1, 64, 0)).collisionBox).toEqual([13 / 16, 0, 0, 1, 1, 1]);
  });
});

describe('buttons and pressure plates', () => {
  it('a button opens the door beside its block and shuts it again', () => {
    for (const [button, ticks] of [['crimson_button', 30], ['polished_blackstone_button', 20]] as const) {
      const { hold, click, at, world, run } = setup('creative');
      world.setBlock(2, 64, 0, B.STONE); world.setBlock(2, 65, 0, B.STONE);
      hold('oak_door');
      click(2, 63, 1, UP, undefined, EAST_YAW);
      hold(button);
      click(2, 65, 0, WEST, 0.5); expect(at(1, 65, 0)).toBe(`${button}_wall_west`);
      hold(null);
      const open = () => B.DOOR_STATE[world.getBlock(2, 64, 1)]!.open;
      expect(open()).toBe(false);
      click(1, 65, 0, WEST, 0.5);
      expect(at(1, 65, 0)).toBe(`${button}_wall_west_pressed`); expect(open()).toBe(true);
      run(ticks - 1); expect(open()).toBe(true);
      run(2); expect(open()).toBe(false); expect(at(1, 65, 0)).toBe(`${button}_wall_west`);
      // Taken away while it is in, it lets the door go too.
      click(1, 65, 0, WEST, 0.5); expect(open()).toBe(true);
      world.setBlock(2, 65, 0, B.AIR);
      expect(at(1, 65, 0)).toBe('air'); expect(open()).toBe(false);
    }
  });
  it('a plate holds a trapdoor open as long as someone is on it; only wooden ones feel a dropped item', () => {
    const { p, at, world, run, server } = setup();
    world.setBlock(3, 64, 0, id('polished_blackstone_pressure_plate')); world.setBlock(4, 64, 0, id('crimson_trapdoor'));
    p.x = 3.5; run(1);
    expect(at(3, 64, 0)).toBe('polished_blackstone_pressure_plate_pressed'); expect(at(4, 64, 0)).toBe('crimson_trapdoor_bottom_south_open_powered');
    run(50); expect(at(4, 64, 0)).toBe('crimson_trapdoor_bottom_south_open_powered');
    p.x = 0.5; run(21);
    expect(at(3, 64, 0)).toBe('polished_blackstone_pressure_plate'); expect(at(4, 64, 0)).toBe('crimson_trapdoor');
    world.setBlock(3, 64, 3, id('warped_pressure_plate')); world.setBlock(3, 64, 6, id('polished_blackstone_pressure_plate'));
    server.entities.popResource(3, 64, 3, { item: bb('stick'), count: 1 }); server.entities.popResource(3, 64, 6, { item: bb('stick'), count: 1 });
    for (const i of server.entities.items.values()) { i.x = 3.5; i.vx = i.vz = 0; }
    run(20);
    expect(at(3, 64, 3)).toBe('warped_pressure_plate_pressed'); expect(at(3, 64, 6)).toBe('polished_blackstone_pressure_plate');
  });
});

describe('growing things', () => {
  it('vines end in a tip, grow from it, and fall when what holds them goes', () => {
    const { world, server, at, hold, click } = setup('creative');
    world.setBlock(0, 70, 0, B.STONE);
    world.setBlock(0, 69, 0, B.WEEPING_VINES.tip); world.setBlock(0, 68, 0, B.WEEPING_VINES.tip); world.setBlock(0, 67, 0, B.WEEPING_VINES.tip);
    expect([69, 68, 67].map((y) => at(0, y, 0))).toEqual(['weeping_vines_plant', 'weeping_vines_plant', 'weeping_vines']);
    world.setBlock(0, 68, 0, B.AIR);
    expect([69, 68, 67].map((y) => at(0, y, 0))).toEqual(['weeping_vines', 'air', 'air']);
    // Twisting ones climb, by themselves, to a length.
    world.setBlock(3, 64, 3, B.TWISTING_VINES.tip);
    const tick = (server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void });
    for (let i = 0; i < 4000; i++) for (let y = 64; y < 128; y++) { const b = world.getBlock(3, y, 3); if (b === B.TWISTING_VINES.tip) { tick.randomTick(3, y, 3, b); break; } }
    let top = 64; while (at(3, top, 3) === 'twisting_vines_plant') top++;
    expect(at(3, top, 3)).toBe('twisting_vines_still');
    expect(top).toBeGreaterThan(64);
    // They need something firm; fungi and roots need soil of the Nether or the overworld.
    hold('weeping_vines'); click(2, 63, 0, UP); expect(at(2, 64, 0)).toBe('air');
    hold('crimson_fungus'); click(2, 63, 0, UP); expect(at(2, 64, 0)).toBe('crimson_fungus');
    world.setBlock(-2, 63, 0, B.NETHERRACK); click(-2, 63, 0, UP); expect(at(-2, 64, 0)).toBe('air');
  });
  it('nylium dies back to netherrack under a block', () => {
    const { world, server, at } = setup();
    const sim = server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void };
    world.setBlock(1, 64, 1, B.WARPED.nylium); sim.randomTick(1, 64, 1, B.WARPED.nylium); expect(at(1, 64, 1)).toBe('warped_nylium');
    world.setBlock(1, 65, 1, B.STONE); sim.randomTick(1, 64, 1, B.WARPED.nylium); expect(at(1, 64, 1)).toBe('netherrack');
  });
  it('soul torches and skulls go on floors and walls', () => {
    const { world, hold, click, at } = setup('creative');
    world.setBlock(2, 64, 0, B.STONE);
    hold('soul_torch'); click(2, 64, 0, WEST, 0.5); expect(at(1, 64, 0)).toMatch(/^soul_wall_torch_/);
    click(-2, 63, 0, UP); expect(at(-2, 64, 0)).toBe('soul_torch');
    hold('wither_skeleton_skull'); click(2, 64, 0, SOUTH, 0.5); expect(at(2, 64, 1)).toBe('wither_skeleton_skull_wall_south');
    click(0, 63, -3, UP, undefined, NORTH_YAW); expect(at(0, 64, -3)).toBe('wither_skeleton_skull');
    void EAST;
  });
});
