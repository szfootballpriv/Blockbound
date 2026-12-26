import { PLAYER_WIDTH, poseHeight } from '../player/physics';
import type { FallingBlock } from './entities';
import type { GameServer } from './GameServer';

/** An anvil or a spike lands on everything alive in its cell (vanilla FallingBlockEntity.causeFallDamage). */
export function crush(server: GameServer, e: FallingBlock, damage: number): void {
  const cause = e.hurts ? 'fallingStalactite' : 'fallingAnvil';
  const hit = (t: { x: number; y: number; z: number }, half: number, high: number) =>
    Math.abs(t.x - e.x) < half + 0.49 && Math.abs(t.z - e.z) < half + 0.49 && t.y < e.y + 0.98 && t.y + high > e.y;
  for (const p of server.players.values()) if (!p.stats.dead && hit(p, PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone))) server.strike(p, damage, cause);
  for (const m of [...server.mobs.mobs.values()]) if (m.alive && hit(m, m.width / 2, m.height)) server.mobs.hurt(m, damage, { cause });
}
