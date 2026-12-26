/**
 * The body of the Ender Dragon, as the server strikes it and as clients draw
 * it (vanilla EnderDragon.aiStep and DragonFlightHistory): eight boxes, the
 * neck and the tail of which follow where it was a moment ago. Yaw is this
 * game's: 0 looks to -z, and a quarter turn more to -x.
 */
export type DragonPart = 'head' | 'neck' | 'body' | 'tail' | 'wing';
export interface PartBox { part: DragonPart; x: number; y: number; z: number; width: number; height: number }
export const DRAGON_HEALTH = 200;
/** How long it takes to die, in ticks. */
export const DRAGON_DEATH = 200;

/** What it is doing, as clients need to know it. */
export const DRAGON_PHASES = ['holding', 'strafing', 'approaching', 'landing', 'takeoff', 'flaming', 'scanning', 'roaring', 'charging', 'dying', 'hovering'] as const;
export type DragonPhase = (typeof DRAGON_PHASES)[number];
/** It sits on the fountain. */
export const SITS: ReadonlySet<string> = new Set<DragonPhase>(['flaming', 'scanning', 'roaring']);

const wrap = (a: number): number => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/** Height and heading of the last 64 ticks. */
export class Trail {
  private readonly y = new Float64Array(64);
  private readonly yaw = new Float64Array(64);
  private head = -1;
  push(y: number, yaw: number): void {
    if (this.head < 0) { this.y.fill(y); this.yaw.fill(yaw); }
    this.head = (this.head + 1) & 63;
    this.y[this.head] = y; this.yaw[this.head] = yaw;
  }
  /** `ago` ticks ago, between that tick and the one before it by `part`. */
  at(ago: number, part = 1): { y: number; yaw: number } {
    if (this.head < 0) return { y: 0, yaw: 0 };
    const i = (this.head - ago) & 63, j = (this.head - ago - 1) & 63;
    return { y: this.y[j] + (this.y[i] - this.y[j]) * part, yaw: this.yaw[j] + wrap(this.yaw[i] - this.yaw[j]) * part };
  }
}

/** Where its parts are. `turn`: how fast it turns, in radians. */
export function dragonParts(b: { x: number; y: number; z: number; yaw: number }, trail: Trail, turn: number, sitting: boolean): PartBox[] {
  const now = trail.at(0), five = trail.at(5), ten = trail.at(10), tilt = (five.y - ten.y) * 10 * Math.PI / 180, ct = Math.cos(tilt), st = Math.sin(tilt);
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw), hy = b.yaw - turn * 0.01, hx = -Math.sin(hy), hz = -Math.cos(hy);
  const up = sitting ? -1 : five.y - now.y;
  const at = (part: DragonPart, width: number, height: number, x: number, y: number, z: number): PartBox => ({ part, x: b.x + x, y: b.y + y, z: b.z + z, width, height });
  const out = [
    at('head', 1, 1, hx * 6.5 * ct, up + st * 6.5, hz * 6.5 * ct), at('neck', 3, 3, hx * 5.5 * ct, up + st * 5.5, hz * 5.5 * ct),
    at('body', 5, 3, fx * 0.5, 0, fz * 0.5), at('wing', 4, 2, rx * 4.5, 2, rz * 4.5), at('wing', 4, 2, -rx * 4.5, 2, -rz * 4.5),
  ];
  for (let i = 0; i < 3; i++) {
    const l = trail.at(12 + i * 2), a = b.yaw + wrap(l.yaw - five.yaw), far = (i + 1) * 2;
    out.push(at('tail', 2, 2, (-fx * 1.5 + Math.sin(a) * far) * ct, l.y - five.y - (far + 1.5) * st + 1.5, (-fz * 1.5 + Math.cos(a) * far) * ct));
  }
  return out;
}

/** The part a ray meets first, and how far along: for what a player looks at. */
export function dragonHit(parts: readonly PartBox[], ray: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => number | null): { part: DragonPart; t: number } | null {
  let best: { part: DragonPart; t: number } | null = null;
  for (const p of parts) {
    const h = p.width / 2, t = ray(p.x - h, p.y, p.z - h, p.x + h, p.y + p.height, p.z + h);
    if (t !== null && (!best || t < best.t)) best = { part: p.part, t };
  }
  return best;
}
