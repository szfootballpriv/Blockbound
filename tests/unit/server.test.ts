import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP, FACE_EAST } from '../../src/engine/tiles';
import type { ServerMessage, GameMode, ClientMessage } from '../../src/game/protocol';
import { breakTicks } from '../../src/interaction/breaking';
import { flatWorld } from './helpers';

function setup(mode: GameMode) {
  const world = flatWorld();
  const server = new GameServer(world);
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(m); } });
    p.onGround = true;
  server.addPlayer(p);
  // Messages must be serialisable for the future network transport.
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}

describe('game server: breaking', () => {
  it('creative breaks instantly and gives nothing', () => {
    const { world, p, send } = setup('creative');
    send({ t: 'breakBlock', x: 2, y: 63, z: 0 });
    expect(world.getBlock(2, 63, 0)).toBe(B.AIR);
    expect(p.inventory.count('blockbound:dirt')).toBe(0);
  });

  it('survival requires the break time to elapse and puts the drop in the inventory', () => {
    const { world, server, p, send } = setup('survival');
    send({ t: 'startBreak', x: 2, y: 63, z: 0 });
    send({ t: 'breakBlock', x: 2, y: 63, z: 0 });
    expect(world.getBlock(2, 63, 0)).toBe(B.GRASS_BLOCK); // too fast: rejected
    const ticks = breakTicks(B.GRASS_BLOCK, 'survival', true, false);
    expect(ticks).toBe(18); // 0.6 hardness by hand = 0.9 s
    for (let i = 0; i < ticks; i++) server.tick();
    send({ t: 'breakBlock', x: 2, y: 63, z: 0 });
    expect(world.getBlock(2, 63, 0)).toBe(B.AIR);
    // The drop is an item entity; walking over it picks it up once its pickup delay is over.
    const drops = [...server.entities.items.values()];
    expect(drops.map((e) => e.stack)).toEqual([{ item: 'blockbound:dirt', count: 1 }]);
    p.x = 2.5; p.z = 0.5; p.y = 63;
    for (let i = 0; i < 20; i++) server.tick();
    expect(server.entities.count).toBe(0);
    expect(p.inventory.count('blockbound:dirt')).toBe(1); // grass drops dirt
  });

  it('stone needs a pickaxe: by hand it is slow and drops nothing; bedrock is unbreakable', () => {
    const { world, server, p, send } = setup('survival');
    expect(breakTicks(B.STONE, 'survival', true, false)).toBe(150); // 7.5 s like vanilla
    world.setBlock(1, 64, 1, B.STONE);
    send({ t: 'startBreak', x: 1, y: 64, z: 1 });
    for (let i = 0; i < 150; i++) server.tick();
    send({ t: 'breakBlock', x: 1, y: 64, z: 1 });
    expect(world.getBlock(1, 64, 1)).toBe(B.AIR);
    expect(p.inventory.count('blockbound:cobblestone')).toBe(0);
    world.setBlock(1, 64, 1, B.BEDROCK);
    send({ t: 'startBreak', x: 1, y: 64, z: 1 });
    for (let i = 0; i < 1000; i++) server.tick();
    send({ t: 'breakBlock', x: 1, y: 64, z: 1 });
    expect(world.getBlock(1, 64, 1)).toBe(B.BEDROCK);
  });

  it('rejects out-of-reach and empty targets', () => {
    const { world, send, messages } = setup('creative');
    send({ t: 'breakBlock', x: 30, y: 63, z: 0 });
    expect(world.getBlock(30, 63, 0)).toBe(B.GRASS_BLOCK);
    expect(messages.some((m) => m.t === 'actionRejected' && m.reason === 'out of reach')).toBe(true);
  });

  it('removes plants that lose their support', () => {
    const { world, send } = setup('creative');
    world.setBlock(2, 64, 0, B.POPPY);
    send({ t: 'breakBlock', x: 2, y: 63, z: 0 });
    expect(world.getBlock(2, 64, 0)).toBe(B.AIR);
  });
});

