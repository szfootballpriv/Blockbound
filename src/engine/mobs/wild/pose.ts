import type { Pose, PoseEntry } from '../model';
import { MOB_BABY, MOB_CROUCHING, MOB_EATING, MOB_FLYING, MOB_LYING, MOB_POUNCING, MOB_SPRINTING, MOB_STANDING } from '../../../mobs/defs';
import type { WildType } from '../../../mobs/defs';
import { BEAR_RIG, BISON_RIG, GORILLA_RIG, HYENA_RIG } from './beasts';
import { CATS } from './cats';
import { ELEPHANT_RIG, GIRAFFE_RIG, HIPPO_RIG } from './giants';
import { CROCODILE_RIG, poseShark } from './swimmers';
import { RHINO_RIG, poseAnaconda, poseEagle, poseWhale } from './wilder';
import { poseSeal } from './seal';
import { hipHeight, type LegSpec, type Rig } from './rig';

/**
 * How the wildlife moves. Nothing is keyed to a clock but breathing and the
 * tail: the gait advances with the ground covered, each foot is put where it
 * is to stand and the joints follow from that, so feet keep their place on
 * the ground at any pace, and a body that sinks, rears or pitches takes its
 * shoulders along and the legs make up for it.
 */
const DEG = Math.PI / 180, TAU = Math.PI * 2;

/** Ticks a blow lasts. */
export const STRIKE_TICKS = 10;
/** Ticks a special attack lasts; it comes down on its victim after six of them. */
export const SPECIAL_TICKS = 16;
const specialTicks = (type: WildType): number => (type === 'crocodile' ? 28 : type === 'anaconda' ? 60 : SPECIAL_TICKS);
/**
 * How each of them fights when it means it. It gathers itself (rear: degrees
 * up on its hind legs, crouch: part of a leg's length down) and then comes
 * down (lunge: forward, hold: how much of the rearing it keeps).
 *
 * lion: pulls its prey down with both forepaws and bites; tiger: leaps at the
 * neck and holds on, head turned; leopard: rakes with its claws, left and
 * right; cheetah: sweeps the legs away; bear: up on its hind legs and down
 * with both paws; elephant: rears and tramples; giraffe: the kick of a
 * foreleg lions die of; gorilla: grabs and bites; hyena: bites to the bone and
 * shakes; bison: hooks its horns under and tosses; hippo: jaws as wide as they
 * go, and shut; crocodile: grabs hold and rolls over and over (see rollOf);
 * shark: up from below with its jaws open (poseShark); rhino: horn under and
 * up; jaguar: leaps and bites through; anaconda: winds itself round and
 * squeezes; orca: up from below, and tosses; eagle: talons first out of a
 * stoop; blue whale: brings its fluke down (see wilder.ts for these four);
 * snow leopard: leaps from afar and holds on with broad paws; elephant seal:
 * rears up and drops its whole weight (seal.ts).
 */
