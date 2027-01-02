import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle, waitPlaying } from './helpers';
import { board, button, plugIn, sticks, tank, tap, where } from './pad';

/** Stage 8.6 in the browser: wildlife with its health overhead, the three boats, the deep, and a controller. */

const lawn = (page: Page) => page.evaluate(() => {
  const b = window.__blockbound!, g = b.game!, s = g.server, p = s.players.get('local')!, grass = b.registry.blockId('blockbound:grass_block')!;
  s.mobs.spawning = false;
  for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
  s.sim.time.day = 5000;
  const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z), y = 200; // (above every tree)
  for (let x = -18; x <= 18; x++) for (let z = -18; z <= 18; z++) s.world.setBlock(x0 + x, y - 1, z0 + z, grass);
  s.teleport(p, x0 + 0.5, y, z0 + 14.5);
  return { x: x0, y, z: z0 };
});

test('every wild animal stands there with their health over its head; it falls with a blow and goes with it; Peaceful calms them at once', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wild86' });
  await waitIdle(page);
  await ensurePointerLock(page);
  const at = await lawn(page);
  const HEALTH: Record<string, number> = { lion: 52, tiger: 54, leopard: 26, cheetah: 22, bear: 72, elephant: 100, giraffe: 30, gorilla: 50, hyena: 12, bison: 85, hippo: 70, crocodile: 65, shark: 60, rhino: 90, jaguar: 40, anaconda: 45, orca: 120, eagle: 16, blue_whale: 300 };
  const ids = await page.evaluate(([at, types]) => {
    const s = window.__blockbound!.game!.server;
    return types.map((t, i) => { const m = s.mobs.spawn(t as 'lion', at.x + (i % 7) * 5 - 15, at.y, at.z + 4 - Math.floor(i / 7) * 6 /* (plates are read from 28 blocks off) */, 2); m.noAi = true; m.persistent = true; m.air = 1e6; /* (a whale on land dries out) */ return [t, m.id] as const; });
  }, [at, Object.keys(HEALTH)] as const);
  await look(page, 0, 0);
  const plates = () => page.evaluate(() => Object.fromEntries((window.__blockbound!.game!.mobs as any).plates.shown()));
  await expect.poll(async () => Object.keys(await plates()).length).toBe(Object.keys(HEALTH).length);
  for (const [t, id] of ids) expect((await plates())[id], t).toBe(`${HEALTH[t]}/${HEALTH[t]}`);
  await page.screenshot({ path: 'test-results/stage86-wildlife.png' });

  // Struck by hand: the plate follows.
  const lion = ids[0][1];
  await page.evaluate((id) => { const s = window.__blockbound!.game!.server, m = s.mobs.mobs.get(id)!, p = s.players.get('local')!; s.teleport(p, m.x, m.y, m.z + 2.6); }, lion);
  await look(page, 0, -12);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(lion);
  await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
  await expect.poll(async () => (await plates())[lion]).toBe('49/50');
  // Hungry and free it goes for the player; on Peaceful it lets go at once, and stays.
  await page.evaluate((id) => { const s = window.__blockbound!.game!.server, m = s.mobs.mobs.get(id)!, p = s.players.get('local')!; p.stats.addEffect('resistance', 1e6, 4); m.noAi = false; }, lion);
  const target = () => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.target, lion);
  await expect.poll(target).toBe('local');
  await page.evaluate(() => window.__blockbound!.game!.server.setDifficulty('peaceful'));
  await expect.poll(target).toBeNull();
  await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; p.stats.removeEffect?.('resistance'); });
  await page.waitForTimeout(1500);
  expect(await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)?.alive, lion)).toBe(true);
  // Dead, it takes its plate along.
  await page.evaluate((id) => { const s = window.__blockbound!.game!.server, m = s.mobs.mobs.get(id)!; m.noAi = true; s.mobs.hurt(m, 1000, { cause: 'generic' }); }, lion);
  await expect.poll(async () => (await plates())[lion] ?? null).toBeNull();
  expect(errors).toEqual([]);
});

