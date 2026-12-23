import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as B from '../../src/world/blocks';
import { OVERWORLD } from '../../src/world/dimensions';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** Sound between players, over real connections, and the site handing out music in stretches. */
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, c: NetPlayer, server = '', site = '', X = 0, Z = 0;
const Y = 200, over = () => app.room(server).dimensions.get(OVERWORLD.id)!.server;
const names = (n: NetPlayer) => n.got.flatMap((m) => (m.t === 'sound' ? [m.name as string] : []));

beforeAll(async () => {
  site = mkdtempSync(join(tmpdir(), 'bb-site-')); mkdirSync(join(site, 'assets'));
  writeFileSync(join(site, 'index.html'), '<!doctype html>'); writeFileSync(join(site, 'assets', 'piece.mp3'), Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251)));
  app = await testApp({ site });
  [a, b, c] = await Promise.all(['Loud', 'Near', 'Away'].map((n) => NetPlayer.signUp(app.url, n)));
  server = (await a.ask('createServer', { name: 'Ears', visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' }, seed: 'ears' })).id;
  for (const p of [a, b, c]) await p.join(server, { view: 3 });
  over().mobs.spawning = false;
  const { x, z } = app.body(a); X = Math.floor(x); Z = Math.floor(z);
  for (let i = -4; i <= 40; i++) for (let j = -4; j <= 4; j++) over().world.setBlock(X + i, Y - 1, Z + j, B.STONE);
  [0, 3, 38].forEach((d, i) => over().teleport(app.body([a, b, c][i]), X + d + 0.5, Y, Z + 2.5));
  await until(() => [a, b, c].every((p) => p.p.y > Y - 1 && p.p.y < Y + 1), 8000, 'the platform');
}, 40_000);
afterAll(async () => { await app.stop(); rmSync(site, { recursive: true, force: true }); });

describe('what others do is heard by those near, once', () => {
  it('a chest opens and closes for everyone within sixteen blocks, with its place, and for nobody further off', async () => {
    over().world.setBlock(X + 1, Y, Z, blockId('chest'));
    await wait(200);
    for (const p of [a, b, c]) p.got.length = 0;
    a.now({ t: 'placeBlock', x: X + 1, y: Y, z: Z, face: 4 });
    await until(() => [a, b].every((p) => names(p).includes('block.chest.open')), 3000, 'the lid');
    const m = b.got.find((g) => g.t === 'sound' && g.name === 'block.chest.open') as { x: number; y: number; z: number };
    expect(Math.hypot(m.x - X - 1.5, m.y - Y - 0.5, m.z - Z - 0.5)).toBeLessThan(1);
    b.now({ t: 'placeBlock', x: X + 1, y: Y, z: Z, face: 4 });
    await wait(300);
    a.now({ t: 'closeInventory' });
    await wait(300);
    expect(names(b).filter((n) => n.startsWith('block.chest'))).toEqual(['block.chest.open']); // someone still looks in
    b.now({ t: 'closeInventory' });
    await until(() => names(a).includes('block.chest.close'), 3000, 'the lid falling');
    expect(names(b).filter((n) => n.startsWith('block.chest'))).toEqual(['block.chest.open', 'block.chest.close']);
    expect(names(c)).toEqual([]);
  });
  it('a player cannot make the server play sounds for others', async () => {
    b.got.length = 0;
    a.now({ t: 'sound', name: 'entity.ghast.warn', x: X, y: Y, z: Z } as never);
    await wait(400);
    expect(names(b)).toEqual([]);
  });
});

describe('the site and its music', () => {
  const get = (range?: string) => fetch(`http://127.0.0.1:${app.port}/assets/piece.mp3`, range ? { headers: { Range: range } } : {});
  it('gives all of a piece, or the stretch asked for', async () => {
    const whole = await get();
    expect([whole.status, whole.headers.get('content-type'), whole.headers.get('accept-ranges')]).toEqual([200, 'audio/mpeg', 'bytes']);
    expect((await whole.arrayBuffer()).byteLength).toBe(1000);
    for (const [ask, from, to] of [['bytes=0-1', 0, 1], ['bytes=300-', 300, 999], ['bytes=990-5000', 990, 999], ['bytes=-10', 990, 999]] as const) {
      const r = await get(ask), body = new Uint8Array(await r.arrayBuffer());
      expect([r.status, r.headers.get('content-range'), body.length, body[0]], ask).toEqual([206, `bytes ${from}-${to}/1000`, to - from + 1, from % 251]);
    }
    expect((await get('bytes=2000-')).status).toBe(416);
  });
});

function blockId(n: string): number { return B.BLOCKS.find((d) => d.name === `blockbound:${n}`)!.id; }
