import type { Rocket } from '../inventory/endItems';
import type { ItemStack } from '../inventory/Inventory';
import { ROCKET, burnTime } from '../player/glide';
import { moveBox, poseHeight } from '../player/physics';
import { DX, DY, DZ } from '../world/signals';
import { MIN_Y } from '../world/constants';
import { IS_SOLID } from '../world/blocks';
import { rayBox } from '../interaction/raycast';
import { clipBlocks } from './arrows';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Thrown } from './thrown';

/**
 * Firework rockets (vanilla FireworkRocketItem and FireworkRocketEntity):
 * set off on the ground, out of a dispenser or a crossbow, or in the hand of
 * somebody gliding, whom they push along. When the powder is spent they go
 * off, which hurts only if there are stars in them.
 */
const HALF = 0.125, TALL = 0.25;
/** The blast of the stars reaches this far. */
const REACH = 5;
const PLAIN: Rocket = { flight: 1 };
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

function make(s: GameServer, of: Rocket | undefined, x: number, y: number, z: number): Thrown {
  const t = s.entities.spawnThrown(ROCKET, x, y, z), r = s.rand;
  t.rocket = { life: 0, until: burnTime((of ?? PLAIN).flight, r), of: of ?? PLAIN };
  t.vx = gauss(r) * 0.001; t.vy = 0.05; t.vz = gauss(r) * 0.001;
  return t;
}

/** Up from a place, for everybody to see. */
export function launch(s: GameServer, of: Rocket, x: number, y: number, z: number): void { make(s, of, x, y, z); }

function spend(s: GameServer, p: ServerPlayer): void {
  if (p.gameMode === 'creative') return;
  p.inventory.removeFromSlot(p.inventory.selected, 1);
  s.markInv(p);
}

/** Lit in the hand: only on open wings (vanilla FireworkRocketItem.use). */
export function lightHeld(s: GameServer, p: ServerPlayer, stack: ItemStack): boolean {
  if (!p.gliding || p.stats.dead || p.gameMode === 'spectator') return false;
  const t = make(s, stack.rocket, p.x, p.y, p.z), f = t.rocket!;
  t.owner = f.rider = p.id;
  p.rockets = p.rockets.filter((at) => at >= s.tickCount - 100);
  p.rockets.push(s.tickCount + f.until + 1);
  p.send({ t: 'boost', ticks: f.until + 1 });
  spend(s, p);
  return true;
}

/** Set off on a block (vanilla FireworkRocketItem.useOn). */
export function setOff(s: GameServer, p: ServerPlayer, stack: ItemStack, x: number, y: number, z: number, face: number): boolean {
  if (p.gliding || p.stats.dead || p.gameMode === 'spectator' || !s.world.isLoadedAt(x, z)) return false;
  const [nx, ny, nz] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
  make(s, stack.rocket, x + 0.5 + nx * 0.65, y + 0.5 + ny * 0.65, z + 0.5 + nz * 0.65).owner = p.id;
  spend(s, p);
  return true;
}

/** Shot: straight on, whichever way it points (vanilla shotAtAngle). */
export function shoot(s: GameServer, of: Rocket | undefined, x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, spread: number, owner: string | null): Thrown {
  const t = make(s, of, x, y, z);
  t.rocket!.straight = true;
  t.owner = owner;
  t.shoot(dx, dy, dz, speed, spread, s.rand);
  return t;
}
/** Out of a dispenser (vanilla: shot at half a block a tick, a little astray). */
export const dispenseRocket = (s: GameServer, at: { x: number; y: number; z: number; d: number }, st: ItemStack): void => {
  shoot(s, st.rocket, at.x + 0.5 + DX[at.d] * 0.7, at.y + 0.5 + DY[at.d] * 0.7, at.z + 0.5 + DZ[at.d] * 0.7, DX[at.d], DY[at.d], DZ[at.d], 0.5, 1, null);
};