interface Special { rear: number; hold: number; crouch: number; lunge: number; fore?: 'maul' | 'grasp' | 'rake' | 'sweep' | 'stamp' | 'kick' }
export const SPECIAL: Record<WildType, Special> = {
  lion: { rear: 34, hold: 0.45, crouch: 0, lunge: 4, fore: 'maul' }, tiger: { rear: 8, hold: 1.8, crouch: 0.3, lunge: 8, fore: 'grasp' },
  leopard: { rear: 24, hold: 1, crouch: 0, lunge: 3.5, fore: 'rake' }, cheetah: { rear: -4, hold: 0, crouch: 0.22, lunge: 6, fore: 'sweep' },
  bear: { rear: 58, hold: 0.12, crouch: 0, lunge: 4, fore: 'maul' }, elephant: { rear: 26, hold: -0.12, crouch: 0, lunge: 4, fore: 'stamp' },
  giraffe: { rear: 6, hold: 1.6, crouch: 0, lunge: 2, fore: 'kick' }, gorilla: { rear: 34, hold: 0.7, crouch: 0, lunge: 4, fore: 'grasp' },
  hyena: { rear: -5, hold: 0, crouch: 0.16, lunge: 4 }, bison: { rear: -7, hold: -1.5, crouch: 0.08, lunge: 4 }, hippo: { rear: 7, hold: 0, crouch: 0, lunge: 6 },
  crocodile: { rear: 0, hold: 0, crouch: 0.1, lunge: 7 }, shark: { rear: 0, hold: 0, crouch: 0, lunge: 0 },
  rhino: { rear: -9, hold: -1.7, crouch: 0.1, lunge: 7 }, jaguar: { rear: 10, hold: 1.4, crouch: 0.34, lunge: 9, fore: 'grasp' },
  anaconda: { rear: 0, hold: 0, crouch: 0, lunge: 0 }, orca: { rear: 0, hold: 0, crouch: 0, lunge: 0 }, eagle: { rear: 0, hold: 0, crouch: 0, lunge: 0 }, blue_whale: { rear: 0, hold: 0, crouch: 0, lunge: 0 },
  snow_leopard: { rear: 16, hold: 1.3, crouch: 0.3, lunge: 8, fore: 'grasp' }, elephant_seal: { rear: 0, hold: 0, crouch: 0, lunge: 0 },
};
type Strike = 'paw' | 'slam' | 'toss' | 'swing' | 'bite' | 'gape';
interface Manner {
  rig: Rig;
  /** Height of the underside, so it lies on the ground and not in it. */
  belly: number;
  /** What part of a step the foot is down, walking and running; how far it reaches as a part of the leg's length. */
  duty: [number, number]; reach: [number, number]; lift: number;
  /** A gallop rocks and gathers; the heavy ones never leave a hurried walk, others trot. */
  run: 'gallop' | 'trot' | 'amble';
  /** Down to its food: body, neck and head, in degrees. */
  feed: [number, number, number];
  /** Walking, the neck's own angle and that of the head. */
  tail: [rest: number, run: number, swish: number];
  strike: Strike;
  /** Rearing up or making itself big (degrees of body, neck, head). */
  big: [number, number, number];
  /** Head size of the young next to a grown one's. */
  baby: number;
  /** How far the neck comes up when it lies down, so its head is not in the ground. */
  prop?: number;
}
const cat = (c: keyof typeof CATS, over: Partial<Manner> = {}): Manner => ({
  rig: CATS[c].rig, belly: CATS[c].back - CATS[c].chest[1], duty: [0.62, 0.3], reach: [0.34, 0.62], lift: 0.16, run: 'gallop',
  feed: [-15, -29, 2], tail: [-62, -14, 1], strike: 'paw', big: [4, 16, 14], baby: 1.4, ...over,
});
export const MANNER: Record<WildType, Manner> = {
  lion: cat('lion'), tiger: cat('tiger', { duty: [0.62, 0.32] }), leopard: cat('leopard', { tail: [-36, 0, 1.3] }), cheetah: cat('cheetah', { duty: [0.6, 0.24], reach: [0.34, 0.7], feed: [-20, -36, 2], tail: [-62, -4, 1] }),
  bear: { rig: BEAR_RIG, belly: 8, duty: [0.64, 0.36], reach: [0.36, 0.6], lift: 0.16, run: 'gallop', feed: [-9, -27, 0], tail: [0, 0, 0.2], strike: 'paw', big: [62, -30, -22], baby: 1.45 },
  hyena: { rig: HYENA_RIG, belly: 9, duty: [0.62, 0.32], reach: [0.36, 0.62], lift: 0.18, run: 'gallop', feed: [-13, -37, 2], tail: [-58, -25, 1.2], strike: 'bite', big: [-6, -14, 12], baby: 1.4 },
  gorilla: { rig: GORILLA_RIG, belly: 10, duty: [0.64, 0.4], reach: [0.3, 0.5], lift: 0.14, run: 'gallop', feed: [-6, -20, -10], tail: [0, 0, 0], strike: 'slam', big: [48, -26, -14], baby: 1.35 },
  bison: { rig: BISON_RIG, belly: 11.5, duty: [0.66, 0.34], reach: [0.32, 0.58], lift: 0.15, run: 'gallop', feed: [-5, -18, 2], tail: [-78, 40, 1], strike: 'toss', big: [-4, -13, -8], baby: 1.35, prop: 0.58 },
  hippo: { rig: HIPPO_RIG, belly: 5.8, duty: [0.68, 0.46], reach: [0.34, 0.52], lift: 0.2, run: 'trot', feed: [-2, -10, -2], tail: [-55, -20, 1.6], strike: 'gape', big: [3, 12, 22], baby: 1.3, prop: 0.16 },
  elephant: { rig: ELEPHANT_RIG, belly: 20, duty: [0.7, 0.56], reach: [0.26, 0.4], lift: 0.12, run: 'amble', feed: [0, 0, -4], tail: [-84, -40, 1], strike: 'toss', big: [2, 8, 16], baby: 1.2 },
  giraffe: { rig: GIRAFFE_RIG, belly: 29, duty: [0.68, 0.38], reach: [0.26, 0.44], lift: 0.1, run: 'gallop', feed: [-14, -62, 10], tail: [-80, -20, 1], strike: 'swing', big: [0, 14, 16], baby: 1.2 },
  crocodile: { rig: CROCODILE_RIG, belly: 3, duty: [0.68, 0.5], reach: [0.55, 0.85], lift: 0.22, run: 'trot', feed: [0, 4, 3], tail: [0, 0, 1], strike: 'bite', big: [0, 5, 20], baby: 1.15 },
  shark: { rig: CROCODILE_RIG, belly: 0, duty: [0.6, 0.6], reach: [1, 1], lift: 0, run: 'trot', feed: [0, 0, 0], tail: [0, 0, 1], strike: 'bite', big: [0, 0, 0], baby: 1.1 },
  rhino: { rig: RHINO_RIG, belly: 9, duty: [0.67, 0.36], reach: [0.34, 0.6], lift: 0.17, run: 'gallop', feed: [-4, -20, -6], tail: [-70, 35, 1], strike: 'toss', big: [-3, -10, -10], baby: 1.25, prop: 0.2 },
  jaguar: cat('jaguar', { duty: [0.62, 0.33], tail: [-48, -8, 1.2] }),
  snow_leopard: cat('snow_leopard', { tail: [-52, -6, 1.1], lift: 0.2 }),
  // (These five are not posed on legs; what counts here is the size of their young's heads.)
  elephant_seal: { rig: CROCODILE_RIG, belly: 0, duty: [0.6, 0.6], reach: [1, 1], lift: 0, run: 'trot', feed: [0, 0, 0], tail: [0, 0, 1], strike: 'bite', big: [0, 0, 0], baby: 1.25 },
  anaconda: { rig: CROCODILE_RIG, belly: 0, duty: [0.6, 0.6], reach: [1, 1], lift: 0, run: 'trot', feed: [0, 0, 0], tail: [0, 0, 1], strike: 'bite', big: [0, 0, 0], baby: 1.2 },
  orca: { rig: CROCODILE_RIG, belly: 0, duty: [0.6, 0.6], reach: [1, 1], lift: 0, run: 'trot', feed: [0, 0, 0], tail: [0, 0, 1], strike: 'bite', big: [0, 0, 0], baby: 1.12 },
  eagle: { rig: CROCODILE_RIG, belly: 0, duty: [0.6, 0.6], reach: [1, 1], lift: 0, run: 'trot', feed: [0, 0, 0], tail: [0, 0, 1], strike: 'bite', big: [0, 0, 0], baby: 1.35 },
  blue_whale: { rig: CROCODILE_RIG, belly: 0, duty: [0.6, 0.6], reach: [1, 1], lift: 0, run: 'trot', feed: [0, 0, 0], tail: [0, 0, 1], strike: 'bite', big: [0, 0, 0], baby: 1 },
};

