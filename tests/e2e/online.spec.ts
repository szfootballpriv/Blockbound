import { expect as slowExpect, test } from '@playwright/test';
import type { Room } from '../../server/room';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people with a browser each, on one real server: what a survival world is like together. */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 8000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer, room: Room, X = 0, Z = 0;
const Y = 150;
const body = (p: WebPlayer) => [...room.server.players.values()].find((x) => x.name === p.name)!;
const place = (p: WebPlayer, x: number, y: number, z: number) => room.server.teleport(body(p), x, y, z);
const give = (p: WebPlayer, item: string, count = 1) => { const s = body(p); s.inventory.add(item, count); s.sent.invDirty = true; };
const count = (p: WebPlayer, item: string) => p.me().then((m) => m.slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0));
/** Select what holds `item`. */
const hold = async (p: WebPlayer, item: string) => {
  await expect.poll(() => count(p, item)).toBeGreaterThan(0);
  const i = (await p.me()).slots.findIndex((s) => s?.item === item);
  await p.page.keyboard.press(`Digit${i + 1}`);
  await expect.poll(async () => (await p.me()).selected).toBe(i);
};
const apart = async () => { place(a, X - 1.5, Y, Z + 0.5); place(b, X + 2.5, Y, Z + 0.5); await expect.poll(async () => { const m = await a.me(), n = await b.me(); return m.y === Y && n.y === Y && Math.abs(m.x - X + 1.5) < 0.1 && Math.abs(n.x - X - 2.5) < 0.1; }).toBe(true); };
/** Each browser shows its player what the server says they have. */
const agree = async () => { for (const p of [a, b]) await expect.poll(async () => JSON.stringify((await p.me()).slots)).toBe(JSON.stringify(body(p).inventory.slots.map((i) => (i ? { item: i.item, count: i.count } : null)))); };
const lock = async (p: WebPlayer) => { await p.page.bringToFront(); await p.page.mouse.move(480, 300); await p.page.waitForTimeout(60); if (await p.page.evaluate(() => !document.pointerLockElement)) { await p.page.mouse.click(480, 300); await expect.poll(() => p.page.evaluate(() => !!document.pointerLockElement)).toBe(true); } };

test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await onlineApp();
  [a, b] = await Promise.all([WebPlayer.open(app.web, 'Alice'), WebPlayer.open(app.web, 'Bob')]);
});
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('accounts, a server made on the screen, and two browsers on it', async () => {
  await Promise.all([a.signUp(), b.signUp()]);
  await a.press('[data-action=create]');
  await a.page.fill('input[name=name]', 'Our Island');
  await a.page.fill('input[name=seed]', 'together');
  await a.press('[data-pick=visibility]');
  await a.press('[data-screen=net-create] [data-action=create]');
  await expect(a.page.getByTestId('server-name')).toHaveText('Our Island');
  const code = (await a.page.getByTestId('server-code').textContent())!;
  await a.press('[data-screen=net-server] [data-action=join]');
  await a.playing();
  // The other finds it in the list, with who is really there.
  await b.press('[data-tab=servers]');
  const entry = b.page.locator('[data-server]');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Our Island');
  await expect(entry).toContainText('1/8');
  await entry.click();
  await b.press('[data-foot] [data-action=join]');
  await b.playing();
  room = app.room(code.replace('-', ''));
  expect(room.server.players.size).toBe(2);
  room.server.mobs.spawning = false;
  for (const m of [...room.server.mobs.mobs.values()]) room.server.mobs.remove(m);
  room.server.setDayTime(3000);
  const at = await a.me();
  X = Math.floor(at.x); Z = Math.floor(at.z);
  for (let z = -7; z <= 7; z++) for (let x = -7; x <= 7; x++) room.world.setBlock(X + x, Y - 1, Z + z, B.STONE);
  await expect.poll(() => a.block(X, Y - 1, Z)).toBe('blockbound:stone');
  await apart();
  await expect(a.page.getByTestId('chat-log')).toContainText('Bob joined the game');
  await expect.poll(async () => (await a.sees('Bob'))?.x).toBeCloseTo(X + 2.5, 1);
  await expect.poll(async () => (await b.sees('Alice'))?.x).toBeCloseTo(X - 1.5, 1);
});

