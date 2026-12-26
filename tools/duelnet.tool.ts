import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { BadLine } from '../tests/net/line';
import { NetPlayer, until, wait } from '../tests/net/player';

/**
 * Two fight in an arena on the real server program, held to a small host's share of a core (SHARE=0.1), over a line of
 * so many ms each way (PING/2, JITTER). What each of them sees of it: being put back, the other moving in jerks, blows
 * felt late. HICCUP. SERVER_JS: another build of the server. SECONDS.
 */
it('duelnet', async () => {
  const share = Number(process.env.SHARE ?? 0.1), secs = Number(process.env.SECONDS ?? 40), dir = mkdtempSync(join(tmpdir(), 'bb-duel-')), js = process.env.SERVER_JS ?? 'dist-server/main.js';
  const proc = spawn(process.execPath, ['--max-old-space-size=220', js], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', STATS: '1', THREADS: '1', DATABASE_URL: join(dir, 'w.db') } });
  let out = ''; proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  const port = Number((await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server'))[1]);
  const line = new BadLine(port); line.oneWay = Number(process.env.PING ?? 80) / 2; line.jitter = Number(process.env.JITTER ?? 15);
  const url = await line.open(), a = await NetPlayer.signUp(url, 'Red_1'), b = await NetPlayer.signUp(url, 'Blue_1');
  const s = await a.ask('createServer', { name: 'Pit', visibility: 'public', rules: { mode: 'arena', arena: { rounds: 9 } } });
  const slice = share < 1 ? spawn('sh', ['-c', `while kill -CONT ${proc.pid} 2>/dev/null; do sleep ${(share * 0.1).toFixed(3)}; kill -STOP ${proc.pid}; sleep ${((1 - share) * 0.1).toFixed(3)}; done`]) : null;
  // HICCUP=600: it stands still so many ms every 5 s besides, as a busy small host does (another world made or saved, memory cleaned up).
  const stop = Number(process.env.HICCUP ?? 0), hic = stop ? setInterval(() => { process.kill(proc.pid!, 'SIGSTOP'); setTimeout(() => process.kill(proc.pid!, 'SIGCONT'), stop); }, 5000) : undefined;
  await a.join(s.id, { view: 3 }); await b.join(s.id, { view: 3 });
  const phase = () => a.notice('match').at(-1)?.view?.phase;
  const res = [a, b].map((me, i) => ({ me, foe: i ? a : b, put: [] as number[], seen: [] as number[], real: [] as number[], blow: [] as number[], hit: 0, cool: 0, last: null as null | number[], n: 0, foeHits: 0 }));
  const sent: number[][] = [[], []], sunk: number[] = []; let low = Infinity, shownSteps = 0;
  const drive = setInterval(() => {
    if (phase() !== 'fight') { for (const r of res) { r.me.input = {}; r.last = null; r.n = r.me.got.length; } return; }
    low = Math.min(low, a.p.y, b.p.y);
    for (const [i, r] of res.entries()) {
      const { me } = r, o = me.sees(r.foe);
      me.p.flying = false;
      // What came: put back, or pushed.
      for (const m of me.got.slice(r.n)) if (m.t === 'knockback') { const at = sent[1 - i].shift(); sent[1 - i].length = 0; if (at) r.blow.push(performance.now() - at); }
      r.n = me.got.length;
      if (!o) continue;
      if (o.y < low - 0.02) sunk.push(low - o.y);
      shownSteps++;
      const dx = o.x - me.p.x, dz = o.z - me.p.z, d = Math.hypot(dx, dz);
      me.yaw = Math.atan2(-dx, -dz); me.pitch = 0;
      me.input = { forward: d > 1.5 ? 1 : -1, sprint: d > 2, strafe: Math.floor(performance.now() / 700 + i) % 2 ? 1 : -1, jump: Math.random() < 0.1 };
      if (++r.cool > 13 && d < 2.9) { r.cool = 0; r.hit++; if (!sent[i].length) sent[i].push(performance.now()); me.now({ t: 'swing' } as never); me.now({ t: 'attack', id: o.id } as never); }
      if (r.last) { r.seen.push(Math.hypot(o.x - r.last[0], o.z - r.last[1])); r.real.push(Math.hypot(r.foe.p.x - r.last[2], r.foe.p.z - r.last[3])); }
      r.last = [o.x, o.z, r.foe.p.x, r.foe.p.z];
    }
  }, 50);
  for (const r of res) {
    const { me } = r, rec = (me as any).receive.bind(me);
    (me as any).receive = (m: any) => { if (m.t === 'teleport' && phase() === 'fight') r.put.push(Math.hypot(m.x - me.p.x, m.y - me.p.y, m.z - me.p.z)); rec(m); };
  }
  await until(() => phase() === 'fight', 60_000, 'the fight');
  const t0 = performance.now(); let fight = 0;
  while (performance.now() - t0 < secs * 1000) { await wait(100); if (phase() === 'fight') fight += 0.1; else if (phase() === 'done') break; }
  clearInterval(drive);
  const st = await fetch(`http://127.0.0.1:${port}/stats`).then((r) => r.json()).catch(() => null) as any;
  const avg = (l: number[]) => (l.length ? l.reduce((x, y) => x + y) / l.length : 0), q = (l: number[], f: number) => [...l].sort((x, y) => x - y)[Math.floor(l.length * f)] ?? 0;
  const seen = res.flatMap((r) => r.seen), real = res.flatMap((r) => r.real), put = res.flatMap((r) => r.put), blow = res.flatMap((r) => r.blow);
  const shareOf = (l: number[], f: (v: number) => boolean) => `${(l.filter(f).length / l.length * 100).toFixed(1)}%`;
  console.log(`DUEL ${js} share ${share}, ${fight.toFixed(0)} s of fighting, blows ${res.map((r) => r.hit).join('+')}
  put back ${put.length} times (${put.map((v) => v.toFixed(1)).slice(0, 20).join(' ')})
  the other: still ${shareOf(seen, (v) => v < 0.01)} (really ${shareOf(real, (v) => v < 0.01)}), over 0.6 in a tick ${shareOf(seen, (v) => v > 0.6)} (really ${shareOf(real, (v) => v > 0.6)}), over 1 ${shareOf(seen, (v) => v > 1)}, most ${Math.max(...seen).toFixed(2)} (${Math.max(...real).toFixed(2)})
  sunk into the floor ${sunk.length} times of ${shownSteps} (${Math.max(0, ...sunk).toFixed(2)})
  a blow is felt after ${avg(blow).toFixed(0)} ms, 9 in 10 within ${q(blow, 0.9).toFixed(0)}, shown ${res.map((r) => r.me.link!.playback.delay.toFixed(1)).join('/')} ticks back
  ticks ${JSON.stringify(st?.rooms?.[0]?.tick)} ${st?.rooms?.[0]?.ticks}`);
  const why = out.split('\n').filter((l) => l.startsWith('REFUSED')); if (why.length) console.log(why.slice(0, 40).join('\n'));
  clearInterval(hic); a.close(); b.close(); line.close(); slice?.kill(); await wait(200);
  try { process.kill(proc.pid!, 'SIGCONT'); } catch { /* gone */ } proc.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true });
}, 200_000);
