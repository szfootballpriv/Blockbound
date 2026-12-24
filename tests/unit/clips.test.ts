import { describe, expect, it } from 'vitest';
import { durations, mp4, type AudioTrack, type VideoTrack } from '../../src/clips/mp4';
import { Ring } from '../../src/clips/ring';

const bytes = (n: number, v: number) => new Uint8Array(n).fill(v);

describe('the last stretch of a recording', () => {
  it('keeps what a clip can reach and starts it with a whole picture', () => {
    const r = new Ring(16);
    r.add(bytes(5, 1), 0, false); // nothing to show yet
    expect(r.empty).toBe(true);
    for (let i = 0; i < 60 * 30; i++) r.add(bytes(100, i % 250), i * 1e6 / 30, i % 60 === 0);
    const now = (60 * 30 - 1) * 1e6 / 30, t = r.since(now - 16e6, 33_333)!;
    expect(t.samples[0].key).toBe(true);
    const long = (now - t.samples[0].at) / 1e6;
    expect(long).toBeGreaterThanOrEqual(16); expect(long).toBeLessThan(18.1);
    expect(r.bytes).toBeLessThanOrEqual(100 * 30 * 20);
    expect(t.data.reduce((n, b) => n + b.size, 0)).toBe(t.samples.length * 100);
    // Sooner than that: all there is.
    const s = new Ring(300); s.add(bytes(9, 1), 5e6, true); s.add(bytes(9, 1), 5.1e6, false);
    expect(s.since(-1e9, 1)!.samples.length).toBe(2);
    // And it goes on after a clip was made.
    s.add(bytes(9, 1), 5.2e6, false); s.add(bytes(9, 1), 5.3e6, true);
    const all = s.since(-1e9, 1)!; expect([all.samples.length, all.data.reduce((n, b) => n + b.size, 0)]).toEqual([4, 36]);
  });
});

describe('the file', () => {
  const video: VideoTrack = { width: 1280, height: 720, config: bytes(20, 7), last: 40_000, samples: Array.from({ length: 50 }, (_, i) => ({ size: 10 + i, at: 1e6 + i * 40_000, key: i % 25 === 0 })), data: [new Blob([bytes(50 * 10 + 49 * 25, 1)])] };
  const audio: AudioTrack = { rate: 48_000, channels: 2, codec: 'aac', config: bytes(2, 9), last: 21_333, samples: Array.from({ length: 90 }, (_, i) => ({ size: 4, at: 1.01e6 + i * 1024 / 48_000 * 1e6, key: true })), data: [new Blob([bytes(360, 2)])] };

  it('has every box as long as it says, and the data where the contents say it is', async () => {
    const b = new Uint8Array(await mp4(video, audio).arrayBuffer()), v = new DataView(b.buffer);
    const name = (at: number) => String.fromCharCode(...b.subarray(at + 4, at + 8)), HOLDS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts']);
    const found: { type: string; at: number }[] = [];
    const walk = (from: number, to: number) => { let at = from; while (at < to) { const n = v.getUint32(at); expect(n, name(at)).toBeGreaterThanOrEqual(8); found.push({ type: name(at), at }); if (HOLDS.has(name(at))) walk(at + 8, at + n); at += n; } expect(at).toBe(to); };
    walk(0, b.length);
    const offsets = found.filter((f) => f.type === 'stco').map((f) => v.getUint32(f.at + 16));
    expect(b[offsets[0]]).toBe(1); expect(b[offsets[0] - 1]).toBe('t'.charCodeAt(0));
    expect(b[offsets[1]]).toBe(2); expect(b[offsets[1] - 1]).toBe(1);
    expect(offsets[1] + 360).toBe(b.length);
    expect(v.getUint32(found.find((f) => f.type === 'mvhd')!.at + 24)).toBe(2000); // two seconds
  });

  it('keeps time however unevenly the pictures came', () => {
    const at = [0, 33_333, 66_666, 180_000, 200_001], d = durations({ samples: at.map((a) => ({ size: 1, at: a, key: false })), data: [], last: 33_333 }, 90_000, 0);
    expect(d).toEqual([3000, 3000, 10_200, 1800, 3000]);
  });
});
