import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } });
  const messages: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const itemsOf = (s: GameServer, item: string) => [...s.entities.items.values()].filter((e) => e.stack.item === item);

describe('falling blocks', () => {
  it('sand with air below falls 2 ticks after it is placed and lands as a block', () => {
    const { world, server, messages } = setup();
    world.setBlock(5, 70, 5, B.SAND);
    ticks(server, 1);
    expect(world.getBlock(5, 70, 5)).toBe(B.SAND);
    ticks(server, 1);
    expect(world.getBlock(5, 70, 5)).toBe(B.AIR);
    expect(server.entities.falling.size).toBe(1);
    const e = [...server.entities.falling.values()][0];
    expect(e.x).toBe(5.5);
    // Clients learn about it as a falling block entity.
    expect(messages.some((m) => m.t === 'entityAdd' && m.entity.kind === 'fallingBlock' && m.entity.stack.item === 'blockbound:sand')).toBe(true);
    // 6 blocks at gravity 0.04 and drag 0.98: about 17 ticks.
    ticks(server, 30);
    expect(server.entities.falling.size).toBe(0);
    expect(world.getBlock(5, 64, 5)).toBe(B.SAND);
    expect(messages.some((m) => m.t === 'entityRemove' && m.ids.includes(e.id))).toBe(true);
  });

  it('a column falls when its support is removed and stacks up again', () => {
    const { world, server } = setup();
    world.setBlock(3, 64, 3, B.STONE);
    for (let y = 65; y < 69; y++) world.setBlock(3, y, 3, y % 2 ? B.GRAVEL : B.SAND);
    ticks(server, 5);
    expect(server.entities.falling.size).toBe(0);
    world.setBlock(3, 64, 3, B.AIR);
    ticks(server, 60);
    expect(server.entities.falling.size).toBe(0);
    expect([64, 65, 66, 67].map((y) => world.getBlock(3, y, 3))).toEqual([B.GRAVEL, B.SAND, B.GRAVEL, B.SAND]);
    expect(world.getBlock(3, 68, 3)).toBe(B.AIR);
  });

  it('a block the player places on nothing falls too', () => {
    const { world, server, p, send } = setup();
    // A pillar to build off: stone at (4, 64..66, 0), then sand on its side at height 66.
    for (let y = 64; y < 67; y++) world.setBlock(4, y, 0, B.STONE);
    p.inventory.setSlot(0, { item: 'blockbound:sand', count: 1 });
    send({ t: 'placeBlock', x: 4, y: 66, z: 0, face: 0 /* east, +x */ });
    const placed = [5, 66, 0];
    expect(world.getBlock(placed[0], placed[1], placed[2])).toBe(B.SAND);
    ticks(server, 30);
    expect(world.getBlock(5, 66, 0)).toBe(B.AIR);
    expect(world.getBlock(5, 64, 0)).toBe(B.SAND);
  });

  it('falls through water and plants, replacing them where it lands, but breaks on a torch', () => {
    const { world, server } = setup();
    world.setBlock(0, 64, 6, B.SHORT_GRASS);
    world.setBlock(0, 68, 6, B.SAND);
    world.setBlock(2, 64, 6, B.TORCH);
    world.setBlock(2, 68, 6, B.GRAVEL);
    ticks(server, 40);
    expect(world.getBlock(0, 64, 6)).toBe(B.SAND);
    expect(world.getBlock(2, 64, 6)).toBe(B.TORCH);
    expect(itemsOf(server, 'blockbound:gravel').length).toBe(1);
    // Into a pool: the block sinks to the floor and takes the water's place.
    for (let x = 6; x < 9; x++) for (let z = 6; z < 9; z++) world.setBlock(x, 63, z, B.STONE);
    world.setBlock(7, 63, 7, B.AIR);
    world.setBlock(7, 62, 7, B.STONE);
    world.setBlock(7, 63, 7, B.WATER);
    world.setBlock(7, 66, 7, B.SAND);
    ticks(server, 40);
    expect(world.getBlock(7, 63, 7)).toBe(B.SAND);
  });

  it('are saved with their chunk and carry on falling when it loads again', () => {
    const { world, server } = setup();
    world.setBlock(20, 90, 20, B.GRAVEL);
    ticks(server, 4);
    expect(server.entities.falling.size).toBe(1);
    const chunk = world.getChunk(1, 1)!;
    server.entities.storeInChunk(chunk, true);
    expect(server.entities.falling.size).toBe(0);
    expect(chunk.entities).toEqual([expect.objectContaining({ kind: 'fallingBlock', block: 'blockbound:gravel' })]);
    server.entities.chunkLoaded(chunk);
    expect(server.entities.falling.size).toBe(1);
    ticks(server, 80);
    expect(world.getBlock(20, 64, 20)).toBe(B.GRAVEL);
    expect(itemsOf(server, 'blockbound:gravel').length).toBe(0);
  });

  it('does not fall when something solid holds it up', () => {
    const { world, server } = setup();
    world.setBlock(9, 64, 9, B.SAND);
    world.setBlock(9, 65, 9, B.GRAVEL);
    ticks(server, 10);
    expect(server.entities.falling.size).toBe(0);
    expect(world.getBlock(9, 65, 9)).toBe(B.GRAVEL);
  });
});