test('a family: two lions fed from the hand have cubs, the cubs keep to them, and whoever hits one has its mother to deal with; a grown cub has his mane', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'family86' });
  await waitIdle(page);
  await ensurePointerLock(page);
  const at = await lawn(page);
  const [him, her] = await page.evaluate((at) => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!;
    p.stats.addEffect('resistance', 1e6, 4);
    p.inventory.setSlot(0, { item: 'blockbound:beef', count: 16 }); p.inventory.select(0); p.sent.invDirty = true;
    return (['male', 'female'] as const).map((v, i) => { const m = s.mobs.spawn('lion', at.x - 1.2 + i * 3.4, at.y, at.z + 11, 0); m.variant = v; m.extraVersion++; m.huntWait = 1e6; m.calm = 1e4; m.persistent = true; m.noAi = true; return m.id; });
  }, at);
  const mob = (id: number) => page.evaluate((id) => { const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!; return { love: m.inLove, target: m.target, baby: m.baby, x: m.x, y: m.y, z: m.z }; }, id);
  for (const id of [him, her]) {
    const m = await mob(id);
    await page.evaluate(([x, y, z]) => { const s = window.__blockbound!.game!.server; s.teleport(s.players.get('local')!, x, y, z + 2.8); }, [m.x, m.y, m.z]);
    await page.waitForTimeout(300); await look(page, 0, -12);
    await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(id);
    await page.mouse.click(640, 360, { button: 'right' });
    await expect.poll(async () => (await mob(id)).love).toBeGreaterThan(0);
  }
  await page.evaluate((ids) => { for (const id of ids) window.__blockbound!.game!.server.mobs.mobs.get(id)!.noAi = false; }, [him, her]);
  const cubs = () => page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.baby && m.type === 'lion' && m.age < 1200).map((m) => m.id));
  await expect.poll(async () => (await cubs()).length).toBeGreaterThan(0);
  const cub = (await cubs())[0];
  await page.waitForTimeout(1200); await page.screenshot({ path: 'test-results/stage86-family.png' });
  // The game draws a cub, without a mane; his father has one.
  const parts = (id: number) => page.evaluate((id) => { const r = (window.__blockbound!.game!.mobs as any).mobs.get(id); return { mane: r.pose.model.parts.some((p: any) => p.name === 'mane'), skin: r.skin }; }, id);
  expect(await parts(cub)).toEqual({ mane: false, skin: 'cub' }); expect((await parts(him)).mane).toBe(true);
  // Hit it (server side: a cub is quick), and she comes.
  await page.evaluate((id) => { const g = window.__blockbound!.game!, s = g.server, m = s.mobs.mobs.get(id)!, p = s.players.get('local')!; s.mobs.hurt(m, 1, { cause: 'player', player: { id: 'local', x: p.x, z: p.z } }); }, cub);
  await expect.poll(async () => (await mob(her)).target).toBe('local');
  await page.evaluate(([id]) => { const s = window.__blockbound!.game!.server; s.setDifficulty('peaceful'); const m = s.mobs.mobs.get(id)!; m.variant = 'male'; m.extraVersion++; m.setGrowAge(0); }, [cub]);
  await expect.poll(async () => (await parts(cub)).mane).toBe(true);
  expect(errors).toEqual([]);
});

for (const type of ['motor_boat', 'expedition_boat', 'submarine'] as const) {
  test(`${type}: get in, drive and steer with the keys, get out, and it is still there after leaving the world`, async ({ page }) => {
    const errors = collectErrors(page);
    await createWorld(page, { seed: 'boats86', name: 'Harbour' });
    await waitIdle(page);
    await ensurePointerLock(page);
    const at = await tank(page), id = await board(page, type, at);
    await expect(page.getByTestId('craft-gauge')).toBeVisible();
    await look(page, 0, 0);
    const a = await where(page, id);
    await page.keyboard.down('KeyW');
    await expect.poll(async () => (await where(page, id)).z).toBeLessThan(a.z - 5);
    await page.keyboard.down('KeyD'); await page.waitForTimeout(900); await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW');
    expect(Math.abs((await where(page, id)).yaw - a.yaw)).toBeGreaterThan(0.15);
    if (type === 'submarine') {
      const y = (await where(page, id)).y;
      await page.keyboard.down('KeyC'); await page.waitForTimeout(1500); await page.keyboard.up('KeyC');
      expect((await where(page, id)).y).toBeLessThan(y - 1.2);
      await page.keyboard.down('Space'); await expect.poll(async () => (await where(page, id)).y).toBeGreaterThan(y - 0.6); await page.keyboard.up('Space');
    }
    // It stops at the wall and does not go through it.
    await page.keyboard.down('KeyW'); await page.waitForTimeout(4000); await page.keyboard.up('KeyW');
    const b = await where(page, id);
    expect(Math.max(Math.abs(b.x - at.x), Math.abs(b.z - at.z))).toBeLessThan(20.5);
    await page.screenshot({ path: `test-results/stage86-${type}.png` });
    await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(150); await page.keyboard.up('ShiftLeft');
    await expect.poll(async () => (await where(page, id)).riders).toBe(0);
    await expect(page.getByTestId('craft-gauge')).toBeHidden();

    await page.evaluate(() => document.exitPointerLock());
    await page.waitForSelector('[data-screen=pause]');
    await page.click('[data-screen=pause] [data-action=quit]');
    await page.waitForSelector('[data-screen=main]');
    await page.click('[data-action=singleplayer]');
    await page.click('.world-entry'); await page.click('[data-action=play]');
    await waitPlaying(page);
    await expect.poll(() => page.evaluate((t) => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type === t).length, type)).toBe(1);
    expect(errors).toEqual([]);
  });
}

