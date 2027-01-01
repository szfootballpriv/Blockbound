import { AIR, BLOCKS } from '../../world/blocks';
import { dice, hills, mix, type Canvas, type Face, type Paint } from './Canvas';
import { stamp } from './stamp';

/**
 * Sky Battle is played on islands over nothing: eight to start on in a ring,
 * smaller ones with better chests between them and the middle, and the best
 * chest of all on the big one in the middle. Every map is of its own kind and
 * has several floors; the eight a round starts on are the same, turned, so
 * nobody is better off.
 */
export const SKY = 76;

/** A place on a ring: 0 is south, and then on like the hands of a clock, eight of them all round. */
export const at = (k: number, r: number): [number, number] => { const a = (k * Math.PI) / 4; return [Math.round(-Math.sin(a) * r), Math.round(Math.cos(a) * r)]; };
const STANDS = ['oak_planks', 'light_gray_concrete', 'cyan_concrete', 'purple_concrete', 'gold_block'];
/** A chest to be searched, on a block that says how good it is. */
export function loot(c: Canvas, x: number, y: number, z: number, tier: number, face: Face = 'south', of?: number): void {
  c.set(x, y - 1, z, STANDS[tier]);
  c.set(x, y, z, face === 'south' ? 'chest' : `chest_single_${face}`);
  c.set(x, y + 1, z, 'air');
  c.mark('chest', x, y, z, { tag: String(tier), ...(of === undefined ? {} : { of }) });
}
/** Four who start here, near one another. */
export const starts = (c: Canvas, spots: [number, number][], y = 1): void => { for (const [x, z] of spots) c.mark('start', x, y, z); };
/** A roof of steps, round by round smaller. Returns how high it got. */
export function roof(c: Canvas, x: number, y: number, z: number, rx: number, rz: number, kind: string, cap: Paint, rounds = 99): number {
  let i = 0;
  for (; i < rounds && rx - i > 0 && rz - i > 0; i++) {
    const a = rx - i, b = rz - i, h = y + i;
    for (let k = -a; k <= a; k++) { c.stair(x + k, h, z + b, kind, 'north'); c.stair(x + k, h, z - b, kind, 'south'); }
    for (let k = -b + 1; k < b; k++) { c.stair(x - a, h, z + k, kind, 'east'); c.stair(x + a, h, z + k, kind, 'west'); }
  }
  c.box(x - (rx - i), y + i - (rounds < 99 ? 1 : 0), z - (rz - i), x + (rx - i), y + i - (rounds < 99 ? 1 : 0), z + (rz - i), cap);
  return y + i;
}
const nameOf = (n: number): string => BLOCKS[n].name.slice(11);
const near = (c: Canvas, x: number, y: number, z: number): boolean => [...(c.marks.start ?? []), ...(c.marks.chest ?? [])].some((m) => Math.abs(m.y - y) < 2 && Math.hypot(m.x - 0.5 - x, m.z - 0.5 - z) < 1.6);
/** Plants here and there on what is on top, from height `high` down. */
export function strew(c: Canvas, r: number, on: string[], things: (string | number)[], much: number, salt: number, high = 16): void {
  const pick = mix(...things);
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) for (let y = high; y >= -6; y--) {
    const n = c.at(x, y, z);
    if (!n) continue;
    if (c.at(x, y + 1, z) === 0 && on.includes(nameOf(n)) && dice(x, y, z, salt) < much && !near(c, x, y + 1, z)) c.set(x, y + 1, z, pick(x, y, z));
    break;
  }
}