/** What is remembered of one animal from tick to tick: each a value now and a tick ago. */
const CHANNELS = ['gait', 'go', 'run', 'big', 'sneak', 'lie', 'leap', 'feed', 'float', 'cross', 'bank'] as const;
type Channel = typeof CHANNELS[number];
export interface Motion { now: Record<Channel, number>; was: Record<Channel, number>; yaw: number; paw: number; strike: number; warn: number; /** Ticks left of a special attack. */ special: number }
export function newMotion(flags = 0): Motion {
  const zero = () => Object.fromEntries(CHANNELS.map((c) => [c, 0])) as Record<Channel, number>;
  const m: Motion = { now: zero(), was: zero(), yaw: NaN, paw: 0, strike: 0, warn: -1, special: 0 };
  if (flags & MOB_LYING) m.now.lie = m.was.lie = 1;
  return m;
}

/** One client tick: `dist` blocks covered over the ground, `ground` and `wet` as it is, `size` how big it is drawn. */
export function tickWild(m: Motion, type: WildType, s: { flags: number; dist: number; yaw: number; ground: boolean; wet: boolean; eat: number; angry: boolean; size: number; /** How far it rose. */ climb?: number }): void {
  const w = MANNER[type], { now, was } = m, f = s.flags;
  Object.assign(was, now);
  const to = (c: Channel, goal: number, rate: number) => { now[c] += (goal - now[c]) * rate; if (Math.abs(goal - now[c]) < 0.004) now[c] = goal; };
  let turn = Number.isNaN(m.yaw) ? 0 : Math.abs(Math.atan2(Math.sin(s.yaw - m.yaw), Math.cos(s.yaw - m.yaw)));
  const lean = Number.isNaN(m.yaw) ? 0 : Math.atan2(Math.sin(s.yaw - m.yaw), Math.cos(s.yaw - m.yaw));
  m.yaw = s.yaw;
  if (turn > 1) turn = 0;
  if (type === 'shark') {
    // Strokes: one to three blocks or so, and a lazy one now and then when it hangs there.
    to('go', Math.min(1, s.dist / 0.35), 0.2); to('cross', s.angry ? 1 : 0, 0.15);
    now.gait += 0.008 + s.dist * 0.24 / s.size;
    tickBlows(m);
    return;
  }
  if (type === 'orca' || type === 'blue_whale') {
    // One beat of the tail to a length or so of its own.
    to('go', Math.min(1, s.dist / (type === 'orca' ? 0.4 : 0.22)), 0.12); to('cross', s.angry ? 1 : 0, 0.15); to('feed', s.eat > 4 ? 1 : 0, 0.09);
    now.gait += (type === 'orca' ? 0.007 : 0.0035) + s.dist * 0.16 / s.size;
    tickBlows(m);
    return;
  }
  if (type === 'anaconda') {
    to('go', s.dist > 0.004 || turn > 0.02 ? 1 : 0, 0.2); to('lie', f & MOB_LYING && s.dist < 0.03 ? 1 : 0, 0.07); to('float', s.wet && !s.ground ? 1 : 0, 0.2);
    to('feed', f & MOB_EATING || s.eat > 4 ? 1 : 0, 0.2); to('cross', s.angry ? 1 : 0, 0.15);
    now.gait -= 0.004 + s.dist * 0.42 / s.size + turn * 0.12;
    tickBlows(m);
    return;
  }
  if (type === 'elephant_seal') {
    const moves = s.dist > 0.006 || turn > 0.03;
    to('go', moves ? 1 : 0, 0.25); to('lie', f & MOB_LYING && s.dist < 0.03 ? 1 : 0, 0.07); to('float', s.wet && !s.ground ? 1 : 0, 0.16); to('big', f & MOB_STANDING && !(f & MOB_LYING) ? 1 : 0, 0.2);
    to('feed', f & MOB_EATING || s.eat > 4 ? 1 : 0, 0.2); to('cross', s.angry ? 1 : 0, 0.15);
    // One heave to a good block of ground; a stroke to two blocks of sea.
    now.gait += s.wet && !s.ground ? s.dist * 0.12 / s.size : moves ? 0.012 + s.dist * 0.62 / s.size + turn * 0.1 : 0;
    tickBlows(m);
    return;
  }
  if (type === 'eagle') {
    const air = (f & MOB_FLYING) !== 0, climb = s.climb ?? 0;
    to('float', air ? 1 : 0, 0.24); to('leap', f & MOB_POUNCING && air ? 1 : 0, 0.22); to('lie', f & MOB_LYING ? 1 : 0, 0.12); to('feed', f & MOB_EATING || s.eat > 4 ? 1 : 0, 0.2);
    to('big', f & MOB_STANDING && !air ? 1 : 0, 0.2); to('go', !air && s.dist > 0.01 ? 1 : 0, 0.3); to('bank', Math.max(-0.75, Math.min(0.75, lean * 7)), 0.12);
    // It beats its wings to rise and at low speed, and else lets the air carry it; a few beats now and then.
    to('run', air && now.leap < 0.3 ? Math.max(0, Math.min(1, climb * 9 + (0.26 - s.dist) * 5, 1), Math.sin(now.gait * 0.3) > 0.93 ? 0.7 : 0) : 0, 0.12);
    now.gait += air ? 0.035 + now.run * 0.075 : s.dist * 1.1 / s.size;
    tickBlows(m);
    return;
  }
  // Turning on the spot it steps round too: its feet are about half its length from the middle.
  const px = (s.dist * 16) / s.size + turn * (w.rig.back.z - w.rig.front.z) * 0.5;
  to('go', px > 0.12 ? 1 : 0, 0.35);
  to('run', f & MOB_SPRINTING && px > 0.8 ? 1 : 0, 0.2);
  to('big', f & MOB_STANDING && !(f & MOB_LYING) ? 1 : 0, 0.22);
  to('sneak', f & MOB_CROUCHING ? 1 : 0, 0.18);
  to('lie', f & MOB_LYING && px < 0.5 ? 1 : 0, 0.12);
  to('leap', f & MOB_POUNCING && !s.ground ? 1 : 0, 0.45);
  to('feed', f & MOB_EATING || s.eat > 4 ? 1 : 0, 0.2);
  to('float', !s.ground ? 1 : 0, s.wet ? 0.2 : 0.3);
  to('cross', s.angry ? 1 : 0, 0.15);
  now.gait += px / strideOf(w, now.run);
  if (now.gait > 64) { now.gait -= 64; was.gait -= 64; }
  if (s.wet && !s.ground) now.gait += 0.02;
  tickBlows(m);
}
function tickBlows(m: Motion): void {
  if (m.strike > 0) m.strike--;
  if (m.special > 0) m.special--;
  if (m.warn >= 0 && ++m.warn > 44) m.warn = -1;
}
/** Begins its special attack. */
export function beginSpecial(m: Motion, type: WildType): void { m.special = specialTicks(type); m.strike = 0; m.warn = -1; m.paw ^= 1; }
/** How far through its special attack it is, from 0 to 1 (-1: it is not in one); it comes down at 3/8 whatever its length. */
function throughSpecial(m: Motion, type: WildType, a: number): number {
  if (m.special <= 0) return -1;
  const T = specialTicks(type), e = Math.min(T, T - m.special + a);
  return e < 6 ? e / 16 : 0.375 + (e - 6) / (T - 6) * 0.625;
}
/** A crocodile that has hold of something turns right over, twice (the death roll). */
export function rollOf(m: Motion, type: WildType, a: number): number {
  const k = type === 'crocodile' ? throughSpecial(m, type, a) : -1;
  return k < 0.375 ? 0 : ease((k - 0.375) / 0.625) * TAU * 2 * (m.paw ? 1 : -1);
}
const legOf = (w: Manner): number => (hipHeight(w.rig.front) + hipHeight(w.rig.back)) / 2;
/** Ground covered by one full round of steps, in pixels. */
export const strideOf = (w: Manner, run: number): number => (2 * legOf(w) * mixed(w.reach, run)) / mixed(w.duty, run);
const mixed = (v: [number, number], t: number): number => v[0] + (v[1] - v[0]) * t;

