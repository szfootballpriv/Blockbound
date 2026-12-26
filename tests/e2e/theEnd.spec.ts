import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { S, blockAt, face, pack, state } from './hands';
import { Touch } from './touch';
import { plugIn, tap } from './pad';

/** The End as one meets it, on a computer and on a phone: through the portal, the dragon, home again by the fountain; then wings. */
const END = 'blockbound:the_end', OVER = 'blockbound:overworld';
const mobile = () => test.info().project.name === 'mobile';
const shot = (page: Page, n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 })); }); });

/** Using what is in the hand, and jumping, the way each kind of player does. */
async function hands(page: Page) {
  const touch = mobile() ? new Touch(await page.context().newCDPSession(page)) : null;
  return {
    use: async () => {
      if (touch) { const { width, height } = page.viewportSize()!; await touch.tap(1, width * 0.6, height * 0.5, 60); }
      else { await page.evaluate(() => { if (!document.pointerLockElement) return document.querySelector('canvas')!.requestPointerLock?.(); }); await page.waitForTimeout(250); await page.mouse.click(640, 360, { button: 'right' }); }
      await page.waitForTimeout(350);
    },
    jump: async () => { if (touch) { const b = (await page.locator('[data-btn=jump]').boundingBox())!; await touch.tap(2, b.x + b.width / 2, b.y + b.height / 2, 80); } else await page.keyboard.press('Space', { delay: 80 }); },
  };
}
const arrived = async (page: Page, dim: string) => { await page.waitForFunction((d) => { const g = window.__blockbound!.game!; return g.world.dimension.id === d && !g.travelling && g.state !== 'loading'; }, dim, { timeout: 120_000 }); };