/** Something round and hilly that hangs in the air: `top` says how high the ground is at a place, seen from its middle. */
export function land(c: Canvas, cx: number, cz: number, r: number, o: { top?: (x: number, z: number, d: number) => number; skin: Paint; soil: Paint; rock: Paint; salt: number; deep?: number; rough?: number; y?: number }): void {
  const n = Math.ceil(r * 1.25 + 1), y0 = o.y ?? 0, deep = o.deep ?? 1, rough = o.rough ?? 0.36;
  for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) {
    const a = Math.atan2(z, x), edge = r * (1 + (hills(Math.cos(a) * 9 + cx, Math.sin(a) * 9 + cz, 4, o.salt) - 0.5) * rough), d = Math.hypot(x, z) / edge;
    if (d > 1) continue;
    const h = Math.round(o.top?.(x, z, Math.hypot(x, z)) ?? 0), root = hills(cx + x, cz + z, 3.5, o.salt + 5);
    const down = Math.round((1 - d ** 2.2) * r * 0.62 * deep + root * root * r * 0.75 * deep * (1 - d) + dice(cx + x, 3, cz + z, o.salt) * 1.6);
    for (let y = h; y >= -down; y--) c.set(cx + x, y0 + y, cz + z, y === h ? o.skin : y > h - 3 ? o.soil : o.rock);
  }
}
/** The height of a hill at a place: flat on top at `h`, and `k` blocks down for every one outwards. */
export const mound = (px: number, pz: number, h: number, flat: number, k: number) => (x: number, z: number): number => Math.max(0, Math.min(h, h - (Math.hypot(x - px, z - pz) - flat) * k));
/** A passage from place to place (at the height of the feet), dug out and with a floor all along. (Never steeper than one down for every one on, or nobody gets out again.) */
export function cave(c: Canvas, pts: [number, number, number][], r: number, floor: Paint, high = 3): void {
  const cells = new Map<string, { x: number; z: number; y: number; d: number }>();
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1;
    for (let z = Math.floor(Math.min(az, bz) - r); z <= Math.max(az, bz) + r + 1; z++) for (let x = Math.floor(Math.min(ax, bx) - r); x <= Math.max(ax, bx) + r + 1; x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      const k = `${x},${z}`, was = cells.get(k);
      if (d <= r + 0.3 && (!was || d < was.d)) cells.set(k, { x, z, y: Math.round(ay + (by - ay) * t), d });
    }
  }
  for (const q of cells.values()) for (let y = q.y; y < q.y + high + (q.d < r - 0.8 ? 1 : 0); y++) c.set(q.x, y, q.z, 'air');
  for (const q of cells.values()) c.set(q.x, q.y - 1, q.z, floor);
}
const WAY = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] } as const;
/** Steps going up towards `face`: the first one on the height of the feet. `w`: how wide to each side. */
export function flight(c: Canvas, x: number, y: number, z: number, face: Face, n: number, kind: string, w = 1, fill?: Paint, clear = 3): void {
  const [dx, dz] = WAY[face];
  for (let i = 0; i < n; i++) for (let s = -w; s <= w; s++) {
    const px = x + dx * i + dz * s, pz = z + dz * i + dx * s;
    if (clear) c.box(px, y + i + 1, pz, px, y + i + clear, pz, 'air');
    c.stair(px, y + i, pz, kind, face);
    if (fill) for (let h = y + i - 1; h > y + i - 14 && c.at(px, h, pz) === AIR; h--) c.set(px, h, pz, fill);
  }
}
/** A brook from here on over the edge, and down. */
export function brook(c: Canvas, x: number, y: number, z: number, face: Face, w = 0, down = 12): void {
  const [dx, dz] = WAY[face];
  for (let s = -w; s <= w; s++) for (let i = 0; i < 24; i++) {
    const px = x + dx * i + dz * s, pz = z + dz * i + dx * s;
    if (c.at(px, y, pz) === AIR) { c.box(px, y - down - (s ? 0 : 3), pz, px, y, pz, 'water'); break; }
    c.set(px, y, pz, 'water'); c.box(px, y + 1, pz, px, y + 2, pz, 'air');
    if (c.at(px, y - 1, pz) === AIR) c.set(px, y - 1, pz, 'stone');
  }
}
/** Floors one over the other, each a little smaller, open on all sides, with a ladder inside from one to the next. Returns the height of each floor's feet. */
export function storeys(c: Canvas, x: number, y: number, z: number, radii: number[], o: { floor: Paint; post: Paint; wall: Paint; beam: Paint; roof: string; cap: Paint; light: string; eaves?: number }): number[] {
  const feet: number[] = [];
  radii.forEach((r, i) => {
    const y0 = y + i * 6, last = i === radii.length - 1;
    c.box(x - r, y0, z - r, x + r, y0, z + r, o.floor);
    c.walls(x - r, y0 + 1, z - r, x + r, y0 + 4, z + r, (bx, h, bz) => { const a = Math.abs(bx - x), b = Math.abs(bz - z), k = Math.min(a, b); return a === r && b === r ? pick(o.post, bx, h, bz) : k <= 1 && h < y0 + 4 ? null : h === y0 + 4 ? pick(o.beam, bx, h, bz) : pick(o.wall, bx, h, bz); });
    c.box(x - r, y0 + 5, z - r, x + r, y0 + 5, z + r, o.beam);
    roof(c, x, y0 + 5, z, r + (o.eaves ?? 2), r + (o.eaves ?? 2), o.roof, o.cap, last ? 99 : 2);
    c.box(x - r, y0 + 5, z - r, x + r, y0 + 5, z + r, o.beam);
    c.set(x, y0 + 4, z, o.light);
    if (i) { // the ladder that comes up into this floor, and what it hangs on
      const lx = x + r - 1, lz = z - r + 1;
      c.pillar(lx, y0 - 5, y0 - 1, lz - 1, o.post);
      c.pillar(lx, y0 - 5, y0, lz, 'ladder');
    }
    feet.push(y0 + 1);
  });
  return feet;
}
const pick = (p: Paint, x: number, y: number, z: number): string | null => (typeof p === 'string' ? p : p(x, y, z));

