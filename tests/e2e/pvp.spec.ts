import { expect, test, type Page } from '@playwright/test';
import { collectErrors, ensurePointerLock } from './helpers';

/**
 * The PvP mode as a player meets it: from the main menu through setup, kit
 * and count into fights with real keys and mouse, to the result screen and a
 * rematch. The fighting itself is measured in tests/unit/pvp-*.test.ts.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 }));
  });
});

const phase = (page: Page) => page.evaluate(() => window.__blockbound!.session?.match.state.phase ?? null);
const waitPhase = (page: Page, p: string, timeout = 90_000) => page.waitForFunction((p) => window.__blockbound?.session?.match.state.phase === p, p, { timeout });
const opt = (page: Page, key: string) => page.locator(`[data-key=${key}]`);
/** Click an option round to a value. */
async function choose(page: Page, key: string, value: string) {
  for (let i = 0; i < 9; i++) { if ((await opt(page, key).locator('.val').textContent()) === value) return; await opt(page, key).click(); }
  throw new Error(`${key} never became ${value}`);
}
async function openSetup(page: Page) {
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=pvp]');
  await page.waitForSelector('[data-screen=pvp-setup]');
}
/** Into the fight; `still` keeps the bot from doing anything. */
async function begin(page: Page, still = false) {
  await page.click('[data-action=fight]');
  await waitPhase(page, 'countdown');
  if (still) await stillBot(page);
  await waitPhase(page, 'fight');
}
const stillBot = (page: Page) => page.evaluate(() => { window.__blockbound!.session!.bot.tick = () => undefined; });
const kill = (page: Page, who: 'local' | 'pvp-bot') => page.evaluate((who) => { const s = window.__blockbound!.game!.server, p = s.players.get(who)!; p.stats.invulnerable = 0; s.damage(p, 1000, 'generic'); }, who);

test('setting up: every option cycles, presets fill in the kit, and it is remembered', async ({ page }) => {
  const errors = collectErrors(page);
  await openSetup(page);
  const cycle = async (key: string, values: string[]) => {
    await choose(page, key, values[0]);
    for (const v of [...values.slice(1), values[0]]) { await opt(page, key).click(); await expect(opt(page, key).locator('.val')).toHaveText(v); }
  };
  await cycle('level', ['Easy', 'Normal', 'Hard', 'Expert']);
  await cycle('armor', ['None', 'Turtle Shell', 'Leather', 'Copper', 'Gold', 'Chainmail', 'Iron', 'Diamond', 'Netherite']);
  await cycle('sword', ['None', 'Wood', 'Gold', 'Stone', 'Copper', 'Iron', 'Diamond', 'Netherite']);
  await cycle('axe', ['None', 'Wood', 'Gold', 'Stone', 'Copper', 'Iron', 'Diamond', 'Netherite']);
  await cycle('spear', ['None', 'Wood', 'Gold', 'Stone', 'Copper', 'Iron', 'Diamond', 'Netherite']);
  await cycle('food', ['None', 'Steak', 'Gold Apples']);
  await cycle('ench', ['None', 'Light', 'Strong', 'Maximum', 'Full']);
  await cycle('webs', ['None', '10', '16', '32', '64']);
  await cycle('rounds', ['First to 1', 'First to 3', 'First to 5', 'First to 10']);
  for (const k of ['shield', 'water', 'lava', 'bow', 'crossbow', 'flint']) await cycle(k, ['ON', 'OFF']);
  await cycle('snowballs', ['None', '8', '16']);
  await cycle('mace', ['None', 'Density', 'Breach', '2 maces (one each)']);
  await cycle('winds', ['None', '16', '32', '64']);
  await cycle('pearls', ['None', '4', '8', '16', '32', '64']);
  await cycle('strengths', ['None', '3 (II 1:30)', '6 (II 1:30)', '9 (II 1:30)', '12 (II 1:30)']);
  for (const k of ['speeds', 'fires']) await cycle(k, ['None', '1 (8:00)', '2 (8:00)', '3 (8:00)', '5 (8:00)']);
  // Amounts only matter with the thing itself.
  await choose(page, 'food', 'Steak');
  await expect(opt(page, 'gaps')).toBeDisabled();
  await choose(page, 'food', 'Gold Apples');
  await cycle('gaps', ['10', '16', '32', '64']);
  await choose(page, 'bow', 'OFF');
  await expect(opt(page, 'arrows')).toBeEnabled(); // still for the crossbow
  await choose(page, 'crossbow', 'OFF');
  await expect(opt(page, 'arrows')).toBeDisabled();
  // Right click goes back one.
  await choose(page, 'webs', '16');
  await opt(page, 'webs').click({ button: 'right' });
  await expect(opt(page, 'webs').locator('.val')).toHaveText('10');
  await page.click('[data-preset="2"]');
  await expect(opt(page, 'bow').locator('.val')).toHaveText('ON');
  await choose(page, 'level', 'Hard');
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await openSetup(page);
  await expect(opt(page, 'level').locator('.val')).toHaveText('Hard');
  await expect(opt(page, 'bow').locator('.val')).toHaveText('ON');
  await page.click('[data-action=back]');
  await page.waitForSelector('[data-screen=main]');
  expect(errors).toEqual([]);
});

