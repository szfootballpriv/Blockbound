import { BOX_KITS } from '../games';
import { type Canvas, type Face, type Paint } from './Canvas';
import type { Twin } from './twin';

/**
 * What every map of Battle Box has: a room for each side behind glass at
 * either end, and nine blocks of wool in the middle. Both halves are the
 * same, turned about the middle. Red has the southern end (side 0).
 */
export const Y = 64;

export const sides = (n: string, side: number): string => n.replace('TEAM', side ? 'blue' : 'red');

/** Nine blocks of white wool in a frame, raised by one, with steps all round. */
export function middle(c: Canvas, frame: Paint, base: Paint, step: string, y = Y + 1): void {
  c.box(-3, y - 2, -3, 3, y - 1, 3, base);
  c.box(-3, y, -3, 3, y, 3, frame);
  c.box(-1, y, -1, 1, y, 1, 'white_wool');
  c.box(-1, y - 1, -1, 1, y - 1, 1, 'glowstone');
  for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { c.slab(i, y, s * 4, step); c.slab(s * 4, y, i, step); }
  c.mark('goal', 0, y, 0);
  c.zone('loose', -1, y, -1, 1, y, 1);
  // A lid of glass: for the first seconds nobody gets at it.
  c.box(-1, y + 1, -1, 1, y + 1, 1, 'glass');
  c.zone('lid', -1, y + 1, -1, 1, y + 1, 1);
}

export interface Room { wall: Paint; floor: Paint; roof: Paint; pillar: string; shelf: string; sign: string; light: string }

/** Where a side waits: five kits on the back wall, glass towards the middle. `GLASS`: how far from the middle that is, `Y`: the height of its floor. */
export function rooms(c: Canvas, t: Twin, o: Room, GLASS: number, Y: number): void {
  const w = 6, BACK = GLASS + 8;
  t.box(-w - 1, Y - 1, GLASS, w + 1, Y, BACK + 1, o.floor);
  t.box(-w, Y, GLASS + 1, w, Y, BACK, (x, _y, z) => (Math.abs(x) === w || z === GLASS + 1 || z === BACK ? 'TEAM_terracotta' : typeof o.floor === 'string' ? o.floor : o.floor(x, Y, z)));
  t.box(-w, Y + 1, GLASS, w, Y + 5, BACK, 'air');
  t.walls(-w - 1, Y + 1, GLASS, w + 1, Y + 5, BACK + 1, o.wall);
  t.box(-w - 1, Y + 6, GLASS, w + 1, Y + 6, BACK + 1, o.roof);
  for (const x of [-w - 1, w + 1]) for (const z of [GLASS, BACK + 1]) t.box(x, Y + 1, z, x, Y + 6, z, o.pillar);
  // The front: all glass.
  t.box(-w, Y + 1, GLASS, w, Y + 4, GLASS, 'TEAM_stained_glass');
  t.box(-w, Y + 5, GLASS, w, Y + 5, GLASS, 'TEAM_wool');
  t.zone('gate', -w, Y + 1, GLASS, w, Y + 4, GLASS);
  t.zone('room', -w, Y + 1, GLASS + 1, w, Y + 5, BACK);
  // The kits, each in a niche of the side's colour.
  t.box(-w, Y + 1, BACK + 1, w, Y + 4, BACK + 1, 'TEAM_wool');
  BOX_KITS.forEach((k, i) => {
    const x = (i - 2) * 2;
    t.box(x, Y + 1, BACK, x, Y + 1, BACK, o.pillar);
    face(c, x, Y + 2, BACK, o.shelf, 'shelf');
    face(c, x, Y + 3, BACK, o.sign, 'wall_sign');
    t.mark('kit', x, Y + 2, BACK, { tag: k });
  });
  for (const x of [-5, -3, -1, 1, 3, 5]) t.box(x, Y + 1, BACK, x, Y + 3, BACK, o.pillar);
  // Lamps over the kits, in the ceiling and low in the side walls.
  t.box(-w, Y + 4, BACK, w, Y + 4, BACK, (x, y, z) => (x % 2 === 0 ? o.light : typeof o.wall === 'string' ? o.wall : o.wall(x, y, z)));
  for (const x of [-w - 1, w + 1]) for (const z of [GLASS + 3, GLASS + 6]) t.box(x, Y + 2, z, x, Y + 2, z, o.light);
  for (const x of [-4, 0, 4]) for (const z of [GLASS + 2, GLASS + 4, GLASS + 6]) t.set(x, Y + 6, z, o.light);
  for (const x of [-3, 3]) t.set(x, Y, GLASS + 4, o.light);
  for (const x of [-3, -1, 1, 3]) { t.mark('start', x + Math.sign(x), Y + 1, GLASS + 3, { yaw: Math.PI }); t.mark('line', x * 1.5, Y + 1, GLASS + 1, { yaw: 0 }); }
}
/** Something on the back wall that looks into the room. */
function face(c: Canvas, x: number, y: number, z: number, wood: string, what: 'shelf' | 'wall_sign'): void {
  const name = (f: Face) => (what === 'shelf' && f === 'south' ? `${wood}_shelf` : `${wood}_${what}_${f}`);
  c.set(x, y, z, name('north')); c.set(-x, y, -z, name('south'));
}

