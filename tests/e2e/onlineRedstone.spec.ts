import { expect as slowExpect, test } from '@playwright/test';
import type { Room } from '../../server/room';
import * as B from '../../src/world/blocks';
import { rsBlock } from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Redstone, carts, commands and command blocks with two people on one real server, a browser each. */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 10_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer, room: Room, id = '', X = 0, Z = 0, Y = 0;
const body = (p: WebPlayer) => [...room.server.players.values()].find((x) => x.name === p.name)!;
const put = (x: number, y: number, z: number, name: string | number) => room.world.setBlock(X + x, Y + y, Z + z, typeof name === 'number' ? name : B.blockIdByName(`blockbound:${name}`));
const real = (x: number, y: number, z: number) => B.BLOCKS[room.world.getBlock(X + x, Y + y, Z + z)].name;
/** Both see there what the server has, and that is what is meant. */
const both = (x: number, y: number, z: number, want: RegExp) => expect.poll(async () => { const all = [real(x, y, z), await a.block(X + x, Y + y, Z + z), await b.block(X + x, Y + y, Z + z)]; return all.every((n) => n === all[0]) && want.test(all[0]) ? 'ok' : all.join(' | '); }, { message: `${want} at ${x} ${y} ${z}` }).toBe('ok');
const lock = async (p: WebPlayer) => { await p.page.bringToFront(); await p.page.mouse.move(480, 300); await p.page.waitForTimeout(60); if (await p.page.evaluate(() => !document.pointerLockElement)) { await p.page.mouse.click(480, 300); await expect.poll(() => p.page.evaluate(() => !!document.pointerLockElement)).toBe(true); } };
/** Stand here (feet on the ground), and look at that. */
async function stand(p: WebPlayer, x: number, z: number, tx: number, ty: number, tz: number): Promise<void> {
  room.server.teleport(body(p), X + x, Y, Z + z);
  await expect.poll(async () => { const m = await p.me(); return [Math.round((m.x - X) * 10) / 10, Math.round((m.z - Z) * 10) / 10]; }).toEqual([x, z]);
  await lock(p);
  await aim(p, x, z, tx, ty, tz);
}
const aim = async (p: WebPlayer, x: number, z: number, tx: number, ty: number, tz: number) => { const dx = tx - x, dz = tz - z; await p.look((Math.atan2(-dx, -dz) * 180) / Math.PI, (Math.atan2(ty - 1.62, Math.hypot(dx, dz)) * 180) / Math.PI); await p.page.waitForTimeout(120); };
const right = async (p: WebPlayer) => { await p.page.mouse.click(480, 300, { button: 'right', delay: 40 }); };
const give = async (p: WebPlayer, item: string, count = 1) => {
  const s = body(p); s.inventory.slots.fill(null); s.inventory.add(`blockbound:${item}`, count); s.sent.invDirty = true;
  await expect.poll(async () => (await p.me()).slots[0]?.item).toBe(`blockbound:${item}`);
  await p.page.keyboard.press('Digit1');
};
/** Type into the chat the way anyone does. */
const type = async (p: WebPlayer, text: string) => {
  await lock(p);
  await p.page.keyboard.press('KeyT');
  await expect(p.page.locator('.chat.open input')).toBeFocused();
  await p.page.keyboard.type(text);
  await p.page.keyboard.press('Enter');
  await expect(p.page.locator('.chat.open')).toHaveCount(0);
};
const said = (p: WebPlayer) => p.page.getByTestId('chat-log');

