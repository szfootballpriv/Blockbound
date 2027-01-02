import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice, type GameId } from '../../src/mcc/games';
import type { MccView } from '../../src/mcc/view';
import { testApp } from './app';
import { NetPlayer, until } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());
const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

// (Battle Box, Parkour Warrior, the race, Survival Games and Hole in the Wall have this in tests of their own.)
it.each([['parkour_tag', '2v2', 'rooftops', 'Tag'], ['sky_battle', 'solo', 'blossom', 'Sky']] as [GameId, string, string, string][])('%s: whoever loses the line comes back into the same match, on the same side, with the same things', async (game, mode, map, name) => {
  const [a, b] = await Promise.all([1, 2].map((i) => NetPlayer.signUp(app.url, `${name}_${i}`)));
  const s = await a.ask('createServer', { name: `${name} again`, visibility: 'public', rules: { mode: 'mcc' } });
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.at === 'lobby' && view(b)?.at === 'lobby', 5000, 'the lobby');
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game, mode, map, rounds: 1 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  const hub = app.room(s.id).mcc!;
  await until(() => view(b)?.match?.phase === 'count', 30_000, 'the count');
  const m = hub.matches[0], seat = () => m.seat(b.info.playerId)!;
  await until(() => m.phase === 'play' && view(b)?.match?.phase === 'play', 40_000, 'the start');
  for (const bot of hub.botsOf(m)) bot.tick = () => undefined;
  await until(() => b.inventory.slots.some(Boolean), 3000, 'what one starts with');
  seat().score += 17;
  const team = seat().team, had = b.inventory.slots.map((x) => x?.item ?? null), seats = m.inIt.length, body = app.body(b), at = { x: body.x, z: body.z };
  b.conn.close();
  await until(() => view(a)?.match?.rows.find((r) => r.id === b.info.playerId)?.away, 5000, 'the others to be told');
  const back = await b.again(app.url);
  await back.join(s.id, { view: 4 });
  await until(() => view(back)?.at === 'match' && !view(a)?.match?.rows.find((r) => r.id === b.info.playerId)?.away, 6000, 'being back in the match');
  await until(() => back.inventory.slots.some(Boolean), 3000, 'the things again');
  expect([seat().team, seat().score, seat().up, m.inIt.length]).toEqual([team, 17, true, seats]);
  expect(back.inventory.slots.map((x) => x?.item ?? null)).toEqual(had);
  expect(back.mode).not.toBe('spectator');
  expect(Math.hypot(app.body(back).x - at.x, app.body(back).z - at.z)).toBeLessThan(1.5);
  a.close(); back.close();
}, 90_000);