/** When each foot comes down, in parts of a round: front right, front left, back right, back left. */
const WALK = [0.25, 0.75, 0, 0.5], RUN = { gallop: [0.5, 0.62, 0, 0.12], trot: [0.5, 1, 0, 0.5], amble: WALK };
const LEGS = ['legFR', 'legFL', 'legBR', 'legBL'] as const;
const _a = [0, 0, 0];

/** The angles of a leg whose foot stands at (y, z) below a hip at (hy, hz); the foot itself turned `tilt`. */
function stand(l: LegSpec, hy: number, hz: number, y: number, z: number, tilt: number): number[] {
  const a = l.upper[0], b = l.lower[0], dy = y - hy, dz = z - hz;
  const d = Math.max(Math.abs(a - b) + 0.6, Math.min(a + b - 0.02, Math.hypot(dy, dz)));
  const aim = Math.atan2(-dz, -dy), open = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const t1 = aim + l.bend * open;
  // The knee stands at a below the hip; the shin runs from there to the ankle.
  const ky = -a * Math.cos(t1), kz = -a * Math.sin(t1), ey = -d * Math.cos(aim), ez = -d * Math.sin(aim);
  _a[0] = t1; _a[1] = Math.atan2(-(ez - kz), -(ey - ky)); _a[2] = tilt;
  return _a;
}
const toward = (v: number[], a: number, b: number, c: number, k: number): void => { v[0] += (a - v[0]) * k; v[1] += (b - v[1]) * k; v[2] += (c - v[2]) * k; };

export interface WildLook { a: number; age: number; id: number; flags: number; dying: boolean; headYaw: number; pitch: number; hurt: number }