test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await onlineApp();
  [a, b] = await Promise.all([WebPlayer.open(app.web, 'Alice'), WebPlayer.open(app.web, 'Bob')]);
  await Promise.all([a.signUp(), b.signUp()]);
  id = (await a.ask('createServer', { name: 'Works', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'works', flat: true })).id;
  await a.joinByCode(id); await a.playing();
  await b.joinByCode(id); await b.playing();
  room = app.hub.rooms.get(id)!;
  room.server.mobs.spawning = false; room.server.mobs.plenty = 0; // (and no herds with the land that is still coming, to stand between a hand and a block)
  for (const m of [...room.server.mobs.mobs.values()]) room.server.mobs.remove(m);
  room.server.setDayTime(3000);
  const at = await a.me();
  X = Math.floor(at.x); Z = Math.floor(at.z); Y = Math.round(at.y);
});
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('one lays dust and a lamp by hand, the other sets a lever down and flips it: both see it light', async () => {
  await stand(a, 0.5, 3.5, 1.5, 0, 1.5);
  await give(a, 'redstone', 8);
  for (const x of [-0.5, 0.5, 1.5]) { await aim(a, 0.5, 3.5, x, 0, 1.5); await right(a); await both(Math.floor(x), 0, 1, /redstone_wire/); }
  await give(a, 'redstone_lamp');
  await aim(a, 0.5, 3.5, 2.5, 0, 1.5); await right(a);
  await both(2, 0, 1, /redstone_lamp$/);
  await stand(b, -3.5, 1.5, -1.5, 0, 1.5);
  await give(b, 'lever');
  await right(b);
  await both(-2, 0, 1, /lever/);
  await aim(b, -3.5, 1.5, -1.5, 0.2, 1.5);
  await right(b);
  await both(2, 0, 1, /redstone_lamp_lit/);
  await both(1, 0, 1, /redstone_wire_13$/);
  await b.shot('redstone-lamp');
  await right(b);
  await both(2, 0, 1, /redstone_lamp$/);
});

test('both work the same circuit at once, and see the same in the end', async () => {
  put(-2, 0, 3, 'lever'); put(-1, 0, 3, B.WIRE[0]); put(-1, 0, 2, B.WIRE[0]); // joined to the first
  await stand(a, -1.5, 5.5, -1.5, 0.2, 3.5);
  await stand(b, -3.5, 1.5, -1.5, 0.2, 1.5);
  for (let i = 0; i < 9; i++) await Promise.all([right(a), right(b)]);
  await a.page.waitForTimeout(600);
  const on = /_on/.test(real(-2, 0, 1)) || /_on/.test(real(-2, 0, 3));
  await both(-2, 0, 1, /lever/); await both(-2, 0, 3, /lever/);
  await both(2, 0, 1, on ? /_lit/ : /lamp$/);
  for (const [p, z] of [[a, 3], [b, 1]] as const) if (/_on/.test(real(-2, 0, z))) { await lock(p); await right(p); }
  await both(2, 0, 1, /redstone_lamp$/);
});

test('pistons: a wall that opens and shuts for both, and pushes whoever stands in its way', async () => {
  for (const y of [0, 1]) { put(6, y, -4, rsBlock({ kind: 'piston', sticky: true, facing: 'east', extended: false })); put(7, y, -4, 'bricks'); put(5, y, -4, 'stone'); }
  put(5, 2, -4, B.WIRE[0]); put(4, 0, -4, rsBlock({ kind: 'lever', face: 'wall', facing: 'west', powered: false }));
  put(5, 2, -4, 'air');
  await stand(b, 8.5, -3.5, 12, 1, -3.5);
  await stand(a, 2.5, -3.5, 4.8, 0.5, -3.5);
  await right(a);
  await both(8, 0, -4, /bricks/);
  await both(7, 0, -4, /piston_head/);
  // Bob stood where the wall came: a block further on, for himself, for Alice and for the server.
  await expect.poll(async () => [(await b.me()).x, (await a.sees('Bob'))!.x, body(b).x].map((x) => x - X > 9.2 && x - X < 9.8)).toEqual([true, true, true]);
  await a.shot('redstone-piston');
  await right(a);
  await both(7, 0, -4, /bricks/); await both(8, 0, -4, /air/);
});