test('the kit editor moves things about, and every round starts that way', async ({ page }) => {
  await openSetup(page);
  await page.click('[data-preset="1"]');
  await page.click('[data-action=kit]');
  const slot = (i: number) => page.locator(`[data-testid=kit-editor] [data-slot="${i}"]`);
  await slot(0).click();
  await slot(4).click();
  await expect(slot(4).locator('img')).toHaveAttribute('data-item', 'blockbound:diamond_sword');
  await expect(slot(0).locator('img')).toHaveCount(0);
  // Swapping two things, and the keys.
  await slot(1).click();
  await slot(4).click();
  await expect(slot(1).locator('img')).toHaveAttribute('data-item', 'blockbound:diamond_sword');
  await slot(1).hover();
  await page.keyboard.press('9');
  await expect(slot(8).locator('img')).toHaveAttribute('data-item', 'blockbound:diamond_sword');
  await slot(8).hover();
  await page.keyboard.press('f');
  await expect(slot(40).locator('img')).toHaveAttribute('data-item', 'blockbound:diamond_sword');
  await expect(slot(8).locator('img')).toHaveAttribute('data-item', 'blockbound:shield');
  await page.click('[data-action=done]');
  await begin(page, true);
  const bag = () => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return [i.offhand?.item, i.slots[8]?.item, i.slots[4]?.item, i.armor?.[1]?.item]; });
  const want = ['blockbound:diamond_sword', 'blockbound:shield', 'blockbound:diamond_axe', 'blockbound:diamond_chestplate'];
  expect(await bag()).toEqual(want);
  // Whatever becomes of it, the next round starts the same.
  await ensurePointerLock(page);
  await page.keyboard.press('f');
  await kill(page, 'pvp-bot');
  await waitPhase(page, 'over');
  await waitPhase(page, 'countdown');
  await expect.poll(bag).toEqual(want);
});

