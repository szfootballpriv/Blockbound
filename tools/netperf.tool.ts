import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { NetPlayer, until, wait } from '../tests/net/player';
import { testApp } from '../tests/net/app';
import { NETHER } from '../src/world/dimensions';

/** What the real server process costs with more and more players walking about. VIEW, COUNTS, RULES (survival, creative), SECONDS. */
it('netperf', async () => {
  const view = Number(process.env.VIEW ?? 6), counts = (process.env.COUNTS ?? '1,2,5,10,20').split(',').map(Number), secs = Number(process.env.SECONDS ?? 8), dir = mkdtempSync(join(tmpdir(), 'bb-perf-'));
  // FLY=1 (with RULES=creative): fast flight in all directions. SMALL=1: like a small host, one core for everything.
  const args = ['--max-old-space-size=220', 'dist-server/main.js'], small = process.env.SMALL === '1';
  // SERVER=http://host:port measures one that already runs (with STATS=1), such as a container.
  const there = process.env.SERVER;
  // NETHER=0.5: that share of the players walks in the Nether. They are sent there beforehand, on the same database.
  const below = Number(process.env.NETHER ?? 0), ready: NetPlayer[] = [];
  let id = '';
  if (below && !there) {
    const app = await testApp({ database: join(dir, 'w.db') });
    for (let i = 0; i < Math.max(...counts); i++) ready.push(await NetPlayer.signUp(app.url, `Walker_${i}`, 'walks a lot'));
    id = (await ready[0].ask('createServer', { name: 'Load', visibility: 'public', capacity: 20, rules: { mode: process.env.RULES ?? 'survival', difficulty: 'normal' }, seed: 'load' })).id;
    for (const [i, n] of ready.entries()) {
      await n.join(id, { view: 3 });
      if (i % 10 < below * 10) {
        const spot = { x: (i % 4) * 90 + 0.5, z: (i >> 2) * 90 + 0.5 };
        // Open ground to begin on: the first floor above the lava with room over it.
        app.room(id).dimensions.travel(app.body(n), { to: NETHER.id, ...spot, y: 60, reach: 1, arrive: (w) => { for (let y = 32; y < 110; y++) if (w.world.getBlock(Math.floor(spot.x), y - 1, Math.floor(spot.z)) && !w.world.getBlock(Math.floor(spot.x), y, Math.floor(spot.z)) && !w.world.getBlock(Math.floor(spot.x), y + 1, Math.floor(spot.z))) return { ...spot, y }; return { ...spot, y: 60 }; } });
        await until(() => !n.away && n.world.dimension.id === NETHER.id && !app.body(n).unsettled, 20_000, 'arriving');
        // Nobody is to die on the way.
        app.body(n).stats.addEffect('fire_resistance', 1e7, 0); app.body(n).stats.addEffect('resistance', 1e7, 4);
      }
    }
    await app.stop();
  }
  const proc = there ? null : spawn(small ? 'taskset' : process.execPath, small ? ['-c', '0', process.execPath, ...args] : args, { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', STATS: '1', ...(process.env.SMALL === '1' ? { THREADS: '1' } : {}), DATA_FILE: join(dir, 'w.db'), SIGNUPS_PER_HOUR: '1000', CONNECTIONS_PER_IP: '100' } });
  let out = '';
  proc?.stdout.on('data', (d) => { out += d; });
  const base = there ?? `http://127.0.0.1:${(await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server'))[1]}`, url = `${base.replace('http', 'ws')}/ws`;
  const read = async () => (await fetch(`${base}/stats`)).json() as Promise<any>;
  // SHARE=0.1: a tenth of a core, dealt out every 100 ms as hosts do it.
  const share = Number(process.env.SHARE ?? 1);
  const slice = proc && share < 1 ? spawn('sh', ['-c', `while kill -CONT ${proc.pid} 2>/dev/null; do sleep ${(share * 0.1).toFixed(3)}; kill -STOP ${proc.pid}; sleep ${((1 - share) * 0.1).toFixed(3)}; done`]) : null;
  const all: NetPlayer[] = [], rows: string[] = [`idle: ${Math.round((await read()).rss / 1048576)} MB`];
  // Everyone walks their own way, jumps at what is in it, and turns now and then: new chunks all the time.
  const fly = process.env.FLY === '1';
  const steer = setInterval(() => { for (const n of all) { if (fly) { n.p.flying = true; n.input = { forward: 1, sprint: true, jump: n.p.y < 110 }; continue; } const s = Math.hypot(n.p.vx, n.p.vz) < 0.02; n.input = { forward: 1, sprint: true, jump: s || n.p.inWater }; if (Math.random() < 0.02) n.yaw += Math.random() - 0.5; if (s && Math.random() < 0.1) n.yaw += 1.5; } }, 50);
  for (const n of counts) {
    while (all.length < n) {
      const p = ready.length ? await ready[all.length].again(url) : await NetPlayer.signUp(url, `Walker_${all.length}`, 'walks a lot');
      if (!id) id = (await p.ask('createServer', { name: 'Load', visibility: 'public', capacity: 20, rules: { mode: process.env.RULES ?? 'survival', difficulty: 'normal' }, seed: 'load' })).id;
      const t = performance.now();
      await p.join(id, { view });
      if (!all.length) rows.push(`first join ${Math.round(performance.now() - t)} ms`);
      p.yaw = all.length * 2.4;
      all.push(p);
    }
    await wait(3000);
    const a = await read(), in0 = all.map((p) => p.conn.received.bytes), t0 = performance.now();
    await wait(secs * 1000);
    const b = await read(), dt = (performance.now() - t0) / 1000, r = b.rooms[0];
    const got = all.map((p, i) => (p.conn.received.bytes - in0[i]) / 1024 / dt);
    rows.push(`${n} players: tick ${JSON.stringify(r.tick)}, ticks/s ${((r.ticks - a.rooms[0].ticks) / dt).toFixed(1)}, cpu ${(((b.cpu - a.cpu) / dt) * 100).toFixed(0)}% of a core, down/player ${(got.reduce((x, y) => x + y, 0) / n).toFixed(1)} KB/s, wire ${(((b.sent.wire - a.sent.wire) / 1024 / dt) / n).toFixed(1)} KB/s, up/player ${((b.received.bytes - a.received.bytes) / 1024 / dt / n).toFixed(1)} KB/s, frames ${((b.sent.frames - a.sent.frames) / dt / n).toFixed(1)}/s, rss ${Math.round(b.rss / 1048576)} MB, heap ${Math.round(b.heap / 1048576)}, mobs ${r.mobs}, chunks ${JSON.stringify(r.chunks)}, save ${JSON.stringify(r.save)}, moves refused ${r.refused}`);
  }
  clearInterval(steer);
  // Standing still, which is most of the time in many games.
  for (const p of all) p.input = {};
  await wait(5000);
  const a = await read(); await wait(6000); const b = await read();
  rows.push(`all standing: wire ${((b.sent.wire - a.sent.wire) / 1024 / 6 / all.length).toFixed(1)} KB/s each, cpu ${(((b.cpu - a.cpu) / 6) * 100).toFixed(0)}%`);
  for (const p of all) p.close();
  await wait(500);
  const t = performance.now();
  if (proc) await new Promise((done) => { proc.on('exit', done); proc.kill('SIGTERM'); });
  slice?.kill();
  if (proc) rows.push(`stopped and saved in ${Math.round(performance.now() - t)} ms, database ${Math.round(statSync(join(dir, 'w.db')).size / 1024)} KB`);
  rmSync(dir, { recursive: true, force: true });
  console.log('NET\n' + rows.join('\n'));
}, 300_000);
