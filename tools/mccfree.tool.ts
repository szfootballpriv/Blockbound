import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cleanChoice, type GameId } from '../src/mcc/games';
import type { MccView } from '../src/mcc/view';
import { NetPlayer, until, wait } from '../tests/net/player';

/** A minigame on a server as small as the free one: BOTS, GAME, KIND (mode), MAPID, SHARE (of a core, 0.1 as there), PLAYERS, SECS of play, PROF (a folder for a profile). Writes OUT. */
it('mccfree', async () => {
  const e = process.env, bots = Number(e.BOTS ?? 8), share = Number(e.SHARE ?? 0.1), people = Number(e.PLAYERS ?? 2), dir = mkdtempSync(join(tmpdir(), 'bb-free-'));
  const proc = spawn('taskset', ['-c', e.CORE ?? '0', process.execPath, ...(e.PROF ? ['--cpu-prof', `--cpu-prof-dir=${e.PROF}`, '--cpu-prof-interval=500'] : []), '--max-old-space-size=300', '--single-threaded-gc', 'dist-server/main.js'], { env: { ...e, PORT: '0', HOST: '127.0.0.1', STATS: '1', THREADS: '1', MAX_SERVERS: '2', MAX_PLAYERS: '4', MAX_VIEW: '5', FAR_VIEW: '12', MAX_CHUNKS: '500', MCC_MATCHES: '2', MCC_BOTS: String(bots), DATABASE_URL: '', DATA_FILE: join(dir, 'w.db') } });
  let out = ''; proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${(await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server'))[1]}`, url = `${base.replace('http', 'ws')}/ws`;
  const read = async () => (await fetch(`${base}/stats`)).json() as Promise<any>;
  const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view, mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);
  const all: NetPlayer[] = [], rows: string[] = [`${e.GAME ?? 'survival_games'} ${e.KIND ?? 'squads'} ${e.MAPID ?? 'crossroads'}, ${bots} bots, ${share} of a core, ${people} people`];
  let slice: ReturnType<typeof spawn> | null = null;
  try {
    for (let i = 0; i < people; i++) all.push(await NetPlayer.signUp(url, `Free_${i}`, 'plays for free'));
    const id = (await all[0].ask('createServer', { name: 'Load', visibility: 'public', rules: { mode: 'mcc' } })).id;
    for (const n of all) await n.join(id, { view: 5 });
    if (share < 1) slice = spawn('sh', ['-c', `while kill -CONT ${proc.pid} 2>/dev/null; do sleep ${(share * 0.1).toFixed(3)}; kill -STOP ${proc.pid}; sleep ${((1 - share) * 0.1).toFixed(3)}; done`]);
    const span = async (name: string, ms: number, done?: () => boolean) => {
      const a = await read(), t0 = performance.now();
      if (done) await until(done, ms, name); else await wait(ms);
      const b = await read(), dt = (performance.now() - t0) / 1000, r = b.rooms[0];
      rows.push(`${name}: ${dt.toFixed(1)} s, ticks/s ${((r.ticks - a.rooms[0].ticks) / dt).toFixed(1)}, cpu ${(((b.cpu - a.cpu) / dt) * 100).toFixed(1)}%, tick ${JSON.stringify(r.tick)}, resting ${r.resting}, memory ${Math.round(b.rss / 1048576)} MB`);
    };
    await span('lobby', 5000);
    expect(await mcc(all[0], { do: 'play', choice: cleanChoice({ game: (e.GAME ?? 'survival_games') as GameId, mode: e.KIND ?? 'squads', map: e.MAPID ?? 'crossroads', rounds: 1 })! })).toBeNull();
    await until(() => view(all[0])?.matches[0]);
    for (const n of all.slice(1)) expect(await mcc(n, { do: 'join', key: view(all[0])!.matches[0].key })).toBeNull();
    expect(await mcc(all[0], { do: 'begin' })).toBeNull();
    const phase = (p: string) => () => all.every((n) => view(n)?.match?.phase === p);
    await span('getting ready', 90_000, () => all.every((n) => ['count', 'play'].includes(view(n)?.match?.phase ?? '')));
    await span('count', 90_000, phase('play'));
    const part = Number(e.SECS ?? 36) * 1000 / 3;
    for (let i = 0; i < 3; i++) await span(`play ${i + 1}`, part);
  } finally {
    writeFileSync(e.OUT ?? '/tmp/mccfree.txt', `${rows.join('\n')}\n${out.split('\n').filter((l) => /error|warn/i.test(l) && !/Experimental/.test(l)).slice(0, 5).join('\n')}\n`);
    for (const p of all) p.close();
    slice?.kill(); proc.kill('SIGCONT'); proc.kill('SIGTERM');
    await wait(e.PROF ? 4000 : 800); proc.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true });
  }
}, 280_000);
