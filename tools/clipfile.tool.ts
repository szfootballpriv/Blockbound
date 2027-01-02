/** Is a clip's sound heard by another player (ffmpeg), with AAC described as Safari's encoder describes it? OLD=1: as it was before, the descriptor taken as it came; OLD=1 MEND=1: such a clip, mended. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { aacConfig } from '../src/clips/fragments';
import { mend } from '../src/clips/mend';
import { mp4 } from '../src/clips/mp4';

it('makes a film and listens to it', async () => {
  const d = mkdtempSync(join(tmpdir(), 'clip-')), run = (...a: string[]) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
  run('-f', 'lavfi', '-i', 'sine=440:duration=3:sample_rate=48000', '-ac', '2', '-c:a', 'aac', '-b:a', '128k', join(d, 'a.aac'));
  run('-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-g', '30', join(d, 'v.mp4'));
  run('-i', join(d, 'v.mp4'), '-c', 'copy', '-bsf:v', 'h264_mp4toannexb', join(d, 'v.h264'));
  const aac = readFileSync(join(d, 'a.aac')), sound: Uint8Array[] = [];
  for (let p = 0; p + 7 < aac.length;) { const n = (aac[p + 3] & 3) << 11 | aac[p + 4] << 3 | aac[p + 5] >> 5; sound.push(new Uint8Array(aac.subarray(p + 7, p + n))); p += n; }
  const film = readFileSync(join(d, 'v.mp4')), at = film.indexOf('avcC'), config = new Uint8Array(film.subarray(at + 4, at - 4 + film.readUInt32BE(at - 4)));
  // Pictures out of the stream: one per slice, with its length in front.
  const raw = readFileSync(join(d, 'v.h264')), units: Buffer[] = [];
  for (let i = raw.indexOf('\0\0\x01', 0, 'latin1'); i >= 0;) { const next = raw.indexOf('\0\0\x01', i + 3, 'latin1'); units.push(raw.subarray(i + 3, next < 0 ? raw.length : raw[next - 1] === 0 ? next - 1 : next)); i = next; }
  const pictures: { data: Uint8Array; key: boolean }[] = []; let same: Buffer[] = [];
  const close = () => { if (same.length) pictures.push({ data: new Uint8Array(Buffer.concat(same.flatMap((u) => { const n = Buffer.alloc(4); n.writeUInt32BE(u.length); return [n, u]; }))), key: (same[0][0] & 31) === 5 }); same = []; };
  for (const u of units) { const kind = u[0] & 31; if (kind !== 1 && kind !== 5) continue; if (u[1] & 128) close(); same.push(u); }
  close();
  const cookie = new Uint8Array([3, 0x80, 0x80, 0x80, 0x22, 0, 0, 0, 4, 0x80, 0x80, 0x80, 0x14, 0x40, 0x14, 0, 0x18, 0, 0, 1, 0xf4, 0, 0, 1, 0xf4, 0, 5, 0x80, 0x80, 0x80, 2, 0x11, 0x90, 6, 0x80, 0x80, 0x80, 1, 2]);
  const file = mp4({ width: 320, height: 180, config, last: 33_333, data: pictures.map((p) => new Blob([p.data as BlobPart])), samples: pictures.map((p, i) => ({ size: p.data.length, at: Math.round(i * 1e6 / 30), key: p.key })) },
    { rate: 48_000, channels: 2, codec: 'aac', config: process.env.OLD ? cookie : aacConfig(cookie, 48_000, 2), last: 21_333, data: sound.map((s) => new Blob([s as BlobPart])), samples: sound.map((s, i) => ({ size: s.length, at: Math.round(i * 1024 / 48_000 * 1e6), key: true })) });
  const out = join(d, 'film.mp4'); writeFileSync(out, new Uint8Array(await (process.env.MEND ? await mend(file) : file).arrayBuffer()));
  let said = ''; try { said = execFileSync('sh', ['-c', `ffprobe -v error -show_entries stream=codec_name,sample_rate,channels,profile,duration -of compact "${out}" 2>&1; ffmpeg -i "${out}" -af volumedetect -f null - 2>&1 | grep -E "volume|rror" | head -8`]).toString(); } catch (e) { said = String(e); }
  writeFileSync(process.env.OUT ?? join(d, 'said.txt'), said);
}, 60_000);