test('a chest over a hopper over a chest: one puts things in above, the other sees them come below', async () => {
  put(0, 2, -7, 'chest'); put(0, 1, -7, rsBlock({ kind: 'hopper', facing: 'down', enabled: true })); put(0, 0, -7, 'chest');
  await give(a, 'diamond', 5);
  await stand(a, -1.5, -4.5, 0.5, 2.5, -6.1);
  await right(a);
  await a.page.waitForSelector('[data-testid=inventory-screen]:not(.hidden)');
  await stand(b, 0.5, -4.5, 0.5, 0.5, -6.1);
  await right(b);
  await b.page.waitForSelector('[data-testid=inventory-screen]:not(.hidden)');
  await a.page.bringToFront();
  await a.page.locator('[data-hotbar] .inv-slot').first().click({ modifiers: ['Shift'] });
  await b.page.bringToFront();
  await expect(b.page.locator('[data-testid=inventory-screen] .inv-slot[data-item="blockbound:diamond"], [data-testid=inventory-screen] .inv-slot img[data-item="blockbound:diamond"]').first()).toBeVisible();
  const chest = room.server.blockEntities.chestAt(X, Y, Z - 7)!;
  await expect.poll(() => chest.items.reduce((n, s) => n + (s?.count ?? 0), 0)).toBe(5);
  await b.shot('redstone-hopper');
  for (const p of [a, b]) { await p.page.bringToFront(); await p.page.keyboard.press('KeyE'); }
  expect((await a.me()).slots.filter((s) => s?.item === 'blockbound:diamond')).toEqual([]);
});

test('a dispenser shoots and a dropper throws, the same for both', async () => {
  put(-6, 0, -4, rsBlock({ kind: 'dispenser', facing: 'south', triggered: false } as never)); put(-6, 1, -4, 'stone_button');
  room.server.blockEntities.chestAt(X - 6, Y, Z - 4)!.items[0] = { item: 'blockbound:arrow', count: 3 };
  put(-8, 0, -4, rsBlock({ kind: 'dropper', facing: 'south', triggered: false } as never)); put(-8, 1, -4, 'stone_button');
  room.server.blockEntities.chestAt(X - 8, Y, Z - 4)!.items[0] = { item: 'blockbound:apple', count: 1 };
  const drawn = (p: WebPlayer) => p.page.evaluate(() => { const g = window.__blockbound!.game!; return [(g.arrows as any).arrows?.size ?? (g.arrows as any).size ?? -1, [...(g.items as any).items.values()].filter((i: any) => i.stack.item === 'blockbound:apple').length]; });
  await stand(b, -4.5, -3.5, -5.5, 1.05, -3.5);
  await right(b);
  await expect.poll(async () => [room.server.entities.arrows.size, (await drawn(a))[0], (await drawn(b))[0]]).toEqual([1, 1, 1]);
  await stand(b, -7.5, -5.5, -7.5, 1.05, -3.5);
  await right(b);
  await expect.poll(async () => [(await drawn(a))[1], (await drawn(b))[1]]).toEqual([1, 1]);
});

test('minecarts: one rides along the rails, and the other sees them go', async () => {
  for (let x = -10; x <= 10; x++) { const gold = x === -8 || x === 0 || x === 1; if (gold) put(x, -1, 8, 'redstone_block'); put(x, 0, 8, rsBlock({ kind: 'rail', rail: gold ? 'powered_rail' : 'rail', shape: 'east_west', powered: false })); }
  put(11, 0, 8, 'stone');
  const cart = room.server.addCart('minecart', X - 9.5, Y + 0.0625, Z + 8.5);
  await expect.poll(async () => (await a.mobs()).some((m) => m.id === cart.id) && (await b.mobs()).some((m) => m.id === cart.id)).toBe(true);
  await stand(b, -9.5, 10.5, -9.5, 0.4, 8.5);
  await right(b);
  await expect.poll(() => cart.riders.length).toBe(1);
  await stand(a, 0.5, 12.5, 0.5, 0.5, 8.5);
  await b.page.bringToFront();
  await b.look(-90, 0);
  await b.page.keyboard.down('KeyW');
  await expect.poll(async () => (await b.me()).x - X, { timeout: 15_000 }).toBeGreaterThan(5);
  await b.page.keyboard.up('KeyW');
  await a.page.bringToFront();
  await a.shot('redstone-cart');
  await expect.poll(async () => { const s = (await a.sees('Bob'))!, c = (await a.mobs()).find((m) => m.id === cart.id)!; return Math.hypot(s.x - c.x, s.z - c.z) < 0.4 && Math.abs(c.x - cart.x) < 1.5; }).toBe(true);
  await b.page.bringToFront();
  await b.page.keyboard.press('ShiftLeft', { delay: 200 });
  await expect.poll(() => cart.riders.length).toBe(0);
  room.server.mobs.remove(cart);
});

