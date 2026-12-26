import { afterAll, beforeAll, expect, it } from 'vitest';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

/** How others are shown over a far and uneven line: by their own clock, each step passed on as it was made. */
const WAY = 100, JITTER = 25;
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, id = '';
const lines: BadLine[] = [];
const over = async () => { const l = new BadLine(app.port); l.oneWay = WAY; l.jitter = JITTER; lines.push(l); return l.open(); };

beforeAll(async () => {
  app = await testApp();
  a = await NetPlayer.signUp(await over(), 'Walker');
  b = await NetPlayer.signUp(await over(), 'Watcher');
  id = (await a.ask('createServer', { name: 'Path', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: 'path' })).id;
  await a.join(id); await b.join(id);
  await until(() => b.sees(a) && a.sees(b), 8000, 'both to see each other');
}, 60_000);
afterAll(async () => { a?.close(); b?.close(); for (const l of lines) l.close(); await app?.stop(); });

/** Where `b` shows `a`, and where `a` was, after each tick of theirs. */
function watch(): { saw: number[][]; way: number[][]; stop(): void } {
  const saw: number[][] = [], way: number[][] = [], ta = a.tick.bind(a), tb = b.tick.bind(b);
  a.tick = () => { ta(); way.push([performance.now(), a.p.x, a.p.y, a.p.z]); };
  b.tick = () => { tb(); const o = b.sees(a); if (o) saw.push([performance.now(), o.x, o.y, o.z]); };
  return { saw, way, stop() { a.tick = ta; b.tick = tb; } };
}

it('someone who flies past goes evenly, and is seen little later than the line takes', { retry: 1, timeout: 20_000 }, async () => {
  // (Over the trees: one stands in the way.)
  a.p.flying = true; a.input = { jump: true }; await until(() => a.p.y > 84, 8000, 'being above the trees'); a.input = {}; await wait(300);
  // Out and back, watched on the way back: server and both players share one process here, and unpacking new land would hold up all three.
  a.yaw = 0; a.input = { forward: 1 }; await wait(3300); a.input = {}; await wait(800);
  a.yaw = 3.1; a.input = { forward: 1 }; await wait(1000);
  const w = watch(); await wait(2300); w.stop(); a.input = {};
  const steps = w.saw.slice(1).map((s, i) => Math.hypot(s[1] - w.saw[i][1], s[3] - w.saw[i][3])), mean = steps.reduce((x, y) => x + y) / steps.length;
  expect(mean).toBeGreaterThan(0.3);
  expect(steps.filter((v) => Math.abs(v - mean) > mean * 0.5).length / steps.length).toBeLessThan(0.06);
  // They go along z: when was `a` where it is shown?
  const late = w.saw.flatMap(([t, , , z]) => { const i = w.way.findIndex((p, k) => k > 0 && (p[3] - z) * (w.way[k - 1][3] - z) <= 0); return i < 0 ? [] : [t - w.way[i][0]]; }).sort((x, y) => x - y);
  expect(late.length).toBeGreaterThan(25);
  expect(late[late.length >> 1]).toBeLessThan(WAY * 2 + 160); // (the line, its unevenness twice, and some two ticks; by the server's ticks it was well over 200)
});

it('ends where they stopped, turned as they are, and starts again after a long rest', async () => {
  const there = async () => until(() => { const o = b.sees(a); return o && Math.hypot(o.x - a.p.x, o.y - a.p.y, o.z - a.p.z) < 0.05 && Math.abs(o.yaw - a.yaw) < 0.05; }, 4000, 'to be shown where they are');
  await there();
  a.yaw = 1.5; await there();
  await wait(3000);
  a.input = { forward: 1 }; await wait(500); a.input = {}; await there();
}, 20_000);

it('is known at once to who comes in while they stand still, and after a new connection', async () => {
  await b.leave(); await b.join(id);
  await until(() => b.sees(a), 5000, 'a to be there');
  a.input = { forward: 1 }; await wait(800); a.input = {};
  await until(() => { const o = b.sees(a); return o && Math.hypot(o.x - a.p.x, o.z - a.p.z) < 0.05; }, 4000, 'the new page to follow them');
  await a.leave(); await a.join(id); a.p.flying = true;
  await until(() => b.sees(a), 5000, 'a to be back');
  a.input = { forward: 1 }; await wait(800); a.input = {};
  await until(() => { const o = b.sees(a); return o && Math.hypot(o.x - a.p.x, o.z - a.p.z) < 0.05; }, 4000, 'them to be followed again');
}, 40_000);
