import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { MENU_SLOT_BASE, type ClientMessage } from '../../src/game/protocol';
import { InputState } from '../../src/input/InputState';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';
import { World } from '../../src/world/World';
import { FLAT, FLAT_TOP, MIN_Y, SEA_LEVEL, isFlat, seaLevelOf } from '../../src/world/constants';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import { CURRENT_GENERATOR, createGenerator } from '../../src/world/gen/TerrainGenerator';
import { hashSections } from './helpers';

const S = (item: string, count = 1) => ({ item: `blockbound:${item}`, count });
const SUPER = CURRENT_GENERATOR + FLAT;

function superflat(radius = 3) {
  const g = createGenerator(OVERWORLD.id, 5, SUPER), world = new World(OVERWORLD, seaLevelOf(SUPER));
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) { const r = g.generate(cx, cz), c = new Chunk(cx, cz, r.sections, r.biomes); c.relight(); world.addChunk(c); }
  const server = new GameServer(world, { seed: 5 });
  const p = createServerPlayer({ id: 'p', x: 0.5, y: MIN_Y + 4, z: 0.5, gameMode: 'survival', send: () => undefined });
  p.onGround = true; server.addPlayer(p);
  return { world, server, p, send: (m: ClientMessage) => server.handle('p', m) };
}

describe('a superflat world', () => {
  it('is bedrock, two of dirt and grass, the same everywhere and for every seed', () => {
    for (const [seed, cx, cz] of [[1, 0, 0], [99, -7, 12], [-4, 3000, -3000]]) {
      const c = createGenerator(OVERWORLD.id, seed, SUPER).generate(cx, cz), w = new World();
      w.addChunk(new Chunk(cx, cz, c.sections, c.biomes));
      const at = (y: number) => w.getBlock(cx * 16 + 5, y, cz * 16 + 9);
      expect([0, 1, 2, 3, 4, 63].map((y) => at(MIN_Y + y))).toEqual([B.BEDROCK, B.DIRT, B.DIRT, B.GRASS_BLOCK, B.AIR, B.AIR]);
      expect(new Set(c.biomes).size).toBe(1);
    }
  });

  it('has the usual Nether, and no other world is one', () => {
    const nether = (v: number) => hashSections(createGenerator(NETHER.id, 7, v).generate(2, 3).sections);
    expect(nether(SUPER)).toBe(nether(CURRENT_GENERATOR));
    expect([undefined, 1, 2, 3].some(isFlat)).toBe(false);
    expect([undefined, 1, 3].map(seaLevelOf)).toEqual([SEA_LEVEL, SEA_LEVEL, SEA_LEVEL]);
  });

  it('puts a new player on the grass', () => {
    const { server } = superflat();
    expect(server.findSpawnPoint(0, 0).y).toBe(MIN_Y + FLAT_TOP + 1);
  });

  it('has monsters by night, on top of it', () => {
    const { server } = superflat(6), seen = new Set<string>();
    server.sim.time.day = 18000;
    const monsters = () => ['zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'witch', 'zombie_villager'].filter((t) => seen.has(t)).length;
    for (let i = 0; i < 1500 && monsters() < 2; i++) { server.tick(); for (const m of server.mobs.mobs.values()) { seen.add(m.type); expect(m.y).toBeGreaterThan(MIN_Y + FLAT_TOP); } }
    expect(monsters()).toBeGreaterThan(1);
  }, 20_000);
});

describe('shift-click on what was made', () => {
  const craft = (fill: (slots: ReturnType<typeof superflat>['p']['inventory']['slots']) => void) => {
    const s = superflat(1); fill(s.p.inventory.slots);
    s.send({ t: 'openInventory' });
    s.p.menu!.slots[1] = S('oak_log', 2); (s.p.menu as unknown as { refresh?(): void }).refresh?.();
    s.p.inventory.cursor = S('oak_log'); s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true });
    return s.p.inventory.slots.map((x, i) => (x?.item === 'blockbound:oak_planks' ? [i, x.count] : null)).filter(Boolean);
  };
  it('fills the first free place of the hotbar', () => {
    expect(craft(() => undefined)).toEqual([[0, 12]]);
    expect(craft((s) => { s[0] = S('stone'); s[1] = S('dirt'); s[3] = S('sand'); })).toEqual([[2, 12]]);
  });
  it('joins a stack of the same first, and goes to the front of the bag when the hotbar is full', () => {
    expect(craft((s) => { s[5] = S('oak_planks', 60); })).toEqual([[0, 8], [5, 64]]);
    expect(craft((s) => { for (let i = 0; i < 9; i++) s[i] = S('stone'); })).toEqual([[9, 12]]);
  });
});

describe('switched-on sneaking and sprinting', () => {
  it('last through a menu and end with a life', () => {
    const i = new InputState();
    i.sneakOn = i.sneak = i.sprintOn = i.sprint = i.jump = true;
    i.releaseAll();
    expect([i.sneak, i.sprint, i.jump]).toEqual([true, true, false]);
    i.resetToggles();
    expect([i.sneak, i.sprint]).toEqual([false, false]);
  });
});