/** A tick of one that is burning. */
export function flyRocket(s: GameServer, t: Thrown): void {
  const f = t.rocket!, w = s.world;
  if (f.life === 0) s.sound('entity.firework_rocket.launch', t.x, t.y, t.z, 3);
  if (f.rider !== undefined) {
    const p = s.players.get(f.rider);
    if (!p || p.stats.dead) { t.removed = true; return; }
    t.x = p.x; t.y = p.y; t.z = p.z;
    t.vx = p.motion.x; t.vy = p.motion.y; t.vz = p.motion.z;
  } else {
    const hit = struck(s, t);
    if (hit !== null) { t.x += t.vx * hit; t.y += t.vy * hit; t.z += t.vz * hit; burst(s, t); return; }
    const b = { x: t.x, y: t.y, z: t.z, vx: t.vx, vy: t.vy, vz: t.vz, onGround: false, horizontalCollision: false }, block = clipBlocks(w, t.x, t.y, t.z, t.vx, t.vy, t.vz);
    moveBox(b, HALF, TALL, w, t.vx, t.vy, t.vz, false);
    t.x = b.x; t.y = b.y; t.z = b.z;
    if (block) s.redstone.struck(block.bx, block.by, block.bz, [t.x, t.y, t.z], false);
    // (One with nothing in it but powder only comes to rest there until that is spent.)
    if (block && f.of.stars?.length) { burst(s, t); return; }
    t.vx = b.vx; t.vy = b.vy; t.vz = b.vz;
    if (!f.straight) { const k = b.horizontalCollision ? 1 : 1.15; t.vx *= k; t.vz *= k; t.vy += 0.04; }
  }
  if (t.y < MIN_Y - 64) { t.removed = true; return; }
  if (++f.life > f.until) burst(s, t);
}

/** Whoever it flies into on its next step: how far along that is. */
function struck(s: GameServer, t: Thrown): number | null {
  let best = Infinity;
  for (const e of s.arrowTargets(Math.min(t.x, t.x + t.vx) - 1, Math.min(t.y, t.y + t.vy) - 1, Math.min(t.z, t.z + t.vz) - 1, Math.max(t.x, t.x + t.vx) + 1, Math.max(t.y, t.y + t.vy) + 1, Math.max(t.z, t.z + t.vz) + 1, t.owner)) {
    if (e.id === t.owner && t.rocket!.life < 5) continue;
    const g = e.halfWidth + 0.3, gz = (e.halfDepth ?? e.halfWidth) + 0.3, r = rayBox(t.x, t.y, t.z, t.vx, t.vy, t.vz, e.x - g, e.y - 0.3, e.z - gz, e.x + g, e.y + e.height + 0.3, e.z + gz);
    if (r && r.t <= 1 && r.t < best) best = r.t;
  }
  return best === Infinity ? null : best;
}

function burst(s: GameServer, t: Thrown): void {
  const f = t.rocket!, stars = f.of.stars ?? [], { x, y, z } = t;
  t.removed = true;
  s.told({ t: 'firework', x, y, z, vx: t.vx, vy: t.vy, vz: t.vz, stars }, x, z, 192);
  if (!stars.length) return;
  const most = 5 + stars.length * 2, by = typeof t.owner === 'string' ? s.players.get(t.owner) : undefined;
  const sees = (bx: number, by_: number, bz: number, tall: number): boolean => [0, 0.5].some((k) => { const c = clipBlocks(s.world, x, y, z, bx - x, by_ + tall * k - y, bz - z); return !c || !IS_SOLID[s.world.getBlock(c.bx, c.by, c.bz)]; });
  for (const p of [...s.players.values()]) {
    if (p.stats.dead || p.gameMode === 'spectator') continue;
    const rides = f.rider === p.id, d = Math.hypot(p.x - x, p.y - y, p.z - z);
    if (!rides && (d > REACH || !sees(p.x, p.y, p.z, poseHeight(p.sneaking, p.prone)) || (by && by !== p && !s.pvp))) continue;
    p.stats.lastAttacker = by && by !== p ? by.name : '';
    s.strike(p, rides ? most : most * Math.sqrt((REACH - d) / REACH), 'fireworks', t);
  }
  for (const m of [...s.mobs.mobs.values()]) {
    if (!m.alive) continue;
    const d = Math.hypot(m.x - x, m.y - y, m.z - z);
    if (d > REACH + (m.dragon ? 3 : 0) || !sees(m.x, m.y, m.z, m.height)) continue;
    s.mobs.hurt(m, most * Math.sqrt(Math.max(0, REACH - d) / REACH), { cause: 'fireworks', from: { x, z }, ...(by ? { player: { id: by.id, x: by.x, z: by.z } } : {}) });
  }
}

/** How many rockets may be pushing them, by their own count, which may run so many ticks behind. */
export const pushing = (s: GameServer, p: ServerPlayer, late: number): number => (p.rockets.length ? p.rockets.reduce((n, until) => n + (until + late >= s.tickCount ? 1 : 0), 0) : 0);
