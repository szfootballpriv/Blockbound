import { it } from 'vitest';
import { GameServer, createServerPlayer } from '../src/server/GameServer';
import { flatWorld } from '../tests/unit/helpers';
import { S } from '../tests/unit/fighters';
import * as B from '../src/world/blocks';

/** What Stage 7 costs a tick: monsters with and without enchanted gear and effects, brewing stands, orbs and clouds. */
it('magic', () => {
  const time = (label: string, fill: (s: GameServer, i: number) => void, n: number, ticks = 600) => {
    const server = new GameServer(flatWorld(5, 64), { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' });
    server.mobs.spawning = false;
    server.setDayTime(18000);
    const p = createServerPlayer({ id: 'a', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => undefined });
    server.addPlayer(p);
    for (let i = 0; i < n; i++) fill(server, i);
    for (let i = 0; i < 40; i++) server.tick();
    const took: number[] = [];
    for (let i = 0; i < ticks; i++) { const t = performance.now(); server.tick(); took.push(performance.now() - t); }
    took.sort((a, b) => a - b);
    console.log(`${label}: median ${took[ticks >> 1].toFixed(2)}, 99% ${took[Math.floor(ticks * 0.99)].toFixed(2)}, worst ${took[ticks - 1].toFixed(2)} ms`);
  };
  const at = (i: number) => [(i % 20) * 3 - 30, Math.floor(i / 20) * 3 - 20] as const;
  const zombie = (fine: boolean) => (s: GameServer, i: number) => {
    const [x, z] = at(i), m = s.mobs.spawn('zombie', x + 0.5, 64, z + 0.5)!;
    const ench = fine ? { ench: { protection: 3, thorns: 1, unbreaking: 2 } } : {};
    for (const [slot, k] of [['head', 'helmet'], ['chest', 'chestplate'], ['legs', 'leggings'], ['feet', 'boots']] as const) m.setEquip(slot, { ...S(`iron_${k}`), ...ench });
    if (fine) { m.addEffect('regeneration', 99999); m.addEffect('strength', 99999); m.addEffect('speed', 99999); }
  };
  time('nothing', () => undefined, 0);
  time('150 zombies in plain iron', zombie(false), 150);
  time('150 zombies in enchanted iron with three effects each', zombie(true), 150);
  time('200 brewing stands at work', (s, i) => {
    const [x, z] = at(i);
    s.world.setBlock(x, 64, z, B.BREWING_STAND);
    const b = s.blockEntities.standAt(x, 64, z)!;
    b.items = [S('water_potion'), S('water_potion'), S('water_potion'), S('nether_wart', 64), S('blaze_powder', 64)];
  }, 200);
  time('300 orbs lying about', (s, i) => { const [x, z] = at(i % 200); s.entities.dropXp(x + 0.5 + (i % 3), 65, z + 0.5, 3 + (i % 5)); }, 300);
  time('30 lingering clouds', (s, i) => { const [x, z] = at(i * 5); s.entities.spawnCloud('blockbound:lingering_poison_potion', x, 64, z, null); }, 30, 300);
}, 120000);