export function poseWild(p: Pose, type: WildType, m: Motion, s: WildLook): void {
  const w = MANNER[type], { rig } = w, at = (c: Channel) => m.was[c] + (m.now[c] - m.was[c]) * s.a;
  if (type === 'shark') {
    const k = s.dying ? -1 : throughSpecial(m, type, s.a), up = k < 0 ? 0 : k < 0.27 ? ease(k / 0.27) : k < 0.4 ? 1 - ease((k - 0.27) / 0.13) : 0, over = k < 0.27 ? 0 : k < 0.4 ? ease((k - 0.27) / 0.13) : 1 - ease((k - 0.4) / 0.6);
    poseShark(p, {
      t: s.age + s.a + s.id * 17, stroke: at('gait'), effort: at('go'), head: Math.max(-0.6, Math.min(0.6, s.headYaw)), strike: m.strike > 0 && !s.dying ? 1 - (m.strike - s.a) / STRIKE_TICKS : -1, rise: up, fall: over,
      warn: Math.max(at('cross') * 0.3, m.warn >= 0 ? Math.sin(Math.min(1, (m.warn + s.a) / 44) * Math.PI) : 0), side: m.paw ? -1 : 1, hurt: s.hurt, dying: s.dying,
    });
    if (s.flags & MOB_BABY) p.get('head').scale = w.baby;
    return;
  }
  if (type === 'anaconda' || type === 'orca' || type === 'blue_whale' || type === 'eagle' || type === 'elephant_seal') {
    const k = s.dying ? -1 : throughSpecial(m, type, s.a), t = s.age + s.a + s.id * 17;
    const rise = k < 0 ? 0 : k < 0.27 ? ease(k / 0.27) : k < 0.4 ? 1 - ease((k - 0.27) / 0.13) : 0, fall = k < 0.27 ? 0 : k < 0.4 ? ease((k - 0.27) / 0.13) : k < 0.8 ? 1 : 1 - ease((k - 0.8) / 0.2);
    const look = {
      t, head: Math.max(-0.7, Math.min(0.7, s.headYaw)), strike: m.strike > 0 && !s.dying ? 1 - (m.strike - s.a) / STRIKE_TICKS : -1, rise, fall, side: m.paw ? -1 : 1, hurt: s.hurt, dying: s.dying,
      warn: Math.max(at('cross') * 0.12, m.warn >= 0 && !s.dying ? Math.sin(Math.min(1, (m.warn + s.a) / 44) * Math.PI) : 0),
    };
    if (type === 'anaconda') poseAnaconda(p, { ...look, wave: at('gait'), go: s.dying ? 0 : at('go'), coil: s.dying ? 0.35 : ease(at('lie')) * (1 - Math.max(rise, fall)), float: at('float'), feed: at('feed'), pitch: s.pitch });
    else if (type === 'elephant_seal') poseSeal(p, { ...look, gait: at('gait'), go: s.dying ? 0 : at('go'), big: s.dying ? 0 : Math.max(at('big'), at('cross') * 0.25), lie: s.dying ? 1 : ease(at('lie')) * (1 - Math.max(rise, fall)), float: at('float'), feed: at('feed'), pitch: s.pitch });
    else if (type === 'eagle') poseEagle(p, { ...look, air: at('float'), stoop: at('leap'), beat: at('gait'), flap: at('run'), bank: at('bank'), pitch: Math.max(-0.7, Math.min(1.2, s.pitch)), gait: at('gait'), go: at('go'), lie: at('lie'), feed: at('feed'), big: Math.max(at('big'), look.warn) * (1 - at('float')) });
    else poseWhale(p, { ...look, stroke: at('gait'), effort: at('go'), gulp: at('feed'), great: type === 'blue_whale' });
    if (s.flags & MOB_BABY) p.get('head').scale = w.baby;
    return;
  }
  const body = p.get('body'), neck = p.get('neck'), head = p.get('head'), jaw = p.get('jaw');
  const t = s.age + s.a + s.id * 17, still = s.dying;
  const go = still ? 0 : at('go'), run = at('run'), big = still ? 0 : at('big'), sneak = still ? 0 : at('sneak'), lie = still ? 0 : ease(at('lie')), leap = still ? 0 : at('leap');
  const feed = still ? 0 : at('feed') * (1 - big), cross = still ? 0 : at('cross'), float = still ? 0 : at('float'), gait = at('gait');
  const L = legOf(w), sway = Math.sin(t * 0.09), breath = still ? 0 : Math.sin(t * 0.075) * 0.5 + 0.5;
  const strike = m.strike > 0 && !still ? 1 - (m.strike - s.a) / STRIKE_TICKS : -1;
  const hit = strike >= 0 ? Math.sin(Math.min(1, strike) * Math.PI) : 0;
  const warn = m.warn >= 0 && !still ? Math.sin(Math.min(1, (m.warn + s.a) / 44) * Math.PI) : 0;
  // A special attack: `rise` as it gathers itself, `fall` as it comes down and after.
  const S = SPECIAL[type], k = still ? -1 : throughSpecial(m, type, s.a);
  const rise = k < 0 ? 0 : k < 0.27 ? ease(k / 0.27) : k < 0.4 ? 1 - ease((k - 0.27) / 0.13) : 0, fall = k < 0.27 ? 0 : k < 0.4 ? ease((k - 0.27) / 0.13) : k < 0.6 ? 1 : 1 - ease((k - 0.6) / 0.4);
  const fight = Math.max(rise, fall, rise + fall), side = m.paw ? -1 : 1;
  const rears = type === 'bear' || type === 'gorilla';

  // --- The body: how it sinks, pitches and sways ---------------------------------------------
  const wave = gait * TAU, bound = w.run === 'gallop' ? run * go : 0;
  body.oy = -L * (0.02 + 0.03 * go + 0.07 * run * go) + Math.sin(wave * 2) * L * 0.012 * go * (1 - run) + breath * 0.12;
  body.oy += bound * Math.sin(wave + 0.6) * L * 0.07;
  body.rx = bound * Math.sin(wave - 1) * (type === 'giraffe' || type === 'bison' || type === 'rhino' ? 0.07 : 0.13);
  body.rz = Math.sin(wave) * go * (1 - run) * (w.run === 'amble' ? 0.025 : 0.018);
  body.ry = Math.sin(wave) * go * (1 - run) * (type === 'crocodile' ? 0.09 : 0.025);
  body.oy -= sneak * L * 0.26;
  body.rx += sneak * 0.04;
  body.rx += feed * w.feed[0] * DEG * (1 - lie) + big * w.big[0] * DEG;
  if (rears) body.oy -= big * L * 0.04;
  body.rx += leap * 0.22;
  if (w.strike === 'paw' || w.strike === 'bite') { body.oz = -hit * 2.4; body.rx += hit * (rears ? 0.12 : 0.16); } else if (w.strike === 'toss' || w.strike === 'gape') body.oz = -hit * 2;
  else if (w.strike === 'slam') body.rx += (strike >= 0 ? Math.sin(Math.min(1, strike * 1.25) * Math.PI) : 0) * 0.32;
  if (k >= 0) {
    body.rx += (rise + fall * S.hold) * S.rear * DEG;
    body.oy -= rise * S.crouch * L;
    body.oz += rise * 1.2 - fall * S.lunge;
    if (type === 'cheetah') body.ry += fall * 0.3 * side;
    if (type === 'elephant') body.oy -= Math.max(0, Math.sin((k - 0.38) * 14)) * fall * 0.6;
  }
  const drop = w.belly - 0.2;
  body.oy += (-drop + breath * 0.25 - body.oy) * lie;
  body.rx *= 1 - lie; body.rz += lie * 0.03;

  // --- The legs -------------------------------------------------------------------------------
  const cos = Math.cos(body.rx), sin = Math.sin(body.rx), pivot = hipHeight(rig.back), pz = rig.back.z;
  const duty = mixed(w.duty, run), reach = L * mixed(w.reach, run) * go, lift = L * w.lift * go * (1 + run * 0.7), order = RUN[w.run];
  for (let i = 0; i < 4; i++) {
    const front = i < 2, l = front ? rig.front : rig.back, e = p.get(LEGS[i]), hip = hipHeight(l), foot = l.foot[0], sd = i % 2 === 0 ? 1 : -1;
    // The hip or shoulder goes where the body takes it.
    const dy = hip - pivot, dz = l.z - pz;
    e.oy = body.oy + dy * cos - dz * sin - dy;
    e.oz = body.oz + dy * sin + dz * cos - dz;
    e.ox = -Math.sin(body.rz) * dy;
    const hy = hip + e.oy, hz = l.z + e.oz;
    // Down and going back with the ground, or up and coming forward.
    let c = (gait - (WALK[i] + (order[i] - WALK[i]) * run)) % 1;
    if (c < 0) c += 1;
    let z: number, y = foot, tilt = 0;
    if (c < duty) z = -reach + (c / duty) * 2 * reach;
    else {
      const u = (c - duty) / (1 - duty), q = u * u * (3 - 2 * u);
      z = reach - q * 2 * reach;
      y += Math.sin(u * Math.PI) * lift;
      tilt = -Math.sin(u * Math.PI) * (1 - u) * 1.5 * go;
    }
    // Afloat it paddles, in the air its legs hang.
    if (float > 0) y += float * Math.min(L * 0.2, Math.max(0, hy - hip * 0.8));
    if (sneak > 0) z -= front ? sneak * 1.5 : sneak * -1;
    const v = stand(l, hy, hz, y, l.z + z, tilt);
    if (lie > 0) {
      // Forelegs flat before it from the elbow; hind legs folded, the knee up beside the belly.
      if (front) { const a = -Math.acos(Math.max(-1, Math.min(1, (hy - foot - 0.4) / l.upper[0]))); toward(v, a, 88 * DEG, 10 * DEG, lie); } else {
        const knee = hy - l.upper[0] * Math.cos(96 * DEG);
        toward(v, 96 * DEG, -Math.acos(Math.max(-1, Math.min(1, (knee - foot) / l.lower[0]))), 0, lie);
      }
      e.rz = sd * (front ? 0.05 : 0.14) * lie;
    }
    if (leap > 0) { if (front) toward(v, 62 * DEG, 78 * DEG, 60 * DEG, leap); else toward(v, -48 * DEG, -72 * DEG, -60 * DEG, leap); }
    if (front) {
      if (big > 0 && rears) {
        if (type === 'gorilla') {
          // Fists on its chest, turn and turn about.
          const beat = Math.sin(t * 1.15 + (i ? Math.PI : 0));
          toward(v, (42 + beat * 15) * DEG, (128 + beat * 24) * DEG, 140 * DEG, big);
          e.rz = -sd * 0.12 * big;
        } else { const hang = Math.sin(t * 0.12 + i) * 4; toward(v, (38 + hang) * DEG, (78 + hang) * DEG, 40 * DEG, big); }
      }
      if (hit > 0 && i === m.paw) {
        if (w.strike === 'paw') { const down = Math.min(1, strike * 1.6); toward(v, (96 - down * 62) * DEG, (112 - down * 50) * DEG, (80 - down * 60) * DEG, hit); e.rz = -sd * 0.35 * hit; }
      }
      if (hit > 0 && w.strike === 'slam') { const down = Math.min(1, strike * 1.5); toward(v, (150 - down * 110) * DEG, (165 - down * 115) * DEG, (160 - down * 110) * DEG, hit); }
      if (fight > 0 && S.fore) {
        const u = fall / fight, go2 = (a: number[], b: number[], n = fight): void => toward(v, (a[0] + (b[0] - a[0]) * u) * DEG, (a[1] + (b[1] - a[1]) * u) * DEG, (a[2] + (b[2] - a[2]) * u) * DEG, Math.min(1, n));
        switch (S.fore) {
          case 'maul': go2([128, 158, 140], [38, 40, 20]); e.rz = -sd * 0.22 * fight; break;
          case 'grasp': go2([70, 120, 100], [86, 74, 40]); e.rz = sd * (0.3 * rise - 0.28 * fall); break;
          case 'rake': { const q = (Math.sin(k * TAU * 2.5 + (i ? Math.PI : 0)) + 1) / 2; toward(v, (30 + q * 80) * DEG, (34 + q * 92) * DEG, (10 + q * 90) * DEG, Math.min(1, fight)); e.rz = -sd * 0.3 * (1 - q) * fight; break; }
          case 'sweep': if (i === m.paw) { go2([52, 66, 50], [74, 78, 66]); e.rz = sd * (0.7 * rise - 0.75 * fall); } break;
          case 'stamp': go2([62, -24, -30], [4, -2, 0], rise + fall * 0.5); break;
          case 'kick': if (i === m.paw) go2([72, -34, -60], [98, 94, 84]); break;
        }
      }
      if (type === 'giraffe' && feed > 0) e.rz = sd * 0.16 * feed;
    }
    e.rx = v[0];
    const shin = p.get(`${LEGS[i]}2`), paw = p.get(`${LEGS[i]}3`);
    shin.rx = v[1] - v[0]; paw.rx = v[2] - v[1];
  }

  // --- Neck and head ----------------------------------------------------------------------------
  // The neck makes up for the body's pitch, so the eyes stay level; it follows the look by halves.
  const look = 1 - Math.max(feed, hit * 0.7);
  neck.ry = s.headYaw * 0.45 * look; head.ry = s.headYaw * 0.55 * look;
  neck.rx = -body.rx * 0.55 - s.pitch * 0.3 * look; head.rx = -body.rx * 0.45 - s.pitch * 0.7 * look;
  neck.rx += Math.sin(wave * 2 + 0.8) * 0.03 * go * (1 - run) - run * go * 0.12;
  head.rx += run * go * 0.1 + (sway * 0.02 + 0.01) * (1 - go);
  neck.rx -= sneak * 0.42; head.rx += sneak * 0.38;
  neck.rx += feed * (w.feed[1] * DEG * (1 - lie * 0.55) + body.rx * 0.55); head.rx += feed * (w.feed[2] * DEG + body.rx * 0.45);
  neck.rx += big * (w.big[1] * DEG + (rears ? body.rx * 0.55 : 0)); head.rx += big * (w.big[2] * DEG + (rears ? body.rx * 0.45 : 0));
  // Asleep or at rest the head sinks and rises with the breath.
  neck.rx += lie * ((w.prop ?? 0) - 0.1 + breath * 0.035); head.rx -= lie * (w.prop ?? 0) * 0.7;
  const chew = feed > 0.1 ? (Math.sin(t * 0.9) * 0.5 + 0.5) * feed : 0;
  jaw.rx = -chew * 0.3 - warn * 0.75 - cross * 0.08;
  if (warn > 0 && w.strike === 'paw') { neck.rx += warn * 0.12; head.rx += warn * 0.18 + Math.sin(t * 1.9) * 0.02 * warn; }
  if (feed > 0) head.rz = Math.sin(t * 0.45) * 0.09 * feed;
  strikeHead(w.strike, strike, hit, neck, head, jaw, m.paw ? -1 : 1);
  if (fight > 0) specialHead(type, k, rise, fall, t, neck, head, jaw, side);
  if (s.hurt > 0 && !still) { const j = s.hurt / 10; head.rx += j * 0.22; neck.rz = Math.sin(s.hurt * 1.4) * 0.07 * j; jaw.rx -= j * 0.35; }
  if (still) jaw.rx = -0.2;

  // --- Ears, tail, trunk, mane -------------------------------------------------------------------
  if (p.has('earR')) {
    const r = p.get('earR'), l = p.get('earL');
    if (type === 'elephant') {
      const flap = (Math.sin(t * 0.11) * 0.5 + 0.5) * 0.32 * (1 - big) + Math.sin(t * 0.35) * 0.1 * big, out = 0.12 + big * 0.78 + cross * 0.35 + flap + Math.max(0, Math.sin(wave * 2)) * 0.1 * go;
      r.ry = out; l.ry = -out;
    } else {
      // One flicks now and then; they lie flat in anger and prick up when it listens.
      const u = (t + s.id * 31) % 130, flick = u < 7 ? Math.sin((u / 7) * TAU) * 0.35 : 0, flat = Math.max(cross, hit, warn * 0.6, Math.min(1, fight));
      r.rz = flick - flat * 0.5; l.rz = flat * 0.5 + ((t + 65) % 170 < 7 ? Math.sin((((t + 65) % 170) / 7) * TAU) * 0.35 : 0);
      r.rx = l.rx = -flat * 0.35;
    }
  }
  if (p.has('tail1')) {
    const tail = p.get('tail1'), r = w.tail;
    const angle = r[0] + (r[1] - r[0]) * Math.max(run * go, cross * 0.4, leap);
    tail.rx = -angle * DEG * (1 - sneak * 0.45) - body.rx * 0.6;
    tail.ry = (sway * 0.13 + Math.sin(wave) * 0.12 * go + Math.sin(t * 0.55) * 0.18 * Math.max(cross, sneak)) * r[2];
    if (p.has('tail2')) {
      const end = p.get('tail2');
      end.rx = -0.5 + run * go * 0.42 + Math.sin(t * 0.09 - 1) * 0.12;
      end.ry = (Math.sin(t * 0.09 - 0.9) * 0.3 + Math.sin(t * 0.55 - 0.8) * 0.35 * Math.max(cross, sneak)) * r[2];
      if (lie > 0) { tail.rx += (0.72 - tail.rx) * lie; tail.ry += (0.55 - tail.ry) * lie; end.rx += (-0.68 - end.rx) * lie; end.ry += (0.9 + sway * 0.12 - end.ry) * lie; }
    } else {
      // A tassel against the flies, and up like a flag at a gallop.
      const u = t % 90; if (u < 16 && w.tail[2]) tail.ry += Math.sin((u / 16) * TAU) * 0.5;
      if (lie > 0) tail.rx += (0.5 - tail.rx) * lie;
    }
  }
  if (type === 'crocodile') {
    // Low and swinging from side to side; in the water the tail does the work.
    const beat = float > 0.5 ? t * (0.12 + go * 0.2) : wave, much = float > 0 ? 0.1 + go * 0.22 : go * 0.16;
    for (const [i, name] of (['tail1', 'tail2', 'tail3'] as const).entries()) {
      const e = p.get(name);
      e.rx = (i === 0 ? -0.05 : 0.02) * (1 - float) - body.rx * (i ? 0 : 0.8); e.rz = 0;
      e.ry = Math.sin(beat - 0.9 * (i + 1)) * much * (0.7 + i * 0.35) + sway * 0.03 * (i + 1) + lie * (0.1 + i * 0.14) + fall * Math.sin(t * 1.3 - i) * 0.25;
    }
    jaw.rx -= big * 0.55 + lie * Math.max(0, Math.sin(t * 0.011)) * 0.3;
  }
  if (p.has('mane')) { p.get('mane').rx = sway * 0.015 - Math.sin(wave * 2) * 0.03 * go; }
  if (p.has('trunk1')) {
    const k = [1, 2, 3, 4].map((i) => p.get(`trunk${i}`));
    for (let i = 0; i < 4; i++) {
      // It hangs and swings; a grown wave runs down it.
      k[i].rx = -head.rx * (i === 0 ? 0.8 : 0) - neck.rx * (i === 0 ? 0.8 : 0) + Math.sin(t * 0.07 - i * 0.7) * 0.05 * (1 + i * 0.5) + [0.02, 0.06, 0.1, 0.16][i] + Math.sin(wave - i * 0.5) * 0.04 * go;
      k[i].rz = Math.sin(t * 0.045 - i * 0.6) * 0.05 * (1 + i * 0.4);
      // Trumpeting: up and curled back over the brow.
      k[i].rx += Math.max(big, warn, rise) * ([1.5, 0.75, 0.55, 0.35][i] - k[i].rx);
      if (feed > 0) {
        // Down for a tuft, and round under to the mouth with it.
        const u = (t % 44) / 44, up = u < 0.45 ? 0 : u < 0.62 ? (u - 0.45) / 0.17 : u < 0.85 ? 1 : 1 - (u - 0.85) / 0.15, q = up * up * (3 - 2 * up);
        k[i].rx += feed * ([0.12 - q * 0.02, 0.1 - q * 0.75, 0.1 - q * 1.15, 0.5 - q * 1.35][i] - k[i].rx);
      }
      if (lie > 0) k[i].rx += lie * ([0.45, 0.38, 0.25, 0.1][i] - k[i].rx);
      if (hit > 0) { k[i].rz += hit * 0.35 * (m.paw ? 1 : -1); k[i].rx += hit * 0.4; }
    }
  }
  if (s.flags & MOB_BABY) head.scale = w.baby;
}
const ease = (x: number): number => x * x * (3 - 2 * x);

