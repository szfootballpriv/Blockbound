import { expect, test } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, waitIdle, waitPlaying } from './helpers';
import { S, pack, toPlatform } from './hands';

/** The key binds screen, by hand: choosing keys and mouse buttons, two on one key, none, back to what they were, and playing with them. */
test('key binds: chosen, used, kept and reset', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  await createWorld(page, { name: 'Keys', mode: 'survival' });
  await waitIdle(page);
  await toPlatform(page);
  const bind = (id: string) => page.locator(`[data-bind=${id}]`), press = (k: string) => page.keyboard.press(k);
  const open = async () => { await press('Escape'); await page.click('[data-screen=pause] [data-action=controls]'); await page.click('[data-screen=controls] [data-action=keys]'); };
  const back = async () => { await page.click('[data-screen=key-binds] [data-action=done]'); await page.click('[data-screen=controls] [data-action=back]'); await page.click('[data-action=resume]'); await ensurePointerLock(page); };

  await open();
  await expect(bind('forward')).toHaveText('W');
  await expect(page.locator('[data-screen=key-binds] [data-action=reset]')).toBeDisabled();
  await bind('forward').click();
  await expect(bind('forward')).toHaveText('> W <');
  await shot('choosing');
  await press('ArrowUp'); await expect(bind('forward')).toHaveText('Up Arrow');
  await bind('inventory').click(); await press('KeyI');
  // A button of the mouse, pressed over another button of the screen, presses nothing there.
  await bind('swapHands').click(); await bind('drop').click({ button: 'middle' });
  await expect(bind('swapHands')).toHaveText('[ Middle Button ]'); await expect(bind('pick')).toHaveText('[ Middle Button ]'); await expect(bind('drop')).toHaveText('Q');
  await expect(page.locator('[data-tip]')).toContainText('Pick Block, Swap Item With Offhand');
  await bind('pick').click(); await press('Escape'); await expect(bind('pick')).toHaveText('Not Bound');
  await expect(page.locator('[data-tip]')).toHaveText('Click a key to change it: any key or mouse button will do, those at the side too.');
  await bind('attack').click(); await press('KeyR'); await bind('use').click(); await bind('use').click({ button: 'left' });
  await expect(bind('use')).toHaveText('Left Button');
  await bind('hotbar3').click(); await press('KeyG'); await bind('jump').click(); await press('KeyI');
  await expect(bind('jump')).toHaveText('[ I ]'); await page.click('[data-reset-bind=jump]'); await expect(bind('jump')).toHaveText('Space');
  await bind('sprint').click(); await press('Tab'); await page.click('[data-reset-bind=sprint]');
  await shot('chosen');
  await back();

  // Playing with them.
  await pack(page, [S('dirt', 5), null, S('stone', 7), null, null, null, null, null, null, S('apple', 3), S('shield')]);
  const chosen = () => page.evaluate(() => window.__blockbound!.game!.inventory.selected);
  const at = () => page.evaluate(() => { const p = window.__blockbound!.game!.physics; return { x: p.x, z: p.z }; }), input = () => page.evaluate(() => { const i = window.__blockbound!.input; return { f: i.forward, a: i.attack, u: i.use, s: i.sprint }; });
  const from = await at(); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(500);
  expect((await input()).f).toBe(1); await page.keyboard.up('ArrowUp'); const to = await at(); expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(0.8);
  await page.keyboard.down('KeyW'); expect((await input()).f).toBe(0); await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyR'); expect(await input()).toMatchObject({ a: true, u: false }); await page.keyboard.up('KeyR'); expect((await input()).a).toBe(false);
  await page.mouse.down(); expect(await input()).toMatchObject({ a: false, u: true }); await page.mouse.up(); expect((await input()).u).toBe(false);
  await press('KeyG'); await expect.poll(async () => (await chosen())).toBe(2);
  await press('Digit3'); await press('Digit1'); await expect.poll(async () => (await chosen())).toBe(0);
  await page.mouse.click(640, 360, { button: 'middle' });
  const bag = () => page.evaluate(() => { const i = window.__blockbound!.game!.inventory, f = (s: { item: string; count: number } | null) => (s ? `${s.item.slice(11)} ${s.count}` : ''); return { s: i.slots.map(f), off: f(i.offhand) }; });
  await expect.poll(async () => (await bag()).off).toBe('dirt 5');

  // In the inventory: E does nothing any more, I opens it, and the keys move what the pointer is at.
  await press('KeyE'); await page.waitForTimeout(200); await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  await press('KeyI'); await expect(page.locator('[data-testid=inventory-screen]')).toBeVisible();
  const slot = (i: number) => page.locator(`[data-testid=inventory-screen] [data-slot="${i}"]`);
  await slot(9).hover(); await press('KeyG'); await expect.poll(async () => { const b = (await bag()).s; return [b[2], b[9]]; }).toEqual(['apple 3', 'stone 7']);
  await slot(10).hover(); await page.mouse.click(...(await slot(10).boundingBox().then((b) => [b!.x + b!.width / 2, b!.y + b!.height / 2] as [number, number])), { button: 'middle' });
  await expect.poll(async () => { const b = await bag(); return [b.off, b.s[10]]; }).toEqual(['shield 1', 'dirt 5']);
  await slot(9).hover(); await press('KeyQ'); await expect.poll(async () => (await bag()).s[9]).toBe('stone 6');
  await press('Control+KeyQ'); await expect.poll(async () => (await bag()).s[9]).toBe('');
  expect((await chosen())).toBe(0);
  await press('KeyI'); await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  await page.waitForTimeout(200); expect((await bag()).s[0]).toBe(''); expect((await bag()).s[2]).toBe('apple 3');

  // Kept when the page is opened again; Reset Keys puts all of them back.
  await page.reload();
  await page.click('[data-action=options]'); await page.click('[data-screen=options] [data-action=keyBinds]');
  await expect(bind('forward')).toHaveText('Up Arrow'); await expect(bind('pick')).toHaveText('Not Bound');
  await page.click('[data-screen=key-binds] [data-action=reset]');
  await expect(bind('forward')).toHaveText('W'); await expect(bind('use')).toHaveText('Right Button');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('blockbound.settings')!).keys)).toEqual({});
  expect(errors).toEqual([]);
});

