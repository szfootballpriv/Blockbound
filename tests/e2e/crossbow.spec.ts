import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle, waitPlaying } from './helpers';

/** Crossbows, thrown snowballs and eggs, and the scroll wheel, with a real keyboard and mouse. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 }));
  });
});

type Stack = { item: string; count: number; damage?: number; loaded?: string } | null;
const inv = (page: Page) => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return { slots: i.slots, off: i.offhand ?? null, selected: i.selected } as { slots: Stack[]; off: Stack; selected: number }; });
const held = async (page: Page) => { const i = await inv(page); return i.slots[i.selected]; };
const put = (page: Page, stacks: Record<number, Stack>, off: Stack = null) => page.evaluate(([stacks, off]) => {
  const s = window.__blockbound!.game!.server, me = s.players.get('local')!;
  me.inventory.slots.fill(null);
  for (const [i, st] of Object.entries(stacks)) me.inventory.slots[Number(i)] = st as never;
  me.inventory.offhand = off as never;
  (s as unknown as { markInv(p: unknown): void }).markInv(me);
}, [stacks, off] as const);
const S = (item: string, count = 1): Stack => ({ item: `blockbound:${item}`, count });
const flying = (page: Page) => page.evaluate(() => { const e = window.__blockbound!.game!.server.entities; return { arrows: e.arrows.size, thrown: e.thrown.size }; });
const drawn = (page: Page, ticks: number) => page.waitForFunction((t) => (window.__blockbound!.game!.interaction.eating ?? -1) >= t, ticks, { timeout: 20_000 });
const icon = (page: Page, i: number) => page.locator(`[data-testid=hotbar] .slot`).nth(i).locator('img').getAttribute('src');

test('survival: craft one, load it, see it, save it loaded, shoot it', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { name: 'Bolts', seed: 'bolts', mode: 'survival' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.server.mobs.spawning = false; });
  await put(page, { 0: S('crafting_table'), 1: S('stick', 3), 2: S('iron_ingot'), 3: S('string', 2), 4: S('tripwire_hook'), 9: S('arrow', 5) });

  // At a crafting table, with the mouse.
  await ensurePointerLock(page);
  await page.keyboard.press('Digit1');
  await look(page, 0, -35);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await inv(page)).slots[0]).toBeNull();
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  const slot = (n: number) => page.locator(`[data-testid=inventory-screen] [data-slot="${n}"]`).first();
  for (const [from, cells] of [[1, [101, 103, 108]], [2, [102]], [3, [104, 106]], [4, [105]]] as const) {
    await slot(from).click();
    for (const c of cells) await slot(c).click({ button: 'right' });
  }
  await expect(page.locator('[data-testid=craft-result] img')).toHaveCount(1);
  await slot(100).click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await inv(page)).slots.findIndex((s) => s?.item === 'blockbound:crossbow')).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();

  // Holding the button draws it: the picture in the hotbar follows, the walk slows down, the view does not zoom.
  await put(page, { 0: S('crossbow'), 9: S('arrow', 5) });
  await ensurePointerLock(page);
  await page.keyboard.press('Digit1');
  await look(page, 0, 0);
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:crossbow');
  await page.waitForTimeout(300);
  const plain = await icon(page, 0);
  await page.mouse.down({ button: 'right' });
  await drawn(page, 16);
  const half = await icon(page, 0);
  await drawn(page, 27);
  const full = await icon(page, 0);
  expect(new Set([plain, half, full]).size).toBe(3);
  await page.screenshot({ path: test.info().outputPath('drawn.png') });
  expect((await held(page))!.loaded).toBeUndefined();
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => (await held(page))!.loaded).toBe('arrow');
  await expect.poll(() => icon(page, 0)).not.toBe(full);
  expect((await inv(page)).slots[9]!.count).toBe(4);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('loaded.png') });

  // The tooltip says what is in it.
  await page.keyboard.press('KeyE');
  await slot(0).hover();
  await expect(page.locator('.tooltip')).toHaveText(/Crossbow\s+Projectile: Arrow/);
  await page.keyboard.press('Escape');

  // Save, quit, reload: still loaded.
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]', { timeout: 30_000 });
  await page.reload();
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry', { hasText: 'Bolts' }).click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await waitIdle(page);
  await expect.poll(async () => (await held(page))?.loaded).toBe('arrow');

  // One press and the arrow is gone.
  await ensurePointerLock(page);
  await look(page, 0, 20);
  if ((await held(page))!.loaded) await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await flying(page)).arrows).toBe(1);
  await expect.poll(async () => await held(page)).toEqual({ ...S('crossbow'), damage: 1 });

  // Snowballs and eggs: thrown with the same button, used up one by one.
  await put(page, { 0: S('snowball', 3), 1: S('egg', 3) });
  await page.waitForTimeout(200);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await inv(page)).slots[0]!.count).toBe(2);
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(200);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await inv(page)).slots[1]!.count).toBe(2);
  await expect.poll(async () => (await flying(page)).thrown, { timeout: 20_000 }).toBe(0); // and break where they land
  expect(errors).toEqual([]);
});

test('in the arena: set up with crossbow and snowballs, a bolt hurts, a shield stops it, a snowball only pushes', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=pvp]');
  const opt = (k: string) => page.locator(`[data-key=${k}]`), val = (k: string) => opt(k).locator('.val');
  // A crossbow alone makes arrows worth choosing.
  await page.click('[data-preset="0"]');
  await expect(opt('arrows')).toBeDisabled();
  await opt('crossbow').click();
  await expect(val('crossbow')).toHaveText('ON');
  await expect(opt('arrows')).toBeEnabled();
  for (const v of ['8', '16', 'None']) { await opt('snowballs').click(); await expect(val('snowballs')).toHaveText(v); }
  await page.locator('.pvp-presets button', { hasText: 'Crossbow' }).click();
  await expect(val('snowballs')).toHaveText('16');
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await page.click('[data-action=kit]');
  await expect(page.locator('[data-testid=kit-editor] [data-slot="8"] img')).toHaveAttribute('data-item', 'blockbound:crossbow');
  await expect(page.locator('[data-testid=kit-editor] [data-slot="7"] img')).toHaveAttribute('data-item', 'blockbound:snowball');
  await page.click('[data-action=done]');
  await page.click('[data-action=fight]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'countdown', null, { timeout: 90_000 });
  await page.evaluate(() => { window.__blockbound!.session!.bot.tick = () => undefined; });
  await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase === 'fight', null, { timeout: 60_000 });
  await ensurePointerLock(page);
  /** The bot six blocks ahead, whole again, its shield up or down. */
  const setUp = (shield: boolean) => page.evaluate((shield) => {
    const g = window.__blockbound!.game!, s = g.server, me = s.players.get('local')!, bot = s.players.get('pvp-bot')!;
    g.yaw = 0; g.pitch = -0.04;
    s.teleport(bot, me.x, me.y, me.z - 6, Math.PI);
    bot.yaw = Math.PI;
    bot.stats.health = 20; bot.stats.invulnerable = 0; bot.stats.food = 10;
    s.handle('pvp-bot', shield ? { t: 'startUse', hand: 'off' } : { t: 'stopUse' });
  }, shield);
  const bot = () => page.evaluate(() => { const b = window.__blockbound!.game!.server.players.get('pvp-bot')!; return { health: b.stats.health, wear: b.inventory.offhand?.damage ?? 0 }; });
  await page.keyboard.press('Digit9');
  await page.waitForTimeout(200);
  const load = async () => {
    await page.mouse.down({ button: 'right' });
    await drawn(page, 27);
    await page.mouse.up({ button: 'right' });
    await expect.poll(async () => (await held(page))!.loaded).toBe('arrow');
  };
  await load();
  await setUp(false);
  await page.waitForTimeout(300);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await bot()).health).toBeLessThan(18);
  await load();
  await setUp(true);
  await page.waitForTimeout(600); // (it takes a quarter of a second to count)
  await page.screenshot({ path: test.info().outputPath('shield.png') });
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await bot()).wear).toBeGreaterThanOrEqual(8);
  expect((await bot()).health).toBe(20);
  await setUp(false);
  await page.keyboard.press('Digit8');
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const w = window as unknown as { pushed: number }, s = window.__blockbound!.game!.server as unknown as { knock(...a: unknown[]): void }, knock = s.knock;
    w.pushed = 0;
    s.knock = function (...a: unknown[]) { w.pushed++; return knock.apply(this, a); };
  });
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => page.evaluate(() => (window as unknown as { pushed: number }).pushed)).toBe(1);
  expect((await bot()).health).toBe(20);
  expect(errors).toEqual([]);
});

