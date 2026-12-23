import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { S, pack, put, toPlatform } from './hands';

/** Stage 8.5, sound and music, on a computer and on a phone: what the speakers get, measured, and the settings by hand. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phone = () => test.info().project.name === 'mobile';
const press = (page: Page, sel: string) => (phone() ? page.locator(sel).first().tap() : page.locator(sel).first().click());
const played = (page: Page) => page.evaluate(() => ({ ...window.__blockbound!.sound.played }) as Record<string, number>);
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('blockbound.settings') ?? '{}'));
const usage = (page: Page) => page.evaluate(() => ({ ...window.__blockbound!.sound.usage, ...window.__blockbound!.sound.stats, music: window.__blockbound!.music.now }));

/** Listen to what goes out to the speakers. */
const wire = (page: Page) => page.evaluate(() => {
  const { ctx, master } = window.__blockbound!.sound.output!, split = ctx.createChannelSplitter(2);
  const ears = [0, 1].map((c) => { const a = ctx.createAnalyser(); a.fftSize = 16384; split.connect(a, c); return a; });
  master.connect(split);
  const data = new Float32Array(16384);
  (window as any).loudness = () => ears.map((a) => { a.getFloatTimeDomainData(data); return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length); });
});
/** The loudest a third of a second gets on each side within `ms`, after `what`. */
const hear = (page: Page, ms: number, what: string | null, dx = 0, dz = 0) => page.evaluate(async ([ms, what, dx, dz]) => {
  const g = window.__blockbound!.game;
  if (what) { const p = g!.physics; window.__blockbound!.sound.play(what as never, { x: p.x + (dx as number), y: p.y + 1.6, z: p.z + (dz as number), patience: 3000 }); }
  const most = [0, 0], end = performance.now() + (ms as number);
  while (performance.now() < end) { (window as any).loudness().forEach((v: number, i: number) => { most[i] = Math.max(most[i], v); }); await new Promise((r) => setTimeout(r, 40)); }
  return most;
}, [ms, what, dx, dz] as const);
/** Drag a slider to a value, the way the browser reports it. */
const slide = (page: Page, key: string, v: number) => page.locator(`[data-setting=${key}] input`).evaluate((e, v) => { (e as HTMLInputElement).value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);

test('Music & Sounds: every slider is heard at once and remembered, Mute silences all, and the credits can be read', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await press(page, '[data-screen=main] [data-action=options]');
  await press(page, '[data-action=sounds]');
  await page.waitForFunction(() => window.__blockbound!.sound.started && window.__blockbound!.sound.loaded, null, { timeout: 40_000 });
  await wire(page);
  // Each slider lets its own kind be heard while it moves.
  for (const [key, name] of [['effectsVolume', 'block.wood.break'], ['ambientVolume', 'ambient.cave'], ['weatherVolume', 'weather.rain'], ['playerVolume', 'entity.player.attack.strong'], ['hostileVolume', 'entity.zombie.ambient'], ['friendlyVolume', 'entity.cow.ambient'], ['uiVolume', 'ui.button.click']] as const) {
    const before = (await played(page))[name] ?? 0;
    await slide(page, key, 0.5);
    await expect.poll(async () => (await played(page))[name] ?? 0, { message: key }).toBeGreaterThan(before);
    await expect(page.locator(`[data-setting=${key}] .label`)).toContainText('50%');
    await page.waitForTimeout(260);
  }
  await slide(page, 'musicVolume', 0.8);
  // Moving the Music slider brings the menu's music on, if it was silent.
  await expect.poll(async () => (await usage(page)).music.music?.group ?? null).toBe('menu');
  await expect.poll(async () => (await hear(page, 500, null))[0], { timeout: 30_000 }).toBeGreaterThan(0.0005);
  await press(page, '[data-setting=muted]');
  await expect(page.locator('[data-setting=muted]')).toContainText('ON');
  await page.waitForTimeout(700);
  expect(Math.max(...await hear(page, 600, null))).toBeLessThan(1e-4);
  await press(page, '[data-setting=muted]');
  await expect.poll(async () => (await hear(page, 500, null))[0]).toBeGreaterThan(0.0005);
  // Everything on the screen can be reached, on a phone too.
  for (const sel of ['[data-setting=volume]', '[data-setting=musicFrequency]', '[data-action=credits]', '[data-action=done]']) { await page.locator(`[data-screen=sounds] ${sel}`).scrollIntoViewIfNeeded(); await expect(page.locator(`[data-screen=sounds] ${sel}`)).toBeInViewport({ ratio: 0.9 }); }
  await page.screenshot({ path: test.info().outputPath('sounds.png') });
  await press(page, '[data-action=credits]');
  await expect(page.locator('[data-credits]')).toContainText('None is taken from Minecraft');
  await expect(page.locator('[data-credits] a').first()).toHaveAttribute('href', /^https:/);
  const scroll = await page.locator('[data-credits]').evaluate((e) => { e.scrollTop = 1e6; return { top: e.scrollTop, wide: e.scrollWidth - e.clientWidth, w: innerWidth, right: e.getBoundingClientRect().right }; });
  expect(scroll.top).toBeGreaterThan(300); expect(scroll.wide).toBeLessThanOrEqual(1); expect(scroll.right).toBeLessThanOrEqual(scroll.w);
  await page.screenshot({ path: test.info().outputPath('credits.png') });
  await press(page, '[data-screen=sound-credits] [data-action=done]');
  await press(page, '[data-setting=muted]');
  // All of it is there after coming back.
  await page.reload();
  const s = await saved(page);
  expect(s).toMatchObject({ effectsVolume: 0.5, ambientVolume: 0.5, weatherVolume: 0.5, playerVolume: 0.5, hostileVolume: 0.5, friendlyVolume: 0.5, uiVolume: 0.5, musicVolume: 0.8, muted: true });
  await press(page, '[data-screen=main] [data-action=options]'); await press(page, '[data-action=sounds]');
  await expect(page.locator('[data-setting=muted]')).toContainText('ON');
  await expect(page.locator('[data-setting=musicVolume] .label')).toContainText('80%');
  await wire(page);
  await page.waitForTimeout(500);
  expect(Math.max(...await hear(page, 500, null))).toBeLessThan(1e-4);
  expect(errors).toEqual([]);
});

