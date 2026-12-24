/**
 * Shapes that are neither cubes nor plain boxes: levers, repeaters, rails,
 * hoppers. A block's shape is a list of parts drawn for one way of standing;
 * `modelOf` turns them the way a block state asks for and cuts them into
 * quads, once. Plain data: used by the mesher in its workers, by the pictures
 * of items, and by whoever wants to know how a cube's sides are turned.
 *
 * Everything is in pixels (a sixteenth of a block) from the cell's corner, and
 * pictures are measured from their top left, as in the files of Java Edition.
 */

export type Vec3 = [number, number, number];
/** The sides of a cell in the mesher's order: east, west, up, down, south, north. */
export type Side = 'e' | 'w' | 'u' | 'd' | 's' | 'n';
export const SIDE_ORDER: readonly Side[] = ['e', 'w', 'u', 'd', 's', 'n'];
const NORMAL: Record<Side, Vec3> = { e: [1, 0, 0], w: [-1, 0, 0], u: [0, 1, 0], d: [0, -1, 0], s: [0, 0, 1], n: [0, 0, -1] };

/** One face of a part: its tile, the piece of it that is shown, and quarter turns clockwise. */
export interface Face { t: string; uv?: [number, number, number, number]; turn?: number }
export interface Part {
  a: Vec3; b: Vec3;
  /** What is not named is not drawn. A tile alone shows the piece that lies where the face is. */
  f: Partial<Record<Side, Face | string>>;
  /** Turned about a point first, by degrees. */
  rot?: { at: Vec3; axis: 'x' | 'y' | 'z'; by: number };
  /** Shines by itself, and is not shaded. */
  glow?: boolean;
  /** Seen from behind too. */
  both?: boolean;
  /** Seen from within only: a halo about what stands in it. */
  inside?: boolean;
  /** Coloured by what the block is (the redstone in it). */
  tint?: boolean;
}
export interface Quad {
  /** Four corners, counter-clockwise from the front: 12 numbers. */
  p: number[];
  /** Where in the tile they are, in pixels from its bottom left: 8 numbers. */
  uv: number[];
  tile: string;
  n: Vec3;
  glow: boolean; both: boolean; tint: boolean;
  /** Lies in this side of the cell (in the mesher's order), so that a full block there hides it; -1 for none. */
  cull: number;
}

/** Turn a point about the middle of the cell: quarter turns about x first, then about y, as block states do. */
export function turnPoint([x, y, z]: Vec3, qx: number, qy: number): Vec3 {
  x -= 8; y -= 8; z -= 8;
  // About x: north goes down, up goes north.
  for (let i = 0; i < (qx & 3); i++) [y, z] = [z, -y];
  // About y: north goes east, east goes south.
  for (let i = 0; i < (qy & 3); i++) [x, z] = [-z, x];
  return [x + 8, y + 8, z + 8];
}
export function turnWay([x, y, z]: Vec3, qx: number, qy: number): Vec3 {
  const p = turnPoint([x + 8, y + 8, z + 8], qx, qy);
  return [p[0] - 8 || 0, p[1] - 8 || 0, p[2] - 8 || 0];
}

/** The quarter turns that make something drawn facing north face another way. */
export const TURNS: Record<'north' | 'south' | 'east' | 'west' | 'up' | 'down', [x: number, y: number]> = { north: [0, 0], east: [0, 1], south: [0, 2], west: [0, 3], down: [1, 0], up: [3, 0] };

/** Corners of a face from its top left, counter-clockwise from outside, and the piece of its tile that lies there. */
function corners(side: Side, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): { p: Vec3[]; uv: [number, number, number, number] } {
  switch (side) {
    case 'n': return { p: [[x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0]], uv: [16 - x1, 16 - y1, 16 - x0, 16 - y0] };
    case 's': return { p: [[x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], uv: [x0, 16 - y1, x1, 16 - y0] };
    case 'e': return { p: [[x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0]], uv: [16 - z1, 16 - y1, 16 - z0, 16 - y0] };
    case 'w': return { p: [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], uv: [z0, 16 - y1, z1, 16 - y0] };
    case 'u': return { p: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], uv: [x0, z0, x1, z1] };
    default: return { p: [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], uv: [x0, 16 - z1, x1, 16 - z0] };
  }
}

