import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as B from '../../src/world/blocks';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import type { Room } from '../../server/room';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** Two players on one server over real connections, in different dimensions of its world. */
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, room: Room, server = '';
const dir = mkdtempSync(join(tmpdir(), 'bb-dim-'));
const nether = () => room.dimensions.get(NETHER.id)!;
/** A stone room high in the Nether, where nothing else is. */
const Y = 60;
const send = (n: NetPlayer, x = 8.5, z = 8.5) => room.dimensions.travel(app.body(n), {
  to: NETHER.id, x, y: Y, z, reach: 1,
  arrive: (there) => {
    if (there.world.getBlock(Math.floor(x), Y - 1, Math.floor(z)) !== B.STONE) for (let dy = -1; dy < 4; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) there.world.setBlock(Math.floor(x) + dx, Y + dy, Math.floor(z) + dz, dy < 0 ? B.STONE : B.AIR);
    return { x, y: Y, z };
  },
});
const back = (n: NetPlayer) => { const s = room.server.spawn; return room.dimensions.travel(app.body(n), { to: OVERWORLD.id, x: s.x, y: s.y, z: s.z, reach: 1, arrive: () => s }); };
const arrived = (n: NetPlayer, id: string) => until(() => !n.away && n.world.dimension.id === id && n.world.isLoadedAt(n.p.x, n.p.z) && !app.body(n).unsettled, 15_000, `arriving in ${id}`);