test('in the world: left and right, near and far, materials, records, a crowd, the Nether and back, one piece of music at a time', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, musicVolume: 0 })));
  await createWorld(page, { seed: 'ears', mode: 'creative' });
  await waitIdle(page);
  await page.waitForFunction(() => window.__blockbound!.sound.loaded, null, { timeout: 40_000 });
  await wire(page);
  await page.evaluate(() => {
    const b = window.__blockbound!, g = b.game!, s = g.server, X = Math.floor(g.physics.x), Z = Math.floor(g.physics.z), id = b.registry.blockId;
    s.mobs.spawning = false; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); s.sim.time.day = 5000;
    for (let x = -9; x < 10; x++) for (let z = -9; z < 10; z++) for (const y of [128, 129]) s.world.setBlock(X + x, y, Z + z, id('blockbound:stone')); // two deep: sand is laid on it later
    s.teleport(s.players.get('local')!, X + 0.5, 130, Z + 0.5);
    g.yaw = 0; g.pitch = 0;
  });
  await page.waitForTimeout(900);
  // A cow to the right is louder in the right ear; far off it is fainter; beyond sixteen blocks there is nothing.
  await hear(page, 700, 'entity.cow.ambient', 3, 0);
  const right = await hear(page, 1200, 'entity.cow.ambient', 6, 0), left = await hear(page, 1200, 'entity.cow.ambient', -6, 0);
  expect(right[1]).toBeGreaterThan(right[0] * 2); expect(left[0]).toBeGreaterThan(left[1] * 2);
  expect(right[0]).toBeGreaterThan(0); // and not in one ear only
  const near = await hear(page, 1200, 'entity.cow.ambient', 0, -2), far = await hear(page, 1200, 'entity.cow.ambient', 0, -13), gone = await hear(page, 900, 'entity.cow.ambient', 0, -18);
  expect(near[0]).toBeGreaterThan(far[0] * 2); expect(far[0]).toBeGreaterThan(gone[0] * 2);

  // What one walks on is what one hears.
  for (const [block, name] of [['stone', 'block.stone.step'], ['oak_planks', 'block.wood.step'], ['sand', 'block.sand.step'], ['nether_bricks', 'block.nether_bricks.step'], ['white_wool', 'block.wool.step']]) {
    await page.evaluate((block) => { const b = window.__blockbound!, g = b.game!, s = g.server, p = s.players.get('local')!, X = Math.floor(p.x), Z = Math.floor(p.z); for (let x = -9; x < 10; x++) for (let z = -9; z < 10; z++) s.world.setBlock(X + x, 129, Z + z, b.registry.blockId(`blockbound:${block}`)); }, block);
    await page.waitForTimeout(150);
    const before = (await played(page))[name] ?? 0;
    // Feet that go back and forth, by whatever moves them on this device.
    await page.evaluate(async () => { const g = window.__blockbound!.game!; for (let i = 0; i < 16; i++) { g.physics.vx = i % 8 < 4 ? 0.25 : -0.25; await new Promise((r) => setTimeout(r, 50)); } });
    expect((await played(page))[name] ?? 0, name).toBeGreaterThan(before);
  }

  // Two of a kind of voices each: never more at once than the device can do, and none fails.
  const limit = phone() ? 32 : 56;
  const peak = await page.evaluate(async () => {
    const b = window.__blockbound!, p = b.game!.physics; let most = 0;
    const names = ['zombie', 'skeleton', 'cow', 'pig', 'sheep', 'villager', 'enderman', 'blaze', 'piglin', 'hoglin', 'wolf', 'horse'];
    for (let i = 0; i < 60; i++) { for (const n of names) b.sound.play(`entity.${n}.${i % 3 ? 'hurt' : 'ambient'}` as never, { x: p.x + Math.sin(i) * 6, y: p.y, z: p.z + Math.cos(i) * 6 }); await new Promise((r) => setTimeout(r, 40)); most = Math.max(most, b.sound.usage.voices); }
    return most;
  });
  expect(peak).toBeGreaterThan(8); expect(peak).toBeLessThanOrEqual(limit);
  const loud = await hear(page, 400, null);
  expect(Math.max(...loud)).toBeLessThan(1);
  expect((await usage(page)).failed).toBe(0);
  await expect.poll(async () => (await usage(page)).voices, { timeout: 12_000 }).toBeLessThanOrEqual(2); // they end, and are let go

  // Music, with nothing else about it: one piece; a record takes its place and is not joined by it.
  await page.evaluate(() => { const a = window.__blockbound! as any; a.settings.musicVolume = 0.8; a.music.setLevel(0.8); a.music.soon(); });
  await expect.poll(async () => (await usage(page)).music.music?.group).toBe('overworld');
  const spot = await page.evaluate(() => { const p = window.__blockbound!.game!.physics; return { X: Math.floor(p.x), Z: Math.floor(p.z) }; });
  await put(page, spot.X + 2, 130, spot.Z, 'jukebox');
  await pack(page, [S('music_disc_pigstep')]);
  await page.evaluate(([x, z]) => window.__blockbound!.game!.server.handle('local', { t: 'placeBlock', x, y: 130, z, face: 1 }), [spot.X + 2, spot.Z]);
  await expect.poll(async () => (await usage(page)).music.disc?.title).toContain('Day Jobs');
  expect((await usage(page)).music.music).toBeNull();
  const playing = () => page.evaluate(() => { const m = window.__blockbound!.music as any; return [m.deck, m.disc].filter((d) => d.piece && !d.el.paused).length; });
  await expect.poll(playing).toBe(1);
  await expect.poll(async () => (await hear(page, 500, null))[1]).toBeGreaterThan(0.001);
  await put(page, spot.X + 2, 130, spot.Z, 'air');
  await expect.poll(async () => (await usage(page)).music.disc).toBeNull();

  // The Nether has air of its own, another music, and the way there is heard; it all stops with the world.
  const before = await played(page);
  await toPlatform(page);
  await expect.poll(async () => (await usage(page)).loops.join(), { timeout: 20_000 }).toMatch(/^ambient\.(nether_wastes|crimson_forest|warped_forest|soul_sand_valley|basalt_deltas)\.loop/);
  expect((await played(page))['block.portal.travel'] ?? 0).toBe((before['block.portal.travel'] ?? 0) + 1);
  await page.evaluate(() => window.__blockbound!.music.soon());
  await expect.poll(async () => (await usage(page)).music.music?.group).toBe('nether');
  // (Fetched first, then heard.) Never two at once.
  await expect.poll(playing).toBe(1);
  for (let i = 0; i < 15; i++) { expect(await playing()).toBe(1); await page.waitForTimeout(100); }
  await expect.poll(async () => (await hear(page, 500, null))[0]).toBeGreaterThan(0.0005);
  await page.screenshot({ path: test.info().outputPath('nether.png') });
  await page.evaluate(() => (window.__blockbound! as any).pause());
  await press(page, '[data-action=quit]');
  await page.waitForSelector('[data-screen=main]', { timeout: 30_000 });
  await expect.poll(async () => { const u = await usage(page); return [u.loops.length, u.music.mood]; }).toEqual([0, 'menu']);
  expect((await usage(page)).failed).toBe(0);
  expect(errors).toEqual([]);
});

