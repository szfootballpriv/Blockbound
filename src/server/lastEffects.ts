import * as B from '../world/blocks';
import { AIR } from '../world/blocks';
import type { EffectId } from '../inventory/items';
import { MAX_CRAMMING } from './mobs/manager';
import { gust } from './wind';
import { sturdyTop } from '../world/rules';
import type { GameServer } from './GameServer';

/** Whoever an effect has hold of: where their feet are, and how tall they stand. */
interface Bearer { x: number; y: number; z: number; height: number; has(id: EffectId): boolean; player?: boolean }

/** A blow to someone infested lets silverfish out of them, one time in ten (vanilla InfestedMobEffect). */
export function stirs(s: GameServer, b: Bearer): void {
  if (!b.has('infested') || s.rand() > 0.1) return;
  for (let n = 1 + Math.floor(s.rand() * 2); n > 0; n--) {
    const yaw = s.rand() * Math.PI * 2, m = s.mobs.spawn('silverfish', b.x, b.y + b.height / 2, b.z, yaw);
    m.vx = -Math.sin(yaw) * 0.3; m.vy = 0.45; m.vz = -Math.cos(yaw) * 0.3;
    s.sound('entity.silverfish.hurt', b.x, b.y + b.height / 2, b.z);
  }
}

/** What someone's effects do as they die: slimes, webs or a burst of wind (vanilla OozingMobEffect, WeavingMobEffect, WindChargedMobEffect). */
export function lastBreath(s: GameServer, b: Bearer): void {
  if (b.has('oozing')) {
    // Two of them, unless as many stand there as may be packed together.
    const most = MAX_CRAMMING, near = [...s.mobs.touching(b.x - 2, b.y - 2, b.z - 2, b.x + 2, b.y + 2, b.z + 2)].filter((m) => m.type === 'slime' && m.alive).length;
    for (let n = Math.min(2, most - near); n > 0; n--) s.mobs.setSlimeSize(s.mobs.spawn('slime', b.x, b.y + 0.5, b.z, s.rand() * Math.PI * 2), 2);
  }
  if (b.has('weaving') && (b.player || s.mobs.griefing)) {
    const most = 2 + Math.floor(s.rand() * 2), done = new Set<string>(), w = s.world, r = () => Math.floor(s.rand() * 3) - 1;
    for (let i = 0; i < 15 && done.size < most; i++) {
      const x = Math.floor(b.x) + r(), y = Math.floor(b.y) + r(), z = Math.floor(b.z) + r(), id = w.getBlockOr(x, y, z, B.STONE);
      if (done.has(`${x},${y},${z}`) || !(id === AIR || B.IS_REPLACEABLE[id]) || !sturdyTop(w.getBlockOr(x, y - 1, z, AIR))) continue;
      done.add(`${x},${y},${z}`);
      w.setBlock(x, y, z, B.COBWEB);
      s.sound('block.cobweb.place', x + 0.5, y + 0.5, z + 0.5);
    }
  }
  if (b.has('wind_charged')) gust(s, { x: b.x, y: b.y + b.height / 2, z: b.z, radius: 3 + s.rand() * 2 });
}
