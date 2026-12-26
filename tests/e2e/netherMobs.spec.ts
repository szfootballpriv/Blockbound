import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { S, face, pack, state, toPlatform } from './hands';
import { Touch } from './touch';

/** Meeting the Nether's mobs by hand, on a computer and on a phone: bartering, batting a fireball back, a pearl, a strider; and all of them there again after a reload. */
type Opts = { baby?: boolean; hold?: string; saddle?: boolean; still?: boolean; keep?: boolean; variant?: string };
const spawn = (page: Page, type: string, x: number, y: number, z: number, o: Opts = {}) => page.evaluate(([type, x, y, z, o]) => {
  const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, m = s.mobs.spawn(type as never, x as number, y as number, z as number, 0), q = o as Opts;
  if (q.hold) m.setEquip('mainhand', { item: `blockbound:${q.hold}`, count: 1 });
  if (q.saddle) m.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
  m.noAi = !!q.still; m.persistent = !!q.keep;
  return m.id;
}, [type, x, y, z, o] as const);
const mob = (page: Page, id: number) => page.evaluate((id) => {
  const g = window.__blockbound!.game!, m = g.dimensions!.get(g.world.dimension.id)!.server.mobs.mobs.get(id);
  return m ? { x: m.x, y: m.y, z: m.z, health: m.health, off: m.offhand?.item ?? null, riders: m.riders.length } : null;
}, id);
const things = (page: Page) => page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; return [...s.entities.items.values()].map((e) => e.stack.item); });