test('the scroll wheel: slower, faster or off, and an Apple mouse that glides on does not run away', async ({ page }) => {
  await createWorld(page, { seed: 'wheel', mode: 'creative' });
  await waitIdle(page);
  await ensurePointerLock(page);
  const at = async () => (await inv(page)).selected;
  const pick = async (n: number) => { await page.keyboard.press(`Digit${n + 1}`); await expect.poll(at).toBe(n); };
  /** The stream a Magic Mouse sends for one swipe: dozens of small events, dying away. */
  const swipe = () => page.evaluate(async () => {
    const c = document.pointerLockElement!;
    for (let i = 0; i < 60; i++) {
      c.dispatchEvent(new WheelEvent('wheel', { deltaY: i < 6 ? [4, 12, 24, 40, 36, 28][i] : Math.max(1, Math.round(24 * 0.92 ** (i - 6))), bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  await pick(0);
  await swipe();
  await page.waitForTimeout(150);
  expect(await at()).toBeGreaterThanOrEqual(1);
  expect(await at()).toBeLessThanOrEqual(4);

  const set = async (value: string, label: string) => {
    await page.evaluate(() => document.exitPointerLock());
    await page.click('[data-screen=pause] [data-action=options]');
    await page.click('[data-action=mouseTouch]');
    const s = page.locator('[data-setting=scrollSensitivity]');
    await s.locator('input').fill(value);
    await expect(s.locator('.label')).toHaveText(label);
    await page.screenshot({ path: test.info().outputPath(`wheel-${value}.png`) });
    await page.click('[data-screen=mouse-touch] [data-action=done]');
    await page.click('[data-screen=options] [data-action=done]');
    await page.click('[data-action=resume]');
    await ensurePointerLock(page);
  };
  await set('0', 'Scroll Wheel: OFF');
  await pick(2);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 100);
  await swipe();
  await page.waitForTimeout(150);
  expect(await at()).toBe(2);
  await set('2', 'Scroll Wheel: 200%');
  await pick(2);
  await page.mouse.wheel(0, 100);
  await expect.poll(at).toBe(4);
  // Remembered.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('blockbound.settings')!).scrollSensitivity)).toBe(2);
});
