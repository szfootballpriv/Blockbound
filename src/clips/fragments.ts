/**
 * Takes the packets of sound out of a fragmented MP4 as it comes in, piece
 * by piece: what a browser's own recorder (MediaRecorder) hands out where
 * there is no encoder to be had by itself (Safari before version 26).
 */
export interface Packet { data: Uint8Array; /** Seconds since the recording began, and how long it lasts. */ at: number; long: number }
export interface Voice { rate: number; channels: number; codec: 'aac' | 'opus'; config: Uint8Array }

interface Box { type: string; at: number; end: number }

/** The decoder's own configuration, inside descriptors inside descriptors (ISO 14496-1). */
function special(b: Uint8Array, at: number, end: number): Uint8Array | null {
  while (at < end) {
    const tag = b[at++];
    let n = 0, c: number;
    do { c = b[at++]; n = n << 7 | (c & 127); } while (c & 128 && at < end);
    if (tag === 5) return b.slice(at, at + n);
    if (tag === 3) { const f = b[at + 2]; at += 3 + (f & 128 ? 2 : 0) + (f & 64 ? 1 + b[at + 3] : 0) + (f & 32 ? 2 : 0); } else if (tag === 4) at += 13; else at += n;
  }
  return null;
}
const RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000, 7350];
/**
 * What a player has to know of AAC (the two bytes or so called
 * AudioSpecificConfig), from what an encoder says of itself: Safari hands
 * out the whole descriptor they are wrapped in, and wrapped once more no
 * player knows them: the film was silent. Without a word from the encoder
 * they are written from scratch.
 */
export function aacConfig(said: Uint8Array, rate: number, channels: number): Uint8Array {
  const c = said[0] === 3 ? special(said, 0, said.length) : said;
  if (c && c.length >= 2 && c[0] >> 3 > 0) return c;
  const i = RATES.indexOf(rate), low = 2 << 11;
  return i >= 0 ? new Uint8Array([(low | i << 7 | channels << 3) >> 8, (low | i << 7 | channels << 3) & 255])
    : new Uint8Array([0x17, 0x80 | rate >> 17 & 127, rate >> 9 & 255, rate >> 1 & 255, (rate & 1) << 7 | channels << 3]);
}

export class Fragments {
  private rest = new Uint8Array(0);
  /** What the sound is in, once the head has been read. */
  voice: Voice | null = null;
  private scale = 0;
  private usual = { long: 0, size: 0 };
  /** The packets the next lump of data holds, and where in the file they lie. */
  private runs: { from: number | null; sizes: number[]; longs: number[]; time: number | null }[] = [];
  private moof = 0;
  private time = 0;
  /** How much of the file went before `rest`. */
  private gone = 0;

  push(piece: Uint8Array): Packet[] {
    const b = new Uint8Array(this.rest.length + piece.length);
    b.set(this.rest); b.set(piece, this.rest.length);
    const v = new DataView(b.buffer), out: Packet[] = [];
    let p = 0;
    while (p + 8 <= b.length) {
      let size = v.getUint32(p), head = 8;
      if (size === 1) { if (p + 16 > b.length) break; size = Number(v.getBigUint64(p + 8)); head = 16; }
      // (0: to the end of the file, wherever that will be; less than a head: no file at all.)
      if (size < head || p + size > b.length) break;
      const type = this.word(v, p + 4), at = p + head, end = p + size;
      if (type === 'moov') this.readHead(v, b, at, end);
      else if (type === 'moof') { this.moof = this.gone + p; this.readFragment(v, at, end); }
      else if (type === 'mdat') this.take(b, at, end, out);
      p = end;
    }
    this.rest = b.slice(p);
    this.gone += p;
    return out;
  }

