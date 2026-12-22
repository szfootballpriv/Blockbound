import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle, waitPlaying } from './helpers';

/** Stage 5 I: horses and their kin, ridden with real keyboard and mouse input. */

async function give(page: Page, item: string, count = 1): Promise<void> {
  await page.evaluate(([item, count]) => {
    const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
    p.inventory.add(`blockbound:${item}`, count as number);
    p.sent.invDirty = true;
    g.server.tick();
  }, [item, count] as const);
}
async function select(page: Page, item: string | null): Promise<void> {
  const i = await page.evaluate((id) => window.__blockbound!.game!.inventory.slots.findIndex((s) => (id ? s?.item === id : !s)), item && `blockbound:${item}`);
  expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(9);
  await page.keyboard.press(`Digit${i + 1}`);
  await page.waitForTimeout(150);
}
const rightClick = async (page: Page) => { await page.mouse.click(640, 360, { button: 'right' }); await page.waitForTimeout(300); };
const mount = (page: Page) => page.evaluate(() => window.__blockbound!.game!.mount?.id ?? null);

/** A flat field high up, away from trees, with a mob of `type` standing still two and a half blocks ahead. */
async function field(page: Page, type: string, tame = true): Promise<number> {
  return page.evaluate(([type, tame]) => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z), y = 140, grass = window.__blockbound!.registry.blockId('blockbound:grass_block');
    for (let x = x0 - 14; x <= x0 + 14; x++) for (let z = z0 - 14; z <= z0 + 14; z++) g.world.setBlock(x, y - 1, z, grass);
    s.teleport(p, x0 + 0.5, y, z0 + 10.5);
    const m = s.mobs.spawn(type as 'horse', x0 + 0.5, y, z0 + 8, 0);
    m.persistent = true; m.noAi = true;
    if (tame) { m.owner = 'local'; m.steed!.temper = 100; m.extraVersion++; }
    if (type === 'horse') { m.steed!.speed = 0.25; m.steed!.jump = 0.8; }
    return m.id;
  }, [type, tame] as const);
}
const mob = (page: Page, id: number) => page.evaluate((id) => {
  const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!;
  return { x: m.x, y: m.y, z: m.z, onGround: m.onGround, saddle: m.steed!.saddle?.item ?? null, body: m.steed!.body?.item ?? null, chest: m.steed!.chest?.map((s) => s?.item ?? null) ?? null };
}, id);

