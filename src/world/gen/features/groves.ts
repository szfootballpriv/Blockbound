import * as B from '../../blocks';
import type { TreeSpec, TreeWriter } from './trees';

/**
 * The trees of Stage 12: cherry, pale oak, mangrove and poplar, and what
 * hangs on them. Pure shapes, as in trees.ts: anything that hangs is put with
 * `vine`, which only fills air; what stands on the ground asks `floor` where
 * that is.
 */

interface Dice { next(): number; int(n: number): number }
const SIDES = [['east', 1, 0], ['west', -1, 0], ['south', 0, 1], ['north', 0, -1]] as const;
const ends = (id: number): number => B.LOG_AXES.get(id)![1];
const ways = (id: number): number => B.LOG_AXES.get(id)![2];

/** vanilla CherryTrunkPlacer and CherryFoliagePlacer: one to three arms, each under a flat round cloud with a fringe. */
export function cherry(t: TreeSpec, w: TreeWriter, r: Dice): void {
  const h = t.height, log = B.CHERRY_LOG, arms = 1 + r.int(3), tops: [number, number, number][] = [];
  const first = Math.max(0, h - 1 - 4 + r.int(2));
  let second = Math.max(0, h - 1 - 4);
  if (second >= first) second++;
  const tall = arms === 3 ? h : arms === 2 ? Math.max(first, second) + 1 : first + 1;
  w.ground(t.x, t.y - 1, t.z);
  for (let i = 0; i < tall; i++) w.log(t.x, t.y + i, t.z, log);
  if (arms === 3) tops.push([t.x, t.y + tall, t.z]);
  const side = r.int(4);
  const arm = ([, dx, dz]: (typeof SIDES)[number], start: number, more: boolean): void => {
    const endY = h - 1 - r.int(2), low = more || endY < start, len = 2 + r.int(3) + (low ? 1 : 0), lying = dx ? ends(log) : ways(log);
    let x = t.x, y = t.y + start, z = t.z;
    const tx = t.x + dx * len, tz = t.z + dz * len, ty = t.y + endY;
    for (let i = 0; i < (low ? 2 : 1); i++) { x += dx; z += dz; w.log(x, y, z, lying); }
    const up = ty > y ? 1 : -1;
    for (;;) {
      const far = Math.abs(tx - x) + Math.abs(tz - z) + Math.abs(ty - y);
      if (!far) break;
      if (r.next() < Math.abs(ty - y) / far) { y += up; w.log(x, y, z, log); } else { x += dx; z += dz; w.log(x, y, z, lying); }
    }
    tops.push([tx, ty + 1, tz]);
  };
  arm(SIDES[side], first, tall - 1 > first);
  if (arms > 1) arm(SIDES[side ^ 1], second, tall - 1 > second);
  const leaf = B.CHERRY_LEAVES;
  for (const [x, y, z] of tops) {
    const row = (rad: number, dy: number, fringe = false) => {
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        const ax = Math.abs(dx), az = Math.abs(dz), corner = ax === rad && az === rad;
        if (dy === -1 && (ax === rad || az === rad) && r.next() < 0.25) continue;
        if (rad > 2 ? corner || (ax + az > rad * 2 - 2 && r.next() < 0.25) : corner && r.next() < 0.25) continue;
        w.leaf(x + dx, y + dy, z + dz, leaf);
        if (fringe && (ax === rad || az === rad) && r.next() < 0.16667) { w.leaf(x + dx, y + dy - 1, z + dz, leaf); if (r.next() < 0.33333) w.leaf(x + dx, y + dy - 2, z + dz, leaf); }
      }
    };
    row(1, 2); row(2, 1); row(3, 0); row(3, -1, true); row(2, -2, true);
  }
}

