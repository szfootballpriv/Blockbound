import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { soon } from '../src/mcc/games/index';
import { OVERTIME, type ParkourWarrior } from '../src/mcc/games/parkourWarrior';

/** Eight bots at one obstacle after the other: how many get over it, how fast, with how many falls. MAP, LEVEL, ONLY="m3,s12,e2" (main 0-14, side stage*4+j, end 0-2), TRACE=1 (what the first one does), ALL=1 (also those without trouble). */
it('way try', () => {
  soon.clear();
  const map = process.env.MAP ?? 'ascent', level = (process.env.LEVEL ?? 'hard') as 'normal', out: string[] = [], t0 = performance.now(), g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'parkour_warrior', mode: 'race', map, level }) }); g.run(2);
  const m = g.match() as ParkourWarrior; m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  type Q = { client: { player: { id: string; name: string }; input: Record<string, unknown>; physics: { x: number; y: number; z: number; onGround: boolean } }; match: unknown; brain: { sides: boolean[]; end: number; wait: number; was: string; legs: { jumps: number; plans: number; banned: Set<string>; run: unknown; path: unknown[]; whole: boolean; ahead?: { x: number; h: number; z: number; how: string } } } };
  const bots = () => [...(g.hub as unknown as { bots: Map<string, Q> }).bots.values()].filter((b) => b.match === m), un = m as unknown as { toRest(s: unknown): void; timer: number };
  g.run(900, () => m.phase === 'play');
  const secs = process.env.ONLY?.split(',') ?? [...Array.from({ length: 15 }, (_, i) => `m${i}`), ...Array.from({ length: 20 }, (_, i) => i).filter((i) => i % 4 < 3).map((i) => `s${i}`), 'e0', 'e1', 'e2'];
  let bad = 0;
  for (const sec of secs) {
    if (performance.now() - t0 > 95000) { out.push(`out of time before ${sec}`); break; }
    const n = Number(sec.slice(1)), side = sec[0] === 's', end = sec[0] === 'e';
    if (side && m.tricky(Math.floor(n / 4), n % 4)) continue;
    un.timer = OVERTIME + 5000;
    const t = new Map<string, number>(), from = m.played;
    for (const b of bots()) { const s = m.seat(b.client.player.id)!, r = m.runOf(s); s.up = true; r.done = null; r.falls = 0; r.end = end ? n : null; r.medals = [0, 0, 0, 0, 0]; r.at = end ? 15 : side ? Math.floor(n / 4) * 3 : n; r.side = side ? { stage: Math.floor(n / 4), got: n % 4, home: 0 } : null; b.brain.sides = [false, false, false, false, false]; b.brain.end = end ? n : 0; b.brain.was = ''; b.brain.legs.banned.clear(); un.toRest(s); }
    const falls = new Map<string, number>(), over = (id: string) => { const r = m.runOf(m.seat(id)!); return end ? r.done !== null : side ? !r.side || r.side.got > n % 4 : r.at > n; };
    let no = 0; const first = bots()[0];
    g.run(900, () => {
      for (const b of bots()) { const id = b.client.player.id; if (t.has(id)) continue; falls.set(id, m.runOf(m.seat(id)!).falls); if (over(id)) { const r = m.runOf(m.seat(id)!); if (side && !r.side && !r.medals[Math.floor(n / 4)]) no++; t.set(id, m.played - from); } }
      if (process.env.TRACE && !t.has(first.client.player.id) && m.played % Number(process.env.TRACE) === 0) { const p = first.client.physics, l = first.brain.legs, h = m.home(m.runOf(m.seat(first.client.player.id)!)).mark, q = l.ahead, yaw = h.yaw ?? 0, turn = (x: number, z: number) => { const c = Math.cos(yaw), d = Math.sin(yaw); return [-(x * c - z * d), -(x * d + z * c)].map((v) => v.toFixed(1)); }, [px, pz] = turn(p.x - h.x, p.z - h.z), k = first.client.input as { forward: number; jump: boolean; sneak: boolean; sprint: boolean }; out.push(`   ${m.played - from} ${px},${(p.y - h.y).toFixed(1)},${pz}${p.onGround ? '' : ' air'} ${k.forward}${k.jump ? 'J' : ''}${k.sneak ? 's' : ''}${k.sprint ? 'S' : ''}${l.run ? ' run-up' : ''} ban ${l.banned.size} plans ${l.plans}${l.whole ? '' : ' NOT WHOLE'} -> ${q ? `${q.how} ${turn(q.x + 0.5 - h.x, q.z + 0.5 - h.z).join()},${(q.h - h.y).toFixed(1)}` : ''}`); }
      return t.size === bots().length;
    });
    const times = [...t.values()].sort((x, y) => x - y), f = [...falls.values()].reduce((x, y) => x + y, 0), slow = times.length < 8 || no || times[times.length - 1] > 400 || f > 16;
    if (slow) bad++;
    if (!end) for (const b of bots()) if (!t.has(b.client.player.id)) { const p = b.client.physics, h = m.home(m.runOf(m.seat(b.client.player.id)!)).mark, l = b.brain.legs, q = l.ahead, yaw = h.yaw ?? 0, turn = (x: number, z: number) => { const c = Math.cos(yaw), d = Math.sin(yaw); return [-(x * c - z * d), -(x * d + z * c)].map((v) => v.toFixed(1)).join(); }; out.push(`   stays at ${turn(p.x - h.x, p.z - h.z)},${(p.y - h.y).toFixed(2)}${p.onGround ? '' : ' air'}, ban ${l.banned.size}, plans ${l.plans}${l.whole ? '' : ' NOT WHOLE'}${l.run ? ' run-up' : ''} -> ${q ? `${q.how} ${turn(q.x + 0.5 - h.x, q.z + 0.5 - h.z)},${(q.h - h.y).toFixed(1)}` : ''}`); }
    if (slow || process.env.ALL) out.push(` ${sec.padEnd(4)} ${side ? `side ${Math.floor(n / 4) + 1}-${(n % 4) + 1}` : end ? `end ${n}` : `main ${Math.floor(n / 3) + 1}-${(n % 3) + 1}`}: ${times.length - no} of 8 over it in ${times.length ? `${(times[0] / 20).toFixed(1)} to ${(times[times.length - 1] / 20).toFixed(1)}s` : '-'}, ${f} falls${slow ? '  <--' : ''}`);
  }
  out.unshift(`${map} ${level}: ${bad} with trouble (${((performance.now() - t0) / 1000).toFixed(0)}s)`);
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 110000);