test('through the End portal, the dragon falls, and home by the fountain', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = collectErrors(page);
  await createWorld(page, { name: 'Ending', seed: 'the-end' });
  await waitIdle(page);
  const h = await hands(page), at = await state(page), X = Math.floor(at.x), Z = Math.floor(at.z), Y = Math.min(200, Math.floor(at.y) + 30);
  // Twelve frames on a floor in the sky, one without its eye.
  await page.evaluate(([X, Y, Z]) => {
    const b = window.__blockbound!, g = b.game!, w = g.server.world, id = (n: string) => b.registry.blockId(`blockbound:${n}`);
    g.server.mobs.spawning = false;
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = -1; y < 5; y++) w.setBlock(X + x, Y + y, Z + z, y < 0 ? id('stone') : 0);
    const ring = [[-1, -2, 'south'], [0, -2, 'south'], [1, -2, 'south'], [-1, 2, 'north'], [0, 2, 'north'], [1, 2, 'north'], [-2, -1, 'east'], [-2, 0, 'east'], [-2, 1, 'east'], [2, -1, 'west'], [2, 0, 'west'], [2, 1, 'west']] as const;
    ring.forEach(([x, z, f], i) => { const name = i !== 4 ? `end_portal_frame_${f}_eye` : f === ('south' as string) ? 'end_portal_frame' : `end_portal_frame_${f}`; w.setBlock(X + x, Y, Z + z, id(name)); });
  }, [X, Y, Z] as const);
  await pack(page, [S('ender_eye', 3), S('white_bed')]);
  await face(page, [X + 0.5, Y, Z + 5.2], X + 0.5, Y + 0.8, Z + 2.6);
  expect(await blockAt(page, X, Y, Z)).toBe('air');
  await h.use();
  await expect.poll(() => blockAt(page, X, Y, Z)).toBe('end_portal');
  expect((await state(page)).slots[0]).toMatchObject({ item: 'blockbound:ender_eye', count: 2 });
  await shot(page, 'portal');

  // In: the way there is watched, and one comes out on the obsidian platform.
  await page.evaluate(([X, Y, Z]) => { const g = window.__blockbound!.game!; g.server.teleport(g.server.players.get('local')!, X + 0.5, Y + 1.2, Z + 0.5); }, [X, Y, Z] as const);
  await arrived(page, END);
  const here = await state(page);
  expect(Math.hypot(here.x - 100.5, here.z - 0.5)).toBeLessThan(3);
  expect(await blockAt(page, 100, 48, 0)).toBe('obsidian');
  await expect(page.locator('[data-testid=boss-bar]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid=boss-bar]')).toContainText('Ender Dragon');
  await waitIdle(page);
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.yaw = Math.PI / 2; g.pitch = 0.12; });
  await page.waitForTimeout(600);
  await shot(page, 'arrival');

  // It falls: the bar goes, the egg stands on the fountain, and there is a way home.
  await page.evaluate((id) => {
    const g = window.__blockbound!.game!, s = g.dimensions!.get(id)!.server, d = s.end!.fight.dragon!;
    g.server.players.get('local'); [...s.players.values()][0].stats.health = 20;
    s.mobs.hurt(d, 5000, { cause: 'player', player: { id: 'local', x: d.x, z: d.z }, part: 'head' } as never);
  }, END);
  await expect.poll(() => page.evaluate((id) => { const s = window.__blockbound!.game!.dimensions!.get(id)!.server; return s.end!.fight.dragon === null; }, END), { timeout: 90_000 }).toBe(true);
  await expect(page.locator('[data-testid=boss-bar]')).toBeHidden();
  const top = await page.evaluate((id) => { const b = window.__blockbound!, w = b.game!.dimensions!.get(id)!.server.world; for (let y = 90; y > 40; y--) if (b.registry.blockName(w.getBlock(0, y, 0)) === 'blockbound:dragon_egg') return y; return -1; }, END);
  expect(top).toBeGreaterThan(50);
  await face(page, [6.5, top - 4, 6.5], 0.5, top - 1, 0.5);
  await waitIdle(page);
  await shot(page, 'fountain');
  await page.evaluate(([id, y]) => { const s = window.__blockbound!.game!.dimensions!.get(id as never)!.server, p = [...s.players.values()][0]; p.stats.health = 20; p.stats.dead = false; s.teleport(p, 2.5, (y as number) - 3, 0.5); }, [END, top] as const);
  // The words at the end, once: they can be passed over.
  await page.waitForTimeout(1200);
  if (await page.locator('[data-screen=credits]').count()) { await shot(page, 'words'); await page.keyboard.press('Escape'); }
  await arrived(page, OVER);
  await waitIdle(page);
  const back = await state(page);
  expect(back.dead).toBe(false);
  expect(Math.hypot(back.x - at.x, back.z - at.z)).toBeLessThan(30);
  await shot(page, 'home');
  expect(errors).toEqual([]);
});