  private word(v: DataView, at: number): string { return String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3)); }
  private *boxes(v: DataView, at: number, end: number): Generator<Box> {
    while (at + 8 <= end) {
      const size = v.getUint32(at);
      if (size < 8 || at + size > end) return;
      yield { type: this.word(v, at + 4), at: at + 8, end: at + size };
      at += size;
    }
  }
  private find(v: DataView, at: number, end: number, ...way: string[]): Box | null {
    let b: Box | null = { type: '', at, end };
    for (const w of way) { let next: Box | null = null; for (const c of this.boxes(v, b!.at, b!.end)) if (c.type === w) { next = c; break; } if (!next) return null; b = next; }
    return b;
  }

  private readHead(v: DataView, b: Uint8Array, at: number, end: number): void {
    const mdia = this.find(v, at, end, 'trak', 'mdia'), mdhd = mdia && this.find(v, mdia.at, mdia.end, 'mdhd'), stsd = mdia && this.find(v, mdia.at, mdia.end, 'minf', 'stbl', 'stsd');
    if (!mdhd || !stsd) return;
    this.scale = v.getUint32(mdhd.at + (v.getUint8(mdhd.at) ? 20 : 12));
    for (const e of this.boxes(v, stsd.at + 8, stsd.end)) {
      if (e.type !== 'mp4a' && e.type !== 'Opus') continue;
      // (What QuickTime calls version 1 and 2 have more fields in front of the boxes.)
      const version = v.getUint16(e.at + 8), inner = e.at + 28 + (version === 1 ? 16 : version === 2 ? 36 : 0), channels = version === 2 ? 2 : v.getUint16(e.at + 16);
      const rate = v.getUint32(e.at + 24) >>> 16 || this.scale;
      if (e.type === 'Opus') { this.voice = { rate: 48_000, channels, codec: 'opus', config: new Uint8Array() }; continue; }
      const d = this.find(v, inner, e.end, 'esds') ?? this.find(v, inner, e.end, 'wave', 'esds'), config = d && special(b, d.at + 4, d.end);
      if (config) this.voice = { rate, channels, codec: 'aac', config };
    }
    const trex = this.find(v, at, end, 'mvex', 'trex');
    if (trex) this.usual = { long: v.getUint32(trex.at + 12), size: v.getUint32(trex.at + 16) };
  }
  private readFragment(v: DataView, at: number, end: number): void {
    this.runs = [];
    for (const traf of this.boxes(v, at, end)) {
      if (traf.type !== 'traf') continue;
      const tfhd = this.find(v, traf.at, traf.end, 'tfhd');
      if (!tfhd) continue;
      const f = v.getUint32(tfhd.at) & 0xffffff;
      let p = tfhd.at + 8, base = this.moof;
      if (f & 1) { base = Number(v.getBigUint64(p)); p += 8; }
      if (f & 2) p += 4;
      const usual = { ...this.usual };
      if (f & 8) { usual.long = v.getUint32(p); p += 4; }
      if (f & 16) usual.size = v.getUint32(p);
      const tfdt = this.find(v, traf.at, traf.end, 'tfdt');
      let time = tfdt ? (v.getUint8(tfdt.at) ? Number(v.getBigUint64(tfdt.at + 4)) : v.getUint32(tfdt.at + 4)) : null;
      for (const t of this.boxes(v, traf.at, traf.end)) {
        if (t.type !== 'trun') continue;
        const g = v.getUint32(t.at) & 0xffffff, n = v.getUint32(t.at + 4), run = { from: null as number | null, sizes: [] as number[], longs: [] as number[], time };
        let q = t.at + 8;
        if (g & 1) { run.from = base + v.getInt32(q); q += 4; }
        if (g & 4) q += 4;
        for (let i = 0; i < n; i++) {
          run.longs.push(g & 0x100 ? v.getUint32(q) : usual.long); if (g & 0x100) q += 4;
          run.sizes.push(g & 0x200 ? v.getUint32(q) : usual.size); if (g & 0x200) q += 4;
          if (g & 0x400) q += 4;
          if (g & 0x800) q += 4;
        }
        this.runs.push(run);
        time = null;
      }
    }
  }

  private take(b: Uint8Array, at: number, end: number, out: Packet[]): void {
    let p = at;
    for (const r of this.runs) {
      if (r.from !== null) p = r.from - this.gone;
      if (r.time !== null) this.time = r.time;
      for (let i = 0; i < r.sizes.length; i++) {
        if (p < at || p + r.sizes[i] > end) break; // (not in this lump)
        out.push({ data: b.slice(p, p + r.sizes[i]), at: this.time / this.scale, long: r.longs[i] / this.scale });
        p += r.sizes[i]; this.time += r.longs[i];
      }
    }
    this.runs = [];
  }
}
