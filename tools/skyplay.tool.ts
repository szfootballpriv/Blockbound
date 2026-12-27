import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { soon } from '../src/mcc/games/index';
import type { SkyBattle } from '../src/mcc/games/skyBattle';
import type { RaiderBrain } from '../src/mcc/bots/raider';

/** How rounds of Sky Battle between bots go: chests, bridges, who goes how and when, and how long it takes. MAP, LEVEL, MODE, R. */
it('sky play', () => {
  const map = process.env.MAP ?? 'blossom', level = (process.env.LEVEL ?? 'normal') as 'normal', mode = process.env.MODE ?? 'solo', out: string[] = [], t0 = performance.now(); let ticks = 0, worst = 0;
  soon.clear();
  const g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'sky_battle', mode, map, rounds: Number(process.env.R ?? 1), level } as never) });
  g.run(2);
  const m = g.match() as SkyBattle;
  m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  let round = 0; const hist = new Map<string, string[]>(); const told: { who?: { name: string }; by?: { name: string }; how?: string }[] = []; const say = m.news.bind(m); (m as unknown as { news: (o: { what: string }, to?: unknown) => void }).news = (o, to) => { if (o.what === 'out') told.push(o as never); say(o as never, to as never); }; const brains = () => g.hub.botsOf(m).map((b) => ({ b, r: (b as never as { brain: RaiderBrain }).brain }));
  const where = (b: { physics: { x: number; y: number; z: number } }) => `${(b.physics.x - m.ox).toFixed(0)},${b.physics.y.toFixed(0)},${(b.physics.z - m.oz).toFixed(0)}`;
  const line = () => { for (const { b, r } of brains()) { const s = m.seat(b.player.id); out.push(`   ${b.player.name.slice(6).padEnd(9)} ${s?.up ? 'up ' : 'out'} at ${where(b).padEnd(12)} chests ${r.opened} bridges ${r.bridges} kills ${s?.kills} hp ${b.stats.health.toFixed(0)} wears ${(b.inventory.armor ?? []).map((o) => o?.item.slice(11).replace(/_.*/, '')[0] ?? '-').join('')} has ${b.inventory.slots.slice(0, 9).map((o) => o?.item.slice(11) ?? '-').join(' ')}`); } };
  let last = performance.now();
  g.run(20 * 60 * 20, () => {
    const now = performance.now(); if (m.phase === 'play') { ticks++; worst = Math.max(worst, now - last); } last = now;
    if (now - t0 > 55000) { out.push('time is up'); line(); return true; }
    if (m.phase === 'done' || m.closing) return true;
    if (m.phase === 'play' && round !== m.round) { round = m.round; out.push(`round ${round}`); }
    if (m.phase === 'play' && [600, 1500, 3000, 4500].includes(m.played)) { out.push(` ${m.played / 20}s border ${m.halfAt().toFixed(0)}`); line(); }
    if (m.phase === 'play') for (const { b, r } of brains()) { const x = r as unknown as { duel: number; job: { kind: string; why?: string } | null; legs: { building: boolean; flight: unknown; run: unknown; path: unknown[] }; open: unknown; back: number }, h = hist.get(b.player.name) ?? []; hist.set(b.player.name, h); if (!b.dead) h.push(`${where(b)}${b.physics.onGround ? '' : '^'} ${x.duel > b.ticks ? 'duel' : x.open ? 'chest' : x.back > b.ticks ? 'back' : x.legs.building ? 'build' : x.job ? x.job.kind + (x.job.why ?? '') : 'idle'}${x.legs.flight ? ' jump' : ''} f${b.input.forward}s${b.input.strafe ?? ''}${b.input.sneak ? ' sneak' : ''}${b.input.sprint ? ' sprint' : ''} v${(b.physics.x - m.ox).toFixed(2)},${(b.physics.z - m.oz).toFixed(2)} at ${(x.legs as unknown as { at: number }).at}: ${(x.legs.path as { x: number; z: number; h: number; how: string; kind: string }[]).slice(Math.max(0, (x.legs as unknown as { at: number }).at - 1), (x.legs as unknown as { at: number }).at + 4).map((s) => `${s.how}${s.kind === 'gap' ? '*' : ''} ${s.x - m.ox},${s.h},${s.z - m.oz}`).join(' > ')}`); if (h.length > 60) h.shift(); }
    for (const o of told.splice(0)) { const s = m.inIt.find((q) => q.name === o.who?.name), b = s && m.body(s); out.push(` ${(m.played / 20).toFixed(0)}s ${o.who?.name} ${o.how} ${o.by ? `by ${o.by.name}` : ''} ${b ? '' : ''}`); if (process.env.WHY && o.how !== 'killed') { const h = hist.get(o.who!.name) ?? []; let k = h.length - 1; while (k > 0 && /\^/.test(h[k])) k--; out.push(...h.slice(Math.max(0, k - 8), k + 6).map((l) => `        ${l}`)); } }
    if (m.phase === 'over' && m.timer === 80) out.push(` over after ${(m.played / 20).toFixed(0)}s, won by ${m.won.join(' ')}`);
    return false;
  });
  out.push(`${map} ${level} ${mode}: ${((performance.now() - t0) / 1000).toFixed(1)}s, ${ticks} ticks of play, longest tick ${worst.toFixed(0)} ms`);
  writeFileSync(process.env.OUT ?? 'sky.txt', out.join('\n') + '\n');
}, 100_000);