/** What neck, head and jaw do in a special attack. */
function specialHead(type: WildType, k: number, rise: number, fall: number, t: number, neck: PoseEntry, head: PoseEntry, jaw: PoseEntry, side: number): void {
  // Open as it comes, and shut on what it has caught.
  const gape = rise + (k < 0.34 ? fall : fall * Math.max(0, 1 - (k - 0.34) / 0.1)), shake = Math.sin(t * 2.4) * fall * Math.min(1, Math.max(0, (k - 0.42) * 8));
  switch (type) {
    case 'lion': neck.rx += rise * 0.2 - fall * 0.4; head.rx -= fall * 0.15; head.rz += fall * 0.22 * side; jaw.rx -= gape * 0.95 + fall * 0.12; break;
    case 'tiger': neck.rx += fall * 0.12 - rise * 0.25; head.rx += rise * 0.35; head.rz += fall * 0.75 * side; neck.ry += shake * 0.16; jaw.rx -= gape * 1.05 + fall * 0.15; break;
    case 'jaguar': case 'snow_leopard': neck.rx += fall * 0.16 - rise * 0.2; head.rx += rise * 0.35 - fall * 0.1; head.rz -= fall * 0.5 * side; neck.ry += shake * 0.2; jaw.rx -= gape * 1.15 + fall * 0.1; break;
    case 'leopard': head.rx += rise * 0.1; jaw.rx -= Math.max(rise, fall) * 0.6; break;
    case 'cheetah': neck.rx -= rise * 0.35 + fall * 0.1; head.rx += rise * 0.3; jaw.rx -= fall * 0.35; break;
    case 'bear': neck.rx += rise * 0.1 - fall * 0.3; jaw.rx -= Math.max(rise, fall) * 0.85; break;
    case 'elephant': neck.rx += rise * 0.2 - fall * 0.3; jaw.rx -= rise * 0.5; break;
    case 'giraffe': neck.rx += rise * -0.12 + fall * 0.22; break;
    case 'gorilla': neck.rx += rise * 0.1 - fall * 0.35; head.rz += shake * 0.3; jaw.rx -= gape * 0.95 + fall * 0.1; break;
    case 'hyena': neck.rx += rise * 0.15 - fall * 0.2; head.rz += shake * 0.6; neck.ry += shake * 0.4; jaw.rx -= gape * 1.05 + fall * 0.08; break;
    case 'rhino': neck.rx += fall * 0.5 - rise * 0.6; head.rx += fall * 0.75 - rise * 0.5; head.rz += (fall * 0.3 - rise * 0.2) * side; break;
    case 'bison': neck.rx += fall * 0.62 - rise * 0.55; head.rx += fall * 0.42 - rise * 0.4; head.rz += (fall * 0.4 - rise * 0.25) * side; break;
    case 'crocodile': head.rx += rise * 0.45; jaw.rx -= gape * 0.75 + fall * 0.1; break;
    case 'hippo': neck.rx += rise * 0.3; head.rx += rise * 0.75 - fall * 0.2; jaw.rx -= gape * 1.5; break;
  }
}

