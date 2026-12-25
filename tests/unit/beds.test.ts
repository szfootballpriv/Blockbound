import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { canSurvive } from '../../src/world/rules';
import { findCraftingRecipe } from '../../src/inventory/recipes';
import { decodePos, meshSection, padIndex, PAD_VOLUME, PAD_AREA } from '../../src/engine/mesher';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } });
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const texts = () => messages.filter((m) => m.t === 'message').map((m) => (m as { text: string }).text);
  return { world, server, p, messages, send, texts };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const grid3 = (cells: (string | null)[]) => cells.map((c) => (c ? { item: `blockbound:${c}`, count: 1 } : null));

/** Place a bed with its foot on (x, 64, z), the player looking north (yaw 0): the head goes to z - 1. */
function placeBed(ctx: ReturnType<typeof setup>, x: number, z: number) {
  ctx.p.inventory.setSlot(0, { item: 'blockbound:white_bed', count: 1 });
  ctx.p.inventory.select(0);
  ctx.p.yaw = 0;
  ctx.send({ t: 'placeBlock', x, y: 63, z, face: FACE_UP });
}

describe('torches', () => {
  it('are crafted from coal or charcoal over a stick, four at a time', () => {
    for (const fuel of ['coal', 'charcoal']) {
      const r = findCraftingRecipe(grid3([fuel, null, null, 'stick', null, null, null, null, null]), 3);
      expect(r?.result).toEqual({ item: 'blockbound:torch', count: 4 });
    }
  });

  it('stand on floors, hang on clicked walls, give light 14 and drop when their support goes', () => {
    const { world, server, p, send } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:torch', count: 4 });
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.TORCH);
    expect(world.getBlockLight(2, 64, 0)).toBe(14);
    expect(world.getBlockLight(5, 64, 0)).toBe(11);
    // The east face of a stone block: a wall torch whose support is to its west.
    world.setBlock(-2, 64, 1, B.STONE);
    world.setBlock(-2, 65, 1, B.STONE);
    send({ t: 'placeBlock', x: -2, y: 65, z: 1, face: 0 });
    expect(world.getBlock(-1, 65, 1)).toBe(B.WALL_TORCHES.west);
    expect(p.inventory.slots[0]?.count).toBe(2);
    // Glass works as a wall (full face); a torch needs one.
    expect(canSurvive(world, 0, 66, 0, B.WALL_TORCHES.north)).toBe(false);
    // Take the wall away: the torch pops off as an item.
    world.setBlock(-2, 65, 1, B.AIR);
    ticks(server, 2);
    expect(world.getBlock(-1, 65, 1)).toBe(B.AIR);
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:torch')).toBe(true);
  });

  it('are washed away by flowing water', () => {
    const { world, server } = setup();
    world.setBlock(3, 64, 3, B.TORCH);
    world.setBlock(2, 64, 3, B.WATER);
    ticks(server, 20);
    expect(world.getBlock(3, 64, 3)).not.toBe(B.TORCH);
  });

  it('mesh as a 2x10 pixel stick; wall torches lean away from the wall', () => {
    const mesh = (id: number) => {
      const blocks = new Uint16Array(PAD_VOLUME);
      blocks[padIndex(4, 4, 4)] = id;
      const light = new Uint8Array(PAD_VOLUME).fill(0xf0);
      return meshSection({ blocks, light, biomes: new Uint8Array(PAD_AREA), sectionY: 0, fancyLeaves: true, smoothLighting: true }).opaque!;
    };
    const floor = mesh(B.TORCH);
    // Four sides and the top cap; a wall torch also shows its underside.
    expect(floor.vertexCount / 4).toBe(5);
    expect(mesh(B.WALL_TORCHES.west).vertexCount / 4).toBe(6);
    const ys = Array.from(floor.position, decodePos).filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBe(4 * 16 + 10);
    const wall = mesh(B.WALL_TORCHES.west);
    const pos = Array.from(wall.position, decodePos);
    // The highest vertices (the tip) lean east, away from the wall at x = 4.
    let tipX = 0, tipY = -1;
    for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > tipY) { tipY = pos[i + 1]; tipX = pos[i]; }
    expect(tipY).toBeGreaterThan(4 * 16 + 12);
    expect(tipX).toBeGreaterThan(4 * 16 + 2);
    expect(tipX).toBeLessThan(4 * 16 + 6);
  });
});

