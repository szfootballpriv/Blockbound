import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { soon } from '../src/mcc/games/index';
import { Ground, flood, codeOf, type Spot } from '../src/mcc/bots/ground';
import { canSeeBox } from '../src/server/pvp';
import type { SurvivalGames } from '../src/mcc/games/survivalGames';

/** Survival Games maps on foot: what cannot be got to, and where one gets in but not out again. MAP, OUT. */
it('sg ways', () => {
  const map = process.env.MAP ?? 'crossroads', out: string[] = [], t0 = performance.now();
  soon.clear();
  const g = mcc({ wait: 0 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'solo', map, rounds: 1 } as never) });
  g.run(400, () => g.match()?.phase === 'count');
  const m = g.match() as SurvivalGames, G = new Ground(g.world, 44, 128, 8, false); G.swims = true; G.harm = 6; G.learn(m.ox - 80, m.oz - 80, m.ox + 79, m.oz + 79);
  const name = (s: { x: number; z: number; h: number; kind?: string } | null) => !s ? 'nowhere' : `${s.x - m.ox},${(s.h - 64).toFixed(1)},${s.z - m.oz}${s.kind && s.kind !== 'floor' ? s.kind[0] : ''}`;
  const starts = m.marks('start').map((q) => G.under(q.x, q.y, q.z)!), far = flood(G, starts[0], 9999, 8);
  starts.forEach((s, i) => { if (!far.has(s)) out.push(`start ${i} ${name(s ?? { x: Math.floor(m.marks('start')[i].x), z: Math.floor(m.marks('start')[i].z), h: m.marks('start')[i].y })} cut off`); });
  const w = g.world;
  for (const c of m.chests) {
    let ok = false, any = '';
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (const s of dx || dz ? G.spots(c.x + dx, c.z + dz) : []) if (s.kind !== 'ladder' && s.h <= c.y + 2 && s.h >= c.y - 2.1 && canSeeBox(w, s.x + 0.5, s.h + 1.62, s.z + 0.5, c.x + 0.5, c.y + 0.9, c.z + 0.5, 0.3, 0.3)) { any = name(s); ok ||= far.has(s); }
    if (!ok) out.push(`chest ${c.x - m.ox},${c.y - 64},${c.z - m.oz} tier ${c.tier} not to be got to${any ? ` (from ${any})` : ' (nowhere to stand)'}`);
  }
  for (const kind of ['table', 'drop'] as const) for (const d of m.marks(kind)) { const s = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => G.under(d.x + x, d.y, d.z + z)).find((q) => q && far.has(q)); if (!s) out.push(`${kind} ${(d.x - m.ox).toFixed(0)},${d.y - 64},${(d.z - m.oz).toFixed(0)} not to be got to`); }
  // Traps: places one gets to, but not back to the start from. (The ways turned round.)
  const back = new Map<number, Spot[]>(), all = far.spots; for (const s of all) for (const e of G.ways(s).edges) { let l = back.get(e.to.n); if (!l) back.set(e.to.n, l = []); l.push(s); }
  const home = new Set<number>([starts[0].n]), q = [starts[0]]; while (q.length) for (const s of back.get(q.pop()!.n) ?? []) if (!home.has(s.n)) { home.add(s.n); q.push(s); }
  const lost = all.filter((s) => !home.has(s.n) && Math.max(Math.abs(s.x - m.ox), Math.abs(s.z - m.oz)) < 76), by = new Map<string, Spot[]>(), seen = new Set<number>(), at = new Map(lost.map((s) => [s.n, s]));
  for (const s of lost) { if (seen.has(s.n)) continue; const group = [s]; seen.add(s.n); for (let i = 0; i < group.length; i++) for (const e of G.ways(group[i]).edges) if (at.has(e.to.n) && !seen.has(e.to.n)) { seen.add(e.to.n); group.push(e.to); } by.set(name(s), group); }
  for (const [k, l] of [...by].sort((x, y) => y[1].length - x[1].length).slice(0, 14)) { const set = new Set(l.map((s) => s.n)), into = all.flatMap((s) => (set.has(s.n) ? [] : G.ways(s).edges.filter((e) => set.has(e.to.n)).map((e) => `${name(s)} ${e.how} ${name(e.to)}`))), xs = l.map((s) => s.x - m.ox), zs = l.map((s) => s.z - m.oz), hs = l.map((s) => s.h - 64); out.push(`trap ${l.length} places x ${Math.min(...xs)}..${Math.max(...xs)} h ${Math.min(...hs)}..${Math.max(...hs)} z ${Math.min(...zs)}..${Math.max(...zs)} entered by ${into.slice(0, 3).join('; ')}`); }
  const sunk = all.filter((s) => s.kind === 'water').length;
  out.push(`${map}: ${all.length} places, ${sunk} in water, ${lost.length} with no way back in ${by.size} traps; farthest ${Math.max(...all.map((s) => far.of(s))).toFixed(0)}; ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  void codeOf;
  writeFileSync(process.env.OUT ?? 'ways.txt', out.join('\n') + '\n');
}, 100_000);