test('controller: the menus by pointer and direction pad, then walking, looking, jumping, hitting, placing, the hotbar and the inventory', async ({ page }) => {
  const errors = collectErrors(page);
  await plugIn(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  // The pad finds its way from button to button, and A presses.
  const over = () => page.evaluate(() => (document.querySelector('.pad-over') as HTMLElement | null)?.dataset.action ?? null);
  const go = async (action: string) => {
    const box = (await page.locator(`[data-screen]:visible [data-action=${action}]`).first().boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    // With the stick, as a hand would: towards it until it is under the pointer.
    for (let i = 0; i < 400 && (await over()) !== action; i++) {
      const c = await page.evaluate(() => { const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec((document.querySelector('.pad-cursor') as HTMLElement).style.transform); return m ? [Number(m[1]), Number(m[2])] : [innerWidth / 2, innerHeight / 2]; });
      const dx = x - c[0], dy = y - c[1], d = Math.hypot(dx, dy) || 1, k = Math.min(1, 0.25 + d / 300);
      await sticks(page, dx / d * k, dy / d * k);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    }
    await sticks(page);
    expect(await over()).toBe(action);
  };
  await sticks(page, 0, 0.5); await page.waitForTimeout(100); await sticks(page);
  await expect(page.locator('.pad-cursor')).toBeVisible();
  await go('singleplayer'); await tap(page, 'a');
  await page.waitForSelector('[data-screen=worlds]');
  // B goes back, and in again.
  await tap(page, 'b'); await page.waitForSelector('[data-screen=main]');
  await go('singleplayer'); await tap(page, 'a'); await page.waitForSelector('[data-screen=worlds]');
  await go('create'); await tap(page, 'a'); await page.waitForSelector('[data-screen=create]');
  // Down from the first field the direction pad reaches a button in a few presses.
  await tap(page, 'down'); await tap(page, 'down');
  expect(await page.evaluate(() => document.querySelectorAll('.pad-over').length)).toBe(1);
  await go('create'); await tap(page, 'a');
  await waitPlaying(page); await waitIdle(page);
  await standOnFlatGround(page);
  await expect(page.locator('.pad-cursor')).toBeHidden();
  const me = () => page.evaluate(() => { const g = window.__blockbound!.game!, p = g.physics; return { x: p.x, y: p.y, z: p.z, yaw: g.yaw, pitch: g.pitch, sel: g.inventory.selected }; });

  await look(page, 0, 0);
  let a = await me();
  await sticks(page, 0, -1); await page.waitForTimeout(700); await sticks(page);
  let b = await me();
  expect(a.z - b.z).toBeGreaterThan(1.2); expect(Math.abs(a.x - b.x)).toBeLessThan(0.5);
  await sticks(page, 0, 0, 1, 0); await page.waitForTimeout(400); await sticks(page);
  expect(Math.abs((await me()).yaw - b.yaw)).toBeGreaterThan(0.3);
  await sticks(page, 0, 0, 0, 1); await page.waitForTimeout(300); await sticks(page);
  expect((await me()).pitch).toBeLessThan(-0.1);
  // A tenth of the way is no movement: worn sticks do not drift.
  a = await me(); await sticks(page, 0.1, 0.1, 0.1, 0.1); await page.waitForTimeout(400); b = await me(); await sticks(page);
  expect(Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.yaw - b.yaw)).toBeLessThan(0.01);
  const y = b.y; let top = y;
  await button(page, 'a', true); for (let i = 0; i < 12; i++) { top = Math.max(top, (await me()).y); await page.waitForTimeout(30); } await button(page, 'a', false);
  expect(top).toBeGreaterThan(y + 0.8);
  await tap(page, 'rb'); await expect.poll(async () => (await me()).sel).toBe(1); await tap(page, 'lb'); await expect.poll(async () => (await me()).sel).toBe(0);

  // The right trigger breaks, the left one places.
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = g.server.players.get('local')!; p.inventory.setSlot(0, { item: 'blockbound:dirt', count: 8 }); p.sent.invDirty = true; });
  const spot = await standOnFlatGround(page);
  await look(page, 0, -40);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.target?.ny ?? null)).toBe(1);
  const t = await page.evaluate(() => { const t = window.__blockbound!.game!.interaction.target!; return { x: t.x, y: t.y, z: t.z }; });
  const at = (dy: number) => page.evaluate(([x, y, z]) => window.__blockbound!.registry.blockName(window.__blockbound!.game!.world.getBlock(x, y, z)), [t.x, t.y + dy, t.z]);
  await tap(page, 'lt'); await expect.poll(() => at(1)).toBe('blockbound:dirt');
  await button(page, 'rt', true); await expect.poll(() => at(1)).toBe('blockbound:air'); await button(page, 'rt', false);
  void spot;

  // Y opens the inventory, A picks a stack up and lays it down elsewhere, B closes it.
  await tap(page, 'y'); await expect(page.getByTestId('inventory-screen')).toBeVisible();
  await expect(page.locator('.pad-cursor')).toBeVisible();
  const slot = async (i: number) => { const box = (await page.locator(`[data-testid=inventory-screen] .inv-slot[data-slot="${i}"]`).first().boundingBox())!; await page.evaluate(([x, y]) => { const p = (window.__blockbound as any).pad; p.x = x; p.y = y; }, [box.x + box.width / 2, box.y + box.height / 2]); await page.waitForTimeout(80); };
  await slot(0); await tap(page, 'a'); await slot(4); await tap(page, 'a');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots[4]?.item ?? null)).toBe('blockbound:dirt');
  await tap(page, 'b'); await expect(page.getByTestId('inventory-screen')).toBeHidden();
  await tap(page, 'start'); await page.waitForSelector('[data-screen=pause]');
  // The mouse takes over again the moment it is used.
  await page.mouse.move(300, 300); await page.mouse.move(320, 310);
  await expect(page.locator('.pad-cursor')).toBeHidden();
  expect(errors).toEqual([]);
});

