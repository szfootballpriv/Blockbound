import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players who see each other's skins, change them while they play, and find them on another computer. */
const expect = slowExpect.configure({ timeout: 15_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ines'), WebPlayer.open(app.web, 'Tom', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

/** A new skin all in one colour, worn at once. */
const paint = (p: WebPlayer, c: [number, number, number], name: string) => p.page.evaluate(([c, name]) => {
  const w = window.__blockbound!.wardrobe, px = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) px.set([...c, i / 64 < 16 && i % 64 >= 32 ? 0 : 255], i * 4);
  // Eyes.
  for (const x of [9, 10, 13, 14]) px.set([255, 255, 255, 255], (12 * 64 + x) * 4);
  w.wear(w.keep({ px, slim: true }, name).id);
}, [c, name] as const);
/** The front of someone's body, as it is drawn for this player; null in the game's own clothes. */
const chest = (p: WebPlayer, of: string) => p.page.evaluate((of) => {
  for (const r of (window.__blockbound!.game!.others as any).players.values()) if (r.name === of) { const d = r.material.uniforms.uSkin.value.image; return r.own ? [...d.data.slice((24 * 64 + 23) * 4, (24 * 64 + 23) * 4 + 3)] : null; }
  return 'nobody';
}, of);

test('each sees the other in their own skin, also when it changes', async () => {
  test.setTimeout(200_000);
  // One put on before there was an account goes along.
  await paint(a, [210, 60, 60], 'Red');
  await Promise.all([a.signUp(), b.signUp()]);
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.online.me!.outfit.own?.id ?? null)).not.toBeNull();
  const info = await a.ask<ServerInfo>('createServer', { name: 'Dressing room', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' } });
  // In the lobby Tom finds Ines' face.
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  await expect.poll(() => chest(b, 'Ines')).toEqual([210, 60, 60]);
  expect(await chest(a, 'Tom')).toBeNull();
  await paint(b, [60, 90, 220], 'Blue');
  await expect.poll(() => chest(a, 'Tom')).toEqual([60, 90, 220]);
  await paint(a, [240, 200, 60], 'Gold');
  await expect.poll(() => chest(b, 'Ines')).toEqual([240, 200, 60]);
  const at = (p: WebPlayer) => p.me();
  const room = app.room(info.id), body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
  const ground = (await at(a)).y;
  room.server.teleport(body(a), 8.5, ground, 8.5); room.server.teleport(body(b), 8.5, ground, 5.5);
  await a.page.waitForTimeout(900);
  await a.look(0, -8); await b.look(180, -8);
  await a.page.waitForTimeout(700);
  await a.shot('skins-a'); await b.shot('skins-b');
  // Off again: the game's own clothes.
  await b.page.evaluate(() => window.__blockbound!.wardrobe.wear(null));
  await expect.poll(() => chest(a, 'Tom')).toBeNull();
  // Those who do not want to see any do not.
  await b.page.evaluate(() => { const w = window.__blockbound!; w.wardrobe.others = false; });
  expect(await chest(b, 'Ines')).toBeNull();
  // And again if they want to after all: at once, also those who stand there already.
  await b.page.evaluate(() => { const w = window.__blockbound!; w.wardrobe.others = true; });
  await expect.poll(() => chest(b, 'Ines')).toEqual([240, 200, 60]);

  // Ines on another computer: the last one is there.
  const c = await WebPlayer.open(app.web, 'Ines');
  try {
    await c.press('[data-screen=main] [data-action=multiplayer]');
    await c.page.fill('input[name=username]', 'Ines'); await c.page.fill('input[name=password]', 'correct horse 9');
    await c.press('[data-action=go]');
    await c.page.waitForSelector('[data-screen=net-lobby]');
    await expect.poll(() => c.page.evaluate(() => { const s = window.__blockbound!.wardrobe.wornSkin; return s && [...s.px.slice((24 * 64 + 23) * 4, (24 * 64 + 23) * 4 + 3)]; })).toEqual([240, 200, 60]);
    await c.press('[data-tab=profile]');
    await c.page.waitForTimeout(800);
    await c.shot('skins-profile');
    await c.press('[data-foot] [data-action=skins]');
    await expect(c.page.locator('.skin-card.worn')).toContainText("Ines's Skin");
    await c.press('[data-screen=skins] [data-action=back]');
    await expect(c.page.locator('[data-screen=net-lobby]')).toBeVisible();
    expect(c.errors).toEqual([]);
  } finally { await c.close(); }
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]);
});
