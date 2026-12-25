/**
 * Positions, packed: by far the most of what is sent. Both ends remember
 * where each entity was last said to be, so most moves are three small
 * steps of 1/256 of a block and a byte an angle (as fine as vanilla sends
 * them). TCP neither loses nor reorders, so the two memories agree.
 *
 * Entry: how much the id grew (zigzag varint), a byte of flags, then
 * POS_NEAR: 3 signed bytes, or POS_FAR: 3 x 32 bits; TURNED: a byte an angle.
 */
const POS_NEAR = 1, POS_FAR = 2, TURNED = 4;
const UNIT = 256, TURN = 256 / (Math.PI * 2);

export type MoveKind = 'entity' | 'mob' | 'player';
export const MOVE_KINDS: readonly MoveKind[] = ['entity', 'mob', 'player'];
/** Numbers per entry in the game's own messages: id, x, y, z and the angles. */
export const ANGLES: Record<MoveKind, number> = { entity: 0, mob: 3, player: 2 };

type Known = Int32Array; // x, y, z, angles

class Writer {
  private b = new Uint8Array(1024);
  private v = new DataView(this.b.buffer);
  n = 0;
  private room(k: number): void {
    if (this.n + k <= this.b.length) return;
    const b = new Uint8Array(this.b.length * 2 + k);
    b.set(this.b);
    this.b = b;
    this.v = new DataView(b.buffer);
  }
  u8(x: number): void { this.room(1); this.b[this.n++] = x; }
  i32(x: number): void { this.room(4); this.v.setInt32(this.n, x, true); this.n += 4; }
  varint(x: number): void {
    let z = (x < 0 ? -x * 2 - 1 : x * 2) >>> 0;
    while (z > 127) { this.u8((z & 127) | 128); z >>>= 7; }
    this.u8(z);
  }
  done(): Uint8Array { const out = this.b.slice(0, this.n); this.n = 0; return out; }
}

class Reader {
  n = 0;
  private v: DataView;
  constructor(private b: Uint8Array) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  get more(): boolean { return this.n < this.b.length; }
  u8(): number { return this.b[this.n++]; }
  i8(): number { return this.v.getInt8(this.n++); }
  i32(): number { const x = this.v.getInt32(this.n, true); this.n += 4; return x; }
  varint(): number {
    let z = 0, s = 0, c: number;
    do { c = this.u8(); z |= (c & 127) << s; s += 7; } while (c & 128);
    z >>>= 0;
    return z & 1 ? -((z + 1) / 2) : z / 2;
  }
}

const fit = (v: number) => Math.max(-0x7fffffff, Math.min(0x7fffffff, Math.round(v)));

/** What one client is told: collects the latest of each entity, and packs what changed. */
export class MoveEncoder {
  private known = new Map<number, Known>();
  private waiting: Record<MoveKind, Map<number, number[]>> = { entity: new Map(), mob: new Map(), player: new Map() };
  private w = new Writer();

  /** Take in a move message of the game: [id, x, y, z, angles..., id, ...]. */
  add(kind: MoveKind, data: number[]): void {
    const step = 4 + ANGLES[kind], to = this.waiting[kind];
    for (let i = 0; i < data.length; i += step) to.set(data[i], data.slice(i + 1, i + step));
  }

  forget(id: number): void {
    this.known.delete(id);
    for (const k of MOVE_KINDS) this.waiting[k].delete(id);
  }

  /** A frame: `head`, the low byte of `stamp` (which update this is; all four when `whole`), and what moved; null when nothing did enough to tell. */
  pack(kinds: readonly MoveKind[], head: number, stamp: number, whole = false): Uint8Array | null {
    const w = this.w;
    w.n = 0;
    w.u8(head);
    if (whole) w.i32(stamp); else w.u8(stamp & 255);
    let any = false;
    for (const kind of kinds) {
      const all = this.waiting[kind];
      if (!all.size) continue;
      const angles = ANGLES[kind], start = w.n;
      w.u8(MOVE_KINDS.indexOf(kind));
      let last = 0, count = 0;
      for (const [id, d] of all) {
        const q = new Int32Array(3 + angles);
        for (let i = 0; i < 3; i++) q[i] = fit(d[i] * UNIT);
        for (let i = 3; i < 3 + angles; i++) q[i] = Math.round(d[i] * TURN) & 255;
        const k = this.known.get(id);
        const dx = k ? q[0] - k[0] : 1e9, dy = k ? q[1] - k[1] : 1e9, dz = k ? q[2] - k[2] : 1e9;
        const near = Math.abs(dx) < 128 && Math.abs(dy) < 128 && Math.abs(dz) < 128;
        let flags = near ? (dx || dy || dz ? POS_NEAR : 0) : POS_FAR;
        for (let i = 3; i < 3 + angles; i++) if (!k || k[i] !== q[i]) flags |= TURNED;
        if (!flags) continue;
        w.varint(id - last);
        last = id;
        w.u8(flags);
        if (flags & POS_NEAR) { w.u8(dx); w.u8(dy); w.u8(dz); } else if (flags & POS_FAR) { w.i32(q[0]); w.i32(q[1]); w.i32(q[2]); }
        if (flags & TURNED) for (let i = 3; i < 3 + angles; i++) w.u8(q[i]);
        this.known.set(id, q);
        count++;
      }
      all.clear();
      if (!count) { w.n = start; continue; }
      w.varint(0); // an id never grows by nothing: the end of this kind
      any = true;
    }
    return any ? w.done() : null;
  }
}

/** The other end: gives the moves back in the game's own form. */
export class MoveDecoder {
  private known = new Map<number, Known>();

  forget(id: number): void { this.known.delete(id); }

  read(bytes: Uint8Array, each: (kind: MoveKind, id: number, x: number, y: number, z: number, angles: number[]) => void): void {
    const r = new Reader(bytes);
    while (r.more) {
      const kind = MOVE_KINDS[r.u8()];
      if (!kind) throw new Error('bad move frame');
      const angles = ANGLES[kind];
      let id = 0;
      for (;;) {
        const step = r.varint();
        if (!step) break;
        id += step;
        const flags = r.u8();
        let k = this.known.get(id);
        if (!k) this.known.set(id, k = new Int32Array(3 + angles));
        if (flags & POS_NEAR) for (let i = 0; i < 3; i++) k[i] += r.i8();
        else if (flags & POS_FAR) for (let i = 0; i < 3; i++) k[i] = r.i32();
        if (flags & TURNED) for (let i = 3; i < 3 + angles; i++) k[i] = r.u8();
        each(kind, id, k[0] / UNIT, k[1] / UNIT, k[2] / UNIT, Array.from(k.subarray(3), (a) => (a > 127 ? a - 256 : a) / TURN));
      }
    }
  }
}
