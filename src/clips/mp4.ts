/**
 * An MP4 file from pictures and sound that are encoded already: only the
 * table of contents is made here. The data itself stays in its blobs, which
 * the browser may keep on disk, so a long clip needs little memory.
 */
export interface Sample { /** Bytes. */ size: number; /** Microseconds. */ at: number; key: boolean }
export interface Track { samples: Sample[]; data: Blob[]; /** Microseconds the last one lasts. */ last: number }
export interface VideoTrack extends Track { width: number; height: number; /** The decoder's configuration (avcC). */ config: Uint8Array }
export interface AudioTrack extends Track { rate: number; channels: number; codec: 'aac' | 'opus'; config: Uint8Array }

type Part = number[] | Uint8Array;
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (v: number) => [(v >> 8) & 255, v & 255];
const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const zeros = (n: number): number[] => new Array(n).fill(0);
function join(parts: Part[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const box = (type: string, ...parts: Part[]): Uint8Array => { const b = join(parts); return join([u32(b.length + 8), text(type), b]); };
const full = (type: string, version: number, flags: number, ...parts: Part[]): Uint8Array => box(type, u32((version << 24) | flags), ...parts);
const MATRIX = [...u32(0x10000), ...zeros(12), ...u32(0x10000), ...zeros(12), ...u32(0x40000000)];
/** Numbers as a table of 32 bits each. */
function table(v: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(v.length * 4), d = new DataView(out.buffer);
  for (let i = 0; i < v.length; i++) d.setUint32(i * 4, v[i]);
  return out;
}

/** How long each sample is shown, in the track's own units: the sum never strays from the real time. */
export function durations(t: Track, scale: number, from: number): number[] {
  const at = t.samples.map((s) => Math.round((s.at - from) / 1e6 * scale));
  return at.map((a, i) => Math.max(0, (i + 1 < at.length ? at[i + 1] : a + Math.round(t.last / 1e6 * scale)) - a));
}
/** [count, value] of each run of equal numbers. */
function runs(v: number[]): number[] {
  const out: number[] = [];
  for (const x of v) if (out.length && out[out.length - 1] === x) out[out.length - 2]++; else out.push(1, x);
  return out;
}

const SCALE = 1000;
/** ES_Descriptor for AAC (ISO 14496-1), every length in one byte. */
function esds(config: Uint8Array): Uint8Array {
  const special = [5, config.length, ...config], decoder = [4, 13 + special.length, 0x40, 0x15, ...zeros(3), ...zeros(8), ...special];
  return full('esds', 0, 0, [3, 3 + decoder.length + 3, 0, 1, 0], decoder, [6, 1, 2]);
}
const opusHead = (a: AudioTrack): Uint8Array => box('dOps', [0, a.channels, ...u16(312), ...u32(a.rate), 0, 0, 0]);

function trak(id: number, t: VideoTrack | AudioTrack, from: number, offset: number): { box: Uint8Array; length: number } {
  const video = 'width' in t, scale = video ? 90_000 : t.rate, d = durations(t, scale, from);
  // (What comes in before the first sample is a pause at its start.)
  const lead = Math.max(0, Math.round((t.samples[0].at - from) / 1e6 * SCALE)), units = d.reduce((a, b) => a + b, 0), length = lead + Math.round(units / scale * SCALE);
  const entry = video
    ? box('avc1', zeros(6), u16(1), zeros(16), u16(t.width), u16(t.height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), [255, 255], box('avcC', t.config))
    : box(t.codec === 'aac' ? 'mp4a' : 'Opus', zeros(6), u16(1), zeros(8), u16(t.channels), u16(16), zeros(4), u32(t.rate * 65536), t.codec === 'aac' ? esds(t.config) : opusHead(t));
  const time = runs(d), keys = t.samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const edits = lead ? [box('edts', full('elst', 0, 0, u32(2), u32(lead), u32(0xffffffff), u32(0x10000), u32(length - lead), u32(0), u32(0x10000)))] : [];
  return {
    length,
    box: box('trak',
      full('tkhd', 0, 3, zeros(8), u32(id), zeros(4), u32(length), zeros(8), zeros(4), u16(video ? 0 : 0x100), zeros(2), MATRIX, u32(video ? t.width * 65536 : 0), u32(video ? t.height * 65536 : 0)),
      ...edits,
      box('mdia',
        full('mdhd', 0, 0, zeros(8), u32(scale), u32(units), u16(0x55c4), zeros(2)),
        full('hdlr', 0, 0, zeros(4), text(video ? 'vide' : 'soun'), zeros(12), text(video ? 'Picture' : 'Sound'), [0]),
        box('minf',
          video ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), entry),
            full('stts', 0, 0, u32(time.length / 2), table(time)),
            ...(video ? [full('stss', 0, 0, u32(keys.length), table(keys))] : []),
            // One piece holds the whole track.
            full('stsc', 0, 0, u32(1), u32(1), u32(t.samples.length), u32(1)),
            full('stsz', 0, 0, u32(0), u32(t.samples.length), table(t.samples.map((s) => s.size))),
            full('stco', 0, 0, u32(1), u32(offset)))))),
  };
}

export function mp4(video: VideoTrack, audio: AudioTrack | null): Blob {
  const from = video.samples[0].at, bytes = (t: Track) => t.samples.reduce((n, s) => n + s.size, 0), nv = bytes(video), na = audio ? bytes(audio) : 0;
  const type = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
  const moov = (offset: number): Uint8Array => {
    const v = trak(1, video, from, offset), a = audio && trak(2, audio, from, offset + nv);
    return box('moov', full('mvhd', 0, 0, zeros(8), u32(SCALE), u32(Math.max(v.length, a?.length ?? 0)), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(3)), v.box, ...(a ? [a.box] : []));
  };
  // The contents come first, so that it can be shown while it is still being sent. (Their length does not depend on the offset.)
  const start = type.length + moov(0).length + 8;
  return new Blob([type, moov(start), new Uint8Array([...u32(nv + na + 8), ...text('mdat')]), ...video.data, ...(audio?.data ?? [])] as BlobPart[], { type: 'video/mp4' });
}
