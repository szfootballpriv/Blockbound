import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';
import { button, plugIn, sticks, tap } from './pad';

/** All seven minigames with nothing but a (pretend) controller: the menus, a match of each, running, looking and jumping, and the one thing each game is about. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => { const m = (window.__blockbound as any).mcc?.hub?.matches[0]; if (m?.phase === 'count' && m.timer > 60 && x === 'play') m.timer = 60; return document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x; }, p, { timeout });
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), p = g.server.players.get(g.playerId), to = (x, y, z, yaw = 0, pitch = 0) => { g.server.teleport(p, x, y, z, yaw, pitch); g.yaw = yaw; g.pitch = pitch; }; ${f} })()`) as Promise<T>;
/** In front of a chest, looking at it. */
const AT_CHEST = `const c = m.chests.filter((o) => B.registry.blockName(g.server.world.getBlock(o.x, o.y + 1, o.z)) === 'blockbound:air').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[window.nth ?? 0], land = m.land;
  for (const [dx, dz] of [[0, 2], [2, 0], [0, -2], [-2, 0], [0, 1], [1, 0], [0, -1], [-1, 0]]) { const a = land.under(c.x + dx + 0.5, c.y, c.z + dz + 0.5); if (a && Math.abs(a.h - c.y) < 0.6) { to(c.x + dx + 0.5, a.h, c.z + dz + 0.5, Math.atan2(dx, dz), -Math.atan2(a.h + 1.1 - c.y, Math.hypot(dx, dz))); break; } }`;