function about(p: Vec3, r: NonNullable<Part['rot']>, only = false): Vec3 {
  const a = (r.by * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), o: Vec3 = only ? [0, 0, 0] : r.at;
  const [x, y, z] = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  const q: Vec3 = r.axis === 'x' ? [x, y * c - z * s, y * s + z * c] : r.axis === 'y' ? [x * c + z * s, y, -x * s + z * c] : [x * c - y * s, x * s + y * c, z];
  return [q[0] + o[0], q[1] + o[1], q[2] + o[2]];
}

/** Cut parts into quads, turned the way a state asks for. */
export function quadsOf(parts: readonly Part[], [qx, qy]: readonly [number, number] = [0, 0]): Quad[] {
  const out: Quad[] = [];
  for (const part of parts) for (const side of SIDE_ORDER) {
    const face = part.f[side];
    if (!face) continue;
    const { t, uv: own, turn = 0 }: Face = typeof face === 'string' ? { t: face } : face;
    const { p, uv } = corners(side, part.a, part.b), [u0, v0, u1, v1] = own ?? uv;
    const at: [number, number][] = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]];
    let n = NORMAL[side], q = p;
    if (part.rot) { q = p.map((c) => about(c, part.rot!)); n = about(n, part.rot, true); }
    const way = turnWay(n, qx, qy), flat: number[] = [], tex: number[] = [];
    for (let i = 0; i < 4; i++) {
      const c = part.inside ? 3 - i : i;
      flat.push(...turnPoint(q[c], qx, qy));
      // (Clockwise: the top left corner shows what was a quarter before it.)
      const [u, v] = at[(c + turn) & 3];
      tex.push(u, 16 - v);
    }
    let cull = -1;
    for (let i = 0; i < 6 && !part.rot && !part.inside; i++) {
      const m = NORMAL[SIDE_ORDER[i]], axis = i >> 1 === 0 ? 0 : i >> 1 === 1 ? 1 : 2, edge = m[axis] > 0 ? 16 : 0;
      if (way[0] === m[0] && way[1] === m[1] && way[2] === m[2] && [0, 1, 2, 3].every((c) => flat[c * 3 + axis] === edge)) cull = i;
    }
    out.push({ p: flat, uv: tex, tile: t, n: way, glow: !!part.glow, both: !!part.both, tint: !!part.tint, cull });
  }
  return out;
}

/** The faces of a cube drawn for one way (`turn` clockwise, as in Face), turned: which tile each side shows now, and its quarter turns counter-clockwise (tiles.ts, FACE_ROT). */
export function turnCube(faces: Record<Side, string | [tile: string, turn: number]>, [qx, qy]: readonly [number, number]): { tiles: Record<Side, string>; turns: number[] } {
  const tiles = {} as Record<Side, string>, turns = [0, 0, 0, 0, 0, 0];
  const same = (a: Vec3, b: Vec3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  for (const side of SIDE_ORDER) {
    const face = faces[side], [tile, turn] = typeof face === 'string' ? [face, 0] : face;
    const to = SIDE_ORDER.find((s) => same(NORMAL[s], turnWay(NORMAL[side], qx, qy)))!;
    const from = corners(side, [0, 0, 0], [16, 16, 16]).p.map((c) => turnPoint(c, qx, qy)), now = corners(to, [0, 0, 0], [16, 16, 16]).p;
    // Corner 0 of the side as drawn is corner `shift` of the side it is now.
    const shift = now.findIndex((c) => same(c, from[0]));
    tiles[to] = tile;
    turns[SIDE_ORDER.indexOf(to)] = (shift - turn) & 3;
  }
  return { tiles, turns };
}
