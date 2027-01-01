import { AIR, BLOCKS, SHAPE_STATE, blockByName } from '../../world/blocks';
import { SECTION_ZERO } from '../../world/constants';
import { Canvas, id } from './Canvas';

const ROUND = ['north', 'east', 'south', 'west'] as const;
const known = new Map<number, number>();

/** The same block after `quarters` turns to the right as seen from above (north to east). */
export function turned(block: number, quarters: number): number {
  quarters = ((quarters % 4) + 4) % 4;
  if (!quarters || block === AIR) return block;
  const key = block * 4 + quarters, was = known.get(key);
  if (was !== undefined) return was;
  const name = BLOCKS[block].name, get = (n: string) => blockByName(n)?.id, on = (f: string) => ROUND[(ROUND.indexOf(f as never) + quarters) % 4];
  let out: number | undefined;
  const m = /_(north|east|south|west)(?=_|$)/.exec(name);
  if (name === 'blockbound:chest' || name.startsWith('blockbound:chest_single')) { const f = on(m?.[1] ?? 'south'); known.set(key, out = get(f === 'south' ? 'blockbound:chest' : `blockbound:chest_single_${f}`) ?? block); return out; }
  if (m) out = get(name.replace(m[0], `_${on(m[1])}`)) ?? get(name.replace(m[0], ''));
  else if (/_[xz]$/.test(name)) out = quarters % 2 ? get(name.replace(/_[xz]$/, name.endsWith('_x') ? '_z' : '_x')) : block;
  else {
    const f = BLOCKS[block].facing ?? (SHAPE_STATE[block] as { facing?: string } | undefined)?.facing;
    if (f && ROUND.includes(f as never)) out = get(`${name}_${on(f)}`);
  }
  known.set(key, out ??= block);
  return out;
}

/** Draw something by itself, round its own middle. */
export function piece(draw: (c: Canvas) => void): Canvas { const c = new Canvas(); draw(c); return c; }

/** Put a piece on a map, turned; `paint` renames what is in it, `of` is what its marks belong to. */
export function stamp(to: Canvas, from: Canvas, x: number, y: number, z: number, quarters = 0, o: { of?: number; paint?: (name: string) => string } = {}): void {
  const q = ((quarters % 4) + 4) % 4, spin = (ax: number, az: number): [number, number] => (q === 0 ? [ax, az] : q === 1 ? [-az, ax] : q === 2 ? [-ax, -az] : [az, -ax]);
  const other = new Map<number, number>(), as = (n: number): number => {
    let k = other.get(n);
    if (k === undefined) { k = turned(n, q); if (o.paint) k = turned(id(o.paint(BLOCKS[n].name.slice(11))), q); other.set(n, k); }
    return k;
  };
  for (const [key, sections] of from.chunks) {
    void key;
    sections.forEach((s, i) => {
      if (!s) return;
      const [cx, cz] = from.placeOf(sections);
      for (let k = 0; k < s.length; k++) if (s[k] !== AIR) {
        const [lx, ly, lz] = Canvas.inside(k), [ax, az] = spin(cx * 16 + lx, cz * 16 + lz);
        to.put(x + ax, y + (i - SECTION_ZERO) * 16 + ly, z + az, as(s[k]));
      }
    });
  }
  for (const [name, all] of Object.entries(from.marks)) for (const m of all) {
    const [ax, az] = spin(m.x - 0.5, m.z - 0.5);
    to.mark(name, x + ax, y + m.y, z + az, { ...(m.yaw !== undefined ? { yaw: m.yaw - q * Math.PI / 2 } : {}), ...(m.tag ? { tag: m.tag } : {}), ...(o.of ?? m.of) !== undefined ? { of: o.of ?? m.of } : {} });
  }
  for (const [name, all] of Object.entries(from.zones)) for (const b of all) { const [ax, az] = spin(b.x0, b.z0), [bx, bz] = spin(b.x1, b.z1); to.zone(name, x + ax, y + b.y0, z + az, x + bx, y + b.y1, z + bz, o.of ?? b.of); }
}
