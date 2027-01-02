import { aacConfig } from './fragments';

/**
 * Gives clips saved by Safari before Update 13.5 their sound back: it is all
 * in them, only what the player was told of it was wrapped once too often
 * (see `aacConfig`). Nothing moves: the right two bytes go where the wrong
 * ones begin, and nothing follows them. Any other film comes back as it is.
 */
export async function mend(film: Blob): Promise<Blob> {
  const top = new DataView(await film.slice(0, 64).arrayBuffer());
  if (top.byteLength < 16) return film;
  const at = top.getUint32(0);
  if (at + 8 > top.byteLength || top.getUint32(at + 4) !== 0x6d6f6f76 /* moov */) return film;
  const long = top.getUint32(at), b = new Uint8Array(await film.slice(at, at + long).arrayBuffer());
  for (let i = 0; i + 60 < b.length; i++) {
    if (b[i] !== 0x65 || b[i + 1] !== 0x73 || b[i + 2] !== 0x64 || b[i + 3] !== 0x73) continue; // esds
    // version and flags, then our own descriptors, one byte for each length: 3 (5 bytes), 4 (15), 5 (2).
    const p = i + 8 + 5 + 15, n = b[p + 1];
    if (b[i + 8] !== 3 || b[i + 13] !== 4 || b[p] !== 5 || b[p + 2] !== 3 || p + 2 + n > b.length) return film;
    const right = aacConfig(b.slice(p + 2, p + 2 + n), 48_000, 2);
    if (right.length > n) return film;
    b.fill(0, p + 2, p + 2 + n); b.set(right, p + 2);
    return new Blob([film.slice(0, at), b, film.slice(at + long)], { type: film.type || 'video/mp4' });
  }
  return film;
}
