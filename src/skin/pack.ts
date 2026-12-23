import { deflateSync, inflateSync } from 'fflate';
import { SKIN_BYTES, SKIN_TEXT, fromBase64, tidySkin, toBase64, type Skin } from './skin';

/** A skin as a line of text. */
export const packSkin = (s: Skin): string => toBase64(deflateSync(s.px, { level: 9 }));

/** And back; null if it is not one. */
export function unpackSkin(text: unknown, slim: boolean): Skin | null {
  if (typeof text !== 'string' || text.length > SKIN_TEXT) return null;
  try {
    // (A byte more than a skin has: enough to see that there is too much, however much it is.)
    const out = inflateSync(fromBase64(text), { out: new Uint8Array(SKIN_BYTES + 1) });
    return out.length === SKIN_BYTES ? tidySkin({ px: out.slice(), slim }) : null;
  } catch { return null; }
}
