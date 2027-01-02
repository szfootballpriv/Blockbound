import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Lifesteal, combat logging, the border and what helps on the screen, for two: a desktop and a phone. */
const expect = slowExpect.configure({ timeout: 10_000 });
/** (The first click in a page only takes hold of the mouse.) */
const lock = async (p: WebPlayer) => { await p.page.bringToFront(); await p.page.mouse.move(480, 300); await p.page.waitForTimeout(60); if (await p.page.evaluate(() => !document.pointerLockElement)) { await p.page.mouse.click(480, 300); await expect.poll(() => p.page.evaluate(() => !!document.pointerLockElement)).toBe(true); } };
let app: OnlineApp, a: WebPlayer, m: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, m] = await Promise.all([WebPlayer.open(app.web, 'Ravi'), WebPlayer.open(app.web, 'Suki', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), m?.close()]); await app?.stop(); });

test('a lifesteal server made in the menus: hearts, the combat timer, the warning, the border and the helpers', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), m.signUp()]);
  // Made by hand, as anyone would.
  await a.press('[data-tab=mine]');
  await a.press('[data-foot] [data-action=create]');
  await a.page.fill('input[name=name]', 'Heart thieves');
  await a.press('[data-pick=visibility]');
  await a.press('[data-rule=mode]');
  await expect(a.page.locator('[data-rule=mode]')).toHaveText('Mode: Lifesteal');
  await expect(a.page.getByTestId('mode-note')).toContainText('take one of their hearts');
  await expect(a.page.locator('[data-rule=pvp]')).toBeDisabled();
  await a.press('[data-rule=combatLog]');
  await expect(a.page.locator('[data-rule=combatLog]')).toContainText('Deadly');
  await expect(a.page.locator('[data-rule=elytraCombat]')).toHaveText('Elytra in Combat: Allowed');
  await a.press('[data-rule=elytraCombat]');
  await expect(a.page.locator('[data-rule=elytraCombat]')).toHaveText('Elytra in Combat: Not Allowed');
  await a.page.fill('input[name=border]', '2000');
  await a.press('[data-action=worldType]'); await a.press('[data-action=structures]');
  // (The note stays within its column.)
  expect(await a.page.getByTestId('mode-note').evaluate((e) => e.getBoundingClientRect().right <= e.parentElement!.getBoundingClientRect().right + 1 && e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  await a.shot('lifesteal-create');
  await a.press('[data-action=create]');
  await a.page.waitForSelector('[data-screen=net-server]');
  const [info] = await a.ask<ServerInfo[]>('myServers');
  expect(info.rules).toMatchObject({ mode: 'lifesteal', pvp: true, combatLog: true, elytraCombat: false, border: 2000 });
  await a.press('[data-screen=net-server] [data-action=join]');
  await m.joinByCode(info.id);
  await Promise.all([a.playing(), m.playing()]);
  const room = app.room(info.id), { server } = room, body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
  server.mobs.spawning = false;
  // What was said while the world was loading is there once.
  for (const p of [a, m]) for (const name of ['Ravi', 'Suki']) expect(((await p.page.getByTestId('chat-log').textContent())!.match(new RegExp(`${name} joined`, 'g')) ?? []).length).toBeLessThanOrEqual(1);
  const pa = body(a), pm = body(m), face = async () => { await lock(a); server.teleport(pm, pa.x, pa.y, pa.z + 2); await a.look(180, 0); await a.page.waitForTimeout(1000); };

  // Armor on the left, and how long the potions last under their pictures.
  const wear = ['helmet', 'chestplate', 'leggings', 'boots'].map((k, i) => ({ item: `blockbound:diamond_${k}`, count: 1, damage: [30, 300, 480, 5][i] }));
  for (const p of [pa, pm]) {
    p.inventory.armor = wear.map((s) => ({ ...s })); p.sent.invDirty = true;
    p.stats.addEffect('speed', 95 * 20, 1); p.stats.addEffect('fire_resistance', 8 * 60 * 20);
  }
  await expect(a.page.getByTestId('armor-durability').locator('[data-worn]')).toHaveCount(4);
  await expect(a.page.getByTestId('armor-durability')).toContainText('333'); // a helmet has 363
  await expect(a.page.locator('.effects-hud')).toContainText(/1:3\d/);
  await face();
  // One blow, and both are in it.
  await a.page.mouse.click(480, 300);
  for (const p of [a, m]) { await expect(p.page.getByTestId('combat-timer')).toBeVisible(); await expect(p.page.getByTestId('combat-timer')).toContainText(/1\ds/); }
  await expect(m.page.getByTestId('chat-log')).toContainText('You are in combat with Ravi');
  await a.shot('lifesteal-combat'); await m.shot('lifesteal-combat-phone');
  // Wings do not open now, and it says why; they do when the time is over.
  const wings = async () => {
    server.teleport(pa, pa.x, pa.y + 60, pa.z);
    await expect.poll(() => a.page.evaluate(() => window.__blockbound!.game!.physics.onGround)).toBe(false);
    await a.page.waitForTimeout(250);
    await a.page.keyboard.press('Space');
    await a.page.waitForTimeout(350);
    return { here: await a.page.evaluate(() => !!window.__blockbound!.game!.physics.gliding), there: pa.gliding };
  }, ground = pa.y;
  pa.inventory.armor[1] = { item: 'blockbound:elytra', count: 1 }; pa.sent.invDirty = true;
  await expect(a.page.getByTestId('wings-timer')).toContainText(/[34]\ds/);
  await expect(m.page.getByTestId('wings-timer')).toBeHidden(); // no wings to miss
  expect(await wings()).toEqual({ here: false, there: false });
  await expect(a.page.locator('.toast, [class*=toast]').first()).toContainText('No elytra in combat');
  await a.shot('elytra-shut');
  for (const c of (room as unknown as { clipped: Map<string, { until: number }> }).clipped.values()) c.until = server.tickCount;
  await expect(a.page.getByTestId('wings-timer')).toBeHidden();
  expect(await wings()).toEqual({ here: true, there: true });
  server.teleport(pa, pa.x, ground, pa.z); pa.stats.health = 20;
  pa.inventory.armor[1] = { ...wear[1] }; pa.sent.invDirty = true;
  // Leaving is warned of, and staying is one press away.
  await m.press('[data-btn=pause]');
  await m.press('[data-action=leave]');
  await expect(m.page.locator('[data-screen=combat]')).toContainText('lose a heart');
  await m.shot('lifesteal-warning');
  await m.press('[data-action=stay]');
  await expect.poll(async () => (await m.me()).state).toBe('playing');
  await expect(m.page.locator('[data-screen=combat]')).toHaveCount(0);
  // The timer can be hidden.
  await a.page.evaluate(() => { const g = window.__blockbound as any; g.settings.showCombat = false; g.onSettingsChanged(g.settings, 'showCombat'); });
  await expect(a.page.getByTestId('combat-timer')).toBeHidden();
  await a.page.evaluate(() => { const g = window.__blockbound as any; g.settings.showCombat = true; g.settings.lowFire = true; g.onSettingsChanged(g.settings, 'showCombat'); g.onSettingsChanged(g.settings, 'lowFire'); });
  await expect(a.page.getByTestId('combat-timer')).toBeVisible();

  // The kill: eleven hearts here, nine there.
  await face();
  pm.stats.health = 0.5; pm.inventory.armor = [null, null, null, null];
  await a.page.mouse.click(480, 300);
  await expect.poll(() => pa.stats.hearts).toBe(11);
  await expect(m.page.locator('[data-respawn]')).toBeVisible();
  await expect(a.page.getByTestId('combat-timer')).toBeHidden(); // the only one they fought is dead
  pa.stats.health = 22;
  await m.press('[data-respawn]');
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.game!.stats?.maxHealth)).toBe(22);
  await expect.poll(() => m.page.evaluate(() => window.__blockbound!.game!.stats?.maxHealth)).toBe(18);
  await a.shot('lifesteal-eleven-hearts');

  // On fire, low; and up against the border.
  server.teleport(pa, 1996, pa.y, 0.5);
  await a.page.waitForFunction(() => window.__blockbound!.game!.world.isLoadedAt(1996, 0), null, { timeout: 30_000 });
  const h = await a.page.evaluate(() => { const w = window.__blockbound!.game!.world; let y = 200; while (y > -64 && !w.getBlock(1996, y - 1, 0)) y--; return y; });
  server.teleport(pa, 1996, h, 0.5);
  await a.look(-90, 0);
  await a.page.keyboard.down('KeyW');
  await expect.poll(async () => (await a.me()).x, { timeout: 20_000 }).toBeGreaterThan(1999.6);
  await a.page.waitForTimeout(1000);
  await a.page.keyboard.up('KeyW');
  expect((await a.me()).x).toBeLessThan(1999.71);
  await a.look(-60, -5);
  await a.page.waitForTimeout(500);
  await a.shot('border');
  pa.stats.removeEffect(); pa.stats.ignite(100);
  await a.page.waitForTimeout(700);
  await a.shot('low-fire');
  expect([a.errors, m.errors]).toEqual([[], []]);
});
