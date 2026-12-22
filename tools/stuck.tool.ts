import { it } from 'vitest';
import { duel } from '../tests/unit/duel';
import { PRESETS, type BotLevel } from '../src/pvp/kit';
import { ARENAS } from '../src/pvp/arena';
import { getBlock } from '../src/world/blocks';
it('stuck', () => {
  const gear = PRESETS.find((p) => p.name === process.env.KIT)!.gear, [a, b] = process.env.PAIR!.split(',') as BotLevel[];
  for (let n = 0; n < Number(process.env.ROUNDS ?? 6); n++) {
    const d = duel({ ...gear, rounds: 1, arena: ARENAS[n % 3] }, a, b, 100 + n), over = () => d.match.state.phase !== 'fight' && d.match.state.phase !== 'countdown';
    d.run(Number(process.env.T ?? 2400), over);
    if (over()) continue;
    for (let k = 0; k < 6; k++) {
      d.run(20 + k * 7, over);
      console.log(n, d.server.tickCount, [[d.a, d.brainA], [d.b, d.brainB]].map(([c, br]: any) => {
        const p = c.physics, at = (dy: number) => getBlock(d.world.getBlock(Math.floor(p.x), Math.floor(p.y + dy), Math.floor(p.z))).name.slice(11);
        const bl = br.senses.belief(c.ticks);
        return `${br.doing} (${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}) in ${at(0.01)}/${at(-0.1)} hp ${c.stats.health.toFixed(0)}+${c.stats.absorption ?? 0} food ${c.stats.food} yaw ${c.yaw.toFixed(2)} f${c.input.forward} s${c.input.strafe} j${+c.input.jump} eat ${c.interaction.eating} held ${c.inventory.slots[c.inventory.selected]?.item.slice(11)} dead ${c.dead} arrows ${c.inventory.slots[9]?.count} stale ${bl?.stale} view ${bl?.inView} trick ${JSON.stringify(br.trick)} poured ${JSON.stringify(br.poured)}`;
      }).join('\n     '));
    }
    break;
  }
});
