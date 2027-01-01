import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import { GRACE, LAST_STAND, type SurvivalGames } from '../../src/mcc/games/survivalGames';
import type { MccView } from '../../src/mcc/view';
import { AIR, AIRDROP_CRATE } from '../../src/world/blocks';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, line: BadLine;
beforeAll(async () => { app = await testApp(); line = new BadLine(app.port); line.oneWay = 140; line.jitter = 20; });
afterAll(async () => { line.close(); await app.stop(); });

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

it('Survival Games over a slow line: chests, the quiet beginning, crates, the last stand, and a line that is cut', async () => {
  const a = await NetPlayer.signUp(await line.open(), 'Fox_1'), b = await NetPlayer.signUp(app.url, 'Fox_2');
  const s = await a.ask('createServer', { name: 'Hunt', visibility: 'public', rules: { mode: 'mcc' } });
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 2 && view(b)?.at === 'lobby', 6000, 'both in the lobby');
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game: 'survival_games', mode: 'solo', map: 'crossroads', rounds: 1 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  const room = app.room(s.id), m = room.mcc!.matches[0] as SurvivalGames;
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'play' && view(b)?.match?.phase === 'play', 45_000, 'the start');
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;
  const seat = (n: NetPlayer) => m.seat(n.info.playerId)!, body = (n: NetPlayer) => app.body(n), at = (n: NetPlayer) => body(n).menu as { kind: string; slots: ({ item: string; count: number } | null)[] } | null;
  expect(m.inIt.length).toBe(8);
  const to = async (n: NetPlayer, x: number, y: number, z: number) => { room.server.teleport(body(n), x, y, z); await until(() => Math.hypot(n.p.x - x, n.p.z - z) < 0.8 && Math.abs(n.p.y - y) < 1.5, 4000, 'being there'); await wait(150); };
  const beside = (x: number, y: number, z: number) => { for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0], [0, 2], [2, 0], [0, -2], [-2, 0]]) { const u = m.land.under(x + dx + 0.5, y, z + dz + 0.5); if (u && Math.abs(u.h - y) < 0.6) return [x + dx + 0.5, u.h, z + dz + 0.5] as const; } throw new Error('nowhere to stand'); };

  // A chest from far away stays shut; from beside it opens, and both see the same things in it.
  const free = m.chests.filter((o) => room.server.world.getBlock(o.x, o.y + 1, o.z) === AIR), c = free.find((o) => Math.hypot(o.x - body(a).x, o.z - body(a).z) > 25)!, on = { t: 'placeBlock', x: c.x, y: c.y, z: c.z, face: 2 } as const;
  a.now(on); await wait(700);
  expect(at(a)).toBeNull();
  const near = beside(c.x, c.y, c.z);
  await to(a, ...near); await to(b, ...near);
  a.now(on); b.now(on);
  await until(() => at(a)?.kind === 'chest' && at(b)?.kind === 'chest', 4000, 'the open chest');
  const k = at(a)!.slots.findIndex((q) => q), what = at(a)!.slots[k]!;
  expect(at(b)!.slots[k]).toEqual(what);
  // Both reach for the same thing: one of them has it, and there is no second one.
  const had = (n: NetPlayer) => body(n).inventory.slots.reduce((q, o) => q + (o?.item === what.item ? o.count : 0), 0), lying = () => at(b)?.slots.reduce((q, o) => q + (o?.item === what.item ? o.count : 0), 0) ?? 0;
  const all = had(a) + had(b) + lying(), count = what.count;
  a.now({ t: 'inventoryClick', slot: 100 + k, button: 0, shift: true }); b.now({ t: 'inventoryClick', slot: 100 + k, button: 0, shift: true });
  await until(() => !at(b)?.slots[k], 3000, 'the thing being taken'); await wait(600);
  expect(had(a) + had(b) + lying()).toBe(all); expect(had(a) + had(b)).toBe(count);
  a.now({ t: 'closeMenu' } as never); b.now({ t: 'closeMenu' } as never);

  // Nobody is hurt while it is calm, and the land cannot be dug.
  const q = m.marks('start')[0];
  await to(a, q.x, q.y, q.z + 0.8); await to(b, q.x, q.y, q.z - 0.8);
  expect(m.calm).toBe(true);
  a.yaw = 0; a.now({ t: 'attack', id: [...a.others.values()].find((o) => o.playerId === b.info.playerId)!.id });
  await wait(700);
  expect(body(b).stats.health).toBe(20);
  const g = { x: Math.floor(q.x), y: Math.floor(q.y) - 1, z: Math.floor(q.z) }, was = room.server.world.getBlock(g.x, g.y, g.z);
  a.do({ t: 'startBreak', ...g }); await wait(400); a.now({ t: 'breakBlock', ...g }); await wait(3000); a.now({ t: 'breakBlock', ...g }); await wait(500);
  expect(room.server.world.getBlock(g.x, g.y, g.z)).toBe(was);

  // A crate: whoever says it is open at once is not believed. Eight seconds, as for everybody.
  (m as never as { send(): void }).send();
  const d = await until(() => m.drops[0], 2000);
  d.lands = m.tick + 10;
  await until(() => view(b)?.match?.drops?.[0]?.state === 'landed', 5000, 'the crate on the ground');
  await to(b, ...beside(d.x, d.y, d.z));
  const crate = { x: d.x, y: d.y, z: d.z };
  b.do({ t: 'startBreak', ...crate }); b.now({ t: 'breakBlock', ...crate });
  await wait(1500);
  b.now({ t: 'breakBlock', ...crate }); await wait(400);
  expect(room.server.world.getBlock(d.x, d.y, d.z)).toBe(AIRDROP_CRATE); expect(seat(b).score).toBe(0);
  b.now({ t: 'startBreak', ...crate }); await wait(8300); b.now({ t: 'breakBlock', ...crate });
  await until(() => seat(b).score === 180, 4000, 'the points of the crate');
  await until(() => view(a)?.match?.drops?.[0]?.state === 'broken' || !view(a)?.match?.drops?.length, 3000, 'the other one seeing it open');

  // The calm is over. The last stand takes hearts; who was away comes back to the same place, with what they had and no more hearts than everybody.
  const t = m as never as { played: number };
  t.played = Math.max(t.played, GRACE);
  t.played = LAST_STAND + 60 * 6 - 1;
  await until(() => body(a).stats.maxHealth <= 14 && a.stats?.maxHealth === body(a).stats.maxHealth, 4000, 'fewer hearts');
  await to(a, m.ox + 0.5, m.marks('start')[0].y + 1, m.oz + 0.5).catch(() => undefined);
  const here = { x: body(a).x, z: body(a).z }, bag = JSON.stringify(body(a).inventory.slots);
  a.close();
  await until(() => seat(a).away !== null, 8000, 'being away');
  const again = await a.again(app.url);
  await again.join(s.id, { view: 4 });
  await until(() => view(again)?.match?.phase === 'play' && Math.hypot(again.p.x - here.x, again.p.z - here.z) < 2, 8000, 'the same place');
  expect(JSON.stringify(body(again).inventory.slots)).toBe(bag);
  await until(() => body(again).stats.maxHealth <= 14, 2000, 'as few hearts as everybody');

  // One after the other goes; the last one has won, everybody is told, and has all hearts back.
  const before = seat(b).score;
  room.server.strike(body(again), 100, 'player', body(b) as never);
  await until(() => !seat(again).up, 3000, 'being out');
  expect(seat(b).kills).toBe(1); expect(seat(b).score).toBe(before + 68);
  await until(() => body(again).stats.maxHealth === 20, 3000, 'all hearts back');
  for (const o of m.inIt.filter((o) => o.up && o.bot)) room.server.strike(m.body(o)!, 100, 'generic');
  await until(() => view(b)?.match?.results, 30_000, 'the results');
  const r = view(b)!.match!.results!;
  expect(r[0]).toMatchObject({ id: b.info.playerId, place: 1, kills: 1 });
  expect(r.length).toBe(8); expect(new Set(r.map((o) => o.place)).size).toBe(8);
  expect(body(b).stats.maxHealth).toBe(20);
  again.close(); b.close();
}, 120_000);