export interface Plan {
  /** What everybody starts on, drawn as the southern one, looking north to the middle. */
  home: Canvas; far: number;
  /** Those between: how far along the ring (0 to 8), how far out, how high, which, and turned how often. */
  between: [k: number, r: number, y: number, what: Canvas, quarters?: number][];
  middle: Canvas; high?: number;
}
export function lay(c: Canvas, o: Plan): void {
  for (let k = 0; k < 8; k++) { const [x, z] = at(k, o.far); stamp(c, o.home, x, SKY, z, Math.floor(k / 2), { of: k }); }
  o.between.forEach(([k, r, y, what, q], i) => { const [x, z] = at(k, r); stamp(c, what, x, SKY + y, z, q ?? Math.floor(((k % 8) + 0.5) / 2), { of: 10 + i }); });
  stamp(c, o.middle, 0, SKY + (o.high ?? 2), 0, 0, { of: 100 });
  // Where one can walk about on each of them: at a chest that stands on its ground.
  const highOf = (of: number): number => SKY + 1 + (of < 10 ? 0 : of === 100 ? o.high ?? 2 : o.between[of - 10][2]);
  for (const of of [...Array(8).keys(), ...o.between.map((_, i) => 10 + i), 100]) {
    const own = c.marks.chest.filter((m) => m.of === of), off = (y: number) => Math.abs(y - highOf(of)), least = Math.min(...own.map((m) => off(m.y)));
    for (const m of own.filter((q) => off(q.y) === least)) c.mark('isle', m.x - 0.5, m.y, m.z - 0.5, { of });
  }
  // Everybody looks to the middle at first.
  for (const m of c.marks.start) m.yaw = Math.atan2(m.x - 0.5, m.z - 0.5);
  c.mark('watch', 0, SKY + 30, 30);
}
/** The same thing eight or four times, evenly round. */
export const ring = (n: 4 | 8, from: number, r: number, y: number | number[], ...what: Canvas[]): Plan['between'] => Array.from({ length: n }, (_, i) => [from + (i * 8) / n, r, typeof y === 'number' ? y : y[i % y.length], what[i % what.length]]);
