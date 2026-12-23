import { expect, test } from '@playwright/test';
import { collectErrors, createWorld, waitIdle, waitPlaying } from './helpers';
import { S, blockAt, face, pack, put, state } from './hands';
import { Touch } from './touch';

/** What Stage 8.5 brought to build and live with, by hand, on a computer and on a phone: and all of it still there after closing the page. */
test('stripping, stairs and slabs, a sign, a campfire, a jukebox, a pumpkin and a fish', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  const touch = mobile ? new Touch(await page.context().newCDPSession(page)) : null;
  const lock = async () => { if (!mobile && !(await page.evaluate(() => !!document.pointerLockElement))) { await page.evaluate(() => document.querySelector('canvas')!.requestPointerLock?.()); await page.waitForTimeout(300); } };
  const use = async () => { if (touch) { const { width, height } = page.viewportSize()!; await touch.tap(1, width * 0.6, height * 0.5, 60); } else { await lock(); await page.mouse.click(640, 360, { button: 'right' }); } await page.waitForTimeout(350); };
  const pick = async (i: number) => { if (mobile) await page.locator('.hotbar .slot').nth(i).tap(); else await page.keyboard.press(`Digit${i + 1}`); await page.waitForTimeout(250); };
  const press = async (sel: string) => { const l = page.locator(sel).first(); await (mobile ? l.tap() : l.click()); };
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await createWorld(page, { name: 'Camp', seed: 'camp' });
  await waitIdle(page);

  // A floor of stone in the air, with nobody about.
  const { X, Y, Z } = await page.evaluate(() => {
    const b = window.__blockbound!, g = b.game!, s = g.server, X = Math.floor(g.physics.x), Z = Math.floor(g.physics.z), Y = 130, id = b.registry.blockId;
    s.mobs.spawning = false; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); s.sim.time.day = 5000;
    for (let x = -9; x < 10; x++) for (let z = -9; z < 10; z++) s.world.setBlock(X + x, Y - 1, Z + z, id('blockbound:stone'));
    return { X, Y, Z };
  });
  const at = (dx: number, dy: number, dz: number) => blockAt(page, X + dx, Y + dy, Z + dz);
  /** Stand at (x, z) and look at a point. */
  const stand = (x: number, z: number, tx: number, ty: number, tz: number) => face(page, [X + x, Y, Z + z], X + tx, Y + ty, Z + tz);

  // An axe takes the bark off a log, and turns it no way round.
  await put(page, X, Y, Z - 2, 'oak_log'); await pack(page, [S('iron_axe'), S('oak_stairs', 8), S('stone_brick_slab', 8), S('oak_sign', 4), S('campfire'), S('beef', 4), S('jukebox'), S('music_disc_pigstep'), S('shears')]);
  await stand(0.5, 1.5, 0.5, 0.5, -1.02); await pick(0); await use();
  await expect.poll(() => at(0, 0, -2)).toBe('stripped_oak_log'); expect((await state(page)).slots[0]!.damage).toBe(1);
  await put(page, X, Y, Z - 2, 'air');

  // Stairs face away from whoever sets them; two slabs in one place make a whole block.
  await pick(1); await stand(0.5, 1.5, 0.5, 0, -1.5); await use();
  await expect.poll(() => at(0, 0, -2)).toMatch(/^oak_stairs/);
  const facing = await page.evaluate(([x, y, z]) => { const g = window.__blockbound!.game!; return window.__blockbound!.registry.blockName(g.world.getBlock(x, y, z)); }, [X, Y, Z - 2]);
  expect(facing.includes('south') || facing.includes('east') || facing.includes('west')).toBe(false);
  await pick(2); await stand(2.5, 1.5, 2.5, 0, -1.5); await use(); await expect.poll(() => at(2, 0, -2)).toBe('stone_brick_slab');
  await stand(2.5, 1.5, 2.5, 0.5, -1.5); await use(); await expect.poll(() => at(2, 0, -2)).toBe('stone_brick_slab_double');
  // One can walk up the stairs without jumping: half a block at a time.
  await page.evaluate(([x, y, z]) => { const g = window.__blockbound!.game!, s = g.server; s.teleport(s.players.get(g.playerId)!, x, y, z); g.yaw = 0; g.pitch = 0; }, [X + 0.5, Y, Z + 0.2]);
  await page.waitForTimeout(400); await lock();
  if (touch) { const box = (await page.locator('.dpad-up').boundingBox())!; await touch.down(1, box.x + box.width / 2, box.y + box.height / 2); } else await page.keyboard.down('KeyW');
  await page.waitForFunction((y) => window.__blockbound!.game!.physics.y >= y + 0.99, Y, { timeout: 15_000, polling: 'raf' });
  if (touch) await touch.up(1); else await page.keyboard.up('KeyW');
  await shot('stairs');

  // A sign: set down, written on, and there for all to read.
  await pick(3); await stand(-2.5, 1.5, -2.5, 0, -1.5); await use();
  await expect(page.locator('[data-screen=sign]')).toBeVisible();
  const lines = page.locator('[data-screen=sign] input'); await lines.nth(0).fill('Camp'); await lines.nth(1).fill('no creepers'); await shot('sign'); await press('[data-testid=sign-done]');
  await expect(page.locator('[data-screen=sign]')).toBeHidden();
  await expect.poll(() => page.evaluate(([x, y, z]) => { const s = window.__blockbound!.game!.server; return JSON.stringify((s.blockEntities as any).keptAt(x, y, z)?.data ?? null); }, [X - 3, Y, Z - 2])).toContain('no creepers');

  // A campfire with beef on it: cooked in half a minute, and thrown off when it is done.
  await pick(4); await stand(4.5, 1.5, 4.5, 0, -1.5); await use(); await expect.poll(() => at(4, 0, -2)).toMatch(/^campfire/);
  await pick(5); await stand(4.5, 1.5, 4.5, 0.3, -1.5); await use(); await use();
  await expect.poll(async () => (await state(page)).slots[5]?.count ?? 0).toBe(2);
  await shot('campfire');

  // A jukebox takes a disc and gives it back.
  await pick(6); await stand(-5.5, 1.5, -5.5, 0, -1.5); await use(); await expect.poll(() => at(-6, 0, -2)).toBe('jukebox');
  const disc = () => page.evaluate(([x, y, z]) => JSON.stringify((window.__blockbound!.game!.server.blockEntities as any).keptAt(x, y, z)?.data ?? null), [X - 6, Y, Z - 2]);
  await pick(7); await stand(-5.5, 1.5, -5.5, 0.5, -1.02); await use(); await expect.poll(disc).toContain('music_disc_pigstep'); expect((await state(page)).slots[7]).toBeNull();
  await use(); await expect.poll(async () => (await disc()).includes('pigstep')).toBe(false);

  // Shears give a pumpkin a face.
  await put(page, X + 6, Y, Z - 2, 'pumpkin'); await pick(8); await stand(6.5, 1.5, 6.5, 0.5, -1.02); await use(); await expect.poll(() => at(6, 0, -2)).toMatch(/^carved_pumpkin/);

  // Fishing: the line goes out into a pond, something bites, and the catch comes over.
  await page.evaluate(([x, y, z]) => { const b = window.__blockbound!, w = b.game!.server.world, id = b.registry.blockId; for (let dx = -3; dx <= 3; dx++) for (let dz = 0; dz < 6; dz++) { w.setBlock(x + dx, y - 2, z + dz, id('blockbound:stone')); w.setBlock(x + dx, y - 1, z + dz, id(Math.abs(dx) === 3 || dz === 0 || dz === 5 ? 'blockbound:stone' : 'blockbound:water')); } }, [X, Y, Z + 3]);
  await pack(page, [S('fishing_rod')]); await pick(0); await stand(0.5, 2.5, 0.5, -0.2, 6.5); await use();
  await page.waitForFunction(() => window.__blockbound!.game!.server.entities.bobbers.size === 1, null, { timeout: 10_000 });
  await page.waitForTimeout(1500); await shot('fishing');
  // (A bite is a matter of up to half a minute: the test tells the water to hurry, and reels in by hand when it does.)
  await page.waitForFunction(() => { const b = [...window.__blockbound!.game!.server.entities.bobbers.values()][0] as any; if (!b) return false; if (b.nibble > 0) return true; if (b.lured > 1) b.lured = 1; if (b.bites > 1) b.bites = 1; return false; }, null, { timeout: 60_000, polling: 'raf' });
  await use();
  await expect.poll(async () => (await state(page)).slots.filter(Boolean).length, { timeout: 15_000 }).toBeGreaterThan(1);

  // The beef is done: two pieces, or one stack of two where they fell close together.
  await expect.poll(() => page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()].reduce((n: number, i: any) => n + (i.stack.item === 'blockbound:cooked_beef' ? i.stack.count : 0), 0)), { timeout: 90_000 }).toBe(2);

  // Close the page, open the world again: everything stands.
  await page.evaluate(() => window.__blockbound!.game!.save?.());
  await page.waitForTimeout(800); await page.reload();
  await press('[data-action=singleplayer]'); await press('.world-entry'); await press('[data-action=play]');
  await waitPlaying(page); await waitIdle(page);
  expect(await at(2, 0, -2)).toBe('stone_brick_slab_double'); expect(await at(0, 0, -2)).toMatch(/^oak_stairs/); expect(await at(6, 0, -2)).toMatch(/^carved_pumpkin/); expect(await at(4, 0, -2)).toMatch(/^campfire/);
  expect(await page.evaluate(([x, y, z]) => JSON.stringify((window.__blockbound!.game!.server.blockEntities as any).keptAt(x, y, z)?.data ?? null), [X - 3, Y, Z - 2])).toContain('no creepers');
  expect(errors).toEqual([]);
});
