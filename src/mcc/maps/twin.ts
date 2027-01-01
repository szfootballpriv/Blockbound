import { Canvas, type Face, type Mark, type Paint } from './Canvas';

const TURN: Record<Face, Face> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** Draws everything twice, the second time turned half round the middle: both sides of a match get exactly the same. `side` 0 is the southern one. */
export class Twin {
  constructor(readonly c: Canvas, private paint: (name: string, side: number) => string = (n) => n) {}
  private p(p: Paint, side: number): Paint { return typeof p === 'string' ? this.paint(p, side) : (x, y, z) => { const n = side ? p(-x, y, -z) : p(x, y, z); return n === null ? null : this.paint(n, side); }; }
  set(x: number, y: number, z: number, p: Paint): void { this.box(x, y, z, x, y, z, p); }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void { this.c.box(x0, y0, z0, x1, y1, z1, this.p(p, 0)); this.c.box(-x0, y0, -z0, -x1, y1, -z1, this.p(p, 1)); }
  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void { this.c.walls(x0, y0, z0, x1, y1, z1, this.p(p, 0)); this.c.walls(-x0, y0, -z0, -x1, y1, -z1, this.p(p, 1)); }
  disc(x: number, y: number, z: number, r: number, p: Paint, inner = -1): void { this.c.disc(x, y, z, r, this.p(p, 0), inner); this.c.disc(-x, y, -z, r, this.p(p, 1), inner); }
  ball(x: number, y: number, z: number, r: number, p: Paint, squash = 1): void { this.c.ball(x, y, z, r, this.p(p, 0), squash); this.c.ball(-x, y, -z, r, this.p(p, 1), squash); }
  stair(x: number, y: number, z: number, kind: string, face: Face, top = false): void { this.c.stair(x, y, z, kind, face, top); this.c.stair(-x, y, -z, kind, TURN[face], top); }
  slab(x: number, y: number, z: number, kind: string, top = false): void { this.c.slab(x, y, z, kind, top); this.c.slab(-x, y, -z, kind, top); }
  /** Something that hangs on a wall: `name_face`. */
  on(x: number, y: number, z: number, name: string, face: Face): void { this.c.set(x, y, z, `${name}_${face}`); this.c.set(-x, y, -z, `${name}_${TURN[face]}`); }
  mark(name: string, x: number, y: number, z: number, more: Omit<Mark, 'x' | 'y' | 'z'> = {}): void {
    this.c.mark(name, x, y, z, { ...more, of: 0 });
    this.c.mark(name, -x, y, -z, { ...more, ...(more.yaw !== undefined ? { yaw: more.yaw + Math.PI } : {}), of: 1 });
  }
  zone(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void { this.c.zone(name, x0, y0, z0, x1, y1, z1); this.c.zone(name, -x0, y0, -z0, -x1, y1, -z1); }
}

/** The same brush where there is only one of everything. */
export class Solo extends Twin {
  override set(x: number, y: number, z: number, p: Paint): void { this.c.set(x, y, z, p); }
  override box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void { this.c.box(x0, y0, z0, x1, y1, z1, p); }
  override walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void { this.c.walls(x0, y0, z0, x1, y1, z1, p); }
  override disc(x: number, y: number, z: number, r: number, p: Paint, inner = -1): void { this.c.disc(x, y, z, r, p, inner); }
  override ball(x: number, y: number, z: number, r: number, p: Paint, squash = 1): void { this.c.ball(x, y, z, r, p, squash); }
  override stair(x: number, y: number, z: number, kind: string, face: Face, top = false): void { this.c.stair(x, y, z, kind, face, top); }
  override slab(x: number, y: number, z: number, kind: string, top = false): void { this.c.slab(x, y, z, kind, top); }
  override on(x: number, y: number, z: number, name: string, face: Face): void { this.c.set(x, y, z, `${name}_${face}`); }
  override mark(name: string, x: number, y: number, z: number, more: Omit<Mark, 'x' | 'y' | 'z'> = {}): void { this.c.mark(name, x, y, z, more); }
  override zone(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void { this.c.zone(name, x0, y0, z0, x1, y1, z1); }
}
