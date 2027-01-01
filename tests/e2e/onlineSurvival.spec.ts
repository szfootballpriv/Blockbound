import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { SurvivalGames } from '../../src/mcc/games/survivalGames';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people, a computer and a phone, each with a browser of their own, on one side in Survival Games over the net: a crate both see come down and one breaks open, somebody put out, the winners. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });
const phase = (p: WebPlayer, x: string) => p.page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, x, { timeout: 60_000 });

test('Survival Games for two over the net', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Hunting night', visibility: 'public', rules: { mode: 'mcc' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), hub = room.mcc!;
  await a.page.keyboard.press('KeyE');
  await a.press('[data-game=survival_games]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await a.page.textContent(`[data-key=${key}] b`)) !== text; i++) await a.press(`[data-key=${key}]`); await expect(a.page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Duos (16)'); await pick('rounds', '1'); await pick('team', 'Red');
  await a.press('[data-screen=mcc-setup] [data-action=play]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('1 of 16 players');
  expect((await b.ask('mcc', { do: 'team', team: 'red' })).why).toBeNull();
  await b.press('.btn-inventory');
  await b.press('[data-testid=mcc-matches] [data-do=join]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('2 of 16 players');
  expect((await a.ask('mcc', { do: 'begin' })).why).toBeNull();
  await Promise.all([phase(a, 'count'), phase(b, 'count')]);
  await Promise.all([phase(a, 'play'), phase(b, 'play')]);
  const m = hub.matches[0] as SurvivalGames, seat = (p: WebPlayer) => m.inIt.find((s) => s.name === p.name)!, body = (p: WebPlayer) => room.server.players.get(seat(p).id)!;
  for (const c of hub.botsOf(m)) c.tick = () => undefined;
  expect([seat(a).team, seat(b).team]).toEqual(['red', 'red']);
  for (const p of [a, b]) { await expect(p.page.locator('.mcc-hud .m-side')).toHaveCount(new Set(m.inIt.map((s) => s.team)).size); await expect(p.page.getByTestId('mcc-task')).toHaveText(/Nobody can be hurt/); }
  const shown = (p: WebPlayer, re: RegExp) => p.page.evaluate((s) => (window.__blockbound as any).mccHud.show.shown.map((o: any) => o.text as string).filter((t: string) => new RegExp(s, 'i').test(t)), re.source);

  // A crate: the beam on both screens, and its news once.
  (m as never as { send(): void }).send();
  const d = m.drops[0], beam = (p: WebPlayer) => p.page.evaluate(() => window.__blockbound!.game!.airdrops.group.visible);
  d.lands = m.tick + 120;
  for (const p of [a, b]) await expect.poll(() => beam(p)).toBe(true);
  await expect.poll(() => d.state).toBe('landed');
  const stand = (n: number) => { const all = [[0, 1], [1, 0], [0, -1], [-1, 0], [0, 2], [2, 0], [0, -2], [-2, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([dx, dz]) => ({ x: d.x + dx + 0.5, z: d.z + dz + 0.5, u: m.land.under(d.x + dx + 0.5, d.y, d.z + dz + 0.5) })).filter((o) => o.u && Math.abs(o.u.h - d.y) < 0.6); return all[n % all.length]; };
  const [p, q] = [stand(0), stand(1)], look = (o: { x: number; z: number }) => Math.atan2(o.x - d.x - 0.5, o.z - d.z - 0.5), down = (o: { x: number; z: number; u?: { h: number } | null }) => Math.atan2(d.y + 0.5 - o.u!.h - 1.62, Math.hypot(o.x - d.x - 0.5, o.z - d.z - 0.5));
  room.server.teleport(body(a), p.x, p.u!.h, p.z, look(p), down(p)); room.server.teleport(body(b), q.x, q.u!.h, q.z, look(q), down(q));
  await expect.poll(async () => { const me = await a.me(); return Math.hypot(me.x - p.x, me.z - p.z); }).toBeLessThan(1);
  await expect.poll(() => a.block(d.x, d.y, d.z)).toBe('blockbound:airdrop_crate');
  await expect.poll(() => b.block(d.x, d.y, d.z)).toBe('blockbound:airdrop_crate');
  await a.shot('survival-a'); await b.shot('survival-b');
  // Ada breaks it open with the button held: half the points for each of the two.
  const turn = (o: typeof p) => a.look((look(o) * 180) / Math.PI, (down(o) * 180) / Math.PI);
  await a.page.mouse.move(480, 300); await a.page.mouse.click(480, 300); await turn(p);
  for (let i = 0; i < 3 && d.state === 'landed'; i++) { await a.page.mouse.down(); for (let k = 0; k < 110 && d.state === 'landed'; k++) await a.page.waitForTimeout(100); await a.page.mouse.up(); await turn(p); }
  expect(d.state).toBe('broken');
  await expect.poll(() => [seat(a).score, seat(b).score]).toEqual([90, 90]);
  for (const o of [a, b]) { await expect.poll(async () => (await shown(o, /opened the airdrop/)).length).toBe(1); await expect.poll(() => o.block(d.x, d.y, d.z)).toBe('blockbound:air'); expect((await shown(o, /Airdrop incoming/)).length).toBe(1); }

  // No more calm: Ben puts somebody out, and both are told once.
  (m as never as { played: number }).played = 498;
  for (const o of [a, b]) await expect.poll(async () => (await shown(o, /Grace period over/)).length).toBe(1);
  const prey = m.inIt.find((s) => s.bot && s.team !== 'red')!, name = prey.name.replace('[BOT] ', '');
  room.server.strike(m.body(prey)!, 100, 'player', body(b) as never);
  // (The great sign is for who did it; the other one reads it among the kills.)
  await expect(a.page.getByTestId('mcc-feed')).toContainText(`${name} was eliminated by Ben`);
  await expect.poll(async () => (await shown(b, /eliminated/)).filter((t: string) => t.includes(name)).length).toBe(1);
  expect((await shown(a, /eliminated/)).filter((t: string) => t.includes(name)).length).toBe(0);
  expect(seat(b).kills).toBe(1);
  await a.shot('survival-out');
  // All the others: the two have won, together.
  for (const s of m.inIt.filter((o) => o.bot && o.up)) room.server.strike(m.body(s)!, 100, 'generic');
  await expect.poll(() => ['over', 'done'].includes(m.phase)).toBe(true);
  for (let i = 0; i < 200 && m.phase !== 'done'; i++) { if (m.phase === 'over' && (m as never as { timer: number }).timer > 20) (m as never as { timer: number }).timer = 20; await a.page.waitForTimeout(100); }
  for (const o of [a, b]) { await expect(o.page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 }); await expect(o.page.getByTestId('mcc-result')).toHaveText('Victory!'); }
  await a.shot('survival-result'); await b.shot('survival-result-phone');
});