/** vanilla DarkOakTrunkPlacer in pale oak, with the moss that hangs on it (PaleMossDecorator) and, now and then, a heart inside. */
export function paleOak(t: TreeSpec, w: TreeWriter, r: Dice, heart: boolean): void {
  const h = t.height, log = B.PALE_OAK_LOG, leaf = B.PALE_OAK_LEAVES, bend = h - r.int(4), [, dx, dz] = SIDES[r.int(4)], leaves = new Set<string>(), logs: [number, number, number][] = [];
  let lean = 2 - r.int(3), x = t.x, z = t.z;
  const put = (a: number, b: number, c: number) => { w.log(a, b, c, log); logs.push([a, b, c]); };
  for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) w.ground(t.x + a, t.y - 1, t.z + c);
  for (let i = 0; i < h; i++) {
    if (i >= bend && lean > 0) { x += dx; z += dz; lean--; }
    for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(x + a, t.y + i, z + c);
  }
  const top = t.y + h - 1, green = (a: number, b: number, c: number) => { w.leaf(a, b, c, leaf); leaves.add(`${a},${b},${c}`); };
  /** Leaves about the middle of a trunk two wide, `rad` out from its sides. */
  const row = (cx: number, cy: number, cz: number, rad: number, wide: boolean, trim: (ax: number, az: number) => boolean) => {
    const hi = wide ? 1 : 0;
    for (let c = -rad; c <= rad + hi; c++) for (let a = -rad; a <= rad + hi; a++) { const ax = a < 0 ? -a : wide ? Math.max(0, a - 1) : a, az = c < 0 ? -c : wide ? Math.max(0, c - 1) : c; if (!trim(ax, az)) green(cx + a, cy, cz + c); }
  };
  row(x, top, z, 2, true, () => false);
  row(x, top + 1, z, 3, true, (ax, az) => ax + az > 5);
  row(x, top + 2, z, 2, true, (ax, az) => ax === 2 && az === 2);
  if (r.next() < 0.5) row(x, top + 3, z, 0, true, () => false);
  for (let a = -1; a <= 2; a++) for (let c = -1; c <= 2; c++) {
    if ((a >= 0 && a <= 1 && c >= 0 && c <= 1) || r.int(3) > 0) continue;
    const down = r.int(3) + 2;
    for (let k = 0; k < down; k++) put(t.x + a, top - k - 1, t.z + c);
    row(t.x + a, top, t.z + c, 2, false, (ax, az) => ax === 2 && az === 2); row(t.x + a, top - 1, t.z + c, 1, false, () => false);
  }
  const wood = new Set(logs.map((l) => l.join()));
  if (heart) {
    // vanilla CreakingHeartDecorator: in the place of a log with wood on every side.
    const inside = logs.filter(([a, b, c]) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every(([i, j, k]) => wood.has(`${a + i},${b + j},${c + k}`)));
    if (inside.length) { const [a, b, c] = inside[r.int(inside.length)]; w.log(a, b, c, B.stBlock({ kind: 'heart', axis: 'y', state: 'dormant', grown: true })); }
  }
  const hang = (a: number, b: number, c: number) => {
    if (wood.has(`${a},${b},${c}`) || leaves.has(`${a},${b},${c}`)) return;
    let n = 1;
    while (r.next() >= 0.5 && n < 12 && !wood.has(`${a},${b - n},${c}`) && !leaves.has(`${a},${b - n},${c}`) && (w.floor?.(a, c, b) ?? t.y - 1) < b - n) n++;
    for (let k = 0; k < n; k++) w.vine(a, b - k, c, B.stBlock({ kind: 'hanging_moss', tip: k === n - 1 }));
  };
  for (const [a, b, c] of logs) if (r.next() < 0.4) hang(a, b - 1, c);
  for (const l of leaves) if (r.next() < 0.15) { const [a, b, c] = l.split(',').map(Number); hang(a, b - 1, c); }
}