/** What the head does in a blow: `k` runs from 0 to 1, `hit` up and down again. */
function strikeHead(kind: Strike, k: number, hit: number, neck: PoseEntry, head: PoseEntry, jaw: PoseEntry, side: number): void {
  if (k < 0) return;
  // Down first and then up hard.
  const toss = k < 0.4 ? -Math.sin((k / 0.4) * Math.PI / 2) : Math.cos(((k - 0.4) / 0.6) * Math.PI * 1.5) * -1 * (1 - k) * 1.4;
  switch (kind) {
    case 'paw': neck.rx += hit * 0.1; head.rx += hit * 0.12; jaw.rx -= hit * 0.6; break;
    case 'bite': neck.rx += hit * 0.2; head.rx += hit * 0.1; jaw.rx -= Math.max(0, Math.sin(k * Math.PI * 1.6)) * 0.7; break;
    case 'slam': jaw.rx -= hit * 0.5; break;
    case 'toss': neck.rx += toss * 0.42; head.rx += toss * 0.36; head.rz += hit * 0.18 * side; break;
    case 'gape': neck.rx += hit * 0.16; head.rx += hit * 0.5; jaw.rx -= hit * 0.95; break;
    case 'swing': neck.rz += Math.sin(k * TAU) * 0.55 * side; neck.rx -= hit * 0.55; head.rz -= Math.sin(k * TAU) * 0.3 * side; break;
  }
}