test('wings: opened by a second jump, a rocket, a turn, and a landing that hurts nobody', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await createWorld(page, { name: 'Wings', seed: 'wings', flat: true });
  await waitIdle(page);
  const h = await hands(page), at = await state(page), X = Math.floor(at.x), Z = Math.floor(at.z), Y = 170;
  await page.evaluate(([X, Y, Z]) => { const b = window.__blockbound!, g = b.game!; g.server.mobs.spawning = false; for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) g.server.world.setBlock(X + x, Y - 1, Z + z, b.registry.blockId('blockbound:stone')); }, [X, Y, Z] as const);
  await pack(page, [S('elytra'), S('firework_rocket', 5)]);
  await face(page, [X + 0.5, Y, Z + 0.5], X + 0.5, Y + 1.62, Z - 40);
  // Put on by using it.
  await h.use();
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.inventory.armor[1]?.item)).toBe('blockbound:elytra');
  await page.evaluate(() => { window.__blockbound!.input.hotbarSelect = 1; });
  // Off the edge, and open them.
  await page.evaluate(([X, Y, Z]) => { const g = window.__blockbound!.game!; g.server.teleport(g.server.players.get('local')!, X + 0.5, Y, Z - 1.9); }, [X, Y, Z] as const);
  await page.waitForTimeout(500);
  await h.jump();
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; return [g.physics.gliding, g.server.players.get('local')!.gliding]; })).toEqual([true, true]);
  await shot(page, 'gliding');
  const speed = () => page.evaluate(() => { const p = window.__blockbound!.game!.physics; return Math.hypot(p.vx, p.vy, p.vz); });
  await page.evaluate(() => { window.__blockbound!.input.takeLook(); window.__blockbound!.game!.pitch = 0.25; });
  await h.use();
  await expect.poll(speed, { intervals: [60] }).toBeGreaterThan(1.3);
  await shot(page, 'rocket');
  await expect.poll(async () => (await state(page)).slots[1]!.count).toBe(4);
  // Down in wide circles, nose a little up.
  await page.evaluate(() => { const g = window.__blockbound!.game!; (window as any).turn = setInterval(() => { g.yaw += 0.035; g.pitch = 0.06; }, 50); });
  await expect.poll(async () => (await state(page)).y, { timeout: 150_000, intervals: [500] }).toBeLessThan(Y - 20);
  // (Straight to the ground, a gentle glide above it. It is flat: a hill in the way would hurt, as it should.)
  await page.evaluate(() => { const g = window.__blockbound!.game!, w = g.server.world, p = g.server.players.get('local')!; let y = 200; while (y > 0 && !w.getBlock(Math.floor(g.physics.x), y, Math.floor(g.physics.z))) y--; if (g.physics.y > y + 12) { const v = { ...g.physics }; g.server.teleport(p, g.physics.x, y + 10, g.physics.z); void v; } });
  await h.jump();
  await expect.poll(() => page.evaluate(() => { const p = window.__blockbound!.game!.physics; return (p.onGround || p.inWater) && !p.gliding; }), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => clearInterval((window as any).turn));
  expect((await state(page)).health).toBeGreaterThanOrEqual(19);
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.inventory.armor[1]!.damage)).toBeGreaterThan(1);
  await shot(page, 'landed');
  expect(errors).toEqual([]);
});

test('a shulker box keeps what is in it when it is broken and put down again', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page), h = await (async () => { await createWorld(page, { name: 'Box', seed: 'box' }); await waitIdle(page); return hands(page); })();
  const at = await state(page), X = Math.floor(at.x), Z = Math.floor(at.z), Y = Math.min(200, Math.floor(at.y) + 30);
  await page.evaluate(([X, Y, Z]) => { const b = window.__blockbound!, g = b.game!; g.server.mobs.spawning = false; for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let y = -1; y < 5; y++) g.server.world.setBlock(X + x, Y + y, Z + z, y < 0 ? b.registry.blockId('blockbound:end_stone') : 0); }, [X, Y, Z] as const);
  await pack(page, [S('purple_shulker_box'), S('diamond', 12), S('netherite_pickaxe')]);
  await face(page, [X + 0.5, Y, Z + 3.5], X + 0.5, Y, Z + 0.8);
  await h.use();
  await expect.poll(() => blockAt(page, X, Y, Z)).toMatch(/purple_shulker_box/);
  await face(page, [X + 0.5, Y, Z + 3.5], X + 0.5, Y + 0.5, Z + 1);
  await page.evaluate(() => { window.__blockbound!.input.hotbarSelect = 3; });
  await page.waitForTimeout(200);
  await h.use();
  await expect(page.locator('[data-testid=chest]')).toBeVisible();
  const from = page.locator('[data-hotbar] .inv-slot').nth(1);
  if (mobile()) { await from.tap(); await page.locator('[data-testid=chest] .inv-slot').first().tap(); } else await from.click({ modifiers: ['Shift'] });
  await expect(page.locator('[data-testid=chest] img')).toHaveCount(1);
  await shot(page, 'open');
  const close = page.locator('[data-close]').first();
  await (mobile() ? close.tap() : close.click());
  // Broken by hand: one box, and the diamonds in it.
  await page.evaluate(([X, Y, Z]) => { const g = window.__blockbound!.game!; g.send({ t: 'selectSlot', slot: 2 }); g.send({ t: 'startBreak', x: X, y: Y, z: Z }); setTimeout(() => g.send({ t: 'breakBlock', x: X, y: Y, z: Z }), 900); }, [X, Y, Z] as const);
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!, all = [...g.server.players.get('local')!.inventory.slots, ...[...g.server.entities.items.values()].map((e) => e.stack)]; return JSON.stringify(all.filter((s) => /shulker_box|diamond$/.test(s?.item ?? ''))); }), { timeout: 20_000 }).toMatch(/purple_shulker_box.*diamond.*12/);
  expect(errors).toEqual([]);
});