/** vanilla MangroveRootPlacer, UpwardsBranchingTrunkPlacer and RandomSpreadFoliagePlacer: a trunk that stands on its roots over mud and water. */
export function mangrove(t: TreeSpec, w: TreeWriter, r: Dice): void {
  const h = t.height, big = h > 8, lift = big ? 3 + r.int(5) : 1 + r.int(3), log = B.MANGROVE_LOG, base = t.y + lift, spots: [number, number, number][] = [], floor = (x: number, z: number, y: number) => w.floor?.(x, z, y) ?? t.y - 1;
  const root = (x: number, y: number, z: number) => { (w.root ?? ((a, b, c) => w.log(a, b, c, B.MANGROVE_ROOTS)))(x, y, z); };
  // Straight down under the trunk, and out and down on every side.
  if (base - 1 > floor(t.x, t.z, base)) root(t.x, base - 1, t.z);
  for (const [, dx, dz] of SIDES) {
    let x = t.x + dx, z = t.z + dz, y = base, out = 1;
    for (let n = 0; n < 15; n++) {
      const ground = floor(x, z, y);
      if (y <= ground) { if (y === ground) root(x, y, z); break; }
      root(x, y, z);
      if (n === 0 && r.next() < 0.5) w.vine(x, y + 1, z, B.MOSS_CARPET);
      const down = out > 8 || (out > 5 ? r.next() >= 0.2 : r.next() < 0.2 || r.next() < 0.5);
      if (out > 5 && out <= 8 && !down) root(x, y - 1, z);
      if (down) y--; else { x += dx; z += dz; out++; }
    }
  }
  const steps = big ? 6 : 4;
  for (let i = 0; i < h; i++) {
    const y = base + i;
    w.log(t.x, y, t.z, log);
    if (i < h - 1 && r.next() < 0.5) {
      const [, dx, dz] = SIDES[r.int(4)];
      let x = t.x, z = t.z, at = y, left = 1 + r.int(steps);
      for (let k = 0; k < h && left > 0; k++, left--) {
        if (k < 1) continue;
        at = y + k; x += dx; z += dz;
        w.log(x, at, z, log);
        spots.push([x, at + 1, z]);
      }
      if (at - y > 1) spots.push([x, at + 1, z], [x, at - 1, z]);
    }
    if (i === h - 1) spots.push([t.x, y + 1, t.z]);
  }
  const leaves = new Set<string>();
  for (const [x, y, z] of spots) for (let i = 0; i < 70; i++) {
    const a = x + r.int(3) - r.int(3), b = y + r.int(2) - r.int(2), c = z + r.int(3) - r.int(3);
    w.leaf(a, b, c, B.MANGROVE_LEAVES); leaves.add(`${a},${b},${c}`);
  }
  const taken = new Set<string>();
  for (const l of leaves) {
    const [a, b, c] = l.split(',').map(Number);
    for (const [dx, dz, id] of [[-1, 0, B.VINE_EAST], [1, 0, B.VINE_WEST], [0, -1, B.VINE_SOUTH], [0, 1, B.VINE_NORTH]] as const) if (r.next() < 0.125 && !leaves.has(`${a + dx},${b},${c + dz}`)) for (let k = 0; k < 5 && !leaves.has(`${a + dx},${b - k},${c + dz}`); k++) w.vine(a + dx, b - k, c + dz, id);
    if (r.next() >= 0.14 || leaves.has(`${a},${b - 1},${c}`) || leaves.has(`${a},${b - 2},${c}`) || taken.has(`${a},${b - 1},${c}`)) continue;
    w.vine(a, b - 1, c, B.HANGING_PROPAGULE[r.int(5)]);
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) taken.add(`${a + i},${b - 1},${c + k}`);
  }
}

