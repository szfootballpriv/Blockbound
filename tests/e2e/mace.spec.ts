import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** The mace, wind charges and changing weapons in the moment of a blow, with the real keys and the mouse. */
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
type Ench = Record<string, number>;
const put = (page: Page, stacks: [item: string, ench?: Ench, count?: number][]) => page.evaluate((stacks) => {
  const s = window.__blockbound!.game!.server, me = s.players.get('local')!;
  me.inventory.slots.fill(null);
  stacks.forEach(([item, ench, count], i) => { me.inventory.slots[i] = { item: `blockbound:${item}`, count: count ?? 1, ...(ench ? { ench } : {}) } as never; });
  (s as unknown as { markInv(p: unknown): void }).markInv(me);
}, stacks);
/** A golem that stands still, so far in front. */
const golem = (page: Page, ahead: number) => page.evaluate((ahead) => {
  const g = window.__blockbound!.game!, m = g.server.mobs;
  for (const o of [...m.mobs.values()]) m.remove(o);
  const it = m.spawnFinalized('iron_golem', g.physics.x, g.physics.y, g.physics.z - ahead, 0, 'command');
  it.noAi = true;
  return it.id;
}, ahead);
const lost = (page: Page, id: number) => page.evaluate((id) => 100 - window.__blockbound!.game!.server.mobs.mobs.get(id)!.health, id);
/** A key and a click so close together that no tick lies between them. */
const swapHit = (page: Page, key: number) => page.evaluate((key) => {
  const on = document.pointerLockElement ?? document.querySelector('canvas')!;
  const k = { code: `Digit${key}`, key: `${key}`, bubbles: true }, m = { button: 0, bubbles: true };
  on.dispatchEvent(new KeyboardEvent('keydown', k)); on.dispatchEvent(new MouseEvent('mousedown', m));
  setTimeout(() => { on.dispatchEvent(new KeyboardEvent('keyup', k)); on.dispatchEvent(new MouseEvent('mouseup', m)); }, 60);
}, key);

test('swapping, smashing, Wind Burst, wind charges', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.75, renderDistance: 4 })); });
  await createWorld(page, { name: 'Mace', seed: 'bolts', mode: 'survival' });
  await waitIdle(page);
  const at = await standOnFlatGround(page);
  await page.evaluate(() => { window.__blockbound!.game!.server.sim.time.day = 6000; });
  await ensurePointerLock(page);

  // An axe's blow with a wooden sword, when changed in that very moment; the sword's own a while later.
  await put(page, [['diamond_axe'], ['wooden_sword']]);
  await page.keyboard.press('Digit1');
  await look(page, 0, 0);
  await page.waitForTimeout(1600);
  let id = await golem(page, 2.4);
  await page.waitForTimeout(200);
  await swapHit(page, 2);
  await expect.poll(() => lost(page, id)).toBeGreaterThan(0);
  expect(await lost(page, id)).toBeCloseTo(9, 0);
  await page.waitForTimeout(1500);
  id = await golem(page, 2.4);
  await page.waitForTimeout(200);
  await page.mouse.down(); await page.mouse.up();
  await expect.poll(() => lost(page, id)).toBeGreaterThan(0);
  expect(await lost(page, id)).toBeCloseTo(4, 0);

  // Down from twelve blocks with a mace, and up again on its Wind Burst.
  await put(page, [['mace', { density: 5, wind_burst: 2, unbreaking: 3 }]]);
  await page.keyboard.press('Digit1');
  await look(page, 0, 8);
  await page.waitForTimeout(1000);
  await shot(page, 'mace');
  id = await golem(page, 1.6);
  await look(page, 0, -62);
  const y = await page.evaluate((floor) => new Promise<number>((done) => {
    const g = window.__blockbound!.game!, on = document.pointerLockElement!, end = performance.now() + 15_000;
    Object.assign(g.physics, { y: floor + 14, vx: 0, vy: 0, vz: 0, onGround: false });
    let struck = false, top = 0;
    const step = () => {
      if (!struck && g.physics.vy < -0.5 && g.interaction.entityTarget) { struck = true; on.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })); setTimeout(() => on.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })), 60); }
      if (struck && g.physics.vy > 0) top = Math.max(top, g.physics.y);
      if ((struck && top && g.physics.vy < 0) || performance.now() > end) done(top - floor); else requestAnimationFrame(step);
    };
    step();
  }), at.y);
  expect(await lost(page, id)).toBeGreaterThan(60);
  expect(y).toBeGreaterThan(9);
  await shot(page, 'thrown-up');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.onGround), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(300);
  // Thrown up by it one is not hurt by coming down where one started.
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.stats.health)).toBeGreaterThan(12);

  // Lunge from another weapon at once.
  await page.evaluate((at) => { const g = window.__blockbound!.game!; for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m); Object.assign(g.physics, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0 }); g.server.players.get('local')!.stats.food = 20; }, at);
  await put(page, [['diamond_sword'], ['netherite_spear', { lunge: 3 }], ['wind_charge', undefined, 16]]);
  await page.keyboard.press('Digit1');
  await look(page, 0, 0);
  await page.waitForTimeout(1300);
  await swapHit(page, 2);
  await expect.poll(() => page.evaluate((z) => z - window.__blockbound!.game!.physics.z, at.z)).toBeGreaterThan(1.2);

  // A wind charge at one's own feet.
  await page.keyboard.press('Digit3');
  await page.evaluate((at) => Object.assign(window.__blockbound!.game!.physics, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0 }), at);
  await look(page, 0, -89);
  await page.waitForTimeout(500);
  await page.keyboard.down('Space');
  await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
  await page.keyboard.up('Space');
  await expect.poll(() => page.evaluate((y) => window.__blockbound!.game!.physics.y - y, at.y), { intervals: [50] }).toBeGreaterThan(3);
  await shot(page, 'wind');
  expect(errors).toEqual([]);
});
