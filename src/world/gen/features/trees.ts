import * as B from '../../blocks';
import { mix32 } from '../random';
import { cherry, fallenPoplar, fallenTree, iceSpike, litter, mangrove, megaSpruce, paleOak, poplar, rock } from './groves';

/**
 * Tree and huge-mushroom shapes. Every shape is a pure function of its spec
 * (position, size and a salt), so a tree that crosses a chunk border is drawn
 * identically by each chunk that contains part of it: each chunk simply
 * ignores blocks outside itself.
 */
export type TreeKind =
  | 'oak' | 'fancy_oak' | 'swamp_oak' | 'birch' | 'tall_birch' | 'spruce' | 'pine'
  | 'jungle' | 'mega_jungle' | 'jungle_bush' | 'acacia' | 'dark_oak'
  | 'huge_red_mushroom' | 'huge_brown_mushroom'
  | 'cherry' | 'pale_oak' | 'pale_oak_heart' | 'mangrove' | 'poplar' | 'fallen_poplar'
  | 'mega_spruce' | 'mega_pine' | 'fallen_oak' | 'fallen_birch' | 'fallen_spruce' | 'fallen_jungle' | 'ice_spike' | 'rock';

export interface TreeSpec {
  kind: TreeKind;
  x: number;
  /** y of the lowest log (one above the ground block). */
  y: number;
  z: number;
  height: number;
  salt: number;
  /** Which of a poplar's leaves: orange, red, yellow. */
  variant?: number;
  /** With its lost leaves on the ground about it. */
  litter?: boolean;
}

export interface TreeWriter {
  /** Place a log (replaces air, plants, leaves, snow). */
  log(x: number, y: number, z: number, id: number): void;
  /** Place leaves (replaces air, plants, snow). */
  leaf(x: number, y: number, z: number, id: number): void;
  /** Place a vine if the cell is air. */
  vine(x: number, y: number, z: number, id: number): void;
  /** Turn the ground under a trunk into dirt (grass/podzol only). */
  ground(x: number, y: number, z: number): void;
  /** The highest solid ground at or under this height. */
  floor?(x: number, z: number, y: number): number;
  /** Whatever takes the place of open air and natural ground alike: spikes of ice, boulders, podzol under great spruces. */
  mass?(x: number, y: number, z: number, id: number, soilOnly?: boolean): void;
  /** A mangrove's root: in mud a muddy one, in water a wet one. */
  root?(x: number, y: number, z: number): void;
  /** Cocoa on the trunk of a jungle tree, where there is air. */
  cocoa?(x: number, y: number, z: number, id: number): void;
}

/** Maximum horizontal distance from the root that any tree shape can reach. */
export const MAX_TREE_REACH = 9;