test('horse: saddle it, ride where you look, leap with a charged jump, open its gear and get off', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mounts' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  const id = await field(page, 'horse');
  await give(page, 'saddle');
  await give(page, 'iron_horse_armor');
  await look(page, 0, -10);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(id);
  await select(page, 'saddle');
  await rightClick(page);
  expect((await mob(page, id)).saddle).toBe('blockbound:saddle');
  await select(page, null);
  await rightClick(page);
  await expect.poll(() => mount(page)).toBe(id);
  await expect(page.getByTestId('mount-hearts')).toBeVisible();
  await expect(page.getByTestId('jump-bar')).toBeVisible();
  await expect(page.getByTestId('food')).toBeHidden();

  // Forward goes where the view points; the eyes ride along above the saddle.
  const a = await mob(page, id);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  const b = await mob(page, id);
  expect(a.z - b.z).toBeGreaterThan(2);
  expect(Math.abs(a.x - b.x)).toBeLessThan(0.6);
  await page.waitForTimeout(500);
  const eyes = await page.evaluate((id) => { const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id)!; return { dy: g.physics.y - m.y, dz: g.physics.z - m.z, moved: g.server.players.get('local')!.z - m.z }; }, id);
  expect(eyes.dy).toBeCloseTo(0.844, 1);
  expect(Math.abs(eyes.dz)).toBeLessThan(0.5);
  expect(Math.abs(eyes.moved)).toBeLessThan(0.05);

  // Hold Space to charge, let go to leap over what a player cannot.
  await look(page, 180, 0);
  await page.keyboard.down('Space');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mountHud()?.jump ?? 0)).toBeGreaterThan(0.75);
  const top = page.evaluate(async (id) => {
    const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!;
    let top = 0;
    for (const end = performance.now() + 4000; performance.now() < end;) { top = Math.max(top, m.y); await new Promise((r) => setTimeout(r, 10)); }
    return top;
  }, id);
  await page.keyboard.up('Space');
  expect(await top).toBeGreaterThan(b.y + 2);

  // The inventory key opens the horse's screen: shift-click its armor on.
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mount-menu')).toBeVisible();
  await page.locator('[data-testid=inventory-screen] [data-hotbar] .inv-slot').filter({ has: page.locator('img') }).first().click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await mob(page, id)).body).toBe('blockbound:iron_horse_armor');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/i1-horse-menu.png' });
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mount-menu')).toBeHidden();

  // Sneak to get off, beside it.
  await ensurePointerLock(page);
  await page.keyboard.down('ShiftLeft');
  await expect.poll(() => mount(page)).toBeNull();
  await page.keyboard.up('ShiftLeft');
  await expect(page.getByTestId('mount-hearts')).toBeHidden();
  await page.waitForTimeout(400);
  const off = await page.evaluate((id) => { const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id)!; return { d: Math.max(Math.abs(g.physics.x - m.x), Math.abs(g.physics.z - m.z)), y: g.physics.y }; }, id);
  expect(off.d).toBeGreaterThan(0.9);
  expect(off.y).toBeCloseTo(140, 1);
  expect(errors).toEqual([]);
});

test('donkey: carries a chest, and saving while riding puts you back in the saddle', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mounts2' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  const id = await field(page, 'donkey');
  await give(page, 'chest');
  await give(page, 'wheat', 9);
  await look(page, 0, -10);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(id);
  await select(page, 'chest');
  await rightClick(page);
  expect((await mob(page, id)).chest?.length).toBe(15);
  // Sneak and right-click looks inside.
  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(300);
  await rightClick(page);
  await expect(page.getByTestId('mount-chest')).toBeVisible();
  await page.keyboard.up('ShiftLeft');
  await page.locator('[data-testid=inventory-screen] [data-hotbar] .inv-slot').filter({ has: page.locator('img') }).first().click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await mob(page, id)).chest?.[0]).toBe('blockbound:wheat');
  await page.keyboard.press('KeyE');
  await ensurePointerLock(page);
  await select(page, null);
  await look(page, 0, -10); // the mouse turned the view on its way back from the menu
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(id);
  await rightClick(page);
  await expect.poll(() => mount(page)).toBe(id);

  // Save, leave and come back.
  await page.evaluate(() => window.__blockbound!.game!.save());
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await expect.poll(() => mount(page)).not.toBeNull();
  const back = await mob(page, (await mount(page))!);
  expect(back.chest?.[0]).toBe('blockbound:wheat');
  expect(errors).toEqual([]);
});

const aim = (page: Page) => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null);

