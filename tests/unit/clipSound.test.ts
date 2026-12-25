import { describe, expect, it } from 'vitest';
import { Fragments } from '../../src/clips/fragments';

const u16 = (v: number) => [(v >> 8) & 255, v & 255], u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], zeros = (n: number) => new Array<number>(n).fill(0);
const box = (type: string, ...parts: number[][]): number[] => { const b = parts.flat(); return [...u32(b.length + 8), ...[...type].map((c) => c.charCodeAt(0)), ...b]; };

/** A head and pieces as a browser's recorder writes them: AAC, 48 kHz, 1024 to a packet. */
const CONFIG = [0x11, 0x90];
const esds = (long: boolean) => {
  const len = (n: number) => (long ? [0x80, 0x80, 0x80, n] : [n]), special = [5, ...len(2), ...CONFIG], decoder = [4, ...len(13 + special.length), 0x40, 0x15, ...zeros(11), ...special];
  return box('esds', zeros(4), [3, ...len(3 + decoder.length), 0, 1, 0], decoder);
};
const head = (o: { long?: boolean; quicktime?: boolean } = {}) => [
  ...box('ftyp', [105, 115, 111, 53], zeros(4)),
  ...box('moov', box('mvhd', zeros(100)), box('trak', box('tkhd', zeros(84)), box('mdia', box('mdhd', zeros(12), u32(48_000), zeros(8)), box('minf', box('stbl', box('stsd', zeros(4), u32(1),
    box('mp4a', zeros(6), u16(1), u16(o.quicktime ? 1 : 0), zeros(6), u16(2), u16(16), zeros(4), u32(48_000 * 65536), o.quicktime ? zeros(16) : [], o.quicktime ? box('wave', esds(!!o.long)) : esds(!!o.long))))))),
  box('mvex', box('trex', zeros(4), u32(1), u32(1), u32(1024), u32(0), u32(0)))),
];
const piece = (first: number, sizes: number[], time: boolean) => {
  const made = (offset: number) => box('moof', box('mfhd', zeros(8)), box('traf', box('tfhd', u32(0x020000), u32(1)), time ? box('tfdt', u32(0x01000000), u32(0), u32(first * 1024)) : [], box('trun', u32(0x201), u32(sizes.length), u32(offset), ...sizes.map(u32))));
  const length = made(0).length;
  return [...made(length + 8), ...box('mdat', ...sizes.map((n, i) => new Array<number>(n).fill((first + i) & 255)))];
};

describe('sound from the browser\'s own recorder', () => {
  for (const o of [{}, { long: true }, { quicktime: true, long: true }]) for (const cut of [1, 7, 100, 1e6]) it(`gives its packets, whole and in time (${JSON.stringify(o)}, handed over ${cut} bytes at a time)`, () => {
    const file = new Uint8Array([...head(o), ...piece(0, [5, 9, 30], true), ...piece(3, [200, 1], true), ...piece(5, [12], false)]), f = new Fragments();
    const all = [];
    for (let i = 0; i < file.length; i += cut) all.push(...f.push(file.subarray(i, i + cut)));
    expect(f.voice).toEqual({ rate: 48_000, channels: 2, codec: 'aac', config: new Uint8Array(CONFIG) });
    expect(all.map((p) => p.data.length)).toEqual([5, 9, 30, 200, 1, 12]);
    all.forEach((p, i) => { expect([...p.data].every((b) => b === i), `packet ${i}`).toBe(true); expect(p.at).toBeCloseTo(i * 1024 / 48_000, 6); expect(p.long).toBeCloseTo(1024 / 48_000, 6); });
  });
  it('is not upset by something else', () => {
    const f = new Fragments();
    expect(f.push(new Uint8Array([0, 0, 0, 3, 1, 2, 3, 4, 5, 6, 7, 8]))).toEqual([]);
    expect(f.voice).toBeNull();
  });
});