/** Small deterministic stream of random numbers from a salt. */
class Rng {
  constructor(private s: number) {}
  next(): number {
    this.s = mix32(this.s + 0x9e3779b9);
    return this.s / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

export function growTree(t: TreeSpec, w: TreeWriter): void {
  const r = new Rng(t.salt);
  shape(t, w, r);
  if (t.litter) litter(t, w, r);
  if (t.kind === 'jungle' && w.cocoa) cocoa(t, w);
}
/** vanilla CocoaDecorator: one jungle tree in five bears cocoa, on the lowest three blocks of its trunk. */
function cocoa(t: TreeSpec, w: TreeWriter): void {
  const r = new Rng(t.salt ^ 0xc0c0a);
  if (r.next() >= 0.2) return;
  for (let y = t.y; y <= t.y + 2; y++) for (const [dx, dz, facing] of [[0, 1, 'north'], [1, 0, 'west'], [0, -1, 'south'], [-1, 0, 'east']] as const) {
    if (r.next() <= 0.25) w.cocoa!(t.x + dx, y, t.z + dz, B.stBlock({ kind: 'cocoa', age: Math.floor(r.next() * 3), facing }));
  }
}
function shape(t: TreeSpec, w: TreeWriter, r: Rng): void {
  switch (t.kind) {
    case 'oak': return blobTree(t, w, r, B.OAK_LOG, B.OAK_LEAVES, false);
    case 'birch': case 'tall_birch': return blobTree(t, w, r, B.BIRCH_LOG, B.BIRCH_LEAVES, false);
    case 'swamp_oak': return swampOak(t, w, r);
    case 'fancy_oak': return fancyOak(t, w, r);
    case 'spruce': return spruce(t, w, r);
    case 'pine': return pine(t, w, r);
    case 'jungle': return blobTree(t, w, r, B.JUNGLE_LOG, B.JUNGLE_LEAVES, true);
    case 'mega_jungle': return megaJungle(t, w, r);
    case 'jungle_bush': return bush(t, w, r);
    case 'acacia': return acacia(t, w, r);
    case 'dark_oak': return darkOak(t, w, r);
    case 'cherry': return cherry(t, w, r);
    case 'pale_oak': case 'pale_oak_heart': return paleOak(t, w, r, t.kind === 'pale_oak_heart');
    case 'mangrove': return mangrove(t, w, r);
    case 'poplar': return poplar(t, w, r);
    case 'fallen_poplar': return fallenPoplar(t, w, r);
    case 'mega_spruce': case 'mega_pine': return megaSpruce(t, w, r, t.kind === 'mega_pine');
    case 'fallen_oak': return fallenTree(t, w, r, B.OAK_LOG);
    case 'fallen_birch': return fallenTree(t, w, r, B.BIRCH_LOG);
    case 'fallen_spruce': return fallenTree(t, w, r, B.SPRUCE_LOG);
    case 'fallen_jungle': return fallenTree(t, w, r, B.JUNGLE_LOG);
    case 'ice_spike': return iceSpike(t, w, r);
    case 'rock': return rock(t, w, r);
    case 'huge_red_mushroom': return hugeMushroom(t, w, r, true);
    case 'huge_brown_mushroom': return hugeMushroom(t, w, r, false);
  }
}

/**
 * Where bees would build on a tree (vanilla BeehiveDecorator): against the
 * trunk just under the lowest leaves around it, on any side but the back,
 * with its hole to the south; null when it is too low or crowded.
 */
export function nestSpot(t: TreeSpec): { x: number; y: number; z: number } | null {
  const taken = new Set<string>();
  let low = Infinity;
  const put = (x: number, y: number, z: number) => { taken.add(`${x},${y},${z}`); };
  growTree(t, {
    log: put, vine: put, ground: () => undefined,
    leaf: (x, y, z) => { put(x, y, z); if (Math.abs(x - t.x) <= 1 && z - t.z >= 0 && z - t.z <= 2) low = Math.min(low, y); },
  });
  const y = low - 1;
  if (!Number.isFinite(low) || y < t.y) return null;
  const sides = [[1, 0], [0, 1], [-1, 0]], first = mix32(t.salt ^ 0xbee) % 3;
  for (let i = 0; i < 3; i++) {
    const [dx, dz] = sides[(first + i) % 3], x = t.x + dx, z = t.z + dz;
    if (!taken.has(`${x},${y},${z}`) && !taken.has(`${x},${y},${z + 1}`)) return { x, y, z };
  }
  return null;
}

/** Vanilla "blob" foliage: 4 layers, radius 2,2,1,1 with random missing corners. */
function blobTree(t: TreeSpec, w: TreeWriter, r: Rng, log: number, leaves: number, vines: boolean): void {
  const top = t.y + t.height - 1;
  for (let y = top - 3; y <= top + 1; y++) {
    const dy = y - (top + 1);
    const rad = dy >= -1 ? 1 : 2;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad && (dy === 0 || r.next() < 0.5)) continue;
      w.leaf(t.x + dx, y, t.z + dz, leaves);
    }
  }
  trunk(t, w, log, t.height);
  if (vines) {
    // Vines on the trunk and hanging from the canopy edge.
    for (let y = t.y + 1; y < top - 1; y++) {
      if (r.next() < 0.33) w.vine(t.x - 1, y, t.z, B.VINE_EAST);
      if (r.next() < 0.33) w.vine(t.x + 1, y, t.z, B.VINE_WEST);
      if (r.next() < 0.33) w.vine(t.x, y, t.z - 1, B.VINE_SOUTH);
      if (r.next() < 0.33) w.vine(t.x, y, t.z + 1, B.VINE_NORTH);
    }
    hangingVines(t.x, top - 2, t.z, 2, w, r, 0.3);
  }
}