test('leads and name tags: lead a cow, tie it to a fence, name it', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'leads' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  const id = await field(page, 'cow', false);
  const leash = () => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.leash?.holder ?? null, id);
  await give(page, 'lead');
  await give(page, 'name_tag');
  await look(page, 0, -15);
  await expect.poll(() => aim(page)).toBe(id);
  await select(page, 'lead');
  await rightClick(page);
  expect(await leash()).toBe('local');

  // Walk away: it comes along.
  await page.evaluate((id) => { window.__blockbound!.game!.server.mobs.mobs.get(id)!.noAi = false; }, id);
  await look(page, 0, 0);
  await page.evaluate(() => { const g = window.__blockbound!.game!; const p = g.server.players.get('local')!; g.server.teleport(p, p.x, 140, p.z - 7); });
  await page.waitForTimeout(100);
  const start = await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.z, id);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2200);
  await page.keyboard.up('KeyW');
  await expect.poll(() => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.z, id)).toBeLessThan(start - 4);
  expect(await leash()).toBe('local');

  // A fence two blocks ahead takes it.
  const fence = await page.evaluate((id) => {
    const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id)!;
    const x = Math.floor(g.physics.x), z = Math.floor(g.physics.z) + 2;
    m.x = x + 3.5; m.z = z - 1; m.noAi = true;
    g.world.setBlock(x, 140, z, window.__blockbound!.registry.blockId('blockbound:oak_fence'));
    const p = g.server.players.get('local')!;
    g.server.teleport(p, x + 0.5, 140, z - 1.5);
    return `knot:${x},140,${z}`;
  }, id);
  await look(page, 180, -28);
  await page.waitForTimeout(400);
  await rightClick(page);
  expect(await leash()).toBe(fence);
  await page.screenshot({ path: 'test-results/i3-knot.png' });
  // And gives it back.
  await rightClick(page);
  expect(await leash()).toBe('local');

  // Its name is written at an anvil; letters typed there neither move the player nor close the screen.
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
    p.stats.xp.level = 3;
    g.world.setBlock(Math.floor(p.x) + 1, 140, Math.floor(p.z), window.__blockbound!.registry.blockId('blockbound:anvil'));
    g.send({ t: 'placeBlock', x: Math.floor(p.x) + 1, y: 140, z: Math.floor(p.z), face: 1 });
  });
  await expect(page.getByTestId('anvil')).toBeVisible();
  await expect(page.getByTestId('anvil-name')).toBeDisabled();
  const tag = page.locator('[data-hotbar] .inv-slot').nth(await page.evaluate(() => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === 'blockbound:name_tag')));
  await tag.click();
  await page.getByTestId('anvil-a').click();
  await expect(page.getByTestId('anvil-name')).toHaveValue('Name Tag');
  await page.getByTestId('anvil-name').fill('');
  await page.getByTestId('anvil-name').pressSequentially('Wendy');
  await expect(page.getByTestId('anvil-cost')).toHaveText('Enchantment Cost: 1');
  await page.getByTestId('anvil-output').click();
  await tag.click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('anvil')).toBeHidden();
  await select(page, 'name_tag');
  await expect.poll(() => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return i.slots[i.selected]?.name; })).toBe('Wendy');
  await ensurePointerLock(page);
  await page.evaluate((id) => { const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id)!; m.x = g.physics.x; m.z = g.physics.z - 2.5; m.y = 140; }, id);
  await look(page, 0, -15);
  await expect.poll(() => aim(page)).toBe(id);
  await rightClick(page);
  expect(await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.customName, id)).toBe('Wendy');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/i3-named.png' });
  expect(errors).toEqual([]);
});

test('llama and camel: a carpet on a llama, a camel that dashes', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mounts3' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  const llama = await field(page, 'llama');
  await give(page, 'red_carpet');
  await look(page, 0, -10);
  await expect.poll(() => aim(page)).toBe(llama);
  await select(page, 'red_carpet');
  await rightClick(page);
  expect((await mob(page, llama)).body).toBe('blockbound:red_carpet');
  const camel = await field(page, 'camel');
  await give(page, 'saddle');
  await look(page, 0, -5);
  await expect.poll(() => aim(page)).toBe(camel);
  await select(page, 'saddle');
  await rightClick(page);
  expect((await mob(page, camel)).saddle).toBe('blockbound:saddle');
  await select(page, null);
  await rightClick(page);
  await expect.poll(() => mount(page)).toBe(camel);
  await look(page, 0, 0);
  const a = await mob(page, camel);
  await page.keyboard.down('Space');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mountHud()?.jump ?? 0)).toBeGreaterThan(0.75);
  await page.keyboard.up('Space');
  await expect.poll(async () => a.z - (await mob(page, camel)).z).toBeGreaterThan(4);
  expect(errors).toEqual([]);
});