test('commands: the owner may, a member may not until they are made one who may', async () => {
  await stand(a, 0.5, 4.5, 0.5, 0, 0.5);
  await stand(b, 3.5, 4.5, 3.5, 0, 0.5);
  await type(a, `/setblock ${X + 3} ${Y} ${Z} gold_block`);
  await expect(said(a)).toContainText('Changed the block');
  await both(3, 0, 0, /gold_block/);
  await type(b, `/setblock ${X + 3} ${Y} ${Z} air`);
  await expect(said(b)).toContainText('Unknown or incomplete command');
  await both(3, 0, 0, /gold_block/);
  await type(b, '/gamemode creative');
  await b.page.waitForTimeout(300);
  expect(body(b).gameMode).toBe('survival');
  await type(a, '/op Bob');
  await expect(said(a)).toContainText('Bob');
  await type(b, `/setblock ${X + 3} ${Y} ${Z} air`);
  await both(3, 0, 0, /air/);
  await type(a, '/time set midnight');
  await expect.poll(() => b.page.evaluate(() => (window.__blockbound!.game as any).dayTime % 24_000)).toBeGreaterThanOrEqual(18_000);
  await type(a, '/time set noon');
  await type(a, '/deop Bob');
  await type(b, '/msg Alice psst');
  await expect(said(a)).toContainText('psst');
});

test('a command block: set up on its screen, seen by both, shut to a member; and what it does goes on after a restart', async () => {
  await type(a, '/gamemode creative');
  await expect.poll(() => body(a).gameMode).toBe('creative');
  await stand(a, 6.5, 4.5, 6.5, 0, 2.5);
  await give(a, 'repeating_command_block');
  await right(a);
  await both(6, 0, 2, /repeating_command_block/);
  await aim(a, 6.5, 4.5, 6.5, 0.5, 3);
  await right(a);
  await a.page.waitForSelector('[data-screen=command]:not(.hidden)');
  await a.page.keyboard.type('setblock ~ ~2 ~ gold_block');
  await a.page.click('[data-set=auto]');
  await a.shot('redstone-command');
  await a.page.click('[data-testid=cmd-done]');
  await both(6, 2, 2, /gold_block/);
  await expect.poll(async () => (await a.me()).state).toBe('playing');
  // Bob, who may not: no screen, and it does not break.
  await stand(b, 6.5, 0.5, 6.5, 0.5, 2);
  await right(b);
  await b.page.waitForTimeout(400);
  await expect(b.page.locator('[data-screen=command]')).toBeHidden();
  expect(real(6, 0, 2)).toMatch(/repeating_command_block/);
  // A lever left on, a clock at work; then the server goes off and on again.
  put(-2, 0, 1, rsBlock({ kind: 'lever', face: 'floor', facing: 'north', powered: false })); room.server.redstone.use(X - 2, Y, Z + 1, 'north');
  await both(2, 0, 1, /_lit/);
  await a.ask('stopServer', { id });
  await expect.poll(async () => (await a.me().catch(() => null))?.state ?? 'left').not.toBe('playing');
  await a.ask('startServer', { id });
  for (const p of [a, b]) { await p.page.bringToFront(); await p.page.reload(); await p.page.waitForFunction(() => window.__blockbound?.wardrobe, null, { timeout: 60_000 }); await p.press('[data-screen=main] [data-action=multiplayer]'); await p.page.waitForSelector('[data-screen=net-lobby]'); await p.joinByCode(id); await p.playing(); }
  room = app.hub.rooms.get(id)!;
  await both(2, 0, 1, /_lit/); await both(-2, 0, 1, /lever.*_on/);
  put(6, 2, 2, 'air');
  await both(6, 2, 2, /gold_block/);
});

test('nothing went wrong in either page', () => {
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]);
});
