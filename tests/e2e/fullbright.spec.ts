import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';

/** How bright the middle of the picture is, 0 to 255. */
async function shine(page: Page): Promise<number> {
  const png = (await page.screenshot({ clip: { x: 200, y: 200, width: 300, height: 200 } })).toString('base64');
  return page.evaluate(async (b64) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d')!;
    x.drawImage(i, 0, 0);
    const d = x.getImageData(0, 0, i.width, i.height).data;
    let sum = 0;
    for (let k = 0; k < d.length; k += 4) sum += (d[k] + d[k + 1] + d[k + 2]) / 3;
    return sum / (d.length / 4);
  }, png);
}

test('Fullbright: a closed room without a light is dark, bright with it, and dark again; the choice is kept', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })); });
  await createWorld(page, { seed: 'fullbright', mode: 'creative' });
  await waitIdle(page);
  await page.evaluate(() => {
    const a = window.__blockbound!, g = a.game!, p = g.physics, stone = a.registry.blockId('blockbound:stone');
    const X = Math.floor(p.x), Z = Math.floor(p.z);
    for (let x = -4; x <= 4; x++) for (let y = 0; y <= 6; y++) for (let z = -4; z <= 4; z++) g.world.setBlock(X + x, 120 + y, Z + z, Math.abs(x) === 4 || Math.abs(z) === 4 || y === 0 || y === 6 ? stone : 0);
    Object.assign(p, { x: X + 0.5, y: 121, z: Z + 0.5, vx: 0, vy: 0, vz: 0 });
    g.yaw = 0; g.pitch = 0;
  });
  await page.waitForTimeout(2500);
  const dark = await shine(page);
  const flip = async (now: string) => {
    await page.evaluate(() => window.__blockbound!.pause());
    await page.click('[data-action=options]');
    await page.click('[data-setting=fullbright]');
    await expect(page.locator('[data-setting=fullbright]')).toHaveText(`Fullbright: ${now}`);
    await page.click('[data-action=done]');
    await page.click('[data-screen=pause] [data-action=resume]');
    await page.waitForTimeout(600);
  };
  await flip('ON');
  const lit = await shine(page);
  await page.screenshot({ path: test.info().outputPath('lit.png') });
  expect(dark).toBeLessThan(40);
  expect(lit).toBeGreaterThan(80);
  await flip('OFF');
  expect(await shine(page)).toBeLessThan(40);
  await flip('ON');
  await page.reload();
  await page.click('[data-action=options]');
  await expect(page.locator('[data-setting=fullbright]')).toHaveText('Fullbright: ON');
  expect(errors).toEqual([]);
});
