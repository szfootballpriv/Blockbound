import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import type { BattleBox } from '../../src/mcc/games/battleBox';
import { woolOf } from '../../src/mcc/games/battleBox';
import type { MccView } from '../../src/mcc/view';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const box = (more = {}) => cleanChoice({ game: 'battle_box', mode: '2v2', map: 'crossfire', rounds: 3, ...more })!;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

it('Battle Box online: two real players and bots, kits off the wall, wool that stays, one result each, and nothing of it in other worlds', async () => {
  const [a, b] = await Promise.all(['Box_1', 'Box_2'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await a.ask('createServer', { name: 'Minigames', visibility: 'public', rules: { mode: 'mcc' } }), own = await a.ask('createServer', { name: 'Home', visibility: 'private', rules: { mode: 'survival' } });
  // Something in the bag at home, which has to be there afterwards.
  await a.join(own.id, { view: 2 });
  app.body(a).inventory.slots[3] = { item: 'blockbound:diamond', count: 7 };
  await a.leave();
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 2 && view(b)?.at === 'lobby', 4000, 'both in the lobby');
  expect(a.inventory.slots.some(Boolean)).toBe(false);
  expect(await mcc(a, { do: 'play', choice: box() })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  expect(await mcc(b, { do: 'begin' })).toMatch(/Only whoever opened/);
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'count' && view(b)?.at === 'match', 15_000, 'the arena');
  const room = app.room(s.id), m = room.mcc!.matches[0] as BattleBox;
  expect([m.people, m.inIt.length]).toEqual([2, 4]);
  // A kit each, by asking and by a click on the wall.
  expect(await mcc(a, { do: 'kit', kit: 'flanker' })).toBeNull();
  await until(() => a.inventory.slots.some((x) => x?.item === 'blockbound:swiftness_potion'));
  expect(a.inventory.armor!.map((x) => x?.item ?? null)).toEqual([null, null, null, 'blockbound:leather_boots']);
  const sb = m.seat(b.info.playerId)!, w = m.stands().find((o) => o.team === sb.team && o.kit === 'healer')!;
  room.server.teleport(app.body(b), w.x, w.y - 1, w.z + (w.yaw ? -2 : 2), w.yaw);
  await wait(300);
  b.now({ t: 'placeBlock', x: Math.floor(w.x), y: w.y, z: Math.floor(w.z), face: 0 } as never);
  await until(() => b.inventory.slots.some((x) => x?.item === 'blockbound:splash_healing_potion'), 3000, 'the kit off the wall');
  const g = m.zones('gate')[0];
  expect(a.world.getBlock(g.x0, g.y0, g.z0)).not.toBe(0);
  await until(() => view(a)?.match?.phase === 'play', 20_000, 'the start');
  await until(() => a.world.getBlock(g.x0, g.y0, g.z0) === 0 && b.world.getBlock(g.x0, g.y0, g.z0) === 0, 2000, 'the glass to go for both');
  // Wool goes down on both screens; the square is one's own; and both hear of the round.
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;
  const mine = m.seat(a.info.playerId)!.team;
  for (const q of m.square) room.server.world.setBlock(q[0], q[1], q[2], woolOf(mine));
  await until(() => view(b)?.match?.phase === 'over', 3000, 'the round to end');
  expect(view(b)!.match!.teams!.find((t) => t.id === mine)!.score).toBe(1);
  await until(() => m.square.every((q) => b.world.getBlock(q[0], q[1], q[2]) === woolOf(mine)), 2000, 'the wool on the other screen');
  // The line of one of them breaks: the place is kept, and they come back into it.
  b.conn.close(); await until(() => view(a)?.match?.rows.find((r) => r.id === b.info.playerId)?.away);
  const back = await b.again(app.url);
  await back.join(s.id, { view: 4 });
  await until(() => view(back)?.at === 'match' && !view(a)?.match?.rows.find((r) => r.id === b.info.playerId)?.away, 5000, 'being back in the match');
  await until(() => m.round === 2 && m.phase === 'play', 25_000, 'round two');
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;
  for (const q of m.square) room.server.world.setBlock(q[0], q[1], q[2], woolOf(mine));
  await until(() => view(a)?.match?.phase === 'done', 8000, 'the results');
  expect(view(a)!.match!.results!.find((r) => r.id === a.info.playerId)!.place).toBe(1);
  await until(() => view(a)?.at === 'lobby', 20_000, 'the lobby again');
  // Once each, and only in the book of the minigames.
  const mineStats = await a.ask('mccStats', {}), theirs = await a.ask('mccStats', { username: 'Box_2' });
  expect(mineStats.games.battle_box).toMatchObject({ played: 1, wins: mine === 'red' || mine === 'blue' ? 1 : 0 });
  expect(theirs.games.battle_box.played).toBe(1);
  expect(mineStats.past.length).toBe(1);
  await a.leave();
  await a.join(own.id, { view: 2 });
  await until(() => a.inventory.slots[3]?.item === 'blockbound:diamond');
  expect(a.inventory.slots[3]!.count).toBe(7);
  a.close(); back.close();
}, 110_000);

it('two matches side by side do not know of one another; a private one is for the party; the third looks on', async () => {
  const [a, b, c] = await Promise.all(['Side_1', 'Side_2', 'Side_3'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await a.ask('createServer', { name: 'Two at once', visibility: 'public', rules: { mode: 'mcc' } });
  for (const n of [a, b, c]) await n.join(s.id, { view: 3 });
  expect(await mcc(a, { do: 'play', choice: box({ mode: '1v1', closed: true }) })).toBeNull();
  await until(() => view(b)?.matches.length === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toMatch(/private/);
  expect(await mcc(b, { do: 'play', choice: box({ mode: '1v1', map: 'icecap' }) })).toBeNull();
  expect(await mcc(a, { do: 'begin' })).toBeNull(); expect(await mcc(b, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'count' && view(b)?.match?.phase === 'count', 20_000, 'both arenas');
  const hub = app.room(s.id).mcc!, [ma, mb] = hub.matches as BattleBox[];
  expect(ma.choice.map + mb.choice.map).toBe('crossfireicecap');
  expect(await mcc(c, { do: 'watch', key: ma.key })).toMatch(/private/);
  expect(await mcc(c, { do: 'watch', key: mb.key })).toBeNull();
  await until(() => view(c)?.at === 'watching' && c.mode === 'spectator');
  // What one does is not seen in the other.
  expect(view(a)!.match!.rows.length).toBe(2);
  expect(view(a)!.match!.rows.some((r) => r.id === b.info.playerId)).toBe(false);
  ma.timer = mb.timer = 1;
  await until(() => ma.phase === 'play' && mb.phase === 'play', 5000);
  for (const m of [ma, mb]) for (const bot of hub.botsOf(m)) bot.tick = () => undefined;
  const room = app.room(s.id), t = ma.seat(a.info.playerId)!.team;
  for (const q of ma.square) room.server.world.setBlock(q[0], q[1], q[2], woolOf(t));
  await until(() => ma.phase === 'over');
  expect(mb.phase).toBe('play');
  expect(mb.sideScore('red') + mb.sideScore('blue')).toBe(0);
  // Whoever leaves for good gives the match away; the other goes on.
  expect(await mcc(a, { do: 'leave' })).toBeNull();
  await until(() => view(a)?.at === 'lobby');
  expect(await mcc(c, { do: 'leave' })).toBeNull();
  await until(() => c.mode === 'survival');
  expect(mb.closing).toBe(false);
  for (const n of [a, b, c]) n.close();
}, 60_000);
