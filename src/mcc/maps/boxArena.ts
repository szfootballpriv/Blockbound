import { Canvas, hills, type Paint } from './Canvas';
import { Court } from './arena';
import { Y, middle, rooms, type Room } from './battleBox';

/** From the middle to the side, and to the glass of a room. */
export const BOX_WIDE = 20, BOX_LONG = 26;
/** The lowest and the highest floor anybody gets to in one. */
export const BOX_LOW = Y - 8, BOX_TOP = Y + 16;

export interface BoxLook {
  floor: Paint; under: Paint; /** How far down it is solid. */ deep?: number;
  /** What stands round it, and how high; above that one only bumps into nothing. Without it: whatever the map draws there itself. */ wall?: Paint; high?: number; trim?: Paint;
  room: Room; /** So high over the ground the rooms lie. */ up?: number;
}

/** An arena of Battle Box: drawn for the southern side, and turned half round for the other. Heights are from the ground (0: the block one walks on). */
export class Box extends Court {
  constructor(c: Canvas, hx = BOX_WIDE, hz = BOX_LONG) { super(c, hx, hz, 0); }

  private up = 0;
  base(o: BoxLook): void {
    const { hx, hz, t, c } = this, deep = o.deep ?? 7, high = o.high ?? 9, up = this.up = o.up ?? 0;
    this.box(-hx - 2, -deep - 1, -hz - 2, hx + 2, -1, hz + 2, o.under);
    this.box(-hx, 0, -hz, hx, 0, hz, o.floor);
    if (o.wall) for (const k of [1, 2]) this.walls(-hx - k, 0, -hz - k, hx + k, high, hz + k, o.wall);
    if (o.trim) for (const k of [1, 2]) this.walls(-hx - k, high + 1, -hz - k, hx + k, high + 1, hz + k, o.trim);
    rooms(c, t, o.room, hz, Y + up);
    if (up) this.box(-7, 0, hz, 7, up - 1, hz + 9, o.under);
    c.zone('build', -hx, Y - deep, -hz + 1, hx, BOX_TOP, hz - 1);
    c.mark('watch', 0, Y + 20, 0);
  }
  /** Last of all: what nobody sees and nobody gets through, wherever there is nothing else. */
  seal(top = 30): void { this.walls(-this.hx - 1, -8, -this.hz - 1, this.hx + 1, top, this.hz + 1, (x, h, z) => (this.there(x, h, z) === 0 && !(Math.abs(x) < 7 && Math.abs(z) > this.hz && h > this.up && h < this.up + 6) ? 'barrier' : null)); }
  /** The wool on a floor at `h`. */
  wool(h: number, frame: Paint, base: Paint, step: string): void { middle(this.c, frame, base, step, Y + h + 1); }
  /** Rock that stands all round, `low` to `high` blocks above the ground and `thick` deep, higher farther out. */
  cliffs(rock: Paint, skin: Paint, low: number, high: number, thick = 9, salt = 1, from = -8): void {
    const { hx, hz } = this;
    for (let z = -hz - thick - 9; z <= hz + thick + 9; z++) for (let x = -hx - thick; x <= hx + thick; x++) {
      const out = Math.max(Math.abs(x) - hx, Math.abs(z) - hz - (Math.abs(x) < 9 ? 9 : 0));
      if (out < 1 || out > thick) continue;
      const top = Math.round(low + (high - low) * (hills(x, z, 7, salt) * 0.75 + out / thick * 0.45));
      for (let h = from; h <= top; h++) this.c.set(x, Y + h, z, h === top ? skin : rock);
    }
  }
}
