import * as B from '../world/blocks';
import type { World } from '../world/World';
import { fitsPose, PLAYER_WIDTH } from '../player/physics';
import type { Mob } from './mobs/Mob';

const { AIR, FLUID_KIND } = B;

/**
 * Room to stand next to a mount (vanilla getDismountLocationForPassenger):
 * its right, its left, behind or in front, on ground at most a block up or
 * two down; failing that, where the mount itself stands.
 */
export function besideMount(w: World, m: Mob): { x: number; y: number; z: number } {
  if (m.def.craft) return besideCraft(w, m);
  if (m.type.endsWith('minecart')) return besideCart(w, m);
  if (m.type === 'happy_ghast') { const y = m.y + m.height; if (fitsPose(w, { x: m.x, y, z: m.z }, false)) return { x: m.x, y, z: m.z }; } // vanilla: on its back
  const off = (m.width + PLAYER_WIDTH + 1e-3) / 2;
  const by = Math.floor(m.y);
  for (const turn of [-Math.PI / 2, Math.PI / 2, Math.PI, 0, -Math.PI * 0.75, Math.PI * 0.75, -Math.PI / 4, Math.PI / 4]) {
    const dx = -Math.sin(m.yaw + turn), dz = -Math.cos(m.yaw + turn), k = off / Math.max(Math.abs(dx), Math.abs(dz));
    const x = m.x + dx * k, z = m.z + dz * k, bx = Math.floor(x), bz = Math.floor(z);
    for (let y = by + 1; y >= by - 2; y--) {
      const o = w.getBlockOr(bx, y, bz, B.BEDROCK) * 6;
      if (Number.isNaN(B.COLLISION[o])) continue;
      const top = B.COLLISION[o + 4];
      if (fitsPose(w, { x, y: y + top, z }, false)) return { x, y: y + top, z };
      break;
    }
  }
  return { x: m.x, y: m.y, z: m.z };
}

/** Where one gets out of a cart: beside it, across the track first (vanilla AbstractMinecart.getDismountLocationForPassenger); on top of it where there is no room. */
function besideCart(w: World, m: Mob): { x: number; y: number; z: number } {
  const bx = Math.floor(m.x), by = Math.floor(m.y), bz = Math.floor(m.z), across = Math.abs(Math.sin(m.yaw)) < 0.7 ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const dy of [0, 1, -1]) for (const far of [1, 0]) for (const [dx, dz] of far ? across : [...across.slice(0, 2).flatMap(([a, b]) => across.slice(2).map(([c, d]) => [a + c, b + d]))]) {
    const x = bx + dx, y = by + dy, z = bz + dz, id = w.getBlockOr(x, y - 1, z, B.BEDROCK), top = Number.isNaN(B.COLLISION[id * 6]) ? 0 : B.COLLISION[id * 6 + 4], own = B.COLLISION[w.getBlockOr(x, y, z, B.BEDROCK) * 6 + 4];
    const foot = !Number.isNaN(own) && own <= 0.5 ? y + own : top > 0 ? y - 1 + top : null;
    if (foot === null || Math.abs(foot - m.y) > 1.2) continue;
    const to = { x: x + 0.5, y: foot, z: z + 0.5 };
    if (fitsPose(w, to, false)) return to;
  }
  return { x: m.x, y: m.y + m.height, z: m.z };
}

/**
 * Where one gets out of a boat: on dry ground within a stride of its hull,
 * the nearest to the seat there is; else on top of it, where the hatch is;
 * else in the water next to it.
 */
function besideCraft(w: World, m: Mob): { x: number; y: number; z: number } {
  const d = m.def.craft!, out = d.beam / 2 + PLAYER_WIDTH / 2 + 0.05;
  const at = (side: number, back: number) => ({ x: m.x + Math.cos(m.yaw) * side + Math.sin(m.yaw) * back, z: m.z - Math.sin(m.yaw) * side + Math.cos(m.yaw) * back });
  const spots: [number, number][] = [];
  for (const more of [0, 0.7]) {
    for (const back of [0, -0.3, 0.3]) for (const side of [out + more, -out - more]) spots.push([side, back * d.length]);
    spots.push([0, -d.length / 2 - 0.4 - more], [0, d.length / 2 + 0.4 + more]);
  }
  for (const [side, back] of spots) {
    const { x, z } = at(side, back), bx = Math.floor(x), bz = Math.floor(z);
    for (let y = Math.floor(m.y + d.deck) + 1; y >= Math.floor(m.y) - 1; y--) {
      const id = w.getBlockOr(bx, y, bz, B.BEDROCK);
      if (FLUID_KIND[id] || FLUID_KIND[w.getBlockOr(bx, y + 1, bz, AIR)]) break; // that would be overboard
      const o = id * 6;
      if (Number.isNaN(B.COLLISION[o])) continue;
      const to = { x, y: y + B.COLLISION[o + 4], z };
      if (fitsPose(w, to, false)) return to;
      break;
    }
  }
  const top = { x: m.x, y: m.y + d.deck, z: m.z };
  if (fitsPose(w, top, false)) return top;
  for (const [side, back] of spots) { const to = { ...at(side, back), y: m.y + 0.2 }; if (fitsPose(w, to, false)) return to; }
  return { x: m.x, y: m.y, z: m.z };
}
