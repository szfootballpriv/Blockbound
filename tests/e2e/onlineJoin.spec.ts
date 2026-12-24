import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import * as B from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';
import { Touch } from './touch';

/** Who gets in and who does not, a phone and a desktop together, running a server, and the arena. */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 8000 });
let app: OnlineApp, a: WebPlayer, m: WebPlayer, den: ServerInfo;
const said = (p: WebPlayer) => p.page.getByTestId('chat-log');
const error = (p: WebPlayer) => p.page.locator('.net-error');
const back = async (p: WebPlayer) => { await p.press('[data-action=done]'); await p.page.waitForSelector('[data-screen=net-lobby]'); };

test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await onlineApp();
  [a, m] = await Promise.all([WebPlayer.open(app.web, 'Dana'), WebPlayer.open(app.web, 'Pia', true)]);
});
test.afterAll(async () => { await Promise.all([a?.close(), m?.close()]); await app?.stop(); });

test('accounts: what is refused is said plainly, and the browser remembers who one is', async () => {
  await a.signUp();
  await m.press('[data-action=multiplayer]');
  await m.page.fill('input[name=username]', 'Dana');
  await m.page.fill('input[name=password]', 'not the password');
  await m.press('[data-action=go]');
  await expect(error(m)).toContainText(/wrong|not right|do not match|incorrect/i);
  await m.press('[data-action=signup]');
  const fill = async (name: string, one: string, two = one) => { await m.page.fill('input[name=username]', name); await m.page.fill('input[name=password]', one); await m.page.fill('input[name=again]', two); await m.press('[data-action=go]'); };
  await fill('Pia', 'long enough 1', 'long enough 2');
  await expect(error(m)).toContainText('not the same');
  await fill('dana', 'long enough 1');
  await expect(error(m)).toContainText(/taken/i);
  await fill('Pia', 'short');
  await expect(error(m)).toContainText(/8/);
  await fill('Pia', 'long enough 1');
  await back(m);
  // The browser keeps a token, never the password.
  const kept = await m.page.evaluate(() => JSON.stringify(localStorage));
  expect(kept).not.toContain('long enough');
  await m.page.reload();
  await m.press('[data-action=multiplayer]');
  await m.page.waitForSelector('[data-screen=net-lobby]');
  // The empty list says that it is empty.
  await expect(m.page.getByTestId('server-list')).toContainText('No public servers yet');
});

test('a private server lets in nobody without its password or an invitation', async () => {
  const locked = await a.ask<ServerInfo>('createServer', { name: 'Vault', visibility: 'private', password: 'open sesame', rules: { mode: 'survival', difficulty: 'peaceful' } });
  den = await a.ask<ServerInfo>('createServer', { name: 'Den', visibility: 'private', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'den' });
  await m.press('[data-action=refresh]');
  await expect(m.page.getByTestId('server-list')).toContainText('No public servers yet'); // neither shows up
  await m.press('[data-action=code]');
  await m.page.fill('input[name=code]', den.id);
  await m.press('[data-action=go]');
  await expect(error(m)).toContainText('private');
  await m.press('[data-action=back]');
  await m.joinByCode(locked.id, 'guess');
  await expect(error(m)).toContainText(/password/i);
  await m.page.fill('input[name=password]', 'open sesame');
  await m.press('[data-action=go]');
  await m.playing();
  expect(app.room(locked.id).server.players.size).toBe(1);
  await m.press('[data-btn=pause]');
  await m.press('[data-action=leave]');
  await m.page.waitForSelector('[data-screen=net-lobby]');
  await expect.poll(() => app.room(locked.id)?.server.players.size ?? 0).toBe(0);
});

test('friends: asked, accepted, seen online, and invited to the private server', async () => {
  await a.press('[data-tab=friends]');
  await a.page.fill('input[name=username]', 'pia');
  await a.press('[data-action=add]');
  await expect(m.page.locator('[data-tab=friends] .net-badge')).toHaveText('1');
  await m.press('[data-tab=friends]');
  await m.press('[data-action=accept]');
  await expect(a.page.getByTestId('friends')).toContainText('Online');
  await a.press('[data-tab=mine]');
  await a.page.locator('[data-server]', { hasText: 'Den' }).click();
  await a.press('[data-action=details]');
  await a.press('[data-action=invite]');
  await a.press('[data-action=ask]');
  await expect(m.page.getByTestId('friends')).toContainText('Dana invites you to Den');
  await a.press('[data-action=back]');
  await a.press('[data-action=join]');
  await a.playing();
  await m.press('[data-action=yes]');
  await m.playing();
  expect(app.room(den.id).server.players.size).toBe(2);
});

