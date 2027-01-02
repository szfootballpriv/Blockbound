import { copyStack, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import type { PropType } from '../mobs/props';
import { STEP, isFrame } from '../mobs/props';
import { PLAYER_WIDTH, poseHeight } from '../player/physics';
import { AIR, FLUID_KIND, IS_REPLACEABLE, type SheepColour } from '../world/blocks';
import { boxesOf } from '../world/moving';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Mob } from './mobs/Mob';
import { hang, layCushion, standUp, useProp } from './mobs/props';

/** Hanging pictures and frames up, putting armor stands and cushions down, and a hand on any of them. */

const spend = (s: GameServer, p: ServerPlayer): void => { if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); s.markInv(p); } };

/** Is no player in a box? */
const nobody = (s: GameServer) => (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean => {
  const h = PLAYER_WIDTH / 2;
  for (const o of s.players.values()) if (!o.stats.dead && o.gameMode !== 'spectator' && o.x + h > x0 && o.x - h < x1 && o.z + h > z0 && o.z - h < z1 && o.y < y1 && o.y + poseHeight(o.sneaking, o.prone) > y0) return false;
  return true;
};

/** What a thing laid into this cell comes to lie on: how high, or null when there is nothing, or no room (vanilla: any top under a whole block). */
function surface(s: GameServer, x: number, y: number, z: number): number | null {
  const top = (cy: number) => boxesOf(s.world.getBlockOr(x, cy, z, AIR)).reduce((n, b) => Math.max(n, b[4]), 0), here = top(y);
  if (here > 0) return here < 1 ? y + here : null;
  const under = top(y - 1);
  return under > 0 && under <= 1 ? y - 1 + under : null;
}

/** The item in hand, on the side of a block (vanilla HangingEntityItem, ArmorStandItem and CushionItem.useOn). */
export function placeProp(s: GameServer, p: ServerPlayer, x: number, y: number, z: number, face: number, height: number): boolean {
  const stack = p.inventory.selectedStack(), type = stack && getItem(stack.item)?.hangs, [dx, dy, dz] = STEP[face] ?? STEP[2];
  if (!stack || !type || !s.inReach(p, x, y, z) || p.stats.dead) return false;
  if (!s.mayChange(x + dx, y + dy, z + dz) || !s.world.isLoadedAt(x + dx, z + dz)) return false;
  let m: Mob | null = null;
  const into = IS_REPLACEABLE[s.world.getBlock(x, y, z)] && !isFrame(type) && type !== 'painting', [tx, ty, tz] = into ? [x, y, z] : [x + dx, y + dy, z + dz];
  if (type === 'armor_stand') m = face === 3 ? null : standUp(s.mobs, tx, ty, tz, p.yaw + Math.PI, stack, nobody(s));
  else if (type === 'cushion') {
    // (On the step that was clicked, where there is one that high.)
    const steps = !into && face === 2 ? boxesOf(s.world.getBlock(x, y, z)).map((b) => b[4]) : [], step = steps.find((h) => Math.abs(h - height) < 0.01) ?? (steps.length ? Math.max(...steps) : null);
    const at = step !== null ? y + step : surface(s, tx, ty, tz);
    if (at === null || FLUID_KIND[s.world.getBlockOr(tx, Math.floor(at + 0.01), tz, AIR)]) return false;
    m = layCushion(s.mobs, tx, at, tz, stack.item.slice(11, -8) as SheepColour, stack.name);
  } else m = hang(s.mobs, type, x, y, z, face, stack);
  if (!m) return false;
  spend(s, p);
  return true;
}

/** From a dispenser: an armor stand in the cell before it, or a cushion (vanilla DispenseItemBehavior). */
export function dispenseProp(s: GameServer, type: PropType, x: number, y: number, z: number, yaw: number, stack: ItemStack): boolean {
  if (type === 'armor_stand') return !!standUp(s.mobs, x, y, z, yaw, stack, nobody(s));
  if (type !== 'cushion') return false;
  const at = surface(s, x, y, z);
  return at !== null && !!layCushion(s.mobs, x, at, z, stack.item.slice(11, -8) as SheepColour, stack.name);
}

/** A hand on one of them, so far above its foot. */
export function useOnProp(s: GameServer, p: ServerPlayer, m: Mob, high: number): boolean {
  if (p.gameMode === 'spectator') return false;
  if (m.type === 'cushion') return !p.sneaking && s.getOn(p, m);
  if (m.type === 'interaction') { m.prop!.used = { player: p.id, time: s.sim.time.game }; return !!m.prop!.answers; }
  const held = p.inventory.selectedStack(), done = useProp(s.mobs, m, held, high, p.gameMode === 'creative');
  if (!done) return false;
  if (done.held !== held) { p.inventory.slots[p.inventory.selected] = done.held && copyStack(done.held); s.markInv(p); }
  return true;
}
