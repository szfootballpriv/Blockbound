import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import type { BattleBox } from '../../src/mcc/games/battleBox';
import type { MccView } from '../../src/mcc/view';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, line: BadLine;
beforeAll(async () => { app = await testApp(); line = new BadLine(app.port); line.oneWay = 120; line.jitter = 20; });
afterAll(async () => { line.close(); await app.stop(); });

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);
interface Line { scope: string; tag: string; text: string; team?: string; bot?: true; asks?: true }
const team = (n: NetPlayer) => (n.notice('chat') as unknown as Line[]).filter((l) => l.scope === 'team');

it('a team chat over the net: one\'s own side hears it, the other side never, and the bots do what they are asked', async () => {
  const a = await NetPlayer.signUp(await line.open(), 'Talk_1'), b = await NetPlayer.signUp(app.url, 'Talk_2'), c = await NetPlayer.signUp(app.url, 'Talk_3');
  const s = await a.ask('createServer', { name: 'Talk', visibility: 'public', rules: { mode: 'mcc' } });
  for (const n of [a, b, c]) await n.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 3 && view(c)?.at === 'lobby', 6000, 'all in the lobby');
  // In the lobby there is no side.
  await expect(a.ask('chat', { scope: 'team', text: 'hello?' })).rejects.toThrow(/no team/);
  for (const [n, t] of [[a, 'red'], [b, 'red'], [c, 'blue']] as const) expect(await mcc(n, { do: 'team', team: t })).toBeNull();
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game: 'battle_box', mode: '4v4', map: 'crossfire', rounds: 3 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  for (const n of [b, c]) expect(await mcc(n, { do: 'join', key: view(n)!.matches[0].key })).toBeNull();
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'count' && view(c)?.match?.phase === 'count', 20_000, 'the count');
  const room = app.room(s.id), m = room.mcc!.matches[0] as BattleBox, seat = (n: NetPlayer) => m.seat(n.info.playerId)!;
  expect([seat(a).team, seat(b).team, seat(c).team]).toEqual(['red', 'red', 'blue']);

  await a.ask('chat', { scope: 'team', text: 'take healer' });
  await until(() => team(b).some((l) => l.text === 'take healer') && team(a).some((l) => l.bot), 5000, 'the words and the answer');
  const said = team(b).find((l) => l.text === 'take healer')!;
  expect(said).toMatchObject({ team: 'red' }); expect(said.bot).toBeUndefined(); expect(said.tag).toContain('Talk_1');
  expect(m.inIt.some((q) => q.bot && q.team === 'red' && m.kitOf(q) === 'healer')).toBe(true);
  await until(() => view(a)?.match?.phase === 'play', 45_000, 'the round');
  await b.ask('chat', { scope: 'team', text: 'everyone follow me' });
  await until(() => m.inIt.filter((q) => q.bot && q.team === 'red' && q.up && m.standing.get(q)?.do === 'follow' && m.standing.get(q)?.with === b.info.playerId).length === 2, 4000, 'the order');
  // The other side has its own.
  await c.ask('chat', { scope: 'team', text: 'hp?' });
  await until(() => team(c).some((l) => l.bot && /hearts/.test(l.text)), 5000, 'the blue answer');
  await wait(600);
  expect(team(c).every((l) => l.team === 'blue')).toBe(true);
  for (const n of [a, b]) { expect(team(n).length).toBeGreaterThanOrEqual(3); expect(team(n).every((l) => l.team === 'red')).toBe(true); }
  // Said once, heard once.
  for (const n of [a, b]) { expect(team(n).filter((l) => l.text === 'take healer').length).toBe(1); expect(team(n).filter((l) => l.text === 'everyone follow me').length).toBe(1); }
  // To everybody is to everybody, as before.
  await c.ask('chat', { scope: 'server', text: 'hi all' });
  await until(() => [a, b].every((n) => (n.notice('chat') as unknown as Line[]).some((l) => l.scope === 'server' && l.text === 'hi all')), 4000, 'the word to all');
  // Somebody muted is not heard by the side either.
  await a.ask('silence', { id: s.id, username: 'Talk_2', minutes: 5 });
  await expect(b.ask('chat', { scope: 'team', text: 'can you hear me' })).rejects.toThrow(/muted/);
  await wait(400);
  expect(team(a).some((l) => l.text === 'can you hear me')).toBe(false);
}, 120_000);
