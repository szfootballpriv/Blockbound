import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { soon } from '../src/mcc/games/index';
import type { SurvivalGames } from '../src/mcc/games/survivalGames';
import type { ScoutBrain } from '../src/mcc/bots/scout';
import { BLOCKS } from '../src/world/blocks';

/** How Survival Games between bots goes: chests, tables, crates, who goes how and when, how long it takes, and who stands still. MAP, LEVEL, KIND, OUT, SECS. */
it('sg play', () => {
  const map = process.env.MAP ?? 'crossroads', level = (process.env.LEVEL ?? 'normal') as 'normal', mode = process.env.KIND ?? 'duos', out: string[] = [], t0 = performance.now(), most = Number(process.env.SECS ?? 45) * 1000; let ticks = 0, worst = 0, sum = 0, over50 = 0;
  soon.clear();
  const g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode, map, rounds: 1, level } as never) });
  g.run(2);
  const m = g.match() as SurvivalGames;
  m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  const still = new Map<string, { x: number; y: number; z: number; t: number }>(), told: { who?: { name: string }; by?: { name: string }; how?: string }[] = [], say = m.news.bind(m);
  (m as unknown as { news: (o: { what: string }, to?: unknown) => void }).news = (o, to) => { if (o.what === 'out') told.push(o as never); say(o as never, to as never); };
  const brains = () => g.hub.botsOf(m).map((b) => ({ b, r: (b as never as { brain: ScoutBrain }).brain }));
  const where = (b: { physics: { x: number; y: number; z: number } }) => `${(b.physics.x - m.ox).toFixed(0)},${(b.physics.y - 64).toFixed(0)},${(b.physics.z - m.oz).toFixed(0)}`;
  const line = () => { for (const { b, r } of brains()) { const s = m.seat(b.player.id); out.push(`   ${b.player.name.slice(6).padEnd(9)} ${s?.team.padEnd(6)} ${s?.up ? 'up ' : 'out'} at ${where(b).padEnd(12)} chests ${r.opened} charmed ${r.charmed} crates ${r.crates} kills ${s?.kills} pts ${s?.score} hp ${b.stats.health.toFixed(0)} food ${b.stats.food} wears ${(b.inventory.armor ?? []).map((o) => (o?.item.slice(11).replace(/_.*/, '')[0] ?? '-') + (o?.ench ? '*' : '')).join('')} has ${b.inventory.slots.slice(0, 9).map((o) => (o?.item.slice(11) ?? '-') + (o?.ench ? '*' : '')).join(' ')}`); } };
  const prof = process.env.PROF ? new Session() : null; if (prof) { prof.connect(); prof.post('Profiler.enable'); prof.post('Profiler.start'); }
  const forgets = new Map<string, number>(), G = m.land as never as { forget(x: number, z: number): void }, was = G.forget.bind(G); G.forget = (x, z) => { const k = `${m.phase} ${BLOCKS[m.server.world.getBlock(x, 64, z)]?.name}`; void k; forgets.set(`${m.phase} ${x - m.ox},${z - m.oz}`, (forgets.get(`${m.phase} ${x - m.ox},${z - m.oz}`) ?? 0) + 1); was(x, z); };
  let last = performance.now();
  g.run(20 * 60 * 20, () => {
    const now = performance.now(); if (m.phase === 'play') { ticks++; sum += now - last; worst = Math.max(worst, now - last); if (now - last > 50) over50++; } last = now;
    if (now - t0 > most) { out.push(`time is up at ${m.played / 20}s`); line(); return true; }
    if (m.phase === 'done' || m.closing) return true;
    if (m.phase === 'play' && [600, 1500, 3000, 4500, 6000, 7600, 9000, 10800, 12000].includes(m.played)) { out.push(` ${m.played / 20}s border ${m.halfAt().toFixed(0)}`); line(); }
    if (m.phase === 'play' && m.played % 20 === 0) for (const q of brains()) {
      const n = q.b.player.name, p = q.b.physics, w = still.get(n);
      if (!w || Math.hypot(w.x - p.x, w.z - p.z) + Math.abs(w.y - p.y) > 2 || !m.seat(q.b.player.id)?.up) still.set(n, { x: p.x, y: p.y, z: p.z, t: m.played });
      else if (m.played - w.t === 200 && !(q.r as never as { crate: { n: number } | null }).crate) { const z = q.r as never as { job: { kind: string; why?: string; chest?: { x: number; y: number; z: number }; at: { x: number; h?: number; y?: number; z: number } } | null; open: unknown; bench: unknown; crate: unknown; duel: number }, c = z.job?.chest ?? z.job?.at as never as { x: number; y?: number; z: number } | undefined; out.push(`  STILL ${(m.played / 20).toFixed(0)}s ${n.slice(6)}: ${(p.x - m.ox).toFixed(2)},${(p.y - 64).toFixed(2)},${(p.z - m.oz).toFixed(2)} ${z.job ? `${z.job.kind} ${z.job.why ?? ''} to ${c ? `${(c.x - m.ox).toFixed(0)},${((c.y ?? 64) - 64).toFixed(0)},${(c.z - m.oz).toFixed(0)}` : ''}` : 'idle'}${z.open ? ' open' : ''}${z.bench ? ' bench' : ''}${z.crate ? ' crate' : ''}${z.duel > q.b.ticks ? ' duel' : ''} on ${BLOCKS[q.b.server.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.01), Math.floor(p.z))]?.name.slice(10)} in ${BLOCKS[q.b.server.world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z))]?.name.slice(10)}`);
        const l = (q.r as never as { legs: { path: { x: number; z: number; h: number; how: string; kind: string }[]; at: number; banned: Set<string>; search: unknown } }).legs, i = q.b.input; out.push(`       way ${l.at}/${l.path.length}${l.search ? ' searching' : ''} banned ${l.banned.size}: ${l.path.slice(Math.max(0, l.at - 1), l.at + 4).map((s) => `${s.how}${s.kind[0]} ${s.x - m.ox},${(s.h - 64).toFixed(1)},${s.z - m.oz}`).join(' > ')} keys f${i.forward} s${i.strafe} ${i.jump ? 'jump' : ''} ${i.sneak ? 'sneak' : ''} ground ${p.onGround} wet ${p.inWater} wall ${p.horizontalCollision}`); }
    }
    for (const o of told.splice(0)) out.push(` ${(m.played / 20).toFixed(0)}s ${o.who?.name} ${o.how} ${o.by ? `by ${o.by.name}` : ''}`);
    if (m.phase === 'over' && m.timer === 80) { out.push(` over after ${(m.played / 20).toFixed(0)}s, won by ${m.won.join(' ')}`); line(); }
    return false;
  });
  if (prof) prof.post('Profiler.stop', (_e, r) => writeFileSync(process.env.PROF!, JSON.stringify(r.profile)));
  out.push(`forgot ${[...forgets.values()].reduce((a, b) => a + b, 0)}: ${[...forgets].slice(0, 12).map(([k, n]) => `${k} x${n}`).join('; ')}`);
  out.push(`crates opened ${brains().reduce((n, q) => n + q.r.crates, 0)}, things charmed ${brains().reduce((n, q) => n + q.r.charmed, 0)}, chests ${brains().reduce((n, q) => n + q.r.opened, 0)}`);
  out.push(`${map} ${level} ${mode}: ${((performance.now() - t0) / 1000).toFixed(1)}s, ${ticks} ticks of play, mean ${(sum / ticks).toFixed(2)} ms, longest ${worst.toFixed(0)} ms, over 50 ms ${over50}; searched ${[...m.chests].length}, drops ${JSON.stringify(m.drops.map((d) => d.state))}`);
  writeFileSync(process.env.OUT ?? 'sg.txt', out.join('\n') + '\n');
}, 150_000);
