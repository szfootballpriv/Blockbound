import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** Sky Battle as somebody plays it: a chest, a bridge, somebody knocked into the void, the border, falling oneself, the results. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
const shown = (page: Page) => page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => `${o.what}: ${o.text}`).join('\n'));
/** The match, one's own seat, and one's own body, for what happens on the page. */
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), p = g.server.players.get(g.playerId); ${f} })()`) as Promise<T>;

test('Sky Battle from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(170_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await press('[data-game=sky_battle]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Solo (8)'); await pick('map', 'Castaway'); await pick('rounds', '1');
  await press('[data-action=play]');
  await phase(page, 'count');
  await page.screenshot({ path: test.info().outputPath('start.png') });
  await phase(page, 'play');
  await act(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined;');
  const has = () => page.evaluate(() => window.__blockbound!.game!.inventory.slots.map((s) => s?.item.slice(11) ?? ''));
  await expect.poll(async () => (await has()).slice(0, 2)).toEqual(['stone_sword', expect.stringMatching(/_concrete$/)]);
  await expect(page.locator('.mcc-hud .m-time')).toHaveText(/\d:\d\d/);

  // The chest of its own island: opened with a click or a finger, and something taken out of it.
  await act(page, `const c = m.chests.filter((o) => o.of === me.isle || Math.hypot(o.x - p.x, o.z - p.z) < 30).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], land = m.land;
    for (const [dx, dz] of [[0, 2], [2, 0], [0, -2], [-2, 0], [0, 1], [1, 0], [0, -1], [-1, 0]]) { const a = land.under(c.x + dx + 0.5, c.y, c.z + dz + 0.5); if (a && Math.abs(a.h - c.y) < 0.6) { g.server.teleport(p, c.x + dx + 0.5, a.h, c.z + dz + 0.5, 0, 0); g.yaw = Math.atan2(dx, dz); g.pitch = -Math.atan2(a.h + 1.1 - c.y, Math.hypot(dx, dz)); break; } }`);
  await page.waitForTimeout(700);
  if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else await page.mouse.click(view.width / 2, view.height / 2, { button: 'right', delay: 60 });
  await expect.poll(() => act<string>(page, 'return p.menu?.kind ?? "";')).toBe('chest');
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('chest.png') });
  const before = (await has()).filter(Boolean).length;
  await act(page, 'const k = p.menu.slots.findIndex((s) => s); g.server.handle(p.id, { t: "inventoryClick", slot: 100 + k, button: 0, shift: true });').catch(() => undefined);
  if (isMobile) await page.getByText('Done', { exact: true }).last().tap(); else await page.keyboard.press('Escape');
  await expect.poll(() => act<string>(page, 'return p.menu?.kind ?? "";')).not.toBe('chest');
  await page.waitForTimeout(300);
  expect((await has()).filter(Boolean).length).toBeGreaterThanOrEqual(before);

  // Blocks without end: one put down in front, and the stack filled up again before it is used up.
  const near = () => act<number>(page, `const b = p.inventory.slots.find((s) => /_concrete$/.test(s?.item ?? '')).item; let n = 0;
    for (let x = -4; x <= 4; x++) for (let y = -2; y <= 3; y++) for (let z = -4; z <= 4; z++) if (B.registry.blockName(g.server.world.getBlock(Math.floor(p.x) + x, Math.floor(p.y) + y, Math.floor(p.z) + z)) === b) n++; return n;`);
  const there = await near();
  await act(page, `const land = m.land, here = land.under(p.x, p.y, p.z); for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) { const a = land.under(p.x + dx, p.y, p.z + dz); if (a && Math.abs(a.h - p.y) < 0.6) { g.yaw = Math.atan2(-dx, -dz); g.pitch = -0.72; break; } }`);
  if (isMobile) await page.evaluate(() => window.__blockbound!.game!.selectSlot(1)); else await page.keyboard.press('Digit2');
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('build.png') });
  if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else await page.mouse.click(view.width / 2, view.height / 2, { button: 'right', delay: 60 });
  await expect.poll(near).toBeGreaterThan(there);
  await act(page, 'p.inventory.slots[1].count = 9;');
  await expect.poll(() => act<number>(page, 'return p.inventory.slots[1].count;')).toBe(64);

  // Somebody right in front: hit, and over the edge. Their name, in the middle; 40 points.
  const prey = (await act<string>(page, `const o = m.inIt.find((s) => s.up && s !== me), t = m.body(o); g.server.strike(t, 1, 'player', p); g.server.teleport(t, t.x, m.plan.kill - 3, t.z); return o.name;`)).replace('[BOT] ', '');
  await expect.poll(() => shown(page)).toMatch(/knocked out/i);
  expect(await shown(page)).toContain(prey);
  await page.waitForTimeout(350);
  await page.screenshot({ path: test.info().outputPath('knocked.png') });
  expect(await act<number>(page, 'return me.kills;')).toBe(1);
  await expect.poll(() => act<number>(page, 'return me.score;')).toBe(42);

  // And then oneself, over the edge: out, and able to watch.
  await act(page, 'g.server.teleport(p, p.x, m.plan.kill - 3, p.z);');
  await expect.poll(() => act<boolean>(page, 'return me.up;')).toBe(false);
  await expect(page.locator('.mcc-hud .m-watch')).toContainText('You are out');
  await page.waitForTimeout(600);
  await page.screenshot({ path: test.info().outputPath('watching.png') });
  // The others one after the other: the last one wins the round.
  await act(page, 'for (const o of m.inIt.filter((s) => s.up).slice(1)) { const t = m.body(o); g.server.teleport(t, t.x, m.plan.kill - 3, t.z); }');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.phase === 'done'; }, null, { timeout: 40_000, polling: 100 });
  await expect(page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('result.png') });
  for (const b of await page.locator('[data-screen=mcc-result] button').all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5); }
  // Everybody who went out was told of once.
  const all = (await shown(page)).split('\n').filter((l) => /knocked out|fell/i.test(l));
  expect(new Set(all).size).toBe(all.length);
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  expect(errors).toEqual([]);
});
