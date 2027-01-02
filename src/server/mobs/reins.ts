import { CRAFTS, type CraftType } from '../../mobs/crafts';
import type { Mob, RideInput } from './Mob';
import { kneelTo, rear, tickGait, tickRear } from './stance';
import { familyOf } from '../../mobs/defs';

/** A tick of the rider's keys, numbered by who sends it from afar, with a jump let go then (0-100). */
export interface ReinInput extends RideInput { n?: number; leap?: number }

/**
 * What a rider far away has asked for and the mount has not yet done. It
 * moves once for each tick of theirs, whenever that arrives: so their own
 * page can work out the very same (net/saddle.ts) and show it at once.
 */
export interface Reins { queue: ReinInput[]; /** The last one done. */ n: number; /** Steps it may still take: one more with each tick. */ steps: number; silent: number }

/** The most steps saved up, taken at once, and waiting; and how many ticks of silence it stands for before it goes on by itself. */
const SAVED = 20, AT_ONCE = 4, WAITING = 40, SILENCE = 8;
const REST: RideInput = { forward: 0, strafe: 0, yaw: 0, pitch: 0 };

export const newReins = (): Reins => ({ queue: [], n: 0, steps: 2, silent: 0 });

/** One tick of the rider's keys taken in hand (vanilla onPlayerJump: from 40% of its strength for a tap to all of it at 90 or more). */
export function takeInput(m: Mob, r: ReinInput): void {
  m.rideInput = r;
  if (m.lifeless) return;
  if (familyOf(m.type) === 'camel' && m.sitting && m.ridden && r.forward > 0) kneelTo(m, false);
  if (r.leap !== undefined && Number.isFinite(r.leap) && m.ridden) {
    const c = Math.max(0, Math.min(100, r.leap));
    m.leap = c >= 90 ? 1 : 0.4 + 0.4 * c / 90;
    if (m.onGround && !m.def.mount!.dash) rear(m, true);
  }
}

/** Do the rider's keys move it, or its own head? */
export const led = (m: Mob): boolean => !!m.craft || m.ridden;

/** Will they, once there are any? */
export function wouldLead(m: Mob): boolean {
  const was = m.rideInput;
  m.rideInput ??= REST;
  const yes = led(m);
  m.rideInput = was;
  return yes;
}

/** What wears off with each step of a mount: rearing, kneeling, the breath a dash costs. */
export function tickPose(m: Mob): void {
  if (familyOf(m.type) === 'camel' || familyOf(m.type) === 'nautilus') tickGait(m); else if (m.steed && m.type !== 'strider' && m.type !== 'happy_ghast') tickRear(m);
}

/** A tick of the server for a mount: `step` as often as its rider has asked for by now. */
export function eachStep(m: Mob, step: () => void): void {
  const r = m.reins;
  if (!r) { step(); return; }
  r.steps = Math.min(SAVED, r.steps + 1);
  if (!led(m)) {
    const last = r.queue.at(-1);
    if (last) { m.rideInput = last; r.n = last.n!; r.queue.length = 0; }
    r.steps = Math.max(0, r.steps - 1);
    tickPose(m); step();
    return;
  }
  let k = 0;
  while (r.queue.length && r.steps >= 1 && k < AT_ONCE) {
    const i = r.queue.shift()!;
    r.steps--; k++; r.n = i.n!;
    takeInput(m, i); tickPose(m); step();
  }
  if (k) r.silent = 0;
  else if (++r.silent > SILENCE) { r.steps--; m.rideInput = { ...REST, yaw: m.rideInput!.yaw, pitch: m.rideInput!.pitch }; tickPose(m); step(); }
}

export function addInput(m: Mob, i: ReinInput): void {
  const r = m.reins ??= newReins();
  m.rideInput ??= { ...REST, yaw: i.yaw, pitch: i.pitch };
  r.queue.push(i);
  if (r.queue.length > WAITING) r.queue.shift();
}

/** All that the next step depends on, as numbers: what the rider's page starts from. */
const FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'fallDistance', 'rearTime', 'rear', 'kneel', 'dashWait', 'leap', 'spurt', 'spurtFor', 'still', 'stuck', 'breath'] as const;
const FLAGS = ['onGround', 'standing', 'rearSlide', 'sitting', 'leaping', 'cold', 'lured', 'sprinting', 'baby'] as const;
const fine = (v: number) => Math.round(v * 1e6) / 1e6;

export function rideState(m: Mob): number[] {
  return [
    FLAGS.reduce((b, f, i) => b | (m[f] ? 1 << i : 0), 0), ...FIELDS.map((f) => fine(m[f])),
    // (Its own speed with what speeds it up or slows it; a strider goes by its own alone.)
    ...(m.craft ? [fine(m.craft.spin), m.craft.bumpWait + (m.craft.aloft ? 1000 : 0)] : m.steed ? [fine(m.type === 'strider' ? m.steed.speed : m.moveSpeed / (m.cold ? 0.66 : 1)), fine(m.steed.jump)] : [0, 0]),
  ];
}

export function setRideState(m: Mob, s: number[]): void {
  FLAGS.forEach((f, i) => { m[f] = !!(s[0] & (1 << i)); });
  FIELDS.forEach((f, i) => { m[f] = s[i + 1]; });
  m.headYaw = m.yaw;
  const [a, b] = s.slice(FIELDS.length + 1);
  if (m.craft) { m.craft.spin = a; m.craft.bumpWait = b % 1000; m.craft.aloft = b >= 1000; } else if (m.steed) { m.steed.speed = a; m.steed.jump = b; }
}
export const RIDE_NUMBERS = FIELDS.length + 3;
export const isCraft = (type: string): type is CraftType => type in CRAFTS;