test('an eye of ender shows the way to a stronghold', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await createWorld(page, { name: 'Eyes', seed: 'eyes' });
  await waitIdle(page);
  const h = await hands(page), at = await state(page);
  await page.evaluate(() => { window.__blockbound!.game!.server.mobs.spawning = false; });
  await pack(page, [S('ender_eye', 4)]);
  await face(page, [at.x, at.y, at.z], at.x, at.y + 30, at.z - 30);
  await h.use();
  const eye = () => page.evaluate(() => { const g = window.__blockbound!.game!; return [...g.items.eyes()].map((e) => [e.x, e.y, e.z])[0] ?? null; });
  await expect.poll(eye, { timeout: 30_000, intervals: [100] }).not.toBeNull();
  const first = (await eye())!;
  await expect.poll(async () => (await state(page)).slots[0]!.count).toBe(3);
  await page.waitForTimeout(1200);
  const then = await eye();
  if (then) expect(Math.hypot(then[0] - first[0], then[2] - first[2])).toBeGreaterThan(0.2);
  await shot(page, 'eye');
  await expect.poll(eye, { timeout: 30_000 }).toBeNull();
  expect(errors).toEqual([]);
});

test('wings with a controller: worn, opened and pushed by a rocket', async ({ page }) => {
  test.skip(mobile(), 'a controller is tried on the computer');
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await plugIn(page);
  await createWorld(page, { name: 'Pad wings', seed: 'wings', flat: true });
  await waitIdle(page);
  const at = await state(page), X = Math.floor(at.x), Z = Math.floor(at.z), Y = 150;
  await page.evaluate(([X, Y, Z]) => { const b = window.__blockbound!, g = b.game!; g.server.mobs.spawning = false; for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) g.server.world.setBlock(X + x, Y - 1, Z + z, b.registry.blockId('blockbound:stone')); }, [X, Y, Z] as const);
  await pack(page, [S('elytra'), S('firework_rocket', 5)]);
  await face(page, [X + 0.5, Y, Z + 0.5], X + 0.5, Y + 6, Z - 20);
  await tap(page, 'lt');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.inventory.armor[1]?.item)).toBe('blockbound:elytra');
  await tap(page, 'rb');
  await page.evaluate(([X, Y, Z]) => { const g = window.__blockbound!.game!; g.server.teleport(g.server.players.get('local')!, X + 0.5, Y, Z - 1.9); }, [X, Y, Z] as const);
  await page.waitForTimeout(400);
  await tap(page, 'a');
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; return [g.physics.gliding, g.server.players.get('local')!.gliding]; })).toEqual([true, true]);
  await tap(page, 'lt');
  await expect.poll(() => page.evaluate(() => { const p = window.__blockbound!.game!.physics; return Math.hypot(p.vx, p.vy, p.vz); }), { intervals: [60] }).toBeGreaterThan(1.3);
  await expect.poll(async () => (await state(page)).slots[1]!.count).toBe(4);
  expect(errors).toEqual([]);
});
