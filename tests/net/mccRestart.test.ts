import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanChoice, GAME_IDS, type GameId } from '../../src/mcc/games';
import type { MccView } from '../../src/mcc/view';
import type { ServerInfo } from '../../src/net/wire';
import { NetPlayer, until } from './player';

/** The built server as a process of its own is stopped in the middle of minigames and started again. */
const dir = mkdtempSync(join(tmpdir(), 'bb-mcc-')), running = new Set<ChildProcess>();
async function start(): Promise<{ url: string; end(signal: NodeJS.Signals): Promise<number | null> }> {
  const proc = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', IDLE_SECONDS: '60', SIGNUPS_PER_HOUR: '1000', CONNECTIONS_PER_IP: '100', DATABASE_URL: '', DATA_FILE: join(dir, 'world.db') } });
  running.add(proc);
  let out = '';
  for (const s of [proc.stdout!, proc.stderr!]) s.on('data', (d) => { out += d; });
  const port = (await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server to start'))[1];
  return { url: `ws://127.0.0.1:${port}/ws`, end: (signal) => new Promise((done) => { proc.on('exit', (code) => { running.delete(proc); if (code) console.error(out); done(code); }); proc.kill(signal); }) };
}
afterAll(() => { for (const p of running) p.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }); });

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

it('a server restarted in the middle of a match: everybody is back in an empty lobby, nothing of it is counted, results and survival things stay, and a new match begins', async () => {
  let s = await start();
  const a = await NetPlayer.signUp(s.url, 'Again_1'), b = await NetPlayer.signUp(s.url, 'Again_2');
  const games = await a.ask<ServerInfo>('createServer', { name: 'Minigames', visibility: 'public', rules: { mode: 'mcc' } }), home = await a.ask<ServerInfo>('createServer', { name: 'Home', visibility: 'private', rules: { mode: 'creative' } });
  await a.join(home.id, { view: 2 });
  a.now({ t: 'creativeSetSlot', slot: 3, stack: { item: 'blockbound:diamond', count: 7 } } as never);
  await until(() => a.inventory.slots[3]?.item === 'blockbound:diamond');
  await a.leave();
  const play = async (x: NetPlayer, y: NetPlayer, game: GameId, mode: string, rounds: number) => {
    await until(() => view(x)?.at === 'lobby' && view(y)?.at === 'lobby', 10_000, 'the lobby');
    expect(await mcc(x, { do: 'play', choice: cleanChoice({ game, mode, rounds })! })).toBeNull();
    await until(() => view(y)?.matches[0]?.people === 1, 5000, 'the match in the list');
    expect(await mcc(y, { do: 'join', key: view(y)!.matches[0].key })).toBeNull();
    expect(await mcc(x, { do: 'begin' })).toBeNull();
    await until(() => view(x)?.match?.phase === 'play' && view(y)?.match?.phase === 'play', 60_000, `${game} to begin`);
  };
  await a.join(games.id, { view: 4 }); await b.join(games.id, { view: 4 });

  // Shut down properly while both are on the course.
  await play(a, b, 'parkour_warrior', 'race', 1);
  expect(await s.end('SIGTERM')).toBe(0);
  await until(() => a.closed && b.closed, 5000);
  s = await start();
  const a2 = await a.again(s.url), b2 = await b.again(s.url);
  await a2.join(games.id, { view: 4 }); await b2.join(games.id, { view: 4 });
  await until(() => view(a2)?.at === 'lobby' && view(b2)?.at === 'lobby', 10_000, 'the lobby after the restart');
  expect(view(a2)!.matches).toEqual([]);
  expect([a2.mode, b2.mode]).toEqual(['survival', 'survival']);
  expect(a2.inventory.slots.some(Boolean)).toBe(false);
  for (const n of [a2, b2]) { const o = await n.ask('mccStats', {}); expect(o.past).toEqual([]); for (const g of GAME_IDS) expect(o.games[g]?.played ?? 0).toBe(0); }

  // The next one begins as if nothing had been; then the process dies without a word.
  await play(a2, b2, 'battle_box', '1v1', 3);
  expect(a2.inventory.slots.some(Boolean)).toBe(true);
  await s.end('SIGKILL');
  s = await start();
  const a3 = await a.again(s.url);
  for (const end = Date.now() + 40_000; ;) { try { await a3.join(games.id, { view: 4 }); break; } catch (e) { if (Date.now() > end) throw e; await new Promise((r) => setTimeout(r, 1000)); } }
  await until(() => view(a3)?.at === 'lobby', 10_000, 'the lobby after the crash');
  expect(view(a3)!.matches).toEqual([]);
  expect(a3.inventory.slots.some(Boolean)).toBe(false);
  expect((await a3.ask('mccStats', {})).past).toEqual([]);
  // And what one has at home is still there.
  await a3.leave();
  await a3.join(home.id, { view: 2 });
  await until(() => a3.inventory.slots[3]?.item === 'blockbound:diamond', 5000, 'the diamonds at home');
  expect(a3.inventory.slots[3]!.count).toBe(7);
  a3.close();
  await s.end('SIGTERM');
}, 200_000);