/** A poplar: straight and narrow, its crown a tall flame, with short arms inside it and shelf mushrooms on the bare foot now and then. */
export function poplar(t: TreeSpec, w: TreeWriter, r: Dice): void {
  const h = t.height, log = B.POPLAR_LOG, leaf = B.POPLAR_LEAVES[t.variant ?? 0], top = t.y + h - 1, crown = 5 + r.int(2) + Math.floor(h / 3), low = top - crown + 3;
  w.ground(t.x, t.y - 1, t.z);
  for (let i = 0; i < h; i++) w.log(t.x, t.y + i, t.z, log);
  for (let i = 1 + r.int(4), s = r.int(4); i > 0; i--, s++) { const [, dx, dz] = SIDES[s & 3], y = Math.min(top - 1, low + 1 + r.int(3)); w.log(t.x + dx, y, t.z + dz, dx ? ends(log) : ways(log)); }
  for (let y = low; y <= top + 3; y++) {
    const k = (y - low) / (top + 3 - low), rad = k < 0.12 ? 1.5 : 2.45 * Math.sqrt(Math.max(0, 1 - Math.max(0, k - 0.3) ** 1.6 / 0.62)), n = Math.ceil(rad);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > rad + 0.25 || (d > rad - 0.7 && d > 0.5 && r.next() < 0.15)) continue;
      w.leaf(t.x + dx, y, t.z + dz, leaf);
    }
  }
  if (r.next() < 0.4) for (let i = 1 + r.int(3); i > 0; i--) { const [facing, dx, dz] = SIDES[r.int(4)], y = t.y + r.int(Math.max(1, low - t.y)); w.vine(t.x + dx, y, t.z + dz, B.stBlock({ kind: 'shelf_mushroom', facing, age: r.int(2) })); }
}

/** What a tree has lost lies about it (vanilla PlaceOnGroundDecorator). */
export function litter(t: TreeSpec, w: TreeWriter, r: Dice): void {
  if (!w.floor) return;
  for (let i = 0; i < 40; i++) {
    const x = t.x + r.int(5) - r.int(5), z = t.z + r.int(5) - r.int(5), y = w.floor(x, z, t.y + 2) + 1;
    if (Math.abs(y - t.y) < 3) w.vine(x, y, z, B.stBlock({ kind: 'petals', of: 'leaf_litter', facing: SIDES[r.int(4)][0], amount: 1 + r.int(4) }));
  }
}

/** A poplar that has come down: its stump, and its trunk along the ground (vanilla FallenTreeFeature), with shelf mushrooms on it. */
export function fallenPoplar(t: TreeSpec, w: TreeWriter, r: Dice): void { fallenTree(t, w, r, B.POPLAR_LOG, true); }

/** vanilla FallenTreeFeature: a stump, and a little way off the trunk that lies where it fell, mushrooms growing on it. */
export function fallenTree(t: TreeSpec, w: TreeWriter, r: Dice, log: number, shelves = false): void {
  const [, dx, dz] = SIDES[r.int(4)], len = 4 + r.int(4), far = 2 + r.int(2), lying = dx ? ends(log) : ways(log);
  w.log(t.x, t.y, t.z, log); w.ground(t.x, t.y - 1, t.z);
  const y = (w.floor?.(t.x + dx * far, t.z + dz * far, t.y + 2) ?? t.y - 1) + 1;
  for (let i = 0; i < len; i++) { const f = w.floor?.(t.x + dx * (far + i), t.z + dz * (far + i), t.y + 2) ?? t.y - 1; if (f >= y || f < y - 3) return; }
  for (let i = 0; i < len; i++) {
    const x = t.x + dx * (far + i), z = t.z + dz * (far + i);
    w.log(x, y, z, lying);
    if (r.next() < 0.1) w.vine(x, y + 1, z, r.next() < 0.33 ? B.RED_MUSHROOM : B.BROWN_MUSHROOM);
    if (r.next() < 0.3 && shelves) { const s = r.int(2) * 2 - 1, [facing] = SIDES.find(([, a, c]) => a === (dz ? s : 0) && c === (dx ? s : 0))!; w.vine(x + (dz ? s : 0), y, z + (dx ? s : 0), B.stBlock({ kind: 'shelf_mushroom', facing, age: r.int(2) })); }
  }
}