test('bartering, a fireball sent back, a pearl, a strider, and all still there after a reload', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  const touch = mobile ? new Touch(await page.context().newCDPSession(page)) : null;
  let locked = false;
  const lock = async () => { if (!locked) { await page.evaluate(() => document.querySelector('canvas')!.requestPointerLock?.()); await page.waitForTimeout(300); locked = true; } };
  const click = async (button: 'left' | 'right') => {
    if (touch) { const { width, height } = page.viewportSize()!; await touch.tap(1, width * 0.6, height * 0.5, 60); }
    else { await lock(); await page.mouse.click(640, 360, { button }); }
    await page.waitForTimeout(350);
  };
  const slot = async (i: number) => { if (mobile) await page.locator('.hotbar .slot').nth(i).tap(); else await page.keyboard.press(`Digit${i + 1}`); await page.waitForTimeout(150); };
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await createWorld(page, { name: 'Below', seed: 'below' });
  await waitIdle(page);
  await toPlatform(page);

  // A piglin takes one ingot, looks it over, and throws something back.
  await pack(page, [S('gold_ingot', 3), S('ender_pearl', 2), S('warped_fungus_on_a_stick'), null, null, null, null, null, S('diamond_sword')]);
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = [...g.dimensions!.players()].find((q) => q.id === g.playerId)!; p.inventory.armor[0] = { item: 'blockbound:golden_helmet', count: 1 }; p.sent.invDirty = true; });
  // A fence round the platform while it is there: beyond is rock, and whoever stands behind a piglin at the edge stands in it.
  const fence = (block: string) => page.evaluate((block) => {
    const a = window.__blockbound!, g = a.game!, w = g.dimensions!.get(g.world.dimension.id)!.server.world, id = block ? a.registry.blockId(`blockbound:${block}`) : 0;
    for (let i = 0; i < 17; i++) for (const [x, z] of [[i, 0], [i, 16], [0, i], [16, i]]) for (const y of [100, 101]) w.setBlock(x, y, z, id);
  }, block);
  await fence('obsidian');
  const pig = await spawn(page, 'piglin', 8.5, 100, 6.2, { hold: 'golden_sword', keep: true });
  await slot(0);
  const m0 = (await mob(page, pig))!;
  await face(page, [m0.x, 100, m0.z + 2], m0.x, 101.3, m0.z);
  await expect(async () => { const m = (await mob(page, pig))!; if (!m.off) { await face(page, [m.x, 100, m.z > 8.5 ? m.z - 2 : m.z + 2], m.x, 101.3, m.z); await click('right'); } expect((await mob(page, pig))!.off).toBe('blockbound:gold_ingot'); }).toPass({ timeout: 30_000 });
  await shot('barter');
  expect((await state(page)).slots[0]!.count).toBe(2);
  await expect.poll(async () => (await mob(page, pig))!.off, { timeout: 20_000 }).toBeNull();
  await expect.poll(async () => (await things(page)).length + (await state(page)).slots.filter((s) => s && !/gold_ingot|pearl|fungus|sword/.test(s.item)).length).toBeGreaterThan(0);
  expect((await state(page)).health).toBe(20);

  // A ghast's fireball, hit back at it.
  await page.evaluate((id) => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; s.mobs.remove(s.mobs.mobs.get(id)!); s.entities.items.clear(); }, pig);
  await fence('');
  const ghast = await spawn(page, 'ghast', 8.5, 101, -9, { still: true });
  await slot(8);
  await face(page, [8.5, 100, 13.5], 8.5, 102.4, -9);
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, m = [...s.mobs.mobs.values()].find((m) => m.type === 'ghast')!; s.mobs.fireball(m, 8.5, 101.7, 2, 0, 0, 1, true); });
  await page.waitForTimeout(350);
  await shot('fireball');
  // It lands or it does not; then one hangs in the air before them, to be struck as it would be on the way.
  await page.waitForTimeout(2500);
  await face(page, [8.5, 100, 13.5], 8.5, 102.4, -9);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, p = s.players.get(g.playerId)!, m = [...s.mobs.mobs.values()].find((m) => m.type === 'ghast')!;
    for (let x = 0; x < 17; x++) for (let z = 0; z < 17; z++) for (let y = 100; y < 105; y++) s.world.setBlock(x, y, z, 0);
    p.stats.health = 20; p.stats.fire = 0;
    s.mobs.fireball(m, 8.5, 101.7, 11.4, 0, 0, 1, true);
    for (const t of s.entities.thrown.values()) t.vx = t.vy = t.vz = 0;
  });
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget !== null)).toBe(true);
  await shot('ready');
  await click('left');
  await expect.poll(() => mob(page, ghast), { timeout: 15_000 }).toBeNull();

  // A pearl takes them where it lands.
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, id = window.__blockbound!.registry.blockId; for (let x = 0; x < 17; x++) for (let z = 0; z < 17; z++) for (let y = 99; y < 105; y++) s.world.setBlock(x, y, z, y === 99 ? id('blockbound:obsidian') : 0); for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); s.players.get(g.playerId)!.stats.health = 20; });
  await slot(1);
  const pearls = (await state(page)).slots[1]!.count; // (two, and what the piglin may have given of them)
  await face(page, [8.5, 100, 14.5], 8.5, 100, 8.5);
  await click('right');
  await expect.poll(async () => (await state(page)).z, { timeout: 15_000 }).toBeLessThan(12);
  expect((await state(page)).slots[1]!.count).toBe(pearls - 1);
  expect((await state(page)).health).toBeLessThan(20);
  await shot('pearl');
  // One pearl in twenty lets an endermite out, and that would push them into the lava to come.
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); });

  // A strider crosses lava with them, following the fungus.
  await face(page, [8.5, 100, 14.5], 8.5, 100, 8.5);
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, id = window.__blockbound!.registry.blockId; for (let x = 2; x < 15; x++) for (let z = 0; z < 13; z++) { s.world.setBlock(x, 99, z, id('blockbound:lava')); s.world.setBlock(x, 98, z, id('blockbound:obsidian')); } for (let x = 1; x < 16; x++) { s.world.setBlock(x, 99, -1, id('blockbound:obsidian')); s.world.setBlock(x, 98, -1, id('blockbound:obsidian')); } for (let z = -1; z < 14; z++) for (const x of [1, 15]) s.world.setBlock(x, 99, z, id('blockbound:obsidian')); });
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = [...g.dimensions!.players()].find((q) => q.id === g.playerId)!; p.stats.health = 20; });
  const strider = await spawn(page, 'strider', 8.5, 100, 11.5, { saddle: true, still: true });
  await slot(4);
  await face(page, [8.5, 100, 14], 8.5, 100.8, 11.5);
  await click('right');
  await expect.poll(async () => (await mob(page, strider))!.riders).toBe(1);
  await slot(2);
  await page.evaluate((id) => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; s.mobs.mobs.get(id)!.noAi = false; g.yaw = 0; g.pitch = -0.1; }, strider);
  await page.waitForTimeout(900);
  await shot('strider');
  await expect.poll(async () => (await mob(page, strider))!.z, { timeout: 20_000 }).toBeLessThan(7);
  const on = await state(page);
  expect(on.health).toBeGreaterThan(14);
  expect(on.y).toBeGreaterThan(100);
  await click('right'); // hurry up
  await expect.poll(async () => (await state(page)).slots[2]!.damage ?? 0).toBeGreaterThan(0);

  // Saved, closed and opened again: they are where they were, with what they had.
  await page.evaluate((id) => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; const m = s.mobs.mobs.get(id)!; m.noAi = true; s.teleport(s.players.get(g.playerId)!, 8.5, 100, 14.5); }, strider);
  await spawn(page, 'piglin', 4.5, 100, 14.5, { hold: 'crossbow', still: true, keep: true });
  await spawn(page, 'hoglin', 12.5, 100, 14.5, { still: true, keep: true });
  await page.waitForTimeout(500);
  const count = () => page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; return [...s.mobs.mobs.values()].filter((m) => m.persistent || m.steed).map((m) => `${m.type}:${m.held ?? m.steed?.saddle?.item ?? ''}`).sort(); });
  const before = await count();
  expect(before).toEqual(['hoglin:', 'piglin:blockbound:crossbow', 'strider:blockbound:saddle']);
  await page.evaluate(() => (window.__blockbound!.game! as unknown as { save(): Promise<void> }).save());
  await page.reload();
  const press = async (sel: string) => { const l = page.locator(sel).first(); await (mobile ? l.tap() : l.click()); };
  await press('[data-action=singleplayer]'); await press('.world-entry'); await press('[data-action=play]');
  await page.waitForFunction(() => { const g = window.__blockbound?.game; return g?.state === 'playing' && g.world.dimension.id === 'blockbound:the_nether'; }, null, { timeout: 90_000 });
  await expect.poll(count, { timeout: 20_000 }).toEqual(before);
  expect(errors).toEqual([]);
});