test('rounds, score, reset, defeat and victory, rematch; nothing is saved', async ({ page }) => {
  const errors = collectErrors(page);
  await openSetup(page);
  await page.click('[data-preset="4"]');
  await choose(page, 'rounds', 'First to 3');
  await page.click('[data-action=fight]');
  await waitPhase(page, 'countdown');
  await stillBot(page);
  // Held in place during the count.
  await ensurePointerLock(page);
  const z0 = await page.evaluate(() => window.__blockbound!.game!.physics.z);
  await page.keyboard.down('w');
  await expect(page.locator('[data-testid=match-call]')).toContainText('first to 3');
  await page.waitForTimeout(300);
  if (await phase(page) === 'countdown') expect(await page.evaluate(() => window.__blockbound!.game!.physics.z)).toBeCloseTo(z0, 3);
  await waitPhase(page, 'fight');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.z)).toBeLessThan(z0 - 1);
  await page.keyboard.up('w');
  // Water and lava at one's feet, by hand.
  const at = async (item: number) => {
    await page.keyboard.press(String(item));
    await page.evaluate(() => { const g = window.__blockbound!.game!; g.pitch = -1.0; });
    await page.waitForTimeout(200);
    await page.mouse.click(640, 360, { button: 'right' });
  };
  await at(6);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.session!.match.changes)).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('water.png') });
  await kill(page, 'pvp-bot');
  await expect(page.locator('[data-testid=match-call]')).toContainText('Round won!');
  await expect(page.locator('[data-testid=match-score]')).toHaveText('1 - 0');
  await waitPhase(page, 'countdown');
  expect(await page.evaluate(() => {
    const w = window.__blockbound!.game!.world, name = window.__blockbound!.registry.blockName;
    let water = 0;
    for (let x = -24; x <= 24; x++) for (let z = -24; z <= 24; z++) for (let y = 64; y < 70; y++) if (name(w.getBlock(x, y, z)).includes('water')) water++;
    return [water, window.__blockbound!.session!.match.changes];
  })).toEqual([0, 0]);
  await waitPhase(page, 'fight');
  // Dying: no respawn screen, the next round comes by itself.
  await kill(page, 'local');
  await expect(page.locator('[data-testid=match-call]')).toContainText('Round lost');
  await expect(page.locator('[data-testid=death-screen]')).toBeHidden();
  await waitPhase(page, 'countdown');
  await expect.poll(() => page.evaluate(() => [window.__blockbound!.game!.state, window.__blockbound!.game!.stats.health])).toEqual(['playing', 20]);
  for (const who of ['local', 'local'] as const) { await waitPhase(page, 'fight'); await kill(page, who); await page.waitForTimeout(100); await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase !== 'fight'); }
  await expect(page.locator('[data-testid=pvp-result]')).toHaveText('Defeat');
  await expect(page.locator('[data-testid=pvp-final]')).toHaveText('1 - 3');
  await page.screenshot({ path: test.info().outputPath('defeat.png') });
  // Escape does not slip back into a finished match.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=pvp-result]')).toBeVisible();
  await page.click('[data-action=rematch]');
  await waitPhase(page, 'countdown');
  await expect(page.locator('[data-testid=match-score]')).toHaveText('0 - 0');
  expect(await page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');
  for (let i = 0; i < 3; i++) { await waitPhase(page, 'fight'); await kill(page, 'pvp-bot'); await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase !== 'fight'); }
  await expect(page.locator('[data-testid=pvp-result]')).toHaveText('Victory!');
  await page.screenshot({ path: test.info().outputPath('victory.png') });
  await page.click('[data-screen=pvp-result] [data-action=setup]');
  await page.waitForSelector('[data-screen=pvp-setup]');
  expect(await page.evaluate(() => [window.__blockbound!.game, window.__blockbound!.session])).toEqual([null, null]);
  // No world came of any of it.
  await page.click('[data-action=back]');
  await page.click('[data-action=singleplayer]');
  await expect(page.locator('.world-empty')).toHaveText('No worlds yet. Create one!');
  expect(await page.evaluate(async () => (await window.__blockbound!.storage.listChunkKeys('pvp-arena')).size)).toBe(0);
  expect(errors).toEqual([]);
});

test('the pause menu of a match: resume, restart, leave', async ({ page }) => {
  await openSetup(page);
  await page.click('[data-preset="0"]');
  await begin(page, true);
  await kill(page, 'pvp-bot');
  await waitPhase(page, 'over');
  await ensurePointerLock(page);
  await page.evaluate(() => window.__blockbound!.pause());
  await page.waitForSelector('[data-screen=pause]');
  await expect(page.locator('[data-screen=pause]')).not.toContainText('Save');
  const tick = await page.evaluate(() => window.__blockbound!.game!.server.tickCount);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__blockbound!.game!.server.tickCount)).toBe(tick);
  await page.click('[data-action=resume]');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');
  await page.evaluate(() => window.__blockbound!.pause());
  await page.click('[data-action=restart]');
  await expect(page.locator('[data-testid=match-score]')).toHaveText('0 - 0');
  await waitPhase(page, 'fight');
  await page.evaluate(() => window.__blockbound!.pause());
  await page.click('[data-action=leave]');
  await page.waitForSelector('[data-screen=main]');
});