test('each sees the other walk, sneak and stop where they really are', async () => {
  await lock(a);
  await a.look(0, 0);
  const from = (await b.sees('Alice'))!;
  await a.page.keyboard.down('KeyW');
  await expect.poll(async () => (await b.sees('Alice'))!.z, { intervals: [50] }).toBeLessThan(from.z - 1);
  await a.page.keyboard.up('KeyW');
  await a.page.keyboard.down('ShiftLeft');
  await expect.poll(async () => ((await b.sees('Alice'))!.flags & 2) !== 0 || body(a).sneaking).toBe(true);
  await a.page.keyboard.up('ShiftLeft');
  await a.page.waitForTimeout(700);
  const m = await a.me(), s = (await b.sees('Alice'))!, r = body(a);
  expect(Math.hypot(m.x - s.x, m.y - s.y, m.z - s.z)).toBeLessThan(0.05);
  expect(Math.hypot(m.x - r.x, m.y - r.y, m.z - r.z)).toBeLessThan(0.01);
  await apart();
});

test('one builds, the other sees it and takes it down; nobody has the other\'s things', async () => {
  give(a, 'blockbound:cobblestone', 8);
  give(b, 'blockbound:iron_pickaxe');
  await lock(a);
  await hold(a, 'blockbound:cobblestone');
  await a.look(-90, -39); // down at the floor in front, towards Bob
  await a.page.waitForTimeout(150);
  await a.page.mouse.click(480, 300, { button: 'right' });
  await expect.poll(() => b.block(X, Y, Z)).toBe('blockbound:cobblestone');
  expect(await count(a, 'blockbound:cobblestone')).toBe(7);
  expect(await count(b, 'blockbound:cobblestone')).toBe(0);
  expect(await count(a, 'blockbound:iron_pickaxe')).toBe(0);
  place(a, X - 5.5, Y, Z + 0.5); // out of reach of what comes out
  await lock(b);
  await hold(b, 'blockbound:iron_pickaxe');
  await b.look(90, -30);
  await b.page.mouse.down();
  // Let go at once: whoever holds on goes on to the floor behind it, and that is cobblestone too.
  await expect.poll(() => room.world.getBlock(X, Y, Z), { intervals: [20] }).toBe(B.AIR);
  if (process.env.HOLD_ON) await b.page.waitForTimeout(1200);
  await b.page.mouse.up();
  await expect.poll(() => a.block(X, Y, Z)).toBe('blockbound:air');
  let floor = 0;
  for (let z = -7; z <= 7; z++) for (let x = -7; x <= 7; x++) if (room.world.getBlock(X + x, Y - 1, Z + z) === B.STONE) floor++;
  if (process.env.HOLD_ON) console.log('FLOOR', floor, 'of 225'); else expect(floor).toBe(225);
  expect(room.world.getBlock(X, Y, Z)).toBe(B.AIR);
  // What came out can be picked up once.
  place(b, X + 0.5, Y, Z + 0.5);
  await expect.poll(() => count(b, 'blockbound:cobblestone')).toBe(1);
  expect(await count(a, 'blockbound:cobblestone')).toBe(7);
  await agree();
  expect((await a.me()).wrong + (await b.me()).wrong).toBe(0);
  await apart();
});

test('a chest both have open shows both the same', async () => {
  room.world.setBlock(X, Y, Z, B.blockByName('blockbound:chest')!.id);
  await expect.poll(() => a.block(X, Y, Z)).toBe('blockbound:chest');
  for (const [p, yaw] of [[a, -90], [b, 90]] as const) {
    await lock(p);
    await p.look(yaw, -35);
    await p.page.waitForTimeout(150);
    await p.page.mouse.click(480, 300, { button: 'right' });
    await p.page.waitForSelector(`[data-slot="${MENU_SLOT_BASE}"]`);
  }
  // Alice puts her cobblestone in with a shift click; Bob sees it come, and takes it.
  const slot = (await a.me()).slots.findIndex((s) => s?.item === 'blockbound:cobblestone');
  await a.page.click(`.inv-slot[data-slot="${slot}"]`, { modifiers: ['Shift'] });
  await expect(b.page.locator(`[data-slot="${MENU_SLOT_BASE}"] img`)).toHaveCount(1);
  await b.page.click(`[data-slot="${MENU_SLOT_BASE}"]`, { modifiers: ['Shift'] });
  await expect(a.page.locator(`[data-slot="${MENU_SLOT_BASE}"] img`)).toHaveCount(0);
  expect(await count(b, 'blockbound:cobblestone')).toBe(8);
  expect(await count(a, 'blockbound:cobblestone')).toBe(0);
  await agree();
  for (const p of [a, b]) await p.page.keyboard.press('Escape');
  await expect.poll(async () => (await a.me()).state + (await b.me()).state).toBe('playingplaying');
  room.world.setBlock(X, Y, Z, B.AIR);
});