test('a phone and a desktop in one world: they see each other, talk, and build', async () => {
  const room = app.room(den.id), Y = 150, at = await a.me(), X = Math.floor(at.x), Z = Math.floor(at.z), body = (p: WebPlayer) => [...room.server.players.values()].find((x) => x.name === p.name)!;
  for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) room.world.setBlock(X + x, Y - 1, Z + z, B.STONE);
  await expect.poll(async () => (await a.block(X, Y - 1, Z)) + (await m.block(X, Y - 1, Z))).toBe('blockbound:stoneblockbound:stone');
  room.server.teleport(body(a), X - 1.5, Y, Z + 0.5); room.server.teleport(body(m), X + 2.5, Y, Z + 0.5);
  await expect.poll(async () => (await m.sees('Dana'))?.x).toBeCloseTo(X - 1.5, 1);
  // The phone walks with its pad.
  await m.look(90, 0); // towards Dana
  const t = new Touch(await m.page.context().newCDPSession(m.page)), pad = (await m.page.locator('[data-cell=up]').boundingBox())!;
  await t.down(1, pad.x + pad.width / 2, pad.y + pad.height / 2);
  await expect.poll(async () => (await a.sees('Pia'))!.x, { intervals: [40] }).toBeLessThan(X + 1.8);
  await t.up(1);
  // And builds with a touch: on the floor in the middle of its view.
  body(m).inventory.add('blockbound:dirt', 4); body(m).sent.invDirty = true;
  await expect.poll(async () => (await m.me()).slots[0]?.item).toBe('blockbound:dirt');
  await m.look(0, -42);
  await m.page.waitForTimeout(200);
  const view = m.page.viewportSize()!;
  await t.tap(2, view.width / 2, view.height / 2);
  await expect.poll(async () => (await m.me()).slots[0]?.count).toBe(3);
  const placed = async (p: WebPlayer) => { let n = 0; for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (await p.block(X + x, Y, Z + z) === 'blockbound:dirt') n++; return n; };
  await expect.poll(() => placed(a)).toBe(1);
  // Words.
  await a.page.mouse.move(480, 300);
  await a.page.keyboard.press('t');
  await a.page.keyboard.type('hello phone, this is shit');
  await a.page.keyboard.press('Enter');
  await expect(said(m)).toContainText('<Dana> hello phone, this is ****');
  await m.press('[data-btn=chat]');
  await m.page.fill('[data-testid=chat-input]', 'hello desktop <b>');
  await m.press('[data-send]');
  await expect(said(a)).toContainText('<Pia> hello desktop <b>');
  expect(await said(a).locator('b b').count()).toBe(0); // what is written is never taken for part of the page
  expect((await a.me()).state).toBe('playing');
  await m.shot('phone-online');
  await a.shot('desktop-online');
});

test('running it: administrators, kicking with a reason, and banning', async () => {
  await a.page.evaluate(() => window.__blockbound!.pause());
  await a.press('[data-action=server]');
  await a.press('[data-action=people]');
  await a.press('[data-action=manage][data-who=Pia]');
  await a.press('[data-action=role]');
  await expect(a.page.getByTestId('members')).toContainText('Administrator');
  await expect.poll(() => m.page.evaluate(() => window.__blockbound!.online.role)).toBe('admin');
  await a.press('[data-action=manage][data-who=Pia]');
  await a.press('[data-action=kick]');
  await a.page.fill('input[name=typed]', 'time for bed');
  await a.press('[data-action=yes]');
  await expect(m.page.locator('body')).toContainText('time for bed');
  await m.press('[data-screen=message] [data-action=ok]');
  await m.page.waitForSelector('[data-screen=net-lobby]');
  await a.page.waitForSelector('[data-screen=net-people]');
  await a.press('[data-action=manage][data-who=Pia]');
  await a.press('[data-action=ban]');
  await a.press('[data-action=yes]');
  await expect(a.page.getByTestId('members')).toContainText('Banned');
  expect(await m.ask('join', { id: den.id, view: 3 }).catch((e) => String(e))).toMatch(/ban/i);
  for (const k of ['back', 'back', 'resume']) await a.press(`.screen:not(.hidden) [data-action=${k}]`);
  expect((await a.me()).state).toBe('playing');
});

