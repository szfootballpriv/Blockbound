import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, waitIdle } from './helpers';
import { S, face, pack, put } from './hands';

/** What makes playing easier: auto-jump, the other hand, the keys with F3, pictures, words for sounds. With LOOK=<folder> it takes pictures. */
const shot = async (page: Page, name: string) => { if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/c-${name}.png` }); };
const set = (page: Page, more: Record<string, unknown>) => page.evaluate((more) => { const a = window.__blockbound! as unknown as { settings: Record<string, unknown>; onSettingsChanged(s: unknown, k: string): void }; for (const k in more) { a.settings[k] = more[k]; a.onSettingsChanged(a.settings, k); } }, more);
const chord = async (page: Page, key: string) => { await page.keyboard.down('F3'); await page.keyboard.press(key); await page.keyboard.up('F3'); await page.waitForTimeout(150); };
const toast = (page: Page) => page.locator('.hud .toast');

test('auto-jump, the left hand, the strength beside the hotbar, the keys with F3, F2 and subtitles', async ({ page, context }) => {
  test.setTimeout(170_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
  const errors = collectErrors(page);
  await createWorld(page, { flat: true, mode: 'creative' });
  await waitIdle(page);
  const y = await page.evaluate(() => { const g = window.__blockbound!.game!; g.server.mobs.spawning = false; return g.world.getHeight(0, 0); });
  await pack(page, [S('diamond_sword'), S('shield')]);
  await ensurePointerLock(page);

  // A step: one stands before it, and goes up it with auto-jump.
  for (let x = -2; x <= 3; x++) for (let z = -9; z <= -3; z++) await put(page, x, y, z, 'stone');
  const at = () => page.evaluate(() => { const p = window.__blockbound!.game!.physics; return [p.y, p.z]; });
  await face(page, [0.5, y, 0.5], 0.5, y + 1.62, -20);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
  expect((await at())[0]).toBe(y);
  await set(page, { autoJump: true });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(900); await page.keyboard.up('KeyW');
  await expect.poll(async () => (await at())[0]).toBe(y + 1);

  // The left hand, and the sword beside the hotbar.
  await set(page, { mainHand: 'left', attackIndicator: 'hotbar' });
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!; p.inventory.offhand = { item: 'blockbound:shield', count: 1 }; p.sent.invDirty = true; });
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; return g.server.players.get(g.playerId)!.lefty; })).toBe(true);
  await page.waitForTimeout(400);
  await shot(page, 'left');
  const side = async (what: string) => { const a = (await page.locator('.hotbar:not(.offhand)').first().boundingBox())!, b = (await page.locator(what).boundingBox())!; return Math.sign(b.x - a.x); };
  expect(await side('.hotbar.offhand')).toBe(1);
  await page.mouse.down(); await page.mouse.up();
  expect(await side('.attack-beside')).toBe(-1);
  await shot(page, 'beside');
  await set(page, { mainHand: 'right' });
  expect(await side('.hotbar.offhand')).toBe(-1);

  // Keys with F3.
  await page.evaluate((y) => { const g = window.__blockbound!.game!; g.server.mobs.spawn('cow', 2.5, y + 1, -6)!; g.server.mobs.spawn('chicken', -1.5, y + 1, -6)!; }, y);
  await chord(page, 'KeyB');
  await expect(toast(page)).toContainText('Hitboxes: shown');
  await chord(page, 'KeyG');
  await expect(toast(page)).toContainText('Chunk borders: shown');
  expect(await page.evaluate(() => { const s = window.__blockbound!.game!.shapes; return [s.hitboxes, s.chunks, s.group.visible]; })).toEqual([true, true, true]);
  await page.waitForTimeout(500);
  await shot(page, 'boxes');
  await chord(page, 'KeyB'); await chord(page, 'KeyG');
  // (F3 alone still shows the list of numbers, and only alone.)
  await expect(page.locator('.debug')).toBeHidden();
  await page.keyboard.press('F3');
  await expect(page.locator('.debug')).toBeVisible();
  await page.keyboard.press('F3');
  await chord(page, 'KeyC');
  await expect(toast(page)).toContainText('Copied location');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^\/execute in minecraft:overworld run tp @s -?[\d.]+ -?[\d.]+ -?[\d.]+ -?[\d.]+ -?[\d.]+$/);
  const mode = () => page.evaluate(() => window.__blockbound!.game!.mode);
  await page.keyboard.down('F3'); await page.keyboard.press('F4');
  await expect(page.locator('.mode-switch')).toBeVisible();
  expect(await page.locator('.mode-row img').evaluateAll(async (all) => { await Promise.all((all as HTMLImageElement[]).map((i) => i.decode())); return all.length; })).toBe(4);
  await shot(page, 'modes');
  const named = (await page.locator('.mode-name').textContent())!.toLowerCase();
  await page.keyboard.up('F3');
  await expect(page.locator('.mode-switch')).toBeHidden();
  await expect.poll(mode).toBe(named.split(' ')[0]);
  await page.evaluate(() => window.__blockbound!.game!.send({ t: 'command', text: 'gamemode creative' }));
  await expect.poll(mode).toBe('creative');
  await chord(page, 'KeyN'); await expect.poll(mode).toBe('spectator');
  await chord(page, 'KeyN'); await expect.poll(mode).toBe('creative');
  await chord(page, 'KeyH');
  await page.keyboard.press('KeyE');
  await page.locator('.hotbar-row .inv-slot, .inv-slot').filter({ has: page.locator('img, canvas, .item') }).first().hover().catch(() => undefined);
  await page.waitForTimeout(300);
  await shot(page, 'tips');
  await page.keyboard.press('Escape');
  await chord(page, 'KeyH');

  // A sound in words, with the side it comes from.
  await set(page, { subtitles: true });
  await ensurePointerLock(page);
  await page.evaluate((y) => { (window.__blockbound as unknown as { subtitles: { heard(n: string, at: unknown): void } }).subtitles.heard('entity.cow.ambient', [14, y + 1, -6]); }, y);
  await expect(page.locator('.subtitles')).toContainText(/Cow/);
  await shot(page, 'subtitles');

  // A picture goes to the downloads.
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('F2')]);
  expect(file.suggestedFilename()).toMatch(/^\d{4}-\d\d-\d\d_\d\d\.\d\d\.\d\d\.png$/);
  if (process.env.LOOK) await file.saveAs(`${process.env.LOOK}/c-f2.png`);
  await expect(toast(page)).toContainText('Saved screenshot');
  expect(errors).toEqual([]);
});
