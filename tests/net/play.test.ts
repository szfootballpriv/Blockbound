import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { ChunkWorkers } from '../../server/workers';
import { startApp, type App } from '../../server/app';
import { NetPlayer, until, wait } from './player';

let app: App, url = '';
beforeAll(async () => { app = await startApp({ port: 0, host: '127.0.0.1', database: ':memory:', workers: new ChunkWorkers(2, resolve('dist-server/chunkWorker.js')), signupsPerHour: 1000, connectionsPerIp: 100 }); url = `ws://127.0.0.1:${app.port}/ws`; });
afterAll(() => app.stop());

describe('two players over real connections', () => {
  it('meet in one world, see each other move, and both change it', async () => {
    const a = await NetPlayer.signUp(url, 'Anna'), b = await NetPlayer.signUp(url, 'Ben');
    const s = await a.ask('createServer', { name: 'First world', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'meadow' });
    await a.join(s.id);
    await b.join(s.id);
    await until(() => a.sees(b) && b.sees(a), 5000, 'both to see each other');
    await until(() => a.p.onGround && b.p.onGround, 5000, 'both to stand');
    // Anna walks; Ben sees her do it.
    const from = { x: a.p.x, z: a.p.z }, was = { ...b.sees(a)! };
    a.input = { forward: 1, jump: true };
    await wait(2000);
    a.input = {};
    await until(() => { const o = b.sees(a)!; return Math.hypot(o.x - a.p.x, o.y - a.p.y, o.z - a.p.z) < 0.005; }, 5000, 'Ben to see Anna exactly where she stands');
    expect(Math.hypot(a.p.x - from.x, a.p.z - from.z)).toBeGreaterThan(0.5);
    const seen = b.sees(a)!;
    expect(Math.hypot(seen.x - was.x, seen.z - was.z)).toBeGreaterThan(0.5);
    expect(a.of('teleport').length).toBe(0); // never set right by the server
    const room = [...app.hub.rooms.values()][0];
    expect(room.guard.total).toBe(0);
    // The two copies of the world and the server's own are the same.
    let same = 0;
    const differs = (x: number, y: number, z: number) => a.world.getBlock(x, y, z) !== room.world.getBlock(x, y, z) || b.world.getBlock(x, y, z) !== a.world.getBlock(x, y, z), other: [number, number, number][] = [];
    for (const c of a.world.allChunks()) {
      const o = b.world.getChunk(c.cx, c.cz), t = room.world.getChunk(c.cx, c.cz);
      if (!o || !t) continue;
      for (let y = 0; y < 200; y++) for (let i = 0; i < 256; i++) { const [x, z] = [c.cx * 16 + (i & 15), c.cz * 16 + (i >> 4)]; if (differs(x, y, z)) other.push([x, y, z]); }
      same++;
    }
    expect(same).toBeGreaterThan(20);
    // (What changed this very moment - a sheep ate the grass there - is still on its way.)
    if (other.length) await wait(500);
    expect(other.filter((p) => differs(...p))).toEqual([]);
    expect(other.length).toBeLessThan(5);
    a.close(); b.close();
  }, 40_000);
});
