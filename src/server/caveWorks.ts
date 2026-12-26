import { heartBeat } from './newcomers';
import * as B from '../world/blocks';
import { PLAYER_WIDTH } from '../player/physics';
import type { SoundName } from '../audio/names';
import type { CaveHost } from './caveLife';
import type { GroveHost } from './groveLife';
import type { GameServer, ServerPlayer } from './GameServer';
import { wetSource } from '../world/growths';

/** What the things of caves (caveLife.ts) do to whoever is about, on a whole server. */
export function caveHost(s: GameServer): CaveHost {
  return {
    sound: (name, x, y, z, volume, pitch) => s.sound(name as SoundName, x, y, z, volume, pitch),
    drop: (x, y, z, hurts) => { s.quietly([{ x, y, z }], () => { const e = s.entities.startFalling(x, y, z); if (e) e.hurts = hurts; }); },
    stoodOn: (x, y, z, high) => {
      const on = (o: { x: number; y: number; z: number; onGround: boolean }, half: number) => o.onGround && Math.abs(o.y - y - 1) < 1 - high + 0.05 && Math.abs(o.x - x - 0.5) < half + 0.5 && Math.abs(o.z - z - 0.5) < half + 0.5;
      for (const p of s.players.values()) if (!p.stats.dead && !p.flying && p.gameMode !== 'spectator' && on(p, PLAYER_WIDTH / 2)) return true;
      if (s.mobs.griefing) for (const m of s.mobs.mobs.values()) if (m.alive && on(m, m.width / 2)) return true;
      return false;
    },
    powered: (x, y, z) => s.redstone.powered(x, y, z),
    geyser: (x, y, z, deep) => {
      // Up goes whatever is over it, the harder the less water it has to lift.
      const up = 1.35 - deep * 0.1, over = (o: { x: number; y: number; z: number }, half: number) => Math.abs(o.x - x - 0.5) < half + 0.5 && Math.abs(o.z - z - 0.5) < half + 0.5 && o.y >= y + 0.9 && o.y < y + deep + 2.5;
      for (const p of s.players.values()) if (!p.stats.dead && !p.flying && p.gameMode !== 'spectator' && over(p, PLAYER_WIDTH / 2)) s.fling(p, 0, up, 0);
      for (const m of s.mobs.mobs.values()) if (m.alive && over(m, m.width / 2)) m.vy = Math.max(m.vy, up);
      for (const e of s.entities.items.values()) if (over(e, 0.125)) e.vy = Math.max(e.vy, up * 0.8);
      s.fxAt('geyser', x + 0.5, y + 1 + deep, z + 0.5, deep);
      s.sound('block.bubble_column.upwards_inside', x + 0.5, y + 1 + deep, z + 0.5, 1.2, 0.8 + s.rand() * 0.3);
    },
    shatter: (x, y, z, id) => s.breakFx(x, y, z, id),
  };
}

/** What the plants of groveLife.ts need of it. */
export function groveHost(s: GameServer): GroveHost {
  return {
    sound: (name, x, y, z, volume, pitch) => s.sound(name as SoundName, x, y, z, volume, pitch),
    drop: (x, y, z, item, count) => { s.entities.popResource(x, y, z, { item, count }); },
    beats: (x, y, z) => heartBeat(s, x, y, z),
    night: () => { const t = ((s.sim.time.day % 24000) + 24000) % 24000; return t >= 12600 && t < 23401; }, // vanilla 26: creaking and eyeblossoms, 12600 to 23401
  };
}

/** Damage to who came down on the tip of a stalagmite after falling so far (vanilla PointedDripstoneBlock.fallOn). */
export function impaled(s: GameServer, x: number, y: number, z: number, fell: number): number {
  const t = B.stOf(s.world.getBlockOr(Math.floor(x), Math.floor(y - 0.2), Math.floor(z), B.AIR), 'spike');
  return t?.way === 'up' && t.part === 'tip' ? Math.max(0, Math.ceil((fell + 2.5 - 3) * 2)) : 0;
}

/** Each tick of somebody on foot: what gives way under them, and once a second what they breathe over a spring of sulfur. */
export function treadCaves(s: GameServer, p: ServerPlayer): void {
  const w = s.world;
  if (p.onGround && !p.flying && p.riding === null) s.sim.caves.underfoot(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z), p.y);
  if (s.tickCount % 20 !== 0 || p.gameMode === 'creative') return;
  const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z);
  if (w.getBlockOr(x, y, z, B.AIR) === B.WITHER_ROSE && s.difficulty !== 'peaceful') p.stats.addEffect('wither', 40, 0);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 1; dy >= -6; dy--) {
    const t = B.stOf(w.getBlockOr(x + dx, y + dy, z + dz, B.AIR), 'potent');
    if (!t || t.state === 'dry') continue;
    // The gas lies on the water, no more than three blocks over it.
    let top = y + dy + 1;
    while (wetSource(w.getBlockOr(x + dx, top, z + dz, B.AIR)) && top < y + dy + 6) top++;
    if (p.y <= top + 3 && p.y >= top - 2) { p.stats.addEffect('nausea', 140, 0); return; }
  }
}
