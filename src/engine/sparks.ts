import type { ServerMessage } from '../game/protocol';
import { blockByName } from '../world/blocks';
import { Particles } from './Particles';

type Msg = Extract<ServerMessage, { t: 'particle' }>;
/** Never more than this at a time, however many a command asks for. */
const MOST = 2000;
const normal = (): number => { let u = 0; while (u === 0) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * Math.random()); };

/**
 * What `/particle` shows (vanilla ClientPacketListener.handleParticleEvent):
 * with a count of 0 a single one going the way of `delta`, otherwise so many
 * of them scattered over `delta`, each with a push of its own.
 */
export function showSparks(p: Particles, m: Msg): void {
  if (m.count === 0) { one(p, m, m.x, m.y, m.z, m.dx * m.speed, m.dy * m.speed, m.dz * m.speed); return; }
  for (let i = 0; i < Math.min(MOST, m.count); i++) one(p, m, m.x + normal() * m.dx, m.y + normal() * m.dy, m.z + normal() * m.dz, normal() * m.speed, normal() * m.speed, normal() * m.speed);
}

function one(p: Particles, m: Msg, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
  const colour = m.colour ? parseInt(m.colour.slice(1), 16) : undefined;
  switch (m.kind) {
    case 'ash': case 'white_ash': case 'crimson_spore': case 'warped_spore': p.mote(m.kind, x, y, z); break;
    case 'angry_villager': p.angry(x, y, z); break;
    case 'happy_villager': p.happy(x, y, z); break;
    case 'block': { const b = m.block ? blockByName(m.block) : undefined; if (b) p.crumbs(x, y, z, b.id, 1); break; }
    case 'bubble': p.bubble(x, y, z); break;
    case 'cloud': case 'poof': p.poof(x, y, z, vx, vy, vz); break;
    case 'crit': case 'enchanted_hit': p.crit(x, y, z, vx, vy, vz); break;
    case 'damage_indicator': p.crit(x, y, z, vx, vy, vz, true); break;
    case 'dripping_honey': p.honey(x, y, z); break;
    case 'dust': p.dust(x, y, z, colour, m.scale); break;
    case 'effect': p.effect(x, y, z, colour ?? 0xffffff); break;
    case 'enchant': p.glyph(x, y, z, vx, vy, vz); break;
    case 'explosion': p.explosion(x, y, z, 1, false); break;
    case 'explosion_emitter': p.explosion(x, y, z, 4, true); break;
    case 'flame': p.flame(x, y, z, vx, vy, vz); break;
    case 'soul_fire_flame': p.flame(x, y, z, vx, vy, vz, true); break;
    case 'heart': p.heart(x, y, z); break;
    case 'lava': p.lavaPop(x, y, z); break;
    case 'note': p.note(x, y, z); break;
    case 'portal': p.portal(x, y, z, vx, vy, vz); break;
    case 'smoke': p.smoke(x, y, z, vx, vy, vz); break;
    case 'large_smoke': p.smoke(x, y, z, vx, vy, vz, true); break;
    case 'soul': p.soul(x, y, z, vx, vz); break;
    case 'splash': p.spray(x, y, z, vx, vy + 0.1, vz); break;
    case 'sweep_attack': p.sweep(x, y, z); break;
  }
}