function trunk(t: TreeSpec, w: TreeWriter, log: number, height: number): void {
  for (let y = t.y; y < t.y + height; y++) w.log(t.x, y, t.z, log);
  w.ground(t.x, t.y - 1, t.z);
}

/** Vines hanging down from the outer edge of a square canopy of radius `rad`. */
function hangingVines(cx: number, y: number, cz: number, rad: number, w: TreeWriter, r: Rng, chance: number): void {
  const edge = rad + 1;
  // Skip the corners: canopy corners may be missing, and vines need a leaf behind them.
  for (let d = -rad + 1; d <= rad - 1; d++) {
    const spots: [number, number, number][] = [
      [cx - edge, cz + d, B.VINE_EAST], [cx + edge, cz + d, B.VINE_WEST],
      [cx + d, cz - edge, B.VINE_SOUTH], [cx + d, cz + edge, B.VINE_NORTH],
    ];
    for (const [x, z, id] of spots) {
      if (r.next() >= chance) continue;
      const len = 1 + r.int(4);
      for (let k = 0; k < len; k++) w.vine(x, y - k, z, id);
    }
  }
}

function swampOak(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const top = t.y + t.height - 1;
  for (let y = top - 3; y <= top + 1; y++) {
    const dy = y - (top + 1);
    const rad = dy >= -1 ? 2 : 3;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad && (dy === 0 || r.next() < 0.5)) continue;
      w.leaf(t.x + dx, y, t.z + dz, B.OAK_LEAVES);
    }
  }
  trunk(t, w, B.OAK_LOG, t.height);
  hangingVines(t.x, top - 3, t.z, 3, w, r, 0.45);
}

/** Large branching oak: a tall trunk with branches ending in leaf clusters. */
function fancyOak(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const h = t.height;
  const cluster = (cx: number, cy: number, cz: number) => {
    for (let dy = 0; dy < 4; dy++) {
      const rad = dy === 0 || dy === 3 ? 2 : 3;
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dz * dz > rad * rad - (dy === 0 || dy === 3 ? 1 : 0) + 0.5) continue;
        w.leaf(cx + dx, cy + dy, cz + dz, B.OAK_LEAVES);
      }
    }
  };
  const branches = 2 + r.int(3);
  for (let i = 0; i < branches; i++) {
    const a = r.next() * Math.PI * 2;
    const len = 2 + r.int(3);
    const by = t.y + Math.floor(h * 0.45) + r.int(Math.max(1, Math.floor(h * 0.4)));
    let bx = t.x, bz = t.z, yy = by;
    for (let k = 1; k <= len; k++) {
      bx = t.x + Math.round(Math.cos(a) * k);
      bz = t.z + Math.round(Math.sin(a) * k);
      if (k % 2 === 0) yy++;
      w.log(bx, yy, bz, B.OAK_LOG);
    }
    cluster(bx, yy, bz);
  }
  cluster(t.x, t.y + h - 2, t.z);
  trunk(t, w, B.OAK_LOG, h);
}

function spruce(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const top = t.y + t.height - 1;
  w.leaf(t.x, top + 1, t.z, B.SPRUCE_LEAVES);
  w.leaf(t.x, top + 2, t.z, B.SPRUCE_LEAVES);
  const bottom = t.y + 1 + r.int(2);
  const maxR = t.height > 8 ? 3 : 2;
  let rad = 0;
  for (let y = top; y >= bottom; y--) {
    const k = top - y;
    rad = k === 0 ? 1 : k % 2 === 1 ? Math.min(maxR, 1 + (k >> 1) % (maxR + 1)) : Math.max(1, rad - 1);
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad && rad > 0) continue;
      w.leaf(t.x + dx, y, t.z + dz, B.SPRUCE_LEAVES);
    }
  }
  trunk(t, w, B.SPRUCE_LOG, t.height);
}

