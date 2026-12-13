import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { canSurvive } from '../../src/world/rules';
import { lootFor } from '../../src/interaction/breaking';
import { findCraftingRecipe } from '../../src/inventory/recipes';
import { meshSection, padIndex } from '../../src/engine/mesher';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 3 });
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const isFire = (id: number) => B.FIRE_AGE[id] >= 0;

describe('fire', () => {
  it('only survives on a sturdy floor or next to something flammable', () => {
    const { world } = setup();
    expect(canSurvive(world, 3, 64, 3, B.FIRE)).toBe(true); // on grass
    expect(canSurvive(world, 3, 66, 3, B.FIRE)).toBe(false); // in mid-air
    world.setBlock(4, 66, 3, B.OAK_PLANKS);
    expect(canSurvive(world, 3, 66, 3, B.FIRE)).toBe(true); // against planks
    world.setBlock(4, 66, 3, B.STONE);
    expect(canSurvive(world, 3, 66, 3, B.FIRE)).toBe(false); // stone does not burn
  });

  it('flint and steel lights a fire on the clicked face and wears out', () => {
    const { world, p, send, messages } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:flint_and_steel', count: 1 });
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(isFire(world.getBlock(2, 64, 0))).toBe(true);
    expect(p.inventory.slots[0]?.damage).toBe(1);
    expect(messages.some((m) => m.t === 'fx' && m.kind === 'ignite')).toBe(true);
    // Not on the side of stone into the air (nothing to hold it up).
    world.setBlock(2, 66, 2, B.STONE);
    send({ t: 'placeBlock', x: 2, y: 66, z: 2, face: 0 });
    expect(world.getBlock(3, 66, 2)).toBe(B.AIR);
  });

  it('fire on bare ground burns out by itself', () => {
    const { world, server } = setup();
    world.setBlock(2, 64, 0, B.FIRE);
    // It ages about one step every three fire ticks (30-39 game ticks) and dies past age 3.
    ticks(server, 40 * 25);
    expect(isFire(world.getBlock(2, 64, 0))).toBe(false);
    expect(server.sim.stats.fireTicks).toBeGreaterThan(0);
  });

  it('spreads through a wooden structure, burns it away and leaves no loot', () => {
    const { world, server } = setup();
    // A 5x5 plank floor raised on stone with a plank wall: plenty of fuel.
    for (let x = 4; x <= 8; x++) for (let z = 4; z <= 8; z++) world.setBlock(x, 64, z, B.OAK_PLANKS);
    for (let x = 4; x <= 8; x++) for (let y = 65; y <= 67; y++) world.setBlock(x, y, 8, B.OAK_PLANKS);
    world.setBlock(4, 64, 3, B.POPPY);
    world.setBlock(6, 65, 6, B.FIRE);
    let maxFires = 0;
    for (let t = 0; t < 20 * 120; t++) {
      server.tick();
      if (t % 20 === 0) {
        let n = 0;
        for (let x = 2; x <= 10; x++) for (let y = 63; y <= 70; y++) for (let z = 2; z <= 10; z++) if (isFire(world.getBlock(x, y, z))) n++;
        maxFires = Math.max(maxFires, n);
      }
    }
    expect(maxFires).toBeGreaterThan(3);
    let planks = 0;
    for (let x = 4; x <= 8; x++) for (let z = 4; z <= 8; z++) for (let y = 64; y <= 67; y++) if (world.getBlock(x, y, z) === B.OAK_PLANKS) planks++;
    expect(planks).toBeLessThan(25 + 15);
    // Burnt blocks never drop items.
    expect([...server.entities.items.values()].filter((e) => e.stack.item !== 'blockbound:poppy')).toEqual([]);
  });

  it('rain puts fires out', () => {
    const { world, server } = setup();
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) world.setBlock(x, 64, z + 10, B.OAK_PLANKS);
    world.setBlock(0, 65, 10, B.FIRE);
    server.sim.setWeather('rain', 100000);
    // Plains: rain falls. A fire in the open is put out within a few fire ticks.
    let out = -1;
    for (let t = 0; t < 2000 && out < 0; t++) {
      server.tick();
      let any = false;
      for (let x = -3; x <= 3; x++) for (let z = 7; z <= 13; z++) for (let y = 64; y <= 67; y++) if (isFire(world.getBlock(x, y, z))) any = true;
      if (!any) out = t;
    }
    expect(out).toBeGreaterThan(0);
  });

  it('lava sets fire to flammable blocks around it on random ticks', () => {
    const { world, server } = setup();
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) world.setBlock(x, 63, z + 20, B.LAVA);
    for (let x = -3; x <= 3; x++) for (let z = 17; z <= 23; z++) if (Math.abs(x) > 1 || Math.abs(z - 20) > 1) world.setBlock(x, 64, z, B.OAK_LEAVES);
    let lit = false;
    for (let t = 0; t < 20 * 600 && !lit; t++) {
      server.tick();
      if (t % 10 === 0) for (let x = -4; x <= 4 && !lit; x++) for (let z = 16; z <= 24 && !lit; z++) for (let y = 63; y <= 67; y++) if (isFire(world.getBlock(x, y, z))) { lit = true; break; }
    }
    expect(lit).toBe(true);
  });

  it('players standing in fire catch fire and take damage; punching it out works', () => {
    const { world, server, p, send, messages } = setup();
    world.setBlock(0, 64, 0, B.FIRE);
    ticks(server, 3);
    expect(p.stats.health).toBeLessThan(20);
    expect(p.stats.fire).toBeGreaterThan(100);
    expect(messages.some((m) => m.t === 'hurt' && m.cause === 'inFire')).toBe(true);
    send({ t: 'extinguish', x: 0, y: 64, z: 0 });
    expect(world.getBlock(0, 64, 0)).toBe(B.AIR);
    expect(messages.some((m) => m.t === 'fx' && m.kind === 'extinguish')).toBe(true);
  });

  it('dropped items burn up in fire and lava with a burn effect', () => {
    const { world, server, messages } = setup();
    world.setBlock(5, 64, 5, B.FIRE);
    // Keep the fire from going out during the test.
    world.setBlock(6, 64, 5, B.OAK_LOG);
    const a = server.entities.spawnItem(5.5, 64.1, 5.5, { item: 'blockbound:stick', count: 1 }, [0, 0, 0])!;
    world.setBlock(-5, 63, -5, B.LAVA);
    const b = server.entities.spawnItem(-4.5, 63.2, -4.5, { item: 'blockbound:stick', count: 1 }, [0, 0, 0])!;
    ticks(server, 10);
    expect(a.removed).toBe(true);
    expect(b.removed).toBe(true);
    expect(messages.filter((m) => m.t === 'fx' && m.kind === 'itemBurn').length).toBe(2);
  });

  it('gravel sometimes drops flint, and flint and steel is crafted from iron and flint', () => {
    let flint = 0;
    let i = 0;
    const rand = () => ((i++ * 0.6180339887) % 1);
    for (let n = 0; n < 1000; n++) if (lootFor(B.GRAVEL, null, rand)[0].item === 'blockbound:flint') flint++;
    expect(flint).toBeGreaterThan(60);
    expect(flint).toBeLessThan(140);
    const grid = [{ item: 'blockbound:iron_ingot', count: 1 }, { item: 'blockbound:flint', count: 1 }, null, null];
    expect(findCraftingRecipe(grid, 2)?.result.item).toBe('blockbound:flint_and_steel');
  });

  it('meshes fire as animated full-bright planes', () => {
    const blocks = new Uint16Array(18 * 18 * 18);
    const light = new Uint8Array(18 * 18 * 18).fill(0xff);
    blocks[padIndex(5, 4, 5)] = B.STONE;
    blocks[padIndex(5, 5, 5)] = B.FIRE;
    const r = meshSection({ blocks, light, biomes: new Uint8Array(18 * 18), sectionY: 0, fancyLeaves: true, smoothLighting: true });
    // Stone (all 6 faces: fire does not hide its top) + 4 two-sided fire planes.
    const quads = r.opaque!.vertexCount / 4;
    expect(quads).toBe(6 + 8);
    // Fire vertices carry the animation code (frames | (ticksPerFrame-1) << 6) in tint alpha.
    const alphas = new Set<number>();
    for (let v = 0; v < r.opaque!.vertexCount; v++) alphas.add(r.opaque!.tint[v * 4 + 3]);
    expect(alphas.has(32)).toBe(true);
  });
});