test('an arena server: a match between two players, with its display, and no trace of it elsewhere', async () => {
  await a.page.evaluate(() => window.__blockbound!.pause());
  await a.press('[data-action=leave]');
  await a.page.waitForSelector('[data-screen=net-lobby]');
  // Made on the screen, with the kit chosen where one's own matches are set up.
  await a.press('[data-foot] [data-action=create]');
  await a.page.fill('input[name=name]', 'Pit');
  await a.press('[data-pick=visibility]');
  await a.press('[data-rule=mode]'); await a.press('[data-rule=mode]');
  await a.press('[data-rule=kit]');
  await a.press('[data-key=rounds]'); // first to 5
  await a.press('[data-action=fight]');
  await expect(a.page.locator('input[name=name]')).toHaveValue('Pit');
  await a.press('[data-screen=net-create] [data-action=create]');
  await a.press('[data-screen=net-server] [data-action=join]');
  await a.playing();
  // Every time something pops up in the middle of the screen.
  await a.page.evaluate(() => { const w = window as any; w.pops = []; document.addEventListener('animationstart', (e) => { if (e.animationName === 'pvp-pop') w.pops.push((e.target as HTMLElement).textContent); }); });
  await m.press('[data-tab=servers]');
  await m.press('[data-server]');
  await m.press('[data-foot] [data-action=join]');
  await m.playing();
  await expect(a.page.getByTestId('match-hud')).toBeVisible();
  await expect(a.page.getByTestId('match-you')).toContainText('Dana');
  await expect(m.page.getByTestId('match-you')).toContainText('Pia');
  expect((await a.me()).slots.filter(Boolean).length).toBeGreaterThan(1); // the kit
  const room = [...app.hub.rooms.values()].find((r) => r.meta?.name === 'Pit' || (r as any).arena)!, body = (p: WebPlayer) => [...room.server.players.values()].find((x) => x.name === p.name)!;
  await expect.poll(() => (room as any).arena.match?.state.phase, { timeout: 12_000 }).toBe('fight');
  // Three, two, one, fight: each of them once.
  // ("Fight!" stands there for less than a second: what popped up was written down.)
  await expect.poll(() => a.page.evaluate(() => (window as any).pops.at(-1))).toBe('Fight!');
  await a.page.waitForTimeout(700);
  expect(await a.page.evaluate(() => (window as any).pops)).toEqual(['3', '2', '1', 'Fight!']);
  await a.page.bringToFront();
  await a.page.mouse.move(480, 300);
  await a.page.mouse.click(480, 300);
  const pa = body(a), pm = body(m);
  pm.stats.health = 1; pm.stats.absorption = 0; pm.inventory.armor.fill(null as never);
  room.server.teleport(pm, pa.x, pa.y, pa.z - 1.8);
  await a.look(0, -10);
  await a.page.waitForTimeout(800);
  await a.look(0, -10);
  await a.shot('arena-online');
  await a.page.mouse.click(480, 300);
  await expect(a.page.getByTestId('match-score')).toHaveText('1 - 0');
  await expect(m.page.getByTestId('match-score')).toHaveText('0 - 1');
  await expect(m.page.locator('[data-respawn]')).toBeHidden(); // a round lost is not a death
});

test('the kit editor on an arena server: everyone lays out their own, and the owner says what is in it', async () => {
  test.setTimeout(180_000);
  const arena = [...app.hub.rooms.values()].map((r) => (r as any).arena).find(Boolean)!, own = () => a.page.evaluate(() => localStorage.getItem('blockbound.pvp'));
  const where = async (p: WebPlayer, item: string) => (await p.me()).slots.findIndex((x: any) => x?.item === `blockbound:${item}`);
  const bot = JSON.parse(await own() ?? '{}').setup;
  // On the phone: the sword over to the last slot, by touch.
  await m.press('[data-btn=pause]');
  await m.press('[data-action=kit]');
  await m.page.waitForSelector('[data-screen=pvp-kit]');
  await expect(m.page.locator('[data-action=change]')).toHaveCount(0); // what is in it is not Pia's to say
  await m.press('[data-screen=pvp-kit] [data-slot="0"]');
  await m.press('[data-screen=pvp-kit] [data-slot="8"]');
  await expect(m.page.locator('[data-screen=pvp-kit] [data-slot="8"] img, [data-screen=pvp-kit] [data-slot="8"] canvas').first()).toBeVisible();
  await m.shot('kit-online-phone');
  await m.press('[data-action=done]');
  await m.press('[data-action=resume]');
  // Nothing moves in the middle of a round; the next one begins with it.
  const room = [...app.hub.rooms.values()].find((r) => (r as any).arena)!, pia = [...room.server.players.values()].find((x) => x.name === 'Pia')!;
  await expect.poll(() => arena.match.state.phase, { timeout: 15_000 }).toBe('fight');
  const round = arena.match.state.round;
  if (round > 1) expect(await where(m, 'iron_sword')).toBe(0);
  await m.page.waitForTimeout(500);
  room.server.rules!.died(pia, 'gone');
  await expect.poll(() => arena.match.state.round, { timeout: 15_000 }).toBe(round + 1);
  await expect.poll(() => where(m, 'iron_sword'), { timeout: 15_000 }).toBe(8);
  expect(await where(a, 'iron_sword')).toBe(0);

  // The owner, on the desktop, changes what both of them get.
  await a.page.evaluate(() => window.__blockbound!.pause());
  await a.press('[data-action=kit]');
  await a.shot('kit-online');
  await a.press('[data-action=change]');
  await expect(a.page.locator('[data-key=level]')).toHaveCount(0);
  await a.shot('kit-online-items');
  await a.press('[data-preset="0"]'); // Sword: diamond, no shield
  await a.press('[data-action=kit]'); // and to the editor from here as well
  await a.press('[data-action=done]');
  await a.press('[data-action=fight]');
  // Everyone comes back by themselves, with the new kit where each of them wants it.
  await expect.poll(async () => { try { return [await where(a, 'diamond_sword'), await where(m, 'diamond_sword')]; } catch { return null; } }, { timeout: 60_000 }).toEqual([0, 8]);
  // One's own fights against the bot are as they were.
  expect(JSON.parse(await own() ?? '{}').setup).toEqual(bot);
});

test('nothing went wrong in either page', () => { expect(a.errors).toEqual([]); expect(m.errors).toEqual([]); });