/** Pine: long bare trunk with a small cone at the top. */
function pine(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const top = t.y + t.height - 1;
  w.leaf(t.x, top + 1, t.z, B.SPRUCE_LEAVES);
  const layers = 3 + r.int(2);
  for (let i = 0; i < layers; i++) {
    const y = top - i;
    const rad = i === 0 ? 1 : i === layers - 1 ? 1 : 2;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
      w.leaf(t.x + dx, y, t.z + dz, B.SPRUCE_LEAVES);
    }
  }
  trunk(t, w, B.SPRUCE_LOG, t.height);
}

function megaJungle(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const h = t.height;
  const top = t.y + h - 1;
  // 2x2 trunk occupying (x..x+1, z..z+1).
  for (let y = t.y; y <= top; y++) for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) w.log(t.x + dx, y, t.z + dz, B.JUNGLE_LOG);
  for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) w.ground(t.x + dx, t.y - 1, t.z + dz);
  const crown = (cx: number, cy: number, cz: number, rad: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      const rr = dy === 1 ? rad - 1 : rad;
      for (let dz = -rr; dz <= rr + 1; dz++) for (let dx = -rr; dx <= rr + 1; dx++) {
        const ex = dx - 0.5, ez = dz - 0.5;
        if (ex * ex + ez * ez > (rr + 0.5) * (rr + 0.5)) continue;
        w.leaf(cx + dx, cy + dy, cz + dz, B.JUNGLE_LEAVES);
      }
    }
  };
  crown(t.x, top, t.z, 4);
  // Side branches with small leaf blobs.
  for (let y = t.y + Math.floor(h / 2); y < top - 3; y += 2 + r.int(3)) {
    const a = r.next() * Math.PI * 2;
    const len = 2 + r.int(2);
    const bx = t.x + Math.round(Math.cos(a) * len), bz = t.z + Math.round(Math.sin(a) * len);
    for (let k = 1; k <= len; k++) w.log(t.x + Math.round(Math.cos(a) * k), y + (k === len ? 1 : 0), t.z + Math.round(Math.sin(a) * k), B.JUNGLE_LOG);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dz) <= 3) w.leaf(bx + dx, y + 2, bz + dz, B.JUNGLE_LEAVES);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.leaf(bx + dx, y + 3, bz + dz, B.JUNGLE_LEAVES);
  }
  // Vines up the trunk.
  for (let y = t.y; y < top - 1; y++) {
    if (r.next() < 0.55) w.vine(t.x - 1, y, t.z + r.int(2), B.VINE_EAST);
    if (r.next() < 0.55) w.vine(t.x + 2, y, t.z + r.int(2), B.VINE_WEST);
    if (r.next() < 0.55) w.vine(t.x + r.int(2), y, t.z - 1, B.VINE_SOUTH);
    if (r.next() < 0.55) w.vine(t.x + r.int(2), y, t.z + 2, B.VINE_NORTH);
  }
}

function bush(t: TreeSpec, w: TreeWriter, r: Rng): void {
  w.log(t.x, t.y, t.z, B.JUNGLE_LOG);
  w.ground(t.x, t.y - 1, t.z);
  for (let dy = 0; dy <= 2; dy++) {
    const rad = 2 - dy;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad && rad > 0 && r.next() < 0.6) continue;
      w.leaf(t.x + dx, t.y + dy, t.z + dz, B.OAK_LEAVES);
    }
  }
}

