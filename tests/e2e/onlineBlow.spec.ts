import { expect as slowExpect, test } from '@playwright/test';
import type { Room } from '../../server/room';
import { BadLine } from '../net/line';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Someone far from the server fights: what their blows do shows at once, once, and is what the server makes of it. */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 10_000 });
/** To the server and back, at least (ms); what shows sooner has not waited for it. */
const ROUND = 400, SOON = 250;
let app: OnlineApp, line: BadLine, a: WebPlayer, b: WebPlayer, room: Room, id = '', Y = 0;
const body = (p: WebPlayer) => [...room.server.players.values()].find((x) => x.name === p.name)!;
const lock = async (p: WebPlayer) => { await p.page.bringToFront(); await p.page.mouse.move(480, 300); await p.page.waitForTimeout(60); if (await p.page.evaluate(() => !document.pointerLockElement)) { await p.page.mouse.click(480, 300); await expect.poll(() => p.page.evaluate(() => !!document.pointerLockElement)).toBe(true); } };

test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await onlineApp();
  line = new BadLine(app.port);
  await line.open();
  [a, b] = await Promise.all([WebPlayer.open(`http://127.0.0.1:${line.port}`, 'Far'), WebPlayer.open(app.web, 'Near')]);
  await Promise.all([a.signUp(), b.signUp()]);
  id = (await b.ask('createServer', { name: 'Ring', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal', pvp: true, keepInventory: true }, seed: 'ring', flat: true })).id;
  await b.joinByCode(id);
  await b.playing();
  room = app.hub.rooms.get(id)!;
  // (No horses and chickens that wander into the blow.)
  room.server.mobs.spawning = false; room.server.mobs.plenty = 0;
  for (const m of [...room.server.mobs.mobs.values()]) room.server.mobs.remove(m);
  line.oneWay = ROUND / 2; line.jitter = 15;
  await a.joinByCode(id);
  await a.playing();
  Y = body(b).y;
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.online.ping)).toBeGreaterThan(ROUND * 0.9);
});
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); line?.close(); await app?.stop(); });

interface Seen { /** When it first flashed red, and first had moved (ms after the click). */ flash: number; moved: number; /** How far it came, the way it was pushed, and how much of that it went back again. */ far: number; back: number; told: string[]; x: number; z: number; way?: string }
/** A real click, and what the page shows of whoever it meets, frame by frame. */
async function strike(who: { name: string } | { mob: number }): Promise<Seen> {
  await a.page.evaluate((who) => {
    const g = window.__blockbound!.game!, link = g.link as any, r = 'mob' in who ? (g.mobs as any).mobs.get(who.mob) : [...(g.others as any).players.values()].find((r: any) => r.name === who.name);
    const rec: any = (window as any).rec = { hit: 0, from: r.z, frames: [], told: [], done: false }, receive = link.game.receive;
    addEventListener('mousedown', () => { rec.hit = performance.now(); }, { once: true, capture: true });
    link.game.receive = (m: any) => { if ((m.t === 'fx' && /^attack/.test(m.kind)) || ((m.t === 'playerEvent' || m.t === 'mobEvent') && /hurt|crit/.test(m.event))) rec.told.push(m.event ?? m.kind); receive(m); };
    const look = () => { if (rec.done) { link.game.receive = receive; return; } rec.frames.push([performance.now(), r.x, r.z, r.hurtTime]); requestAnimationFrame(look); };
    look();
  }, who);
  await a.page.mouse.click(480, 300);
  await a.page.waitForTimeout(2200);
  return a.page.evaluate(() => {
    const rec = (window as any).rec, after = rec.frames.filter((f: number[]) => f[0] > rec.hit), when = (is: (f: number[]) => boolean) => { const f = after.find(is); return f ? f[0] - rec.hit : Infinity; };
    rec.done = true;
    let far = 0, back = 0;
    for (const f of after) { const d = rec.from - f[2]; far = Math.max(far, d); back = Math.max(back, far - d); }
    const last = after.at(-1);
    // The way it went, picture by picture, should it have come back.
    const way = back > 0.1 ? after.filter((f: number[]) => f[0] < rec.hit + 1600).map((f: number[]) => `${Math.round(f[0] - rec.hit)}:${(rec.from - f[2]).toFixed(2)}`).join(' ') : undefined;
    return { flash: when((f) => f[3] > 0), moved: when((f) => rec.from - f[2] > 0.05), far, back, told: rec.told, x: last[1], z: last[2], way };
  });
}
/** Face to face, two blocks apart, at rest. */
async function face(): Promise<void> {
  const near = (n: number) => Math.round(n * 10) / 10;
  // (Twice: on the way there the one may brush the other, who then stands a little off.)
  for (let i = 0; i < 2; i++) {
    for (const [p, z] of [[a, 8.5], [b, 6.5]] as const) { body(p).stats.health = 20; body(p).stats.food = 10; /* (too hungry to heal meanwhile) */ room.server.teleport(body(p), 8.5, Y, z); }
    await a.page.waitForTimeout(ROUND * 2);
    // Wherever that is: they are seen where they are.
    await expect.poll(async () => { const s = await a.sees('Near'), n = body(b); return s ? Math.hypot(s.x - n.x, s.z - n.z) : 9; }).toBeLessThan(0.01);
  }
  await expect.poll(async () => { const m = await a.me(), s = await a.sees('Near'); return [near(m.x), near(m.z), m.state, s && near(s.x), s && near(s.z), s && s.hurt > 0]; }).toEqual([8.5, 8.5, 'playing', 8.5, 6.5, false]);
  await lock(a);
  await a.look(0, -10);
  await a.page.waitForTimeout(900); // the arm has recovered
}

