import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mcc } from './mccRig';
import { GAMES } from '../../src/mcc/games';
import { flood } from '../../src/mcc/bots/legs';
import type { BattleBox } from '../../src/mcc/games/battleBox';

const MAPS = GAMES.battle_box.maps.map((m) => m.id), OUT = process.env.BOX_OUT;

// (The user, 27 Dec: "battle box has good variety but no depth", "you need much more diversity in maps".)
describe('Battle Box arenas', () => {
  it.each(MAPS)('%s: fair to both sides, three floors or more, and every place leads on to the wool', (map) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map, rounds: 3 }) })).toBeNull();
    g.run(3);
    const m = g.match() as BattleBox, [cx, wool, cz] = m.square[4];
    (m as unknown as { openGates(z?: string): void }).openGates(); (m as unknown as { openGates(z?: string): void }).openGates('lid');
    m.arena.clear();
    const t0 = performance.now(), all = [0, 1].map((of) => {
      const line = m.marks('line').find((q) => q.of === of)!, sign = of ? -1 : 1, from = m.arena.under(line.x, line.y, line.z)!;
      expect(from).toBeTruthy();
      return { from, far: flood(m.arena, from, 400, 4), names: (f: ReturnType<typeof flood>) => f.spots.filter((o) => o.kind === 'floor').map((o) => `${(o.x - cx) * sign},${o.h},${(o.z - cz) * sign}`).sort() };
    }), ms = performance.now() - t0;
    const places = all[0].names(all[0].far), levels = new Map<number, number>();
    for (const s of all[0].far.spots) levels.set(Math.round(s.h), (levels.get(Math.round(s.h)) ?? 0) + 1);
    const top = m.arena.under(cx + 0.5, wool + 1, cz + 0.5)!, back = all[0].far.spots.filter((s) => m.arena.ways(s).edges.length === 0).map((s) => `${s.x - cx},${s.h - 65},${s.z - cz}`);
    const traps = all[0].far.spots.filter((_, i) => i % 7 === 0).filter((s) => !flood(m.arena, s, 400, 4).has(top)).map((s) => `${s.x - cx},${s.h - 65},${s.z - cz}`);
    // How wide the floors lie over each other: places with another one at least three above or below.
    const columns = new Map<string, number[]>(); for (const s of all[0].far.spots) { const k = `${s.x},${s.z}`, l = columns.get(k) ?? []; l.push(s.h); columns.set(k, l); }
    const over = [...columns.values()].filter((l) => Math.max(...l) - Math.min(...l) >= 3).length / columns.size;
    const potions = m.marks('potion').map((p) => m.arena.under(p.x, p.y, p.z)).map((s) => !!s && all.every((q) => q.far.has(s)));
    if (OUT) writeFileSync(`${OUT}/box-${map}.txt`, `${map}: ${places.length} places, ${ms.toFixed(0)} ms, wool ${all.map((q) => q.far.of(top).toFixed(0)).join('/')} steps away, over each other ${(over * 100).toFixed(0)}%, potions ${potions}, farthest ${Math.max(...all[0].far.spots.map((s) => all[0].far.of(s))).toFixed(0)}\n  heights ${[...levels].sort((x, y) => x[0] - y[0]).filter(([, n]) => n > 25).map(([h, n]) => `${h - 65}:${n}`).join(' ')}\n  no way on ${back.slice(0, 12).join(' | ')}\n  traps ${traps.length}: ${traps.slice(0, 20).join(' | ')}\n`);
    expect(places).toEqual(all[1].names(all[1].far));
    expect(places.length).toBeGreaterThan(1900);
    expect([...levels].filter(([, n]) => n > 60).length).toBeGreaterThanOrEqual(3);
    expect(over).toBeGreaterThan(0.1);
    expect(all.map((q) => q.far.has(top))).toEqual([true, true]);
    expect(Math.abs(all[0].far.of(top) - all[1].far.of(top))).toBeLessThan(1);
    expect(potions).toEqual([true, true]);
    expect(back).toEqual([]); expect(traps).toEqual([]);
  }, 60_000);
});
