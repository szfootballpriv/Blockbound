import { afterEach, describe, expect, it } from 'vitest';
import { RoomChunks } from '../../server/roomChunks';
import { ChunkWorkers } from '../../server/workers';
import { OVERWORLD } from '../../src/world/dimensions';
import { World } from '../../src/world/World';
import { CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';
import { field } from './fighters';

/** Land beyond what a server gives everybody: only to be looked at, and only while it has time and room for it. */
const budget = RoomChunks.budget;
afterEach(() => { RoomChunks.budget = budget; });
const within = (r: number) => { let n = 0; for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (x * x + z * z <= (r + 0.5) ** 2) n++; return n; };

describe('land far off', () => {
  const setup = () => {
    const world = new World(OVERWORLD), workers = new ChunkWorkers(0, 'none'), chunks = new RoomChunks(world, workers, { dimension: OVERWORLD.id, seed: 7, generator: CURRENT_GENERATOR }, new Set(), async () => null);
    let t = 0;
    chunks.base = 1;
    const go = async (n = 80) => { for (let i = 0; i < n; i++) { chunks.tick(++t); await new Promise((r) => setImmediate(r)); } };
    return { world, chunks, go };
  };
  it('comes only while there is time for it, and what is near comes in any case', async () => {
    const { chunks, go } = setup();
    chunks.easy = false;
    chunks.add('a', 8, 8, 3, { chunk: () => undefined, ready: () => true });
    await go();
    expect(chunks.sentTo('a')).toBe(within(1));
    expect(chunks.whole('a')).toBe(true);
    chunks.easy = true;
    await go();
    expect(chunks.sentTo('a')).toBe(within(3));
    // Asked for less again: what is farther is taken away.
    chunks.move('a', 8, 8, 1);
    await go(25);
    expect(chunks.sentTo('a')).toBeLessThanOrEqual(within(3));
    chunks.close();
  }, 30_000);

  it('stops where there is no room, and gives way when others need theirs', async () => {
    const { world, chunks, go } = setup();
    RoomChunks.budget = 20;
    chunks.add('a', 8, 8, 5, { chunk: () => undefined, ready: () => true });
    await go();
    expect(world.chunkCount).toBeGreaterThanOrEqual(20); expect(world.chunkCount).toBeLessThan(24);
    // Another one, far away, gets all that is near them.
    chunks.add('b', 5000, 8, 5, { chunk: () => undefined, ready: () => true });
    await go();
    expect(chunks.whole('b')).toBe(true);
    expect(chunks.whole('a')).toBe(true);
    chunks.close();
  }, 30_000);

  it('is there to be looked at: nobody moves in it, and it takes no place from animals near by', () => {
    const f = field(), { server, world } = f;
    world.awake = 1;
    const far = server.spawnMob('cow', f.a.p.x + 30, 64, f.a.p.z), near = server.spawnMob('cow', f.a.p.x + 4, 64, f.a.p.z);
    const age = far.age, was = near.age;
    f.run(20);
    expect(far.age).toBe(age);
    expect(near.age).toBeGreaterThan(was);
    world.awake = 8;
    f.run(20);
    expect(far.age).toBeGreaterThan(age);
  });
});