test('controller: at the helm of a boat and a submarine', async ({ page }) => {
  const errors = collectErrors(page);
  await plugIn(page, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
  await createWorld(page, { seed: 'pad86' });
  await waitIdle(page);
  const at = await tank(page);
  for (const type of ['motor_boat', 'submarine'] as const) {
    const id = await board(page, type, at), a = await where(page, id);
    await look(page, 0, 0);
    await sticks(page, 0, -1); await expect.poll(async () => (await where(page, id)).z).toBeLessThan(a.z - 4);
    await sticks(page, 1, -1); await page.waitForTimeout(900); await sticks(page);
    expect(Math.abs((await where(page, id)).yaw - a.yaw)).toBeGreaterThan(0.15);
    if (type === 'submarine') {
      const y = (await where(page, id)).y;
      await button(page, 'x', true); await expect.poll(async () => (await where(page, id)).y).toBeLessThan(y - 1.5); await button(page, 'x', false);
      await button(page, 'a', true); await expect.poll(async () => (await where(page, id)).y).toBeGreaterThan(y - 0.7); await button(page, 'a', false);
    }
    await button(page, 'b', true); await expect.poll(async () => (await where(page, id)).riders).toBe(0); await button(page, 'b', false);
    await page.evaluate((id) => { const s = window.__blockbound!.game!.server; s.mobs.remove(s.mobs.mobs.get(id)!); }, id);
  }
  expect(errors).toEqual([]);
});
