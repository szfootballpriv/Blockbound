import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { ParkourTag } from '../src/mcc/games/parkourTag';
import type { Seat } from '../src/mcc/match';
/** What a runner does in the ticks before it has stood about for two seconds. */
it('stand', () => {
  const map = process.env.MAP!, out: string[] = [], t0 = performance.now(), g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map, rounds: 8, level: 'normal' } as never) }); g.run(2);
  const m = g.match() as ParkourTag, log = new Map<Seat, string[]>(), at = new Map<Seat, { x: number; y: number; z: number; n: number }>(); let events = 0, total = 0, corner = 0, rested = 0, least = 99, regret = 0; const last = new Map<Seat, number>(), gaps: number[] = [], up = new Map<Seat, boolean>();
  m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  g.run(20 * 60 * 20, () => {
    if (m.phase === 'done' || m.closing || performance.now() - t0 > 75_000 || events > 14) return true;
    if (m.phase !== 'play') { log.clear(); at.clear(); last.clear(); up.clear(); return false; }
    for (const s of m.inIt) {
      if (!s.bot || m.isHunter(s)) continue; if (up.get(s) && !s.up && m.played - (last.get(s) ?? -999) < 60) regret++; up.set(s, s.up); const p = m.body(s); if (!p || !s.up) continue;
      const [c] = m.marks('centre').filter((q) => q.of === m.arenaOf(s)), X = Math.floor(c.x), Z = Math.floor(c.z), bot = (g.hub as any).bots.get(s.id), b = bot.brain, l = b.legs, i = bot.client.input, n = l.path[l.at], f = l.path[l.at - 1];
      const near = Math.min(...m.inIt.filter((o) => o !== s && o.up && m.arenaOf(o) === m.arenaOf(s)).map((o) => { const q = m.body(o); return q ? Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) : 99; }));
      const r = log.get(s) ?? []; log.set(s, r);
      r.push(`${m.played} ${(p.x - X).toFixed(2)},${p.y.toFixed(2)},${(p.z - Z).toFixed(2)} ${p.onGround ? 'G' : ' '}${bot.client.physics.horizontalCollision ? 'H' : ''} f${i.forward ?? '?'}${i.jump ? ' J' : ''}${i.sneak ? ' S' : ''}${i.sprint ? ' R' : ''} ${l.flight ? 'flight ' : ''}${l.run ? `run ${(l.run.x - X).toFixed(1)},${(l.run.z - Z).toFixed(1)} ` : ''}${f ? `${f.x - X},${f.h},${f.z - Z}>` : ''}${n ? `${n.how} ${n.x - X},${n.h},${n.z - Z}` : 'none'} ${l.at}/${l.path.length} tries ${l.tries} pause ${l.pause} ban ${l.banned.size} plan ${l.plans} goal ${b.goal ? `${b.goal.x - X},${b.goal.h},${b.goal.z - Z}` : '-'} ${b.chased ? 'chased' : ''} near ${near.toFixed(1)}`);
      if (r.length > 50) r.shift();
      const o = at.get(s), h = m.body(m.against(s)[0])!, gap = Math.hypot(h.x - p.x, h.y - p.y, h.z - p.z); total++;
      if (Math.abs(p.x - c.x) > 21 && Math.abs(p.z - c.z) > 21) corner++;
      if (b.rest > bot.client.ticks) { rested++; least = Math.min(least, gap); last.set(s, m.played); gaps.push(gap); at.delete(s); continue; }
      if (!o || Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) > 1.5) at.set(s, { x: p.x, y: p.y, z: p.z, n: 0 }); else if (++o.n === 40) { events++; out.push(`== ${s.name} round ${m.round}`, ...r.filter((_, k) => k % 3 === 0)); }
    }
    return false;
  });
  writeFileSync(process.env.OUT!, `${events} stuck in ${(total / 20).toFixed(0)} s; corners ${(corner / total * 100).toFixed(1)}%; resting ${(rested / total * 100).toFixed(1)}%, hunter then ${(gaps.reduce((x, y) => x + y, 0) / Math.max(1, gaps.length)).toFixed(0)} blocks off, at least ${least.toFixed(0)}; caught within 3 s of it ${regret}\n${out.join('\n')}\n`);
}, 100_000);