test('all seven minigames with a controller', async ({ page }) => {
  test.setTimeout(280_000);
  const errors = collectErrors(page);
  await plugIn(page);
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 3 })); });
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  const over = (sel: string) => page.evaluate((s) => !!document.querySelector('.pad-over')?.matches(s), sel);
  /** With the left stick the pointer goes to a button, as a hand would do it, and A presses it. */
  const go = async (sel: string) => {
    const box = (await page.locator(`${sel}:visible`).first().boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    for (let i = 0; i < 400 && !(await over(sel)); i++) {
      const c = await page.evaluate(() => { const t = (document.querySelector('.pad-cursor') as HTMLElement | null)?.style.transform ?? '', m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(t); return m ? [Number(m[1]), Number(m[2])] : [innerWidth / 2, innerHeight / 2]; });
      const dx = x - c[0], dy = y - c[1], d = Math.hypot(dx, dy) || 1, k = Math.min(1, 0.25 + d / 300);
      await sticks(page, dx / d * k, dy / d * k);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    }
    await sticks(page);
    expect(await over(sel), sel).toBe(true);
    await tap(page, 'a');
  };
  const at = () => act<{ x: number; y: number; z: number; yaw: number; item: string }>(page, 'return { x: g.physics.x, y: g.physics.y, z: g.physics.z, yaw: g.yaw, item: g.inventory.slots[g.inventory.selected]?.item ?? "" };');
  /** The hotbar, one step at a time, until this is in hand. */
  const take = async (item: RegExp) => { for (let i = 0; i < 9 && !item.test((await at()).item); i++) { await tap(page, 'rb'); await page.waitForTimeout(60); } expect((await at()).item).toMatch(item); };
  const press = async (b: 'lt' | 'rt', ms = 90) => { await button(page, b, true); await page.waitForTimeout(ms); await button(page, b, false); };

  /** What the game is about, by hand. */
  const games: [string, () => Promise<void>][] = [
    ['battle_box', async () => {
      expect(await act<string>(page, 'return p.inventory.armor[3]?.item;')).toBe('blockbound:leather_boots');
      // The middle is open: a block of it cut out with the right trigger, and one's own wool put in its place with the left one.
      await act(page, 'm.played = Math.max(m.played, 200); const q = m.square[4]; to(q[0] + 0.5, q[1] + 1, q[2] + 1.6, 0, -0.95);');
      await expect.poll(() => act<boolean>(page, 'return m.open;')).toBe(true);
      const there = () => act<string>(page, 'return m.standsOn(4);');
      await take(/shears$/);
      await expect.poll(() => act<boolean>(page, 'const t = g.interaction.target, q = m.square[4]; return !!t && t.x === q[0] && t.y === q[1] && t.z === q[2];')).toBe(true);
      await button(page, 'rt', true); await expect.poll(there).toBe('none'); await button(page, 'rt', false);
      await take(/_wool$/); await press('lt');
      await expect.poll(there).toBe(await act<string>(page, 'return me.team;'));
      // Somebody of the other side with the sword: their name in the middle, once, and the kill counted once.
      await take(/_sword$/);
      await act(page, 'const o = m.inIt.find((s) => s.up && s.team !== me.team), t = m.body(o), q = m.square[4]; t.stats.health = 1; window.prey = o.name.replace("[BOT] ", ""); to(q[0] + 0.5, q[1] + 1, q[2] + 1.5, 0, -0.1); g.server.teleport(t, q[0] + 0.5, q[1] + 1, q[2] - 0.6, 0, 0);');
      await page.waitForTimeout(700); await press('rt');
      await expect.poll(() => act<number>(page, 'return me.kills;')).toBe(1);
      const names = () => page.evaluate(() => { const w = window as any; return (w.__blockbound.mccHud.show.shown as { what: string; text: string }[]).filter((o) => o.text.includes(w.prey)).length; });
      await expect.poll(names).toBe(1);
    }],
    ['parkour_tag', async () => {
      // A runner right in front of the hunter: one touch with the right trigger.
      for (let i = 0; i < 5 && !(await act<number>(page, 'return me.kills;')); i++) {
        await act(page, `const o = m.inIt.find((s) => s.up && s.team !== me.team && !m.isHunter(s)), t = m.body(o), land = m.arena, [hx, hy, hz] = window.home;
          for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) { const a = land.under(hx + dx, hy, hz + dz); if (a && Math.abs(a.h - hy) < 0.1) { g.server.teleport(t, hx + dx, hy, hz + dz, 0, 0); to(hx, hy, hz, Math.atan2(-dx, -dz), -0.2); break; } }`);
        await page.waitForTimeout(800); await press('rt'); await page.waitForTimeout(500);
      }
      expect(await act<number>(page, 'return me.kills;')).toBe(1);
    }],
    ['sky_battle', async () => {
      await act(page, AT_CHEST); await page.waitForTimeout(700); await press('lt');
      await expect.poll(() => act<string>(page, 'return p.menu?.kind ?? "";')).toBe('chest');
      await page.waitForTimeout(300); await tap(page, 'b');
      await expect.poll(() => act<string>(page, 'return p.menu?.kind ?? "";')).not.toBe('chest');
    }],
    ['parkour_warrior', async () => {
      // The feather takes one back to where the run began.
      const off = () => act<number>(page, 'const s = m.places.checks[0]; return Math.hypot(g.physics.x - s.x, g.physics.z - s.z);');
      await act(page, 'const s = m.places.checks[0]; to(s.x, s.y, s.z, s.yaw ?? 0);'); await expect.poll(() => act<number>(page, 'return m.runOf(me).at;')).toBe(0);
      await expect.poll(off).toBeLessThan(0.3);
      await sticks(page, 0, -1); await page.waitForTimeout(250); await sticks(page);
      await expect.poll(off).toBeGreaterThan(0.4);
      await take(/feather$/); await press('lt');
      await expect.poll(off).toBeLessThan(0.2);
    }],
    ['tgttos', async () => {
      await act(page, 'const h = m.places.hens[2]; to(h.x, h.y - 1, h.z + 2, 0, 0.02);'); await page.waitForTimeout(500);
      for (let i = 0; i < 6 && !(await act<boolean>(page, 'return m.raceOf(me).done !== null;')); i++) { await act(page, 'g.yaw = 0; g.pitch = 0.02;'); await press('rt'); await page.waitForTimeout(500); }
      expect(await act<number>(page, 'return m.raceOf(me).place;')).toBe(1);
    }],
    ['survival_games', async () => {
      for (let i = 0; i < 5 && (await act<string>(page, 'return p.menu?.kind ?? "";')) !== 'chest'; i++) { await act(page, `window.nth = ${i}; ${AT_CHEST}`); await page.waitForTimeout(800); await press('lt'); await page.waitForTimeout(500); }
      expect(await act<string>(page, 'return p.menu?.kind ?? "";')).toBe('chest');
      await tap(page, 'b');
      await expect.poll(() => act<string>(page, 'return p.menu?.kind ?? "";')).not.toBe('chest');
    }],
    ['hole_in_the_wall', async () => {
      await act(page, 'm.sendAt = Infinity; m.field.all = []; m.best = null; m.host.changed();');
      expect(await act<number>(page, 'return m.field.all.length;')).toBe(0);
    }],
  ];

  for (const [id, own] of games) await test.step(id, async () => {
    await go(id === 'battle_box' ? '[data-screen=main] [data-action=minigames]' : '[data-screen=pause] [data-action=restart]');
    await go(`[data-game=${id}]`);
    await go('[data-action=play]');
    await page.waitForFunction((g) => (window.__blockbound as any).mcc?.hub?.matches[0]?.choice.game === g, id);
    await phase(page, 'count');
    if (id === 'battle_box') {
      // A kit off the wall, with the left trigger.
      await act(page, 'const w = m.stands().find((o) => o.team === me.team && o.kit === "healer"); to(w.x, w.y - 1, w.z + (w.yaw ? -2 : 2), w.yaw ? Math.PI : 0, -0.12); window.w = w; const dx = w.x - p.x, dz = w.z - p.z; g.yaw = Math.atan2(-dx, -dz);');
      await page.waitForTimeout(500);
      await expect.poll(() => act<boolean>(page, 'return g.interaction.target?.x === Math.floor(window.w.x) && g.interaction.target?.z === Math.floor(window.w.z);')).toBe(true);
      await press('lt');
      await expect(page.locator('[data-testid=mcc-kits] .mine')).toContainText('Healer');
    }
    if (id === 'parkour_tag') {
      // The bell makes one the hunter.
      const bell = await act<number>(page, 'const b = m.places?.bells?.find?.((o) => o.tag === me.team || o.team === me.team); return b ? 1 : 0;');
      test.info().annotations.push({ type: 'bell', description: String(bell) });
      await act(page, `let at = null; for (let y = -3; y <= 5; y++) for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) { const a = Math.floor(p.x) + x, b = Math.floor(p.y) + y, c = Math.floor(p.z) + z; if (/^blockbound:bell/.test(B.registry.blockName(g.server.world.getBlock(a, b, c))) && (!at || Math.hypot(x, z) < at.d)) at = { a, b, c, d: Math.hypot(x, z) }; }
        window.bell = at; for (const [dx, dz] of [[0, 2], [2, 0], [0, -2], [-2, 0]]) { const u = m.arena.under(at.a + dx + 0.5, p.y, at.c + dz + 0.5); if (u && Math.abs(u.h - p.y) < 0.6) { to(at.a + dx + 0.5, u.h, at.c + dz + 0.5, Math.atan2(dx, dz), Math.atan2(at.b + 0.5 - u.h - 1.62, Math.hypot(dx, dz))); break; } }`);
      await page.waitForTimeout(500);
      await press('lt');
      await expect(page.getByTestId('mcc-hunt')).toContainText('You are the hunter');
    }
    await phase(page, 'play');
    await act(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined; window.home = [p.x, p.y, p.z];');
    await page.waitForTimeout(300);
    // Run, look about, jump.
    const a = await at();
    await sticks(page, 0, -1); await page.waitForTimeout(450); await sticks(page);
    const b = await at();
    expect(Math.hypot(a.x - b.x, a.z - b.z), `${id}: running`).toBeGreaterThan(0.4);
    await sticks(page, 0, 0, 1, 0); await page.waitForTimeout(300); await sticks(page);
    expect(Math.abs((await at()).yaw - b.yaw), `${id}: looking`).toBeGreaterThan(0.15);
    await expect.poll(() => act<boolean>(page, 'return g.physics.onGround;')).toBe(true);
    const y = (await at()).y; let top = y;
    await button(page, 'a', true); for (let i = 0; i < 14; i++) { top = Math.max(top, (await at()).y); await page.waitForTimeout(25); } await button(page, 'a', false);
    expect(top, `${id}: jumping`).toBeGreaterThan(y + 0.7);
    await own();
    await expect(page.locator('.mcc-hud .m-time')).toHaveText(/\d:\d\d/);
    await page.screenshot({ path: test.info().outputPath(`${id}.png`) });
    // Start opens the pause screen, and out of it to the menu.
    await tap(page, 'start');
    await page.waitForSelector('[data-screen=pause]');
    await go('[data-screen=pause] [data-action=leave]');
    await page.waitForFunction(() => { const b = window.__blockbound as any; return b.mcc.view?.at === 'lobby' && b.mcc.hub.matches.length === 0; }, null, { timeout: 20_000 });
    // The next one is chosen in the lobby.
    await page.waitForFunction(() => window.__blockbound!.game!.state === 'playing');
    await tap(page, 'start'); await page.waitForSelector('[data-screen=pause]');
  });
  expect(errors).toEqual([]);
});
