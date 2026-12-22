import { it } from 'vitest';
import { duel, swinger } from '../tests/unit/duel';
import { BOT_LEVELS, PRESETS } from '../src/pvp/kit';
import { ARENAS } from '../src/pvp/arena';
/** Each level against a plain fighter that always aims true and hits at full strength (a surer aim than any person has) but knows no tricks. */
it('swinger', () => {
  for (const kit of ['Sword', 'Axe & Shield']) for (const l of BOT_LEVELS) {
    let won = 0, blocked = 0, taken = 0, dealt = 0, crits = 0, hp = 0; const N = 12;
    for (let n = 0; n < N; n++) {
      const d = duel({ ...PRESETS.find((p) => p.name === kit)!.gear, axe: 'none', rounds: 1, arena: ARENAS[n % 3] }, swinger(), l, 60 + n);
      const s = d.server.strike.bind(d.server); d.server.strike = (...a) => { const r = s(...a); if (a[0] === d.b.player && r.blocked) blocked++; return r; };
      const ev = d.server.playerSync.event.bind(d.server.playerSync); d.server.playerSync.event = (p, e) => { if (e === 'crit' && p === d.a.player) crits++; ev(p, e); };
      d.run(4000, () => d.match.state.phase === 'done');
      if (d.match.state.winner === 'b') { won++; hp += d.b.player.stats.health; } taken += d.match.tally.a.hits; dealt += d.match.tally.b.hits;
    }
    console.log(`SW ${kit} ${l}: won ${won}/${N} with ${(hp / Math.max(1, won)).toFixed(1)} hp left, dealt ${(dealt / N).toFixed(1)}, taken ${(taken / N).toFixed(1)}, blocked ${(blocked / N).toFixed(1)}, crits ${(crits / N).toFixed(1)}`);
  }
});