describe('beds', () => {
  it('are crafted from three wool over three planks of any wood', () => {
    const r = findCraftingRecipe(grid3(['white_wool', 'white_wool', 'white_wool', 'oak_planks', 'birch_planks', 'spruce_planks', null, null, null]), 3);
    expect(r?.result).toEqual({ item: 'blockbound:white_bed', count: 1 });
  });

  it('place a foot and a head facing the look direction and drop once when broken', () => {
    const ctx = setup();
    const { world, server, p, send } = ctx;
    placeBed(ctx, 2, 0);
    expect(world.getBlock(2, 64, 0)).toBe(B.bedBlock('foot', 'north'));
    expect(world.getBlock(2, 64, -1)).toBe(B.bedBlock('head', 'north'));
    expect(p.inventory.slots[0]).toBeNull();
    // Looking east puts the head to the east.
    p.inventory.setSlot(0, { item: 'blockbound:white_bed', count: 1 });
    p.yaw = -Math.PI / 2;
    send({ t: 'placeBlock', x: -2, y: 63, z: 2, face: FACE_UP });
    expect(world.getBlock(-2, 64, 2)).toBe(B.bedBlock('foot', 'east'));
    expect(world.getBlock(-1, 64, 2)).toBe(B.bedBlock('head', 'east'));
    // No room for the head: refused.
    world.setBlock(0, 64, -3, B.STONE);
    p.inventory.setSlot(0, { item: 'blockbound:white_bed', count: 1 });
    p.yaw = 0;
    send({ t: 'placeBlock', x: 0, y: 63, z: -2, face: FACE_UP });
    expect(world.getBlock(0, 64, -2)).toBe(B.AIR);
    // Break the foot (beds break instantly enough: hardness 0.2 needs a few ticks).
    send({ t: 'startBreak', x: 2, y: 64, z: 0 });
    ticks(server, 10);
    send({ t: 'breakBlock', x: 2, y: 64, z: 0 });
    ticks(server, 2);
    expect(world.getBlock(2, 64, 0)).toBe(B.AIR);
    expect(world.getBlock(2, 64, -1)).toBe(B.AIR);
    const beds = [...server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:white_bed');
    expect(beds.length).toBe(1);
  });

  it('set the respawn point by day but only let you sleep at night', () => {
    const ctx = setup();
    const { server, p, send, texts } = ctx;
    placeBed(ctx, 2, 0);
    server.setDayTime(6000);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(texts()).toEqual(['Respawn point set', 'You can sleep only at night']);
    expect(p.spawnPoint).toEqual({ x: 2, y: 64, z: -1, dimension: 'blockbound:overworld' });
    expect(p.sleeping).toBeNull();
    // Thunderstorms darken the sky enough to sleep, even at noon (vanilla isDay).
    server.sim.setWeather('thunder', 5000);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(p.sleeping).toEqual({ x: 2, y: 64, z: -1 });
  });

  it('refuse to let you rest with monsters within 8 blocks, unless in creative', () => {
    const ctx = setup();
    const { server, p, send, texts } = ctx;
    placeBed(ctx, 2, 0);
    server.mobs.spawning = false;
    server.setDayTime(18000);
    const z = server.spawnMob('zombie', 9, 64, -1);
    z.noAi = true;
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(texts().at(-1)).toBe('You may not rest now; there are monsters nearby');
    expect(p.sleeping).toBeNull();
    // A cow is no threat, and a zombie 12 blocks off is far enough.
    z.x = 15;
    server.spawnMob('cow', 4, 64, 2).noAi = true;
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(p.sleeping).toEqual({ x: 2, y: 64, z: -1 });
  });

  it('sleeping through the night skips to morning, clears the weather and wakes you beside the bed', () => {
    const ctx = setup();
    const { server, p, send, messages } = ctx;
    placeBed(ctx, 2, 0);
    server.setDayTime(24000 * 3 + 18000);
    server.sim.setWeather('rain', 50000);
    send({ t: 'placeBlock', x: 2, y: 64, z: -1, face: FACE_UP }); // click the head this time
    expect(p.sleeping).toEqual({ x: 2, y: 64, z: -1 });
    expect(messages.some((m) => m.t === 'sleep' && m.facing === 'north')).toBe(true);
    // Lying on the head half.
    expect(p.x).toBe(2.5); expect(p.y).toBe(64.6875); expect(p.z).toBe(-0.5);
    // Moves are ignored while in bed.
    send({ t: 'move', x: 9, y: 64, z: 9, yaw: 1, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
    expect(p.x).toBe(2.5);
    ticks(server, 99);
    expect(p.sleeping).not.toBeNull();
    ticks(server, 1);
    expect(p.sleeping).toBeNull();
    expect(server.sim.time.day).toBe(24000 * 4);
    expect(server.sim.weather.raining).toBe(false);
    expect(messages.some((m) => m.t === 'wake' && m.slept)).toBe(true);
    // Standing on the grass beside the bed.
    expect(p.y).toBe(64);
    expect(Math.abs(p.x - 2.5) + Math.abs(p.z + 0.5)).toBeLessThanOrEqual(2);
  });

  it('get you up when you leave, get hurt, or the bed breaks; refuse when too far or obstructed', () => {
    const ctx = setup();
    const { world, server, p, send, texts, messages } = ctx;
    placeBed(ctx, 2, 0);
    server.setDayTime(18000);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    send({ t: 'leaveBed' });
    expect(p.sleeping).toBeNull();
    expect(messages.some((m) => m.t === 'wake' && !m.slept)).toBe(true);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    server.damage(p, 1, 'generic');
    expect(p.sleeping).toBeNull();
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    world.setBlock(2, 64, -1, B.AIR);
    ticks(server, 1);
    expect(p.sleeping).toBeNull();
    // A new bed, but the player is too far away.
    placeBed(ctx, 2, 0);
    server.teleport(p, -2.5, 64, 2.5);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(texts()).toContain('You may not rest now; the bed is too far away');
    server.teleport(p, 1.5, 64, 1.5);
    world.setBlock(2, 65, -1, B.STONE);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(texts()).toContain('This bed is obstructed');
    expect(p.sleeping).toBeNull();
  });

  it('respawn you at the bed while it stands, at world spawn once it is gone', () => {
    const ctx = setup();
    const { world, server, p, send, texts } = ctx;
    placeBed(ctx, 2, 0);
    server.setDayTime(18000);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    send({ t: 'leaveBed' });
    server.damage(p, 100, 'generic');
    expect(p.stats.dead).toBe(true);
    send({ t: 'respawn' });
    expect(Math.abs(p.x - 2.5) + Math.abs(p.z + 0.5)).toBeLessThanOrEqual(2);
    expect(p.y).toBe(64);
    // Break the bed: the respawn point goes with it.
    world.setBlock(2, 64, 0, B.AIR);
    ticks(server, 1);
    expect(world.getBlock(2, 64, -1)).toBe(B.AIR);
    expect(p.spawnPoint).toBeNull();
    server.gamerules.set('respawn_radius', 0); // (10 blocks about it otherwise)
    server.damage(p, 100, 'generic');
    send({ t: 'respawn' });
    expect(Math.hypot(p.x - 10.5, p.z - 10.5)).toBeLessThan(2);
    // Vanilla only tells you when the bed vanished while you still had it as a point.
    p.spawnPoint = { x: 7, y: 64, z: 7 };
    server.damage(p, 100, 'generic');
    send({ t: 'respawn' });
    expect(texts()).toContain('You have no home bed or charged respawn anchor, or it was obstructed');
    expect(p.spawnPoint).toBeNull();
  });

  it('only skip the night when every player is asleep', () => {
    const ctx = setup();
    const { server, p, send, texts } = ctx;
    const q = createServerPlayer({ id: 'q', x: -3.5, y: 64, z: 3.5, gameMode: 'survival', send: () => undefined });
    server.addPlayer(q);
    placeBed(ctx, 2, 0);
    server.mobs.spawning = false; // a zombie that comes by wakes them, which is another matter
    server.setDayTime(18000);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(texts()).toContain('1/2 players sleeping');
    ticks(server, 150);
    expect(p.sleeping).not.toBeNull();
    expect(server.sim.time.day).toBe(18150);
    // The second player finds their own bed; 100 ticks later it is morning.
    q.inventory.setSlot(0, { item: 'blockbound:white_bed', count: 1 });
    q.yaw = 0;
    server.handle('q', { t: 'placeBlock', x: -3, y: 63, z: 2, face: FACE_UP });
    server.handle('q', { t: 'placeBlock', x: -3, y: 64, z: 2, face: FACE_UP });
    expect(q.sleeping).not.toBeNull();
    ticks(server, 100);
    expect(p.sleeping).toBeNull();
    expect(q.sleeping).toBeNull();
    expect(server.sim.time.day).toBe(24000);
  });

  it('mesh a mattress on legs, hiding the face between the halves', () => {
    const blocks = new Uint16Array(PAD_VOLUME);
    blocks[padIndex(4, 4, 4)] = B.bedBlock('foot', 'north');
    blocks[padIndex(4, 4, 3)] = B.bedBlock('head', 'north');
    const light = new Uint8Array(PAD_VOLUME).fill(0xf0);
    const m = meshSection({ blocks, light, biomes: new Uint8Array(PAD_AREA), sectionY: 0, fancyLeaves: true, smoothLighting: true }).opaque!;
    // Per half: top, bottom, two sides, one end + 2 legs x 5 faces = 15 quads.
    expect(m.vertexCount / 4).toBe(30);
    const ys = Array.from(m.position, decodePos).filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBe(4 * 16 + 9);
    expect(Math.min(...ys)).toBe(4 * 16);
  });
});
