import { expect as slowExpect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerInfo } from '../../src/net/wire';
import { BadLine } from '../net/line';
import { WebPlayer } from './online';

/** The server as a process of its own, a bad line to it, the line breaking, and the server restarting while people play. */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 10_000 });
const dir = mkdtempSync(join(tmpdir(), 'bb-e2e-'));
let proc: ChildProcess | null = null, port = 0, line: BadLine, a: WebPlayer, b: WebPlayer, info: ServerInfo;

async function start(): Promise<void> {
  proc = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_FILE: join(dir, 'w.db'), SITE_DIR: 'dist', SIGNUPS_PER_HOUR: '100', CONNECTIONS_PER_IP: '50' } });
  let out = '';
  proc.stdout!.on('data', (d) => { out += d; }); proc.stderr!.on('data', (d) => { out += d; });
  await expect.poll(() => out).toContain('ready on port');
}
const stop = (signal: NodeJS.Signals) => new Promise<number | null>((done) => { proc!.on('exit', (code) => done(code)); proc!.kill(signal); });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const s = createServer();
  await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
  port = (s.address() as AddressInfo).port;
  await new Promise((go) => s.close(go));
  await start();
  line = new BadLine(port);
  await line.open();
  [a, b] = await Promise.all([WebPlayer.open(`http://127.0.0.1:${port}`, 'Near'), WebPlayer.open(`http://127.0.0.1:${line.port}`, 'Far')]);
  await Promise.all([a.signUp(), b.signUp()]);
  info = await a.ask('createServer', { name: 'Shore', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: 'line' });
  await a.joinByCode(info.id);
  await a.playing();
});
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); line?.close(); proc?.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }); });

let spot: [number, number, number];
/** Put a block on the ground nearby, as clicking there would, where the page takes it to be possible at once; gives back where. */
const build = (p: WebPlayer, item: string) => p.page.evaluate((item) => {
  const b = window.__blockbound!, g = b.game!, name = (x: number, y: number, z: number) => b.registry.blockName(g.world.getBlock(x, y, z)), px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), tried: string[] = [];
  g.link!.send({ t: 'creativeSetSlot', slot: 0, stack: { item, count: 1 } });
  g.link!.send({ t: 'selectSlot', slot: 0 });
  g.inventory.slots[0] = { item, count: 1 }; g.inventory.selected = 0; // (as the creative screen does)
  // (Only what the crosshair could be on: the server refuses blocks behind others.)
  const ex = g.physics.x, ey = g.physics.y + 1.62, ez = g.physics.z;
  const seen = (x: number, y: number, z: number) => { for (let i = 1; i < 100; i++) { const f = i / 100; if (name(Math.floor(ex + (x + 0.5 - ex) * f), Math.floor(ey + (y + 1.001 - ey) * f), Math.floor(ez + (z + 0.5 - ez) * f)) !== 'blockbound:air') return false; } return true; };
  for (let r = 1; r <= 3; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (let y = Math.floor(g.physics.y) + 2; y >= g.physics.y - 3; y--) {
    const x = px + dx, z = pz + dz, on = name(x, y, z);
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r || /air|water/.test(on) || name(x, y + 1, z) !== 'blockbound:air' || !seen(x, y, z)) continue;
    g.link!.send({ t: 'placeBlock', x, y, z, face: 2 });
    for (const yy of [y, y + 1]) if (name(x, yy, z) === item) return [x, yy, z] as [number, number, number];
    tried.push(on);
  }
  const round: string[] = [];
  for (let y = Math.floor(g.physics.y) + 2; y >= g.physics.y - 4; y--) round.push(`${y}: ${[-1, 0, 1].map((d) => name(px + d, y, pz + 1).slice(11)).join(' ')}`);
  throw new Error(`Nothing could be put on [${tried}] from ${g.physics.x.toFixed(2)} ${g.physics.y.toFixed(2)} ${g.physics.z.toFixed(2)}, loaded ${g.world.isLoadedAt(px, pz)}, flying ${g.physics.flying}, on ground ${g.physics.onGround}; ${round.join(' | ')}`);
}, item);