describe('game server: placing', () => {
  it('places against the clicked face and consumes the item in survival', () => {
    const { world, p, send } = setup('survival');
    p.inventory.setSlot(0, { item: 'blockbound:cobblestone', count: 3 });
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.COBBLESTONE);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_EAST });
    expect(world.getBlock(3, 64, 0)).toBe(B.COBBLESTONE);
    expect(p.inventory.get(0)!.count).toBe(1);
  });

  it('does not place inside the player', () => {
    const { world, p, send, messages } = setup('creative');
    p.inventory.setSlot(0, { item: 'blockbound:stone', count: 1 });
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: FACE_UP }); // feet
    expect(world.getBlock(0, 64, 0)).toBe(B.AIR);
    world.setBlock(0, 66, 0, B.DIRT);
    send({ t: 'placeBlock', x: 0, y: 66, z: 0, face: 3 }); // underside, head height
    expect(world.getBlock(0, 65, 0)).toBe(B.AIR);
    // Overlap at the edge of the hitbox: player at x 0.5±0.3 overlaps block x=0 but not x=1.
    send({ t: 'placeBlock', x: 1, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(1, 64, 0)).toBe(B.STONE);
    expect(messages.filter((m) => m.t === 'actionRejected').length).toBe(2);
  });

  it('replaces short grass instead of placing on top of it', () => {
    const { world, p, send } = setup('creative');
    p.inventory.setSlot(0, { item: 'blockbound:sand', count: 1 });
    world.setBlock(3, 64, 0, B.SHORT_GRASS);
    send({ t: 'placeBlock', x: 3, y: 64, z: 0, face: FACE_UP });
    expect(world.getBlock(3, 64, 0)).toBe(B.SAND);
    expect(world.getBlock(3, 65, 0)).toBe(B.AIR);
  });

  it('requires suitable ground for plants and nothing selected does nothing', () => {
    const { world, p, send } = setup('creative');
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.AIR);
    p.inventory.setSlot(0, { item: 'blockbound:dandelion', count: 1 });
    world.setBlock(2, 64, 0, B.STONE);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 65, 0)).toBe(B.AIR);
    send({ t: 'placeBlock', x: 3, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(3, 64, 0)).toBe(B.DANDELION);
  });

  it('keeps placements inside the world height', () => {
    const { world, p, send } = setup('creative');
    p.inventory.setSlot(0, { item: 'blockbound:stone', count: 1 });
    // (Since Stage 12 one builds up to 319; 255 was the top before.)
    for (const [y, goes] of [[255, true], [318, true], [319, false]] as const) {
      p.y = y - 3;
      world.setBlock(2, y, 0, B.STONE);
      send({ t: 'placeBlock', x: 2, y, z: 0, face: FACE_UP });
      expect(world.getBlock(2, y + 1, 0), `on ${y}`).toBe(goes ? B.STONE : B.AIR);
    }
  });
});

describe('game server: inventory & hotbar', () => {
  it('handles hotbar selection, inventory clicks and creative-only packets', () => {
    const { p, send, messages } = setup('survival');
    send({ t: 'selectSlot', slot: 5 });
    expect(p.inventory.selected).toBe(5);
    send({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:bricks', count: 64 } });
    expect(p.inventory.get(0)).toBeNull();
    expect(messages.at(-1)).toMatchObject({ t: 'actionRejected', reason: 'not creative' });
    p.inventory.setSlot(9, { item: 'blockbound:dirt', count: 4 });
    send({ t: 'inventoryClick', slot: 9, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: 2, button: 0, shift: false });
    expect(p.inventory.get(2)!.count).toBe(4);
    expect(messages.at(-1)!.t).toBe('inventory');
  });

  it('pick block selects or creates the block in creative', () => {
    const { p, send } = setup('creative');
    send({ t: 'pickBlock', x: 2, y: 63, z: 0 });
    expect(p.inventory.selectedStack()!.item).toBe('blockbound:grass_block');
  });
});
