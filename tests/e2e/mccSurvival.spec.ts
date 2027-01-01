import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** Survival Games as somebody plays them, with 31 bots: the quiet beginning, a chest, the enchanting table, a crate from the sky broken open by hand, somebody put out, the last stand, going out oneself, the results. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 20_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
const shown = (page: Page) => page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => `${o.what}: ${o.text}`).join('\n'));
/** The match, one's own seat, and one's own body, for what happens on the page. */
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), p = g.server.players.get(g.playerId); ${f} })()`) as Promise<T>;
/** To a place beside a block from where it can be seen, and looking at it. */
const beside = (x: string, y: string, z: string, high = 0.5) => `const X = ${x}, Y = ${y}, Z = ${z}, land = m.land;
  for (const [dx, dz] of [[0, 2], [2, 0], [0, -2], [-2, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const a = land.under(X + dx + 0.5, Y, Z + dz + 0.5), way = land.free(X + dx / 2 + 0.5, Y + 0.05, Z + dz / 2 + 0.5, 1.7, 0.1) || Math.hypot(dx, dz) < 1.5;
    if (a && way && Math.abs(a.h - Y) < 0.6) { g.server.teleport(p, X + dx + 0.5, a.h, Z + dz + 0.5, 0, 0); g.yaw = Math.atan2(dx, dz); g.pitch = Math.atan2(Y + ${high} - a.h - 1.62, Math.hypot(dx, dz)); setTimeout(() => { g.yaw = Math.atan2(dx, dz); g.pitch = Math.atan2(Y + ${high} - a.h - 1.62, Math.hypot(dx, dz)); }, 350); return true; } } return false;`;

test('Survival Games from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(175_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 3 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await press('[data-game=survival_games]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Squads (32)'); await pick('map', 'Crossroads'); await pick('rounds', '1');
  await press('[data-action=play]');
  await phase(page, 'count');
  await phase(page, 'play');
  await act(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined;');
  // Eight teams of four, nothing in hand, and nobody who can be hurt.
  await expect(page.locator('.mcc-hud .m-side')).toHaveCount(8);
  await expect(page.getByTestId('mcc-task')).toHaveText(/Nobody can be hurt for \d+ s/);
  await expect(page.getByTestId('mcc-left')).toContainText('8 teams, 32 players');
  expect(await page.locator('.mcc-hud .m-side i u').count()).toBe(32);
  const has = () => page.evaluate(() => window.__blockbound!.game!.inventory.slots.map((s) => s?.item.slice(11) ?? '').filter(Boolean));
  expect(await has()).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('start.png') });
  for (const e of await page.locator('.mcc-hud .m-side, .mcc-hud .m-rows').all()) { const r = (await e.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(-0.5); expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5); }

  // A chest, opened with a click or a finger, and everything taken out of it.
  const use = async () => { if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else { await page.mouse.move(view.width / 2, view.height / 2); await page.mouse.click(view.width / 2, view.height / 2, { button: 'right', delay: 60 }); } };
  const menu = () => act<string>(page, 'return p.menu?.kind ?? "";');
  const open = async (kind: string, go: string) => { for (let i = 0; i < 6 && (await menu()) !== kind; i++) { await act(page, go); await page.waitForTimeout(900); await use(); await page.waitForTimeout(600); } expect(await menu()).toBe(kind); };
  const shut = async (kind: string) => { if (isMobile) await page.getByText('Done', { exact: true }).last().tap(); else await page.keyboard.press('Escape'); await expect.poll(menu).not.toBe(kind); };
  await open('chest', `const c = m.chests.filter((o) => B.registry.blockName(g.server.world.getBlock(o.x, o.y + 1, o.z)) === 'blockbound:air').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; ${beside('c.x', 'c.y', 'c.z', 0.6)}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('chest.png') });
  await act(page, 'for (let i = 0; i < p.menu.slots.length; i++) if (p.menu.slots[i]) g.server.handle(p.id, { t: "inventoryClick", slot: 100 + i, button: 0, shift: true });').catch(() => undefined);
  await shut('chest');

  // The enchanting table: levels never run out.
  await act(page, `p.inventory.slots[0] = { item: 'blockbound:iron_sword', count: 1 }; p.inventory.slots[1] = { item: 'blockbound:lapis_lazuli', count: 9 }; g.server.markInv(p);`);
  await open('enchanting', `const t = m.marks('table')[0]; for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (/enchanting_table/.test(B.registry.blockName(g.server.world.getBlock(Math.floor(t.x) + x, Math.floor(t.y), Math.floor(t.z) + z)))) { const q = { x: Math.floor(t.x) + x, y: Math.floor(t.y), z: Math.floor(t.z) + z }; ${beside('q.x', 'q.y', 'q.z', 0.6)} }`);
  await act(page, 'const at = (i) => p.inventory.slots.findIndex((s) => s?.item === i); for (const i of ["blockbound:iron_sword", "blockbound:lapis_lazuli"]) g.server.handle(p.id, { t: "inventoryClick", slot: at(i), button: 0, shift: true });');
  await expect(page.locator('[data-testid=enchant-offer-2]')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('enchanting.png') });
  await press('[data-testid=enchant-offer-2]');
  await expect.poll(() => act<number>(page, 'return Object.keys(p.menu?.slots?.[0]?.ench ?? {}).length;')).toBeGreaterThan(0);
  await shut('enchanting');
  await expect.poll(() => act<number>(page, 'return p.stats.xp.level;')).toBeGreaterThan(60);
  expect(await act<boolean>(page, 'return p.inventory.slots.some((s) => s?.item === "blockbound:iron_sword" && s.ench);')).toBe(true);

  // A crate comes down under a beam, and is broken open by hand: eight seconds, and 180 points for the team.
  await act(page, 'm.send(); const d = m.drops[0]; d.lands = m.tick + 160;');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.airdrops.group.visible)).toBe(true);
  await expect.poll(() => shown(page)).toMatch(/Airdrop incoming/);
  await expect.poll(() => act<string>(page, 'return m.drops[0].state;'), { timeout: 40_000 }).toBe('landed');
  await expect.poll(() => shown(page)).toMatch(/airdrop has landed/i);
  for (let i = 0; i < 4 && (await act<string>(page, 'return m.drops[0].state;')) === 'landed'; i++) {
    await act(page, `const d = m.drops[0]; ${beside('d.x', 'd.y', 'd.z', 0.5)}`);
    await page.waitForTimeout(900);
    if (i === 0) await page.screenshot({ path: test.info().outputPath('crate.png') });
    const from = Date.now(), broken = async () => { while (Date.now() - from < 22_000 && (await act<string>(page, 'return m.drops[0]?.state ?? "gone";')) === 'landed') await page.waitForTimeout(250); };
    if (isMobile) {
      const c = await page.context().newCDPSession(page), at = [{ x: view.width / 2, y: view.height / 2 }];
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at }); await broken(); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else { await page.mouse.move(view.width / 2, view.height / 2); await page.mouse.down(); await broken(); await page.mouse.up(); }
  }
  expect(await act<number>(page, 'return m.inIt.filter((s) => s.team === me.team).reduce((n, s) => n + s.score, 0);')).toBe(180);
  await expect.poll(() => shown(page)).toMatch(/opened the airdrop/);
  await page.screenshot({ path: test.info().outputPath('opened.png') });

  // The quiet is over: somebody goes, and that is worth 65 points.
  await act(page, 'if (m.played < 498) m.played = 498;');
  await expect.poll(() => shown(page)).toMatch(/Grace period over/);
  const was = await act<number>(page, 'return me.score;');
  const prey = (await act<string>(page, 'const o = m.inIt.find((s) => s.up && s.team !== me.team); g.server.strike(m.body(o), 100, "player", p); return o.name;')).replace('[BOT] ', '');
  await expect.poll(() => shown(page)).toMatch(/eliminated/i);
  expect(await shown(page)).toContain(prey);
  await expect.poll(() => act<number>(page, 'return me.score;')).toBe(was + 68); // (and 3 for everybody one outlasts)
  await expect(page.getByTestId('mcc-left')).toContainText('31 players');
  await expect(page.locator('.mcc-hud .m-side i u.x')).toHaveCount(1);

  // The last stand: hearts go.
  await act(page, 'm.played = 9 * 60 * 20 + 60 * 8 - 1;');
  await expect.poll(() => act<number>(page, 'return p.stats.maxHealth;')).toBeLessThanOrEqual(12);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('lastStand.png') });
  // And oneself: out, with all hearts back, and able to watch.
  await act(page, 'g.server.strike(p, 100, "generic");');
  await expect.poll(() => act<boolean>(page, 'return me.up;')).toBe(false);
  await expect(page.locator('.mcc-hud .m-watch')).toContainText('You are out');
  await expect.poll(() => act<number>(page, 'return p.stats.maxHealth;')).toBe(20);
  // All the others but one team.
  await act(page, 'const last = m.inIt.find((s) => s.up && s.team !== me.team).team; for (const o of m.inIt.filter((s) => s.up && s.team !== last)) g.server.strike(m.body(o), 100, "generic");');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.phase === 'done'; }, null, { timeout: 40_000, polling: 100 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('podium.png') });
  await expect(page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('result.png') });
  // One row for each team, with its people; one's own numbers below.
  await expect(page.locator('[data-screen=mcc-result] .mcc-table.by tr')).toHaveCount(9);
  await expect(page.locator('[data-screen=mcc-result] tr.me .who span')).toHaveCount(4);
  await expect(page.locator('[data-screen=mcc-result] .mcc-own')).toContainText('You: 1 kill,');
  for (const b of await page.locator('[data-screen=mcc-result] button').all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5); }
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  expect(errors).toEqual([]);
});