test('both hands: raising a shield, swapping with F, and a shield knocked aside', async ({ page }) => {
  await openSetup(page);
  await page.click('[data-preset="1"]');
  await begin(page, true);
  await ensurePointerLock(page);
  await page.mouse.down({ button: 'right' });
  const using = () => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.using?.item ?? null);
  await expect.poll(using).toBe('blockbound:shield');
  // A plain hit from in front stops at the shield; an axe knocks it aside.
  const hit = (axe: boolean) => page.evaluate((axe) => {
    const s = window.__blockbound!.game!.server, me = s.players.get('local')!, bot = s.players.get('pvp-bot')!;
    s.teleport(bot, me.x - Math.sin(me.yaw) * 2, me.y, me.z - Math.cos(me.yaw) * 2, me.yaw + Math.PI);
    bot.yaw = me.yaw + Math.PI; bot.pitch = 0;
    bot.inventory.selected = axe ? 1 : 0;
    bot.attackTicker = 100;
    s.attackEntity(bot, me.entityId);
    return [me.stats.health, me.cooldowns.has('blockbound:shield')];
  }, axe);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.using?.ticks ?? 0)).toBeGreaterThan(6);
  await page.screenshot({ path: test.info().outputPath('shield.png') });
  expect(await hit(false)).toEqual([20, false]);
  expect((await hit(true))[1]).toBe(true);
  await expect.poll(using).toBe(null);
  // The shield's slot is shaded while it recovers, and the bar shows its plus: a full hit is ready on the bot in front.
  await expect(page.locator('[data-testid=offhand] .cooling')).toBeVisible();
  await expect(page.locator('.attack-indicator.ready')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('disabled.png') });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return [i.slots[0]?.item, i.offhand?.item]; })).toEqual(['blockbound:shield', 'blockbound:diamond_sword']);
});

test('a real fight: the bot comes, both land hits, and the round is decided', async ({ page }) => {
  const errors = collectErrors(page);
  await openSetup(page);
  await page.click('[data-preset="0"]');
  await choose(page, 'level', 'Normal');
  await choose(page, 'rounds', 'First to 1');
  await begin(page);
  await ensurePointerLock(page);
  // The mouse is held on the bot (software rendering is too slow to aim by hand); keys and clicks are real.
  await page.evaluate(() => {
    const aim = () => {
      const app = window.__blockbound!, g = app.game, m = app.session;
      if (!g || !m) return;
      const b = m.bot.physics, p = g.physics;
      app.input.takeLook();
      g.yaw = Math.atan2(-(b.x - p.x), -(b.z - p.z));
      g.pitch = Math.atan2(b.y + 1.3 - (p.y + 1.62), Math.hypot(b.x - p.x, b.z - p.z));
      requestAnimationFrame(aim);
    };
    aim();
  });
  await page.keyboard.down('Control');
  await page.keyboard.down('w');
  let drawn = false;
  for (let i = 0; i < 400 && await phase(page) === 'fight'; i++) {
    await page.waitForFunction(() => { const g = window.__blockbound!.game!; return window.__blockbound!.session!.match.state.phase !== 'fight' || (!!g.interaction.entityTarget && g.interaction.attackStrength(0.5) >= 1); }, null, { timeout: 30_000 });
    if (!drawn) { drawn = true; await page.screenshot({ path: test.info().outputPath('fight.png') }); }
    await page.mouse.down();
    await page.mouse.up();
  }
  await page.keyboard.up('w');
  await page.keyboard.up('Control');
  const end = await page.evaluate(() => { const m = window.__blockbound!.session!.match; return { state: m.state, you: m.tally.local, bot: m.tally['pvp-bot'], habits: window.__blockbound!.session!.brain.habits }; });
  console.log('FIGHT', JSON.stringify(end));
  expect(end.state.phase).toBe('done');
  expect(end.you.hits).toBeGreaterThan(0);
  expect(end.bot.hits).toBeGreaterThan(0);
  expect(end.bot.damage).toBeGreaterThan(0);
  await expect(page.locator('[data-testid=pvp-result]')).toHaveText(end.state.winner === 'local' ? 'Victory!' : 'Defeat');
  expect(errors).toEqual([]);
});