beforeAll(async () => {
  app = await testApp({ database: join(dir, 'w.db') });
  [a, b] = await Promise.all(['Walker', 'Stayer'].map((n) => NetPlayer.signUp(app.url, n)));
  server = (await a.ask('createServer', { name: 'Two worlds', visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' }, seed: 'two' })).id;
  await a.join(server, { view: 3 });
  await b.join(server, { view: 3 });
  room = app.room(server);
  room.server.mobs.spawning = nether().server.mobs.spawning = false;
  await until(() => a.sees(b) && b.sees(a), 5000, 'both seeing each other');
}, 30_000);
afterAll(async () => { await app.stop(); rmSync(dir, { recursive: true, force: true }); });

describe('dimensions over the network', () => {
  it('carries a player over: another world, and gone from this one', async () => {
    expect(send(a)).toBe(true);
    expect(room.server.players.has(a.info.playerId)).toBe(false);
    await arrived(a, NETHER.id);
    expect(nether().server.players.has(a.info.playerId)).toBe(true);
    expect(a.world.getBlock(8, Y - 1, 8)).toBe(B.STONE);
    expect(a.world.getSkyLight(8, Y, 8)).toBe(0);
    expect(a.of('time').length).toBeGreaterThan(0);
    await until(() => !b.sees(a), 2000, 'the other to lose sight of them');
    expect(a.sees(b)).toBeUndefined();
  });

  it('keeps what they do apart, at the very same spot', async () => {
    const at = { x: 9, y: Y, z: 9 };
    nether().server.world.setBlock(at.x, at.y, at.z, B.DIRT);
    await until(() => a.world.getBlock(at.x, at.y, at.z) === B.DIRT, 2000, 'the block in the Nether');
    expect(b.world.getBlock(at.x, at.y, at.z)).not.toBe(B.DIRT);
    const m = nether().server.mobs.spawn('chicken', 7.5, Y, 7.5);
    const e = nether().server.entities.spawnItem(9.5, Y + 1, 6.5, { item: 'blockbound:diamond', count: 1 })!;
    await until(() => a.mobs.has(m.id) && a.items.has(e.id), 2000, 'the mob and the item');
    await wait(200);
    expect(b.mobs.has(m.id)).toBe(false);
    expect(b.items.has(e.id)).toBe(false);
    m.removed = true;
  });

  it('shares the clock and the difficulty', async () => {
    expect(nether().server.sim.time).toBe(room.server.sim.time);
    const t = room.server.sim.time.game, steps = [room.server.tickCount, nether().server.tickCount];
    await wait(500);
    // One clock, run once a tick, however many ticks a busy machine gets done in that time.
    const n = room.server.tickCount - steps[0];
    expect(n).toBeGreaterThan(2);
    // (Where nobody is it rests.)
    expect([0, n]).toContain(nether().server.tickCount - steps[1]);
    expect(room.server.sim.time.game - t).toBe(n);
    nether().server.setDifficulty('hard');
    expect(room.server.difficulty).toBe('hard');
    await until(() => b.of('difficulty').at(-1)?.difficulty === 'hard', 1000, 'the other to hear of it');
  });

  it('lets two meet over there and come back', async () => {
    send(b, 8.5, 7.5);
    await arrived(b, NETHER.id);
    await until(() => a.sees(b) && b.sees(a), 3000, 'both seeing each other in the Nether');
    // Nobody is up there: the overworld is let go of.
    await until(() => room.server.world.chunkCount === 0, 25_000, 'the empty overworld to unload');
    expect(nether().server.world.chunkCount).toBeGreaterThan(20);
    back(b);
    await arrived(b, OVERWORLD.id);
    expect(b.world.getSkyLight(Math.floor(b.p.x), 200, Math.floor(b.p.z))).toBe(15);
    await until(() => !a.sees(b), 2000, 'losing sight again');
  }, 50_000);

  it('leaves and comes back in the Nether, and in the middle of the way', async () => {
    await a.leave();
    await a.join(server, { view: 3 });
    expect(a.info.dimension).toBe(NETHER.id);
    await until(() => a.world.getBlock(9, Y, 9) === B.DIRT, 1000, 'the block they left there'); // changes since a chunk was packed follow it
    const at = { ...a.p };
    // (On the way for as long as it takes the server to notice.)
    const chunks = room.dimensions.main.chunks, around = chunks.around;
    chunks.around = () => false;
    back(a);
    a.cut();
    await until(() => !room.seats.has(a.info.playerId), 3000, 'the server to notice').finally(() => { chunks.around = around; });
    expect(room.dimensions.of(a.info.playerId)).toBeUndefined();
    a = await a.again(app.url);
    await a.join(server, { view: 3 });
    expect(a.info.dimension).toBe(NETHER.id); // they never got there
    expect(a.p.x).toBeCloseTo(at.x, 1);
  }, 30_000);

  it('dies there and wakes up where the world begins', async () => {
    const p = app.body(a);
    p.inventory.add('blockbound:diamond', 3);
    p.unsettled = 0;
    nether().server.damage(p, 1000, 'generic');
    expect(p.stats.dead).toBe(true);
    await until(() => a.stats?.dead, 2000, 'hearing of it');
    a.now({ t: 'respawn' });
    a.now({ t: 'respawn' });
    await arrived(a, OVERWORLD.id);
    expect(app.body(a).stats.dead).toBe(false);
    expect(app.body(a).inventory.slots.every((s) => s?.item !== 'blockbound:diamond')).toBe(true);
    // They lie where it happened.
    const lying = [...nether().server.world.allChunks()].length ? [...nether().server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:diamond').reduce((n, e) => n + e.stack.count, 0) : 0;
    expect(lying).toBeGreaterThanOrEqual(3);
  }, 30_000);

  it('is all there after the server was restarted, with players in both', async () => {
    send(a);
    await arrived(a, NETHER.id);
    nether().server.world.setBlock(6, Y, 6, B.OBSIDIAN);
    app.body(a).spawnPoint = null;
    const [ta, tb] = [a, b];
    await app.stop();
    app = await testApp({ database: join(dir, 'w.db') });
    a = await ta.again(app.url); b = await tb.again(app.url);
    await a.join(server, { view: 3 });
    await b.join(server, { view: 3 });
    room = app.room(server);
    expect([a.info.dimension, b.info.dimension]).toEqual([NETHER.id, OVERWORLD.id]);
    expect(a.world.getBlock(6, Y, 6)).toBe(B.OBSIDIAN);
    await until(() => a.world.getBlock(9, Y, 9) === B.DIRT, 1000, 'the block they left there'); // changes since a chunk was packed follow it
    expect(b.world.getBlock(6, Y, 6)).not.toBe(B.OBSIDIAN);
  }, 40_000);
});