test('the same monster for both: both hurt it, and it dies for both', async () => {
  for (const p of [a, b]) give(p, 'blockbound:stone_sword');
  await hold(a, 'blockbound:stone_sword'); await hold(b, 'blockbound:stone_sword');
  await apart();
  const m = room.server.spawnMob('husk', X + 0.5, Y, Z + 0.5)!; // (a zombie would burn in the sun between two blows)
  m.noAi = true;
  await expect.poll(async () => (await a.mobs()).some((x) => x.id === m.id) && (await b.mobs()).some((x) => x.id === m.id)).toBe(true);
  const strike = async (p: WebPlayer, yaw: number) => { await lock(p); await p.look(yaw, -10); await p.page.waitForTimeout(750); const h = m.health; await p.page.mouse.click(480, 300); await expect.poll(() => m.health, { timeout: 4000 }).toBeLessThan(h); m.x = X + 0.5; m.z = Z + 0.5; };
  await strike(a, -90);
  await strike(b, 90);
  for (let i = 0; i < 6 && m.health > 0; i++) await strike(i % 2 ? b : a, i % 2 ? 90 : -90);
  expect(m.health).toBe(0);
  await expect.poll(async () => [...(await a.mobs()), ...(await b.mobs())].filter((x) => x.id === m.id).length).toBe(0);
});

test('fighting each other: hearts, hurt, death and coming back', async () => {
  await apart();
  place(b, X, Y, Z + 0.5);
  await a.page.waitForTimeout(400);
  await lock(a);
  await a.look(-90, -10);
  const strike = async () => { const h = body(b).stats.health; await a.page.waitForTimeout(700); await a.page.mouse.click(480, 300); await expect.poll(() => body(b).stats.health, { timeout: 4000 }).toBeLessThan(h); };
  await strike();
  await expect.poll(async () => (await b.me()).stats.health).toBeLessThan(20);
  await expect.poll(async () => Math.abs((await a.sees('Bob'))!.x - (await b.me()).x)).toBeLessThan(0.1); // knocked back, for both alike
  await b.page.waitForTimeout(600); // until he has come to rest
  body(b).stats.health = 2;
  place(b, X, Y, Z + 0.5);
  await a.page.waitForTimeout(700);
  await a.page.mouse.click(480, 300);
  await b.page.waitForSelector('[data-respawn]');
  await expect(a.page.getByTestId('chat-log')).toContainText('Bob was slain by Alice');
  await b.page.waitForTimeout(1100); // the button waits a second (vanilla)
  await b.press('[data-respawn]');
  await expect.poll(async () => (await b.me()).state).toMatch(/playing|paused/);
  // With player combat off, blows do nothing.
  await a.ask('editServer', { id: room.id, rules: { mode: 'survival', difficulty: 'normal', pvp: false, keepInventory: false } });
  await apart();
  place(b, X, Y, Z + 0.5);
  body(b).stats.health = 20;
  await a.page.waitForTimeout(900);
  await a.look(-90, -10);
  await a.page.mouse.click(480, 300);
  await a.page.waitForTimeout(400);
  expect(body(b).stats.health).toBe(20);
});

test('the menu does not stop the world, and a page in the background keeps going', async () => {
  await a.page.evaluate(() => window.__blockbound!.pause());
  await a.page.waitForSelector('[data-screen=pause]');
  const t = room.server.sim.time.day, up = Y + 3;
  place(a, X - 1.5, up, Z + 0.5);
  const alice = [...room.server.players.values()].find((p) => p.name === 'Alice')!;
  expect(alice.y).toBe(up);
  await expect.poll(() => alice.y).toBeCloseTo(Y, 2); // she falls, with the menu open
  expect(room.server.sim.time.day).toBeGreaterThan(t + 5);
  await expect.poll(async () => (await b.sees('Alice'))!.y).toBeCloseTo(Y, 2);
  await a.press('[data-action=players]');
  await expect(a.page.getByTestId('players')).toContainText('Bob');
  await a.press('[data-action=back]');
  await a.press('[data-action=resume]');
});

test('nothing went wrong in either page', () => { expect(a.errors).toEqual([]); expect(b.errors).toEqual([]); });
