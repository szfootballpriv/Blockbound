import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { BadLine } from '../tests/net/line';
import { NetPlayer, until, wait } from '../tests/net/player';

/**
 * How late, and how evenly, a friend is seen: two fly about in curves over the real server program, held to a small host's
 * share of a core (SHARE), over a line of PING ms there and back and JITTER. OUT: file for the result. SECONDS. SERVER_JS.
 */
it('friend', async () => {
  const share = Number(process.env.SHARE ?? 0.1), secs = Number(process.env.SECONDS ?? 25), dir = mkdtempSync(join(tmpdir(), 'bb-friend-'));
  const proc = spawn(process.execPath, ['--max-old-space-size=300', '--single-threaded-gc', process.env.SERVER_JS ?? 'dist-server/main.js'], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', STATS: '1', THREADS: '1', DATABASE_URL: '', DATA_FILE: join(dir, 'w.db') } });
  let out = ''; proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  const port = Number((await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server'))[1]);
  const lines = [0, 1].map(() => { const l = new BadLine(port); l.oneWay = Number(process.env.PING ?? 250) / 2; l.jitter = Number(process.env.JITTER ?? 15); return l; });
  const all: NetPlayer[] = [];
  for (const [i, l] of lines.entries()) all.push(await NetPlayer.signUp(await l.open(), `Seen_${i}`));
  const s = await all[0].ask('createServer', { name: 'Sky', visibility: 'public', rules: { mode: 'creative', difficulty: process.env.DIFFICULTY ?? 'peaceful' }, seed: 'sky' });
  for (const p of all) await p.join(s.id, { view: 3 });
  for (const p of all) { p.p.flying = true; p.input = { jump: true }; }
  await wait(5000);
  const from = performance.now();
  const steer = setInterval(() => { const t = (performance.now() - from) / 1000; all.forEach((p, i) => { p.p.flying = true; p.yaw = (t * 1.3 + Math.sin(t * 2.1) + i) * (i ? -1 : 1); p.input = { forward: 1, sprint: true }; }); }, 50);
  const slice = share < 1 ? spawn('sh', ['-c', `while kill -CONT ${proc.pid} 2>/dev/null; do sleep ${(share * 0.1).toFixed(3)}; kill -STOP ${proc.pid}; sleep ${((1 - share) * 0.1).toFixed(3)}; done`]) : null;
  await wait(8000);
  const way = all.map(() => [] as number[][]), saw = all.map(() => [] as number[][]);
  // Read right after each of their own ticks.
  all.forEach((p, i) => { const old = p.tick.bind(p); p.tick = () => { old(); const t = performance.now(), o = p.sees(all[1 - i]); way[i].push([t, p.p.x, p.p.z]); if (o) saw[i].push([t, o.x, o.z]); }; });
  await wait(secs * 1000); clearInterval(steer);
  const at = (l: number[][], t: number) => { let a = 0, b = l.length - 1; if (t <= l[0][0] || t >= l[b][0]) return null; while (b - a > 1) { const m = (a + b) >> 1; if (l[m][0] <= t) a = m; else b = m; } const f = (t - l[a][0]) / (l[b][0] - l[a][0]); return [l[a][1] + (l[b][1] - l[a][1]) * f, l[a][2] + (l[b][2] - l[a][2]) * f]; };
  const res = all.map((_, i) => {
    let best = [0, Infinity];
    for (let lag = 0; lag < 1500; lag += 5) { let e = 0, n = 0; for (const [t, x, z] of saw[i]) { const w = at(way[1 - i], t - lag); if (w) { e += Math.hypot(w[0] - x, w[1] - z); n++; } } if (e / n < best[1]) best = [lag, e / n]; }
    const step = (l: number[][]) => l.slice(1).map((v, k) => Math.hypot(v[1] - l[k][1], v[2] - l[k][2]) / Math.max(0.6, Math.min(1.6, (v[0] - l[k][0]) / 50))), st = step(saw[i]), mean = st.reduce((a, b) => a + b) / st.length;
    const part = (f: (v: number) => boolean) => `${(st.filter(f).length / st.length * 100).toFixed(1)}%`;
    return `seen ${best[0]} ms late, ${best[1].toFixed(2)} blocks off the way; steps: still ${part((v) => v < mean * 0.1)}, uneven (>40% off) ${part((v) => Math.abs(v - mean) > mean * 0.4)}, spread ${(Math.sqrt(st.reduce((a, v) => a + (v - mean) ** 2, 0) / st.length) / mean * 100).toFixed(0)}%`;
  });
  const stat = await fetch(`http://127.0.0.1:${port}/stats`).then((r) => r.json()).catch(() => null) as any;
  appendFileSync(process.env.OUT ?? '/dev/stdout', `${process.env.TAG ?? ''} share ${share} ping ${process.env.PING ?? 250} jitter ${process.env.JITTER ?? 15}\n  ${res.join('\n  ')}\n  put back ${all.map((p) => p.of('teleport').length).join('/')}, ticks ${JSON.stringify(stat?.rooms?.[0]?.tick)} ${stat?.rooms?.[0]?.ticks}\n`);
  for (const p of all) p.close(); for (const l of lines) l.close(); slice?.kill(); await wait(200);
  try { process.kill(proc.pid!, 'SIGCONT'); } catch { /* gone */ } proc.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true });
}, 200_000);
