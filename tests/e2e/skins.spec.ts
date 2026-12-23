import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle, waitPlaying } from './helpers';

/** Skins on a computer and on a phone: draw one, bring one in, wear it in the game, and find it all again. */
const press = async (page: Page, selector: string) => { const l = page.locator(selector).first(); if (test.info().project.name === 'mobile') await l.tap(); else await l.click(); };
/** Where on the page one pixel of the character is. */
const spot = (page: Page, part: string, u: number, v: number) => page.evaluate(([p, u, v]) => window.__blockbound!.skinMenus.stage!.whereIs(p as 'head', u as number, v as number), [part, u, v] as const);
/** Colour of a pixel of the skin worn, by its place in the file. */
const worn = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => { const s = window.__blockbound!.wardrobe.wornSkin; return s && [...s.px.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)]; }, [x, y] as const);
const names = (page: Page) => page.locator('.skin-list .skin-card span').allTextContents();

test('design a skin, import one, wear it, and it is still there tomorrow', async ({ page }, info) => {
  const errors = collectErrors(page), phone = info.project.name === 'mobile';
  await page.addInitScript(() => localStorage.getItem('blockbound.settings') ?? localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await page.goto('/');
  await press(page, '[data-screen=main] [data-action=skins]');
  await expect(page.locator('[data-screen=skins]')).toBeVisible();
  expect(await names(page)).toEqual(['Default']);
  await press(page, '[data-action=new]');
  await expect(page.locator('[data-testid=skin-starts] .skin-card')).toHaveCount(8);
  await press(page, '[data-testid=skin-starts] .skin-card:has-text("Blank")');
  const canvas = page.locator('.skin-canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(400);
  // Nothing hangs over the edge, and every button can be reached.
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-screen=skin-edit] button')].filter((b) => { const r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.right > innerWidth || r.bottom > innerHeight || r.left < 0; }).map((b) => b.textContent))).toEqual([]);

  // Draw on the character: a line over the chest, on both sides at once.
  await press(page, '[data-colour="#c4342c"]');
  await press(page, '[data-flip=mirror]');
  const from = (await spot(page, 'body', 0, 4))!, to = (await spot(page, 'body', 2, 4))!;
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 3 }); await page.mouse.up();
  // One dot too many, and back.
  if (phone) await page.touchscreen.tap((await spot(page, 'head', 3, 3))!.x, (await spot(page, 'head', 3, 3))!.y);
  else { const p = (await spot(page, 'head', 3, 3))!; await page.mouse.click(p.x, p.y); await page.keyboard.press('Control+z'); }
  if (phone) await press(page, '[data-action=undo]');
  await expect(page.locator('[data-action=redo]')).toBeEnabled();
  // Beside it: that turns.
  const box = (await canvas.boundingBox())!, before = await page.evaluate(() => window.__blockbound!.skinMenus.stage!.facing);
  await page.mouse.move(box.x + 12, box.y + 30); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y + 30, { steps: 4 }); await page.mouse.up();
  expect(Math.abs(await page.evaluate(() => window.__blockbound!.skinMenus.stage!.facing) - before)).toBeGreaterThan(0.2);
  // The flat picture: a hat, filled.
  await press(page, '[data-action=flat]');
  await press(page, '[data-tool=fill]');
  await press(page, '[data-colour="#f4c542"]');
  const flat = (await page.locator('.skin-flat').boundingBox())!, at = (x: number, y: number) => [flat.x + (x + 0.5) * flat.width / 64, flat.y + (y + 0.5) * flat.height / 64] as const;
  if (phone) await page.touchscreen.tap(...at(42, 2)); else await page.mouse.click(...at(42, 2));
  await page.fill('.skin-name', 'Red Belt');
  await page.screenshot({ path: `${info.outputDir}/edit.png` });
  await press(page, '[data-action=save]');
  await expect(page.locator('.skin-card.worn')).toContainText('Red Belt');
  const red = [196, 52, 44, 255];
  for (const x of [20, 21, 22, 25, 26, 27]) expect(await worn(page, x, 24), `chest ${x}`).toEqual(red);
  for (const x of [23, 24]) expect(await worn(page, x, 24)).toEqual([222, 222, 222, 255]);
  expect(await worn(page, 11, 11)).toEqual([222, 222, 222, 255]);
  for (const [x, y] of [[40, 0], [47, 7]]) expect(await worn(page, x, y)).toEqual([244, 197, 66, 255]);
  expect((await worn(page, 48, 7))![3]).toBe(0);

  // Out as a PNG and in again: the same picture.
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, '[data-action=export]')]);
  expect(download.suggestedFilename()).toBe('Red Belt.png');
  const file = `${info.outputDir}/red_belt.png`;
  await download.saveAs(file);
  await page.setInputFiles('[data-testid=skin-file]', file);
  await expect(page.locator('.net-error')).toHaveText('red belt is yours, and you are wearing it.');
  expect(await page.evaluate(() => { const w = window.__blockbound!.wardrobe; return w.list.length === 2 && w.list[0].data === w.list[1].data; })).toBe(true);
  // What is no skin says why, and nothing is lost.
  await page.setInputFiles('[data-testid=skin-file]', { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.locator('.net-error')).toContainText('not a picture');
  await page.setInputFiles('[data-testid=skin-file]', { name: 'big.png', mimeType: 'image/png', buffer: await page.locator('.skin-card').first().screenshot() });
  await expect(page.locator('.net-error')).toContainText('64 x 64');
  expect(await names(page)).toEqual(['Default', 'red belt', 'Red Belt']);
  await press(page, '[data-action=delete]');
  await press(page, '[data-screen=skin-delete] [data-action=yes]');
  expect(await names(page)).toEqual(['Default', 'Red Belt']);
  await expect(page.locator('.skin-card.worn')).toContainText('Default');
  await press(page, '.skin-card:has-text("Red Belt")');
  await press(page, '[data-action=wear]');
  // Changes that are not saved are asked about.
  await press(page, '[data-action=edit]');
  await press(page, '[data-action=arms]');
  await expect(page.locator('[data-action=arms]')).toHaveText('Arms: Slim');
  await press(page, '[data-action=cancel]');
  await press(page, '[data-testid=skin-leave] [data-yes]');
  expect(await page.evaluate(() => window.__blockbound!.wardrobe.wornSkin!.slim)).toBe(false);

  // Tomorrow, and in a world: the arm and the figure in the inventory.
  await page.reload();
  await page.waitForSelector('[data-screen=main]');
  expect(await worn(page, 21, 24)).toEqual(red);
  if (phone) {
    await press(page, '[data-action=singleplayer]'); await press(page, '[data-screen=worlds] [data-action=create]');
    await press(page, '[data-screen=create] [data-action=create]');
    await waitPlaying(page); await waitIdle(page);
  } else await createWorld(page, { mode: 'survival', seed: 'skin' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${info.outputDir}/arm.png` });
  // (A pixel of the picture on the arm, and of the one on the figure.)
  const pixel = (what: 'arm' | 'figure', x: number, y: number) => page.evaluate(([what, x, y]) => {
    const a = window.__blockbound! as any, mesh = what === 'arm' ? a.game.hand.hands.main.mesh : a.inventoryScreen.preview.player.mesh, d = mesh.material.uniforms.uSkin.value.image;
    return d.width === 64 && d.height === 64 ? [...d.data.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)] : 'not a skin';
  }, [what, x, y] as const);
  expect(await pixel('arm', 45, 24)).toEqual([222, 222, 222, 255]);
  await page.evaluate(() => { const a = window.__blockbound!; a.openInventory(); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${info.outputDir}/inventory.png` });
  expect(await pixel('figure', 21, 24)).toEqual(red);
  expect(errors).toEqual([]);
});
