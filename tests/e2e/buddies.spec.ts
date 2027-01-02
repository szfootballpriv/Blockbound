import { expect, test, type Page } from '@playwright/test';
import { collectErrors, waitIdle, waitPlaying } from './helpers';

/** Companions, from the first menu to the finished house, on a computer and on a phone. */
const names = (page: Page) => page.evaluate(() => window.__blockbound!.game!.crew!.buddies.map((b) => b.name));
const log = (page: Page) => page.locator('[data-testid=chat-log]').innerText();

test('two bots come along, are talked to, build, are renamed, and are there again after a reload', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  const press = (s: string) => (mobile ? page.tap(s) : page.click(s));
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=singleplayer]');
  await press('[data-action=create]');
  await page.fill('#world-name', 'Together');
  await page.fill('#world-seed', 'friends');
  await press('[data-action=mode]'); await press('[data-action=mode]');
  await press('[data-action=worldType]'); await press('[data-action=structures]');
  await expect(page.locator('#bot-0')).toHaveCount(0);
  await press('[data-action=bots]'); await press('[data-action=bots]');
  await expect(page.locator('[data-action=bots]')).toHaveText('Bots: 2');
  await page.fill('#bot-0', 'Ali');
  await page.fill('#bot-1', 'Sara');
  await page.locator('#bot-1').scrollIntoViewIfNeeded();
  await shot('create');
  await press('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  await waitIdle(page);
  await expect.poll(() => names(page), { timeout: 30_000 }).toEqual(['Ali', 'Sara']);
  await expect.poll(() => log(page), { timeout: 20_000 }).toMatch(/<Ali>|<Sara>/);

  const talk = async (text: string) => {
    if (mobile) await page.locator('.touch-btn.btn-chat, .btn-chat').first().tap(); else await page.keyboard.press('KeyT');
    const input = page.locator('.chat-field input');
    await expect(input).toBeVisible();
    await expect(input).toHaveAttribute('placeholder', /Talk to your bots/);
    await input.fill(text);
    await input.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');
  };
  // Their names stand above their heads; look at them.
  await page.evaluate(() => { const g = window.__blockbound!.game!, b = g.crew!.buddies[0].player; window.__blockbound!.input.takeLook(); g.yaw = Math.atan2(-(b.x - g.physics.x), -(b.z - g.physics.z)); g.pitch = -0.1; });
  await page.waitForTimeout(1200);
  await shot('friends');
  await talk('everyone build a small house');
  await expect.poll(() => log(page)).toMatch(/house/);
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.crew!.sites[0]?.at; if (!s) return; window.__blockbound!.input.takeLook(); g.yaw = Math.atan2(-(s.x + 0.5 - g.physics.x), -(s.z + 0.5 - g.physics.z)); g.pitch = 0.02; });
  await page.waitForTimeout(3500);
  await shot('building');
  await expect.poll(() => page.evaluate(() => { const c = window.__blockbound!.game!.crew!; return c.sites.length === 1 && c.sites[0].left.length === 0 && !c.buddies.some((b) => b.busy); }), { timeout: 150_000 }).toBe(true);
  const door = await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.crew!.sites[0]; return s.made.filter((m) => /_door/.test(window.__blockbound!.registry.blockName(g.world.getBlock(m.x, m.y, m.z)))).length; });
  expect(door).toBe(1);
  await page.waitForTimeout(800);
  await shot('house');
  await talk('what can you do');
  await expect.poll(() => log(page)).toMatch(/i can build/);

  // The game menu: another name, one more, one less.
  if (mobile) await page.locator('.btn-pause').tap(); else { await page.keyboard.press('Escape'); if (!(await page.locator('[data-screen=pause]').isVisible())) await page.keyboard.press('Escape'); }
  await press('[data-screen=pause] [data-action=bots]');
  await page.fill('#bot-0', 'Omar');
  await press('[data-screen=bots] [data-action=add]');
  await expect(page.locator('[data-screen=bots] input')).toHaveCount(3);
  await shot('menu');
  await press('[data-screen=bots] [data-remove="2"]');
  await expect(page.locator('[data-screen=bots] input')).toHaveCount(2);
  await press('[data-screen=bots] [data-action=done]');
  await expect(page.locator('[data-screen=pause]')).toBeVisible();
  expect(await names(page)).toEqual(['Omar', 'Sara']);
  const was = await page.evaluate(() => window.__blockbound!.game!.crew!.buddies.map((b) => ({ x: b.player.x, z: b.player.z })));
  await press('[data-action=quit]');
  await page.waitForSelector('[data-screen=main], [data-screen=worlds]');
  await page.reload();
  await press('[data-action=singleplayer]');
  await page.locator('.world-entry, [data-world]').first().click();
  if (await page.locator('[data-action=play]').count()) await press('[data-action=play]');
  await waitPlaying(page);
  await expect.poll(() => names(page), { timeout: 30_000 }).toEqual(['Omar', 'Sara']);
  const now = await page.evaluate(() => window.__blockbound!.game!.crew!.buddies.map((b) => ({ x: b.player.x, z: b.player.z })));
  now.forEach((n, i) => expect(Math.hypot(n.x - was[i].x, n.z - was[i].z)).toBeLessThan(14));
  expect(errors).toEqual([]);
});

test('a Hardcore world with a bot: it gets wood by hand and brings it', async ({ page }) => {
  test.setTimeout(240_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page);
  const press = (s: string) => (mobile ? page.tap(s) : page.click(s));
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=singleplayer]');
  await press('[data-action=create]');
  await page.fill('#world-name', 'Hard together');
  await page.fill('#world-seed', '777');
  await press('[data-action=mode]');
  await expect(page.locator('[data-action=mode]')).toHaveText('Game Mode: Hardcore');
  await press('[data-action=bots]');
  await page.fill('#bot-0', 'Ali');
  await press('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  await expect.poll(() => names(page), { timeout: 30_000 }).toEqual(['Ali']);
  const wood = () => page.evaluate(() => { const g = window.__blockbound!.game!, n = (l: ({ item: string; count: number } | null)[]) => l.reduce((k, s) => k + (s && /_log$/.test(s.item) ? s.count : 0), 0); return { mine: n(g.inventory.slots), its: n(g.crew!.buddies[0].player.inventory.slots), mode: g.crew!.buddies[0].player.gameMode, hp: g.crew!.buddies[0].player.stats.health }; });
  expect(await wood()).toMatchObject({ mine: 0, its: 0, mode: 'survival', hp: 20 });
  if (mobile) await page.locator('.touch-btn.btn-chat, .btn-chat').first().tap(); else await page.keyboard.press('KeyT');
  await page.locator('.chat-field input').fill('bring me 5 wood');
  await page.locator('.chat-field input').press('Enter');
  await expect.poll(async () => (await wood()).mine, { timeout: 150_000 }).toBeGreaterThanOrEqual(5);
  await page.screenshot({ path: test.info().outputPath('wood.png') });
  expect(errors).toEqual([]);
});