/** vanilla GiantTrunkPlacer and MegaPineFoliagePlacer: a trunk two wide, with leaves over all its length (spruce) or at the top alone (pine), podzol about its foot. */
export function megaSpruce(t: TreeSpec, w: TreeWriter, r: Dice, pine: boolean): void {
  const crown = pine ? 3 + r.int(5) : 13 + r.int(5), top = t.y + t.height;
  let was = 0;
  for (let y = top - crown; y <= top; y++) {
    const down = top - y, out = Math.floor(down / crown * 3.5), rad = down > 0 && out === was && (y & 1) === 0 ? out + 1 : out;
    was = out;
    for (let c = -rad; c <= rad + 1; c++) for (let a = -rad; a <= rad + 1; a++) {
      const ax = a < 0 ? -a : Math.max(0, a - 1), az = c < 0 ? -c : Math.max(0, c - 1);
      if (ax + az >= 7 || ax * ax + az * az > rad * rad) continue;
      w.leaf(t.x + a, y, t.z + c, B.SPRUCE_LEAVES);
    }
  }
  for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { w.ground(t.x + a, t.y - 1, t.z + c); for (let i = 0; i < t.height - (a + c > 0 ? r.int(2) : 0); i++) w.log(t.x + a, t.y + i, t.z + c, B.SPRUCE_LOG); }
  const round = (x: number, z: number) => { for (let c = -2; c <= 2; c++) for (let a = -2; a <= 2; a++) if (Math.abs(a) !== 2 || Math.abs(c) !== 2) { const y = w.floor?.(x + a, z + c, t.y + 2) ?? t.y - 1; if (Math.abs(y - t.y + 1) < 4) w.mass?.(x + a, y, z + c, B.PODZOL, true); } };
  round(t.x - 1, t.z - 1); round(t.x + 2, t.z - 1); round(t.x - 1, t.z + 2); round(t.x + 2, t.z + 2);
  for (let i = 0; i < 5; i++) { const n = r.int(64), a = n % 8, c = n >> 3; if (a === 0 || a === 7 || c === 0 || c === 7) round(t.x - 3 + a, t.z - 3 + c); }
}

/** vanilla SpikeFeature: a spike of packed ice, seldom one that towers, its foot far down in the ground. */
export function iceSpike(t: TreeSpec, w: TreeWriter, r: Dice): void {
  const { x, z } = t, h = 7 + r.int(4), wide = (h >> 2) + r.int(2);
  let y = t.y + r.int(4);
  if (wide > 1 && r.int(60) === 0) y += 10 + r.int(30);
  for (let k = 0; k < h; k++) {
    const f = (1 - k / h) * wide, l = Math.ceil(f);
    for (let a = -l; a <= l; a++) for (let c = -l; c <= l; c++) {
      const g = Math.abs(a) - 0.25, e = Math.abs(c) - 0.25;
      if ((a || c) && g * g + e * e > f * f) continue;
      if ((Math.abs(a) === l || Math.abs(c) === l) && r.next() > 0.75) continue;
      w.mass?.(x + a, y + k, z + c, B.PACKED_ICE);
      if (k && l > 1) w.mass?.(x + a, y - k, z + c, B.PACKED_ICE);
    }
  }
  const n = Math.min(1, Math.max(0, wide - 1));
  for (let a = -n; a <= n; a++) for (let c = -n; c <= n; c++) {
    let left = Math.abs(a) === 1 && Math.abs(c) === 1 ? r.int(5) : 50;
    for (let b = y - 1; b > 50; b--) {
      w.mass?.(x + a, b, z + c, B.PACKED_ICE);
      if (--left <= 0) { b -= 1 + r.int(5); left = r.int(5); }
    }
  }
}

/** vanilla BlockBlobFeature: a boulder of mossy cobblestone. */
export function rock(t: TreeSpec, w: TreeWriter, r: Dice): void {
  let { x, y, z } = t;
  for (let i = 0; i < 3; i++) {
    const a = r.int(2), b = r.int(2), c = r.int(2), f = (a + b + c) * 0.333 + 0.5;
    for (let j = -b; j <= b; j++) for (let k = -c; k <= c; k++) for (let l = -a; l <= a; l++) if (l * l + j * j + k * k <= f * f) w.mass?.(x + l, y + j, z + k, B.MOSSY_COBBLESTONE);
    x += r.int(2) - 1; y -= r.int(2); z += r.int(2) - 1;
  }
}