test('playing over a line 150 ms long that stalls: one\'s own moves are at once, others look smooth', async () => {
  line.oneWay = 75; line.jitter = 30; line.loss = 0.02; line.stall = 200;
  await b.joinByCode(info.id);
  await b.playing();
  await expect.poll(async () => (await b.sees('Near')) !== null && (await a.sees('Far')) !== null).toBe(true);
  await expect.poll(() => b.page.evaluate(() => window.__blockbound!.online.ping)).toBeGreaterThan(140);
  // Its own steps do not wait for the server.
  const moved = await b.page.evaluate(async () => {
    const g = window.__blockbound!.game!, x = g.physics.x, z = g.physics.z;
    g.yaw = 180; g.pitch = 0; // (inland: the other way lies the water)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    await new Promise((r) => setTimeout(r, 130));
    const d = Math.hypot(g.physics.x - x, g.physics.z - z);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    return d;
  });
  expect(moved).toBeGreaterThan(0.05);
  await b.page.waitForTimeout(1200);
  const [m, s] = [await b.me(), (await a.sees('Far'))!];
  expect(Math.hypot(m.x - s.x, m.z - s.z)).toBeLessThan(0.1); // and stand once the line has caught up
  // A block is there at once where it was put, and for everyone a moment later.
  spot = await build(b, 'blockbound:bookshelf');
  expect(await b.block(...spot)).toBe('blockbound:bookshelf');
  await expect.poll(() => a.block(...spot)).toBe('blockbound:bookshelf');
  await b.page.waitForTimeout(500);
  expect(await b.block(...spot)).toBe('blockbound:bookshelf');
});

test('the line breaks: the page says so, comes back by itself, and the player stands where they stood', async () => {
  const at = await b.me();
  line.cut();
  await expect(b.page.getByTestId('reconnecting')).toBeVisible();
  await expect.poll(async () => (await a.sees('Far')) === null || (await b.page.evaluate(() => !!window.__blockbound!.game))).toBe(true);
  await b.playing();
  const now = await b.me();
  expect(Math.hypot(now.x - at.x, now.y - at.y, now.z - at.z)).toBeLessThan(0.6);
  expect(now.slots[0]?.item).toBe('blockbound:bookshelf');
  await expect.poll(async () => await a.page.evaluate(() => (window.__blockbound!.game!.others as any).players.size)).toBe(1); // no double left behind
});

test('the server restarts while both play: both come back, and the world, too', async () => {
  test.setTimeout(90_000);
  line.oneWay = line.jitter = line.loss = 0;
  const at = await a.me();
  expect(await stop('SIGTERM')).toBe(0);
  await Promise.all([a, b].map((p) => expect(p.page.getByTestId('reconnecting')).toBeVisible()));
  await a.shot('reconnecting');
  await start();
  await Promise.all([a.playing(), b.playing()]);
  const now = await a.me();
  expect(Math.hypot(now.x - at.x, now.y - at.y, now.z - at.z)).toBeLessThan(0.6);
  await expect.poll(() => a.block(...spot)).toBe('blockbound:bookshelf');
  await expect.poll(async () => !!(await a.sees('Far')) && !!(await b.sees('Near'))).toBe(true);
});

test('logged in elsewhere: the first page says so and stays out', async () => {
  const token = await b.page.evaluate(() => localStorage.getItem('blockbound.online')!), other = await WebPlayer.open(`http://127.0.0.1:${line.port}`, 'Far');
  try {
    await other.page.evaluate((t) => localStorage.setItem('blockbound.online', t), token);
    await other.page.reload();
    await other.press('[data-action=multiplayer]');
    await other.page.waitForSelector('[data-screen=net-lobby]');
    await expect(b.page.locator('[data-screen=message]')).toContainText('somewhere else');
  } finally { await other.close(); }
});

test('no server there: said plainly, with a way to try again, and worlds of one\'s own still work', async () => {
  test.setTimeout(90_000);
  await stop('SIGKILL');
  await a.press('[data-screen=net-reconnect] [data-action=cancel]');
  await a.page.waitForSelector('[data-screen=net-offline]', { timeout: 15_000 });
  await expect(a.page.locator('.screen:visible')).toContainText('Worlds in this browser work without it');
  await a.shot('offline');
  await a.press('[data-action=back]');
  await a.press('[data-action=singleplayer]');
  await a.press('[data-action=create]');
  await a.press('[data-screen=create] [data-action=create]');
  await a.page.waitForFunction(() => window.__blockbound?.game?.state === 'playing' && !window.__blockbound.game.link, null, { timeout: 60_000 });
  expect(a.errors.filter((e) => !/ERR_CONNECTION|Failed to load/.test(e))).toEqual([]);
  expect(b.errors.filter((e) => !/ERR_CONNECTION|Failed to load/.test(e))).toEqual([]);
});
