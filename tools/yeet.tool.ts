import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { BadLine } from '../tests/net/line';
import { NetPlayer, until, wait } from '../tests/net/player';

/** Someone runs about among angry animals (ANIMALS), over a far uneven line to a small, now and then halting server: how often, how far and why are they put back? */
it('yeet', async () => {
  const share = Number(process.env.SHARE ?? 0.2), secs = Number(process.env.SECONDS ?? 35), dir = mkdtempSync(join(tmpdir(), 'bb-yeet-'));
  const proc = spawn(process.execPath, [...(process.env.PROF ? ['--cpu-prof', `--cpu-prof-dir=${process.env.PROF}`] : []), '--max-old-space-size=300', '--single-threaded-gc', process.env.SERVER_JS ?? 'dist-server/main.js'], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', STATS: '1', THREADS: '1', DATABASE_URL: '', DATA_FILE: join(dir, 'w.db'), GUARD_LOG: '1' } });
  let out = ''; proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  const port = Number((await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server'))[1]);
  const l = new BadLine(port); l.oneWay = Number(process.env.PING ?? 250) / 2; l.jitter = Number(process.env.JITTER ?? 40);
  const a = await NetPlayer.signUp(await l.open(), 'Yeeted');
  const s = await a.ask('createServer', { name: 'Herd', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' }, commands: true, seed: 'sky' });
  await a.join(s.id, { view: 3 });
  await wait(4000);
  let put: number[] = [], knocks = 0, highest = 0;
  const rec = (a as any).receive.bind(a);
  let on = false;
  (a as any).receive = (m: any) => { if (on && m.t === 'teleport') put.push(Math.hypot(m.x - a.p.x, m.y - a.p.y, m.z - a.p.z)); if (on && m.t === 'knockback') knocks++; rec(m); };
  const cmd = async (c: string) => { a.now({ t: 'command', text: `/${c}` }); await wait(120); };
  for (const c of ['time set day', 'gamerule spawn_mobs false', 'effect give @s resistance 1000 3', 'effect give @s regeneration 1000 5', 'effect give @s saturation 1000 5']) await cmd(c);
  const slice = share < 1 ? spawn('sh', ['-c', `while kill -CONT ${proc.pid} 2>/dev/null; do sleep ${(share * 0.1).toFixed(3)}; kill -STOP ${proc.pid}; sleep ${((1 - share) * 0.1).toFixed(3)}; done`]) : null;
  const stop = Number(process.env.HICCUP ?? 0), hic = stop ? setInterval(() => { process.kill(proc.pid!, 'SIGSTOP'); setTimeout(() => process.kill(proc.pid!, 'SIGCONT'), stop); }, 5000) : undefined;
  const kinds = (process.env.ANIMALS ?? 'bison,bison,elephant,bear,gorilla').split(',');
  for (const k of kinds) await cmd(`summon ${k} ~2 ~1 ~2`);
  await wait(1500); on = true;
  const drive = setInterval(() => {
    // Strike whoever is near (they strike back), and run about.
    let near: number | null = null, best = 5, far = 40, to = NaN; for (const [id, m] of a.mobs) { const e = Math.hypot(m.x - a.p.x, m.z - a.p.z); if (kinds.includes(m.type) && e < far) { far = e; to = Math.atan2(-(m.x - a.p.x), -(m.z - a.p.z)); } const d = Math.hypot(m.x - a.p.x, m.z - a.p.z, m.y - a.p.y); if (d < best) { best = d; near = id; } }
    if (near !== null) a.now({ t: 'attack', id: near } as never);
    a.yaw = to === to && Math.random() < 0.7 ? to : a.yaw + (Math.random() - 0.5) * 3; a.input = { forward: 1, sprint: Math.random() < 0.6, jump: Math.random() < 0.3 }; highest = Math.max(highest, Math.hypot(a.p.vx, a.p.vz));
  }, 300);
  await wait(secs * 1000); clearInterval(drive); clearInterval(hic);
  const st = await fetch(`http://127.0.0.1:${port}/stats`).then((r) => r.json()).catch(() => null) as any;
  const why = out.split('\n').filter((x) => x.startsWith('REFUSED'));
  appendFileSync(process.env.OUT!, `${process.env.TAG} mobs ${a.mobs.size} thrown ${knocks} times, fastest ${highest.toFixed(2)}, put back ${put.length} (${put.map((v) => v.toFixed(1)).slice(0, 25).join(' ')}), mode ${a.mode}, ${process.env.SAY ? JSON.stringify(a.of('line').map((m) => JSON.stringify(m.text).slice(0, 80)).slice(-12)) : ''} health ${a.stats?.health}, \n  tick ${JSON.stringify(st?.rooms?.[0]?.tick)}\n${why.slice(0, 12).join('\n')}\n`);
  a.close(); l.close(); slice?.kill(); await wait(200);
  try { process.kill(proc.pid!, 'SIGCONT'); } catch { /* gone */ } proc.kill(process.env.PROF ? 'SIGTERM' : 'SIGKILL'); if (process.env.PROF) await wait(6000); rmSync(dir, { recursive: true, force: true });
}, 200_000);