test('a blow at a player: flash, sound and push at once, and no second time when the server says so', async () => {
  await face();
  const s = await strike({ name: 'Near' });
  console.log('player', JSON.stringify(s));
  expect(s.flash).toBeLessThan(SOON);
  expect(s.moved).toBeLessThan(SOON);
  expect(s.told.sort()).toEqual(['attackStrong', 'hurt']);
  expect(s.far).toBeGreaterThan(1);
  expect(s.back).toBeLessThan(0.15);
  // It was a real blow, and they stand where they were thrown, for everyone alike.
  expect(body(b).stats.health).toBeLessThan(20);
  const there = await b.me();
  expect(Math.hypot(there.x - s.x, there.z - s.z)).toBeLessThan(0.1);
});

test('a blow at an animal, too', async () => {
  room.server.teleport(body(b), 30.5, Y, 30.5);
  const cow = room.server.spawnMob('cow', 8.5, Y, 6.5)!;
  cow.noAi = true;
  await expect.poll(async () => (await a.mobs()).some((x) => x.id === cow.id)).toBe(true);
  await a.look(0, -20);
  await a.page.waitForTimeout(900);
  const h = cow.health, s = await strike({ mob: cow.id });
  console.log('cow', JSON.stringify(s));
  expect(s.flash).toBeLessThan(SOON);
  expect(s.moved).toBeLessThan(SOON);
  expect(s.told.sort()).toEqual(['attackStrong', 'hurt']);
  expect(s.back).toBeLessThan(0.15);
  expect(cow.health).toBeLessThan(h);
  expect(Math.hypot(cow.x - s.x, cow.z - s.z)).toBeLessThan(0.1);
  room.server.mobs.remove(cow);
});

test('nothing is made up where a blow does nothing: behind a shield, and with player combat off', async () => {
  const s = body(b);
  s.inventory.add('blockbound:shield', 1); s.sent.invDirty = true;
  await expect.poll(async () => (await b.me()).slots.findIndex((x) => x?.item === 'blockbound:shield')).toBeGreaterThanOrEqual(0);
  await b.page.keyboard.press(`Digit${(await b.me()).slots.findIndex((x) => x?.item === 'blockbound:shield') + 1}`);
  await face();
  await lock(b);
  await b.look(180, 0);
  await b.page.mouse.down({ button: 'right' });
  await b.page.waitForTimeout(ROUND + 700);
  await a.page.bringToFront();
  const blocked = await strike({ name: 'Near' });
  console.log('shield', JSON.stringify(blocked));
  expect(s.stats.health).toBe(20);
  expect(blocked.flash).toBe(Infinity);
  expect(blocked.told).not.toContain('hurt');
  await b.page.mouse.up({ button: 'right' });
  await b.ask('editServer', { id, rules: { mode: 'survival', difficulty: 'normal', pvp: false, keepInventory: true } });
  await face();
  const off = await strike({ name: 'Near' });
  console.log('off', JSON.stringify(off));
  expect(s.stats.health).toBe(20);
  expect([off.flash, off.moved]).toEqual([Infinity, Infinity]);
  expect([a.errors, b.errors]).toEqual([[], []]);
});