test('music from a host that only ever sends whole files (Cloudflare): it plays, and a record begins where it is', async ({ page }) => {
  const errors = collectErrors(page), asked: string[] = [];
  let whole = true;
  await page.route(/\/(day_jobs|calm_track)[^/]*\.mp3/, async (route) => {
    const q = route.request(), name = /(day_jobs|calm_track)/.exec(q.url())![1];
    asked.push(`${name} ${q.resourceType()}${(await q.allHeaders()).range ? ' part' : ''}`);
    if (!whole && q.resourceType() === 'fetch') return route.abort();
    // Slow enough that things happen while it is on its way.
    const r = await route.fetch({ headers: { ...q.headers(), range: '' } });
    await new Promise((go) => setTimeout(go, 700));
    await route.fulfill({ status: 200, body: await r.body(), headers: { 'content-type': 'audio/mpeg' } });
  });
  await page.goto('/');
  await press(page, '[data-screen=main] [data-action=options]'); await press(page, '[data-action=sounds]');
  await page.waitForFunction(() => window.__blockbound!.sound.started, null, { timeout: 40_000 });
  await wire(page);
  // (On the menu the game itself keeps saying that there is no jukebox; here the test speaks.)
  const put = (piece: string | null, seconds = 0, paused = false) => page.evaluate(([piece, seconds, paused]) => { const a = window.__blockbound! as any; a.settings.musicVolume = 0.8; a.music.setLevel(0.8); (a.music.record = () => undefined, a.music.constructor.prototype.record).call(a.music, piece ? { key: piece, piece, seconds, x: 0, y: 0, z: 0 } : null, paused); }, [piece, seconds, paused] as const);
  const disc = () => page.evaluate(() => { const d = (window.__blockbound!.music as any).disc; return { piece: d.piece?.id ?? null, at: d.el.currentTime as number, still: d.el.paused as boolean }; });
  // Changed for another before it is there: only the other is heard, from where it is by then.
  await put('calm_track', 10); await page.waitForTimeout(100); await put('day_jobs', 40); await page.waitForTimeout(100); await put('day_jobs', 41);
  await expect.poll(async () => (await disc()).at).toBeGreaterThan(41);
  expect((await disc()).at).toBeLessThan(60);
  expect(await disc()).toMatchObject({ piece: 'day_jobs', still: false });
  await expect.poll(async () => (await hear(page, 500, null))[0]).toBeGreaterThan(0.001);
  // Held, and on from another place.
  await put('day_jobs', 50, true); expect((await disc()).still).toBe(true);
  await put('day_jobs', 20); await expect.poll(async () => { const d = await disc(); return !d.still && d.at > 20 && d.at < 40; }).toBe(true);
  await put(null); await expect.poll(async () => (await disc()).piece).toBeNull();
  // The browser never had to ask for a part of a file: Safari plays nothing without getting one.
  expect(asked.filter((a) => !/ fetch$/.test(a))).toEqual([]);
  // Where fetching does not work, the file itself is played.
  whole = false; await put('calm_track');
  await expect.poll(async () => (await disc()).at).toBeGreaterThan(0.2);
  expect(asked.some((a) => a.startsWith('calm_track media'))).toBe(true);
  expect(errors.filter((e) => !/ERR_FAILED/.test(e))).toEqual([]);
});
