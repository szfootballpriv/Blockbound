import { OVERWORLD } from '../world/dimensions';
import type { LodestoneAt } from '../inventory/Inventory';

/**
 * Compasses and clocks: which of their pictures to show, from where the
 * player is, which way they look and what time it is. The needle and the
 * wheel have a weight of their own, and spin where there is nothing to
 * point at (vanilla NeedleDirectionHelper).
 */
export const NEEDLE_FRAMES = 32;
export interface LiveView { x: number; z: number; yaw: number; dimension: string; spawn: { x: number; z: number }; /** Ticks of the day. */ time: number }
let view: LiveView = { x: 0, z: 0, yaw: Math.PI, dimension: OVERWORLD.id, spawn: { x: 0, z: 1 }, time: 6000 };
let aimless = 0, aimlessGoal = 0, ticks = 0;
interface Needle { at: number; speed: number; tick: number }
const needles = new Map<string, Needle>();

const wrap = (v: number) => v - Math.floor(v);
const apart = (v: number) => wrap(v + 0.5) - 0.5;

export function setLiveView(v: LiveView): void { view = v; }
export function tickLive(): void {
  ticks++;
  if (Math.random() < 0.05) aimlessGoal = Math.random();
  aimless = wrap(aimless + apart(aimlessGoal - aimless) * 0.1);
  for (const [k, n] of needles) {
    if (n.tick < ticks - 40) { needles.delete(k); continue; }
    const to = goal(k);
    n.speed = (n.speed + apart(to - n.at) * 0.1) * 0.8;
    n.at = wrap(n.at + n.speed);
  }
}
function goal(key: string): number {
  if (key === 'clock') {
    if (view.dimension !== OVERWORLD.id) return aimless;
    // vanilla Level.getTimeOfDay: noon is 0, and the sun lingers a little at both ends of the day.
    const f = wrap(view.time / 24000 - 0.25), g = 0.5 - Math.cos(f * Math.PI) / 2;
    return f + (g - f) / 3;
  }
  const at = key === 'compass' ? (view.dimension === OVERWORLD.id ? view.spawn : null) : (() => { const [x, z, d] = key.slice(8).split('|'); return d === view.dimension ? { x: Number(x) + 0.5, z: Number(z) + 0.5 } : null; })();
  if (!at || Math.hypot(at.x - view.x, at.z - view.z) < 0.01) return aimless;
  // How far to the right of the look it lies, in turns; up the picture is ahead.
  const to = Math.atan2(-(at.x - view.x), -(at.z - view.z));
  return wrap(0.5 + (view.yaw - to) / (2 * Math.PI));
}

/** The tile a compass or clock shows now, or null for anything else. */
export function liveLook(item: string | null, lodestone?: LodestoneAt): string | null {
  const kind = item === 'blockbound:compass' ? 'compass' : item === 'blockbound:clock' ? 'clock' : null;
  if (!kind) return null;
  const key = kind === 'compass' && lodestone ? `compass:${lodestone.x}|${lodestone.z}|${lodestone.dimension}` : kind;
  let n = needles.get(key);
  if (!n) needles.set(key, n = { at: goal(key), speed: 0, tick: ticks });
  n.tick = ticks;
  return `${kind}_${Math.round(n.at * NEEDLE_FRAMES) % NEEDLE_FRAMES}`;
}
