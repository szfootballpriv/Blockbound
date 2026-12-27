import { expect as slowExpect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ServerInfo } from '../../src/net/wire';
import { BadLine } from '../net/line';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Skins as people really have them: pictures brought in from a file, wide and slim arms, over a slow line, after the page was opened anew and the server started again. */
const expect = slowExpect.configure({ timeout: 25_000 });
const picture = (kind: 'wide' | 'slim') => resolve('tests/e2e/pictures', `skin-${kind}.png`);
const database = process.env.TEST_DATABASE_URL ?? join(mkdtempSync(join(tmpdir(), 'looks-')), 'world.db'), stamp = Date.now().toString(36).slice(-6);

/** What this one's skin looks like on the front (some of its pixels), as they wear it. */
const worn = (p: WebPlayer) => p.page.evaluate(() => { const s = window.__blockbound!.wardrobe.wornSkin; return s && [...s.px.slice((24 * 64 + 21) * 4, (24 * 64 + 25) * 4), ...s.px.slice((13 * 64 + 9) * 4, (13 * 64 + 14) * 4)].join(); });
/** And as somebody else is shown it. */
const shown = (p: WebPlayer, of: string) => p.page.evaluate((of) => {
  for (const r of (window.__blockbound!.game!.others as any).players.values()) if (r.name === of) { const d = r.material.uniforms.uSkin.value.image; return r.own ? [...d.data.slice((24 * 64 + 21) * 4, (24 * 64 + 25) * 4), ...d.data.slice((13 * 64 + 9) * 4, (13 * 64 + 14) * 4)].join() : 'default'; }
  return 'nobody';
}, of);

test('a picture from a file is seen by a friend: at once, after the page was opened anew, and after the server started again and had lost it', async () => {
  test.setTimeout(400_000);
  let app: OnlineApp = await onlineApp({ database });
  const { port } = app, line = new BadLine(port);
  await line.open();
  Object.assign(line, { oneWay: 90, jitter: 40 });
  const web = `http://127.0.0.1:${line.port}`, A = `Ann${stamp}`, B = `Bob${stamp}`;
  let a = await WebPlayer.open(web, A), b = await WebPlayer.open(web, B, true);
  const bring = async (p: WebPlayer, kind: 'wide' | 'slim') => {
    await p.press('[data-screen=main] [data-action=skins]');
    await p.page.setInputFiles('[data-testid=skin-file]', picture(kind));
    await expect(p.page.locator('.skin-card.worn')).toContainText(`skin ${kind}`);
    await expect(p.page.locator('[data-testid=skin-news]')).toHaveText('Friends see your skin once you are logged in to Multiplayer.');
    await p.press('[data-screen=skins] [data-action=back]');
  };
  const both = async (what: string) => {
    await Promise.all([a.playing(), b.playing()]);
    const [ofA, ofB] = [await worn(a), await worn(b)];
    expect(ofA).not.toBe(ofB);
    await expect.poll(() => shown(b, A), `${what}: ${A} for ${B}`).toBe(ofA);
    await expect.poll(() => shown(a, B), `${what}: ${B} for ${A}`).toBe(ofB);
  };
  try {
    await bring(a, 'wide'); await bring(b, 'slim');
    await Promise.all([a.signUp(), b.signUp()]);
    const { id } = await a.ask<ServerInfo>('createServer', { name: `Fitting ${Date.now() % 1e6}`, visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' } });
    await a.joinByCode(id); await a.playing();
    await b.joinByCode(id);
    await both('first');
    // The page opened anew, on both sides; the friend is there first this time.
    const enter = async (p: WebPlayer) => {
      await p.page.reload();
      await p.press('[data-screen=main] [data-action=multiplayer]');
      await p.page.waitForSelector('[data-screen=net-lobby]', { timeout: 40_000 });
      await p.joinByCode(id);
    };
    await enter(b); await b.playing(); await enter(a);
    await both('opened anew');
    // The server started again (as it is every time it was asleep, or updated), and one of the skins is not there any more.
    const db = () => (app.hub as unknown as { db: { run(q: string, ...v: unknown[]): Promise<number> } }).db;
    const { own } = (await a.page.evaluate(() => window.__blockbound!.online.me!.outfit));
    expect(await db().run('DELETE FROM skins WHERE id = ?', own!.id)).toBeGreaterThan(0);
    await app.stop();
    app = await onlineApp({ database, port });
    await enter(b); await b.playing(); await enter(a);
    await both('server started again');
    // Face to face.
    const room = app.room(id), body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
    const { x, y, z } = await a.me(), stone = (await import('../../src/world/blocks')).STONE;
    for (let i = -3; i <= 3; i++) for (let k = -5; k <= 3; k++) for (let h = 0; h < 5; h++) room.server.world.setBlock(Math.floor(x) + i, Math.floor(y) + 20 + h, Math.floor(z) + k, h ? 0 : stone);
    room.server.teleport(body(a), Math.floor(x) + 0.5, Math.floor(y) + 21, Math.floor(z) + 0.5); room.server.teleport(body(b), Math.floor(x) + 0.5, Math.floor(y) + 21, Math.floor(z) - 2.5);
    await a.page.waitForTimeout(1500);
    await a.look(0, -8); await b.look(180, -8);
    await a.page.waitForTimeout(1200);
    await a.shot('looks-a'); await b.shot('looks-b');
    // It says so on the Skins screen: the server has handed it back whole.
    for (const p of [a, b]) {
      await p.page.reload();
      await p.press('[data-screen=main] [data-action=multiplayer]');
      await p.page.waitForSelector('[data-screen=net-lobby]', { timeout: 40_000 });
      await p.press('[data-tab=profile]'); await p.press('[data-foot] [data-action=skins]');
      await expect(p.page.locator('[data-testid=skin-news]')).toHaveText('Your friends see this skin online.');
    }
    await a.shot('looks-news-a'); await b.shot('looks-news-b');
    expect(a.errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  } finally { await Promise.allSettled([a.close(), b.close()]); line.close(); await app.stop(); }
});
