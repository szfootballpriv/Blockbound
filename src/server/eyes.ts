import { OVERWORLD } from '../world/dimensions';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Thrown } from './thrown';

/**
 * Eyes of ender that are thrown (vanilla EnderEyeItem and EyeOfEnder): one
 * rises, goes a little way towards the nearest stronghold, hangs there and
 * drops, or in one of five times breaks.
 */
const EYE = 'blockbound:ender_eye';
const FLIES = 80;
export interface Seeking { x: number; y: number; z: number; life: number; /** It will not break. */ whole: boolean }

/** Whose eye is still being told the way. */
const asking = new WeakSet<ServerPlayer>();

/** Thrown from the hand; nothing happens where there is no stronghold to be found. */
export function throwEye(s: GameServer, p: ServerPlayer): boolean {
  if (p.stats.dead || p.gameMode === 'spectator' || asking.has(p) || s.world.dimension.id !== OVERWORLD.id) return false;
  const free = p.gameMode === 'creative', { seed, version, explored } = s.land;
  // It is out of the hand at once, and comes back if there is nowhere to go.
  if (!free) { p.inventory.removeFromSlot(p.inventory.selected, 1); s.markInv(p); }
  const back = () => {
    asking.delete(p);
    if (free) return;
    const eye = { item: EYE, count: 1 };
    if (s.players.get(p.id) === p && !p.stats.dead) { if (p.inventory.addStack(eye) > 0) s.throwItem(p, eye); s.markInv(p); }
    else s.entities.spawnItem(p.x, p.y + 0.5, p.z, eye);
  };
  asking.add(p);
  void import('./commands/locating').then(({ searchStructure }) => {
    s.commands.later((function* () {
      const search = searchStructure(OVERWORLD.id, { seed, version: version!, explored }, 'stronghold', Math.floor(p.x), Math.floor(p.z));
      let r = search.next();
      while (!r.done) { yield; r = search.next(); }
      if (!r.value || s.players.get(p.id) !== p || p.stats.dead) { back(); return; }
      asking.delete(p);
      send(s, p, r.value[0] + 0.5, r.value[1] ?? 0, r.value[2] + 0.5);
    })());
  }).catch((e) => { console.error(e); back(); });
  return true;
}

function send(s: GameServer, p: ServerPlayer, x: number, y: number, z: number): void {
  const t = s.entities.spawnThrown(EYE, p.x, p.y + 0.9, p.z), dx = x - t.x, dz = z - t.z, far = Math.hypot(dx, dz);
  // (vanilla signalTo: from afar, up and twelve blocks on; from near, right there.)
  t.eye = { ...(far > 12 ? { x: t.x + dx / far * 12, y: t.y + 8, z: t.z + dz / far * 12 } : { x, y, z }), life: 0, whole: s.rand() >= 0.2 };
  t.owner = p.id;
  s.sound('entity.ender_eye.launch', p.x, p.y, p.z, 1, 0.33 + s.rand() * 0.17);
}

/** A tick of its way (vanilla EyeOfEnder.tick and updateDeltaMovement). */
export function flyEye(s: GameServer, t: Thrown): void {
  const e = t.eye!;
  t.x += t.vx; t.y += t.vy; t.z += t.vz;
  const dx = e.x - t.x, dz = e.z - t.z, far = Math.hypot(dx, dz), was = Math.hypot(t.vx, t.vz);
  let go = was + (far - was) * 0.0025, up = t.vy;
  if (far < 1) { go *= 0.8; up *= 0.8; }
  const to = t.y - t.vy < e.y ? 1 : -1;
  t.vx = far > 1e-6 ? dx * go / far : 0; t.vz = far > 1e-6 ? dz * go / far : 0; t.vy = up + (to - up) * 0.015;
  if (++e.life <= FLIES) return;
  t.removed = true;
  s.sound('entity.ender_eye.death', t.x, t.y, t.z, 1);
  if (e.whole) s.entities.spawnItem(t.x, t.y, t.z, { item: EYE, count: 1 });
  else s.fx('eyeBreaks', t.x, t.y, t.z);
}
