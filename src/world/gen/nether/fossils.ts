import * as B from '../../blocks';
import { IS_SOLID } from '../../blocks';
import { hashInts, Random } from '../random';
import { Over, type Site } from './features';

/**
 * The bones of giants in the Soul Sand Valley (vanilla NetherFossilPieces has
 * fourteen saved shapes; these are built up from parts instead): backbones
 * with ribs, skulls, tusks and single great bones, half sunk in the ground.
 */
type Put = (a: number, h: number, b: number, axis: 0 | 1 | 2) => void; // along the body, up, across; the way the bone runs
const UP = 0, ALONG = 1, ACROSS = 2;

function ribs(put: Put, r: Random): void {
  const pairs = 3 + r.nextInt(3), high = 4 + r.nextInt(3), wide = 3 + r.nextInt(2), length = pairs * 2 + 3;
  // The back runs along the top, sagging toward the tail.
  const back = (a: number) => high - (a < 2 || a > length - 2 ? 1 : 0) - (a > length ? 1 : 0);
  for (let a = 0; a <= length + 2; a++) put(a, back(a), 0, ALONG);
  for (let i = 0; i < pairs; i++) for (const side of [-1, 1]) {
    const a = 2 + i * 2, broken = r.nextInt(5) === 0;
    for (let b = 1; b < wide; b++) put(a, high, b * side, ACROSS);
    for (let h = high - 1; h >= (broken ? high - 2 : 0); h--) put(a, h, wide * side, UP);
    if (!broken) put(a, 0, (wide - 1) * side, ACROSS);
  }
}

function skull(put: Put, r: Random): void {
  const long = 6 + r.nextInt(2);
  for (let a = 0; a < long; a++) for (let h = 0; h < 6; h++) for (let b = -3; b <= 3; b++) {
    const edge = (a === 0 || a === long - 1 ? 1 : 0) + (h === 0 || h === 5 ? 1 : 0) + (Math.abs(b) === 3 ? 1 : 0);
    if (edge === 0 || edge === 3) continue; // hollow, and rounded at the corners
    if (h < 2 && a < long - 3) continue; // open below the back of the head
    if (a === long - 1 && h > 1 && h < 4 && Math.abs(b) > 0 && Math.abs(b) < 3) continue; // eyes
    if (a === long - 1 && h === 0 && Math.abs(b) % 2 === 1) continue; // teeth
    put(a, h, b, Math.abs(b) === 3 ? ALONG : UP);
  }
}

function tusks(put: Put, r: Random): void {
  const pairs = 2 + r.nextInt(3), high = 5 + r.nextInt(4);
  for (let i = 0; i < pairs; i++) for (const side of [-1, 1]) {
    const tall = high - Math.abs(i - (pairs >> 1)), a = i * 3;
    for (let h = 0; h <= tall; h++) put(a, h, side * (h < 2 ? 3 : h < tall - 1 ? 4 : 3), UP);
    put(a, tall, side * 2, ACROSS);
  }
  for (let a = 0; a <= (pairs - 1) * 3; a++) put(a, 0, 0, ALONG);
}

function bone(put: Put, r: Random): void {
  const long = 8 + r.nextInt(5);
  for (let a = 0; a < long; a++) for (const [h, b] of [[1, 0], [1, 1], [2, 0], [2, 1]]) put(a, h + (a > long / 2 ? 1 : 0), b, ALONG);
  for (const [a, up] of [[-1, 0], [long, 1]]) for (const [h, b] of [[0, -1], [1, -1], [3, -1], [0, 2], [3, 2], [1, 2], [2, -1], [2, 2]]) put(a, h + up, b, ACROSS);
}

const KINDS = [ribs, ribs, skull, tusks, bone];

/** At every other fossil lies a ghast that has dried up (vanilla NetherFossilPieces.placeDriedGhast), from a draw of its own so all else stays where it was. */
function dryGhast(s: Site, x: number, y: number, z: number, reach: number): void {
  const r = new Random(hashInts(x, y, z, 0xd21ed));
  if (r.next() >= 0.5) return;
  for (let i = 0; i < 12; i++) {
    const gx = x + r.nextInt(reach * 2 + 1) - reach, gz = z + r.nextInt(reach * 2 + 1) - reach;
    for (let gy = y + 2; gy > y - 4; gy--) {
      if (s.get(gx, gy, gz) !== B.AIR || !IS_SOLID[s.get(gx, gy - 1, gz)]) continue;
      s.put(gx, gy, gz, B.ghastBlock({ facing: (['north', 'south', 'east', 'west'] as const)[r.nextInt(4)], hydration: 0, wet: false }), Over.Air);
      return;
    }
  }
}

/** Vanilla NetherFossilStructure: down from a chance height to the first ground with air on it. */
export function placeFossil(s: Site, r: Random): boolean {
  const x = s.cx * 16 + 4 + r.nextInt(8), z = s.cz * 16 + 4 + r.nextInt(8);
  let y = 33 + r.nextInt(80);
  while (y > 32 && !(s.get(x, y, z) === B.AIR && IS_SOLID[s.get(x, y - 1, z)])) y--;
  const ground = s.get(x, y - 1, z);
  if (y <= 32 || (ground !== B.SOUL_SAND && ground !== B.SOUL_SOIL)) return false;
  const bones: [number, number, number, 0 | 1 | 2][] = [];
  KINDS[r.nextInt(KINDS.length)]((a, h, b, axis) => bones.push([a, h, b, axis]), r);
  const turn = r.nextInt(4), sunk = r.nextInt(3), mid = Math.round(Math.max(...bones.map((b) => b[0])) / 2);
  // Not over a cliff: there has to be ground near both of its ends too.
  for (const a of [-mid, mid]) {
    const fx = turn % 2 === 0 ? x + a : x, fz = turn % 2 === 0 ? z : z + a;
    let deep = 0;
    while (deep < 4 && !IS_SOLID[s.get(fx, y - 1 - deep, fz)]) deep++;
    if (deep >= 4) return false;
  }
  for (const [a0, h, b, axis] of bones) {
    const a = a0 - mid;
    const [dx, dz] = turn === 0 ? [a, b] : turn === 1 ? [-b, a] : turn === 2 ? [-a, -b] : [b, -a];
    // Time has taken some of it.
    if (axis !== ALONG && r.next() < 0.08) continue;
    const along = turn % 2 === 0 ? 1 : 2;
    const id = axis === UP ? 0 : axis === ALONG ? along : 3 - along;
    s.put(x + dx, y + h - sunk, z + dz, B.BONE_BLOCK[id], Over.Soft);
  }
  dryGhast(s, x, y, z, mid);
  return true;
}