/** Acacia: a trunk that bends diagonally, ending in flat canopies. */
function acacia(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const canopy = (cx: number, cy: number, cz: number, big: boolean) => {
    const rad = big ? 3 : 2;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
      if (big && Math.abs(dx) + Math.abs(dz) > 4) continue;
      w.leaf(cx + dx, cy, cz + dz, B.ACACIA_LEAVES);
    }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.leaf(cx + dx, cy + 1, cz + dz, B.ACACIA_LEAVES);
    for (const [dx, dz] of dirs) w.leaf(cx + dx * 2, cy + 1, cz + dz * 2, B.ACACIA_LEAVES);
  };
  const h = t.height;
  const bendAt = h - 1 - r.int(3);
  const [ddx, ddz] = dirs[r.int(4)];
  const lean = 1 + r.int(3);
  let x = t.x, z = t.z, y = t.y;
  w.ground(t.x, t.y - 1, t.z);
  for (let i = 0; i < h; i++) {
    if (i >= bendAt && lean > i - bendAt) { x += ddx; z += ddz; }
    w.log(x, y, z, B.ACACIA_LOG);
    y++;
  }
  canopy(x, y, z, true);
  // Optional second, shorter branch in another direction.
  if (r.next() < 0.6) {
    let [ox, oz] = dirs[r.int(4)];
    if (ox === ddx && oz === ddz) { ox = -ox; oz = -oz; }
    let bx = t.x, bz = t.z, by = t.y + bendAt - 1 - r.int(2);
    const len = 1 + r.int(3);
    for (let i = 0; i < len; i++) { bx += ox; bz += oz; by++; w.log(bx, by, bz, B.ACACIA_LOG); }
    canopy(bx, by + 1, bz, false);
  }
}

function darkOak(t: TreeSpec, w: TreeWriter, r: Rng): void {
  const h = t.height;
  const top = t.y + h - 1;
  for (let y = t.y; y <= top; y++) for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) w.log(t.x + dx, y, t.z + dz, B.DARK_OAK_LOG);
  for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) w.ground(t.x + dx, t.y - 1, t.z + dz);
  for (let dy = -2; dy <= 1; dy++) {
    const rad = dy === 1 ? 2 : dy === -2 ? 3 : 4;
    for (let dz = -rad; dz <= rad + 1; dz++) for (let dx = -rad; dx <= rad + 1; dx++) {
      const ex = dx - 0.5, ez = dz - 0.5;
      if (ex * ex + ez * ez > rad * rad + 1 || (dy === -2 && r.next() < 0.35)) continue;
      w.leaf(t.x + dx, top + dy, t.z + dz, B.DARK_OAK_LEAVES);
    }
  }
  // A few short side limbs below the canopy.
  for (let i = 0; i < 2 + r.int(3); i++) {
    const side = r.int(4);
    const bx = t.x + (side === 0 ? -1 : side === 1 ? 2 : r.int(2));
    const bz = t.z + (side === 2 ? -1 : side === 3 ? 2 : r.int(2));
    const by = top - 2 - r.int(2);
    w.log(bx, by, bz, B.DARK_OAK_LOG);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.leaf(bx + dx, by + 1, bz + dz, B.DARK_OAK_LEAVES);
  }
}

function hugeMushroom(t: TreeSpec, w: TreeWriter, r: Rng, red: boolean): void {
  const h = t.height;
  const top = t.y + h - 1;
  for (let y = t.y; y <= top; y++) w.log(t.x, y, t.z, B.MUSHROOM_STEM);
  w.ground(t.x, t.y - 1, t.z);
  const cap = red ? B.RED_MUSHROOM_BLOCK : B.BROWN_MUSHROOM_BLOCK;
  if (red) {
    // Dome: a 3x3 roof with 5-block-wide hanging sides.
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.log(t.x + dx, top + 1, t.z + dz, cap);
    for (let y = top - 2; y <= top; y++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (!edge || (Math.abs(dx) === 2 && Math.abs(dz) === 2)) continue;
      w.log(t.x + dx, y, t.z + dz, cap);
    }
  } else {
    const rad = 3;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
      w.log(t.x + dx, top + 1, t.z + dz, cap);
    }
  }
  void r;
}