test('the buttons at the side of a mouse can be bound, do their work, and never leave the game', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.goto('about:blank'); // somewhere "back" would lead to
  await createWorld(page, { name: 'Side', mode: 'survival' });
  await waitIdle(page);
  await toPlatform(page);
  const cdp = await page.context().newCDPSession(page);
  const side = async (button: 'back' | 'forward', x = 640, y = 360) => { for (const type of ['mousePressed', 'mouseReleased'] as const) { await cdp.send('Input.dispatchMouseEvent', { type, button, x, y, clickCount: 1 }); await page.waitForTimeout(80); } };
  const bind = (id: string) => page.locator(`[data-bind=${id}]`);
  await page.keyboard.press('Escape'); await page.click('[data-screen=pause] [data-action=controls]'); await page.click('[data-screen=controls] [data-action=keys]');
  await bind('hotbar5').click(); await side('back'); await expect(bind('hotbar5')).toHaveText('Button 4');
  await bind('hotbar7').click(); await side('forward'); await expect(bind('hotbar7')).toHaveText('Button 5');
  // The next click is an ordinary one again.
  await page.click('[data-screen=key-binds] [data-action=done]'); await page.click('[data-screen=controls] [data-action=back]'); await page.click('[data-action=resume]');
  await waitPlaying(page); await ensurePointerLock(page);
  const chosen = () => page.evaluate(() => window.__blockbound!.game!.inventory.selected);
  await side('back'); await expect.poll(chosen).toBe(4);
  await side('forward'); await expect.poll(chosen).toBe(6);
  // With nothing on them they do nothing, and the game stays.
  await page.evaluate(() => { const a = window.__blockbound!; a.settings.keys = {}; });
  const url = page.url();
  await side('back'); await page.waitForTimeout(800);
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');
  expect(errors).toEqual([]);
});
