/**
 * A player skin in the usual format of 64 x 64 pixels: every limb has a
 * place of its own, and over each lies a second layer (hat, jacket,
 * sleeves, trousers) that may be see-through. Shared by the page and the
 * server; nothing here needs a browser.
 */
export const SKIN_SIZE = 64;
export const SKIN_BYTES = SKIN_SIZE * SKIN_SIZE * 4;
export interface Skin {
  /** RGBA, row by row from the top. */
  px: Uint8Array;
  /** Arms three pixels wide instead of four. */
  slim: boolean;
}

export const SKIN_PARTS = ['head', 'body', 'armR', 'armL', 'legR', 'legL'] as const;
export type SkinPart = (typeof SKIN_PARTS)[number];
export type SkinFace = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
export const SKIN_FACES: readonly SkinFace[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
/** 0 the body itself, 1 what is worn over it. */
export type SkinLayer = 0 | 1;

/** Where the unfolded box of a part begins, by layer (vanilla PlayerModel.createMesh). */
const AT: Record<SkinPart, [[number, number], [number, number]]> = {
  head: [[0, 0], [32, 0]], body: [[16, 16], [16, 32]], armR: [[40, 16], [40, 32]], armL: [[32, 48], [48, 48]], legR: [[0, 16], [0, 32]], legL: [[16, 48], [0, 48]],
};
/** Width, height and depth of a part. */
export function partSize(part: SkinPart, slim: boolean): [w: number, h: number, d: number] {
  return part === 'head' ? [8, 8, 8] : part === 'body' ? [8, 12, 4] : part.startsWith('arm') ? [slim ? 3 : 4, 12, 4] : [4, 12, 4];
}

export interface Rect { x: number; y: number; w: number; h: number }
/** Where a face is in the picture. All are upright and seen from outside; `bottom` has the front edge below. */
export function faceRect(part: SkinPart, layer: SkinLayer, face: SkinFace, slim: boolean): Rect {
  const [u, v] = AT[part][layer], [w, h, d] = partSize(part, slim);
  switch (face) {
    case 'top': return { x: u + d, y: v, w, h: d };
    case 'bottom': return { x: u + d + w, y: v, w, h: d };
    case 'right': return { x: u, y: v + d, w: d, h };
    case 'front': return { x: u + d, y: v + d, w, h };
    case 'left': return { x: u + d + w, y: v + d, w: d, h };
    case 'back': return { x: u + d + w + d, y: v + d, w, h };
  }
}

/** Which place of a skin a pixel belongs to, or null: pictures have corners that show nowhere. */
export interface Place { part: SkinPart; layer: SkinLayer; face: SkinFace; u: number; v: number }
const maps: Record<string, (Place | null)[]> = {};
export function placeMap(slim: boolean): readonly (Place | null)[] {
  return maps[`${slim}`] ??= (() => {
    const out: (Place | null)[] = Array(SKIN_SIZE * SKIN_SIZE).fill(null);
    for (const part of SKIN_PARTS) for (const layer of [0, 1] as const) for (const face of SKIN_FACES) {
      const r = faceRect(part, layer, face, slim);
      for (let v = 0; v < r.h; v++) for (let u = 0; u < r.w; u++) out[(r.y + v) * SKIN_SIZE + r.x + u] = { part, layer, face, u, v };
    }
    return out;
  })();
}

/** Without what cannot be seen: the body itself is solid, the layer over it all or nothing, and unused corners are empty. */
export function tidySkin(s: Skin): Skin {
  const px = new Uint8Array(SKIN_BYTES), map = placeMap(s.slim);
  map.forEach((p, i) => {
    if (!p) return;
    const o = i * 4;
    if (p.layer === 1 && s.px[o + 3] < 128) return;
    px[o] = s.px[o]; px[o + 1] = s.px[o + 1]; px[o + 2] = s.px[o + 2]; px[o + 3] = 255;
  });
  return { px, slim: s.slim };
}

/** Does this picture have arms three pixels wide? Then the fourth column of the arms is empty. */
function looksSlim(px: Uint8Array): boolean {
  for (let y = 20; y < 32; y++) for (const x of [54, 55]) if (px[(y * SKIN_SIZE + x) * 4 + 3] >= 128) return false;
  return true;
}

/**
 * A skin from a picture: 64 x 64, the old 64 x 32 (whose left limbs mirror
 * the right ones), or either of them in a higher resolution, taken down.
 * Throws words for the player if it is something else.
 */
export function skinFromImage(width: number, height: number, data: Uint8Array | Uint8ClampedArray): Skin {
  const k = width / SKIN_SIZE, old = height * 2 === width;
  if (!Number.isInteger(k) || k < 1 || k > 16 || (height !== width && !old)) throw new Error(`A skin is a picture of 64 x 64 pixels. This one has ${width} x ${height}.`);
  const px = new Uint8Array(SKIN_BYTES);
  for (let y = 0; y < (old ? 32 : 64); y++) for (let x = 0; x < 64; x++) {
    const from = ((y * k + (k >> 1)) * width + x * k + (k >> 1)) * 4;
    px.set(data.subarray(from, from + 4), (y * SKIN_SIZE + x) * 4);
  }
  if (!px.some((v, i) => i % 4 === 3 && v >= 128)) throw new Error('There is nothing in that picture.');
  if (old) {
    // vanilla SkinTextureDownloader.processLegacySkin.
    for (const [from, to] of [['armR', 'armL'], ['legR', 'legL']] as const) for (const face of SKIN_FACES) {
      const a = faceRect(from, 0, face === 'left' ? 'right' : face === 'right' ? 'left' : face, false), b = faceRect(to, 0, face, false);
      for (let v = 0; v < a.h; v++) for (let u = 0; u < a.w; u++) {
        const i = ((a.y + v) * SKIN_SIZE + a.x + a.w - 1 - u) * 4;
        px.copyWithin(((b.y + v) * SKIN_SIZE + b.x + u) * 4, i, i + 4);
      }
    }
    // A hat with no hole in it was never meant as one.
    let solid = true;
    for (let y = 0; y < 16; y++) for (let x = 32; x < 64; x++) if (px[(y * SKIN_SIZE + x) * 4 + 3] < 128) solid = false;
    if (solid) for (let y = 0; y < 16; y++) for (let x = 32; x < 64; x++) px[(y * SKIN_SIZE + x) * 4 + 3] = 0;
  }
  return tidySkin({ px, slim: !old && looksSlim(px) });
}

/** The same skin with the other kind of arms: a column of each arm is left out, or doubled. */
export function withArms(s: Skin, slim: boolean): Skin {
  if (s.slim === slim) return s;
  const px = s.px.slice();
  for (const part of ['armR', 'armL'] as const) for (const layer of [0, 1] as const) for (const face of SKIN_FACES) {
    const a = faceRect(part, layer, face, s.slim), b = faceRect(part, layer, face, slim);
    for (let v = 0; v < b.h; v++) for (let u = 0; u < b.w; u++) {
      const i = ((a.y + v) * SKIN_SIZE + a.x + (a.w === b.w ? u : slim ? (u === 2 ? 3 : u) : Math.min(u, 2))) * 4;
      px.set(s.px.subarray(i, i + 4), ((b.y + v) * SKIN_SIZE + b.x + u) * 4);
    }
  }
  return tidySkin({ px, slim });
}

export const sameSkin = (a: Skin, b: Skin): boolean => a.slim === b.slim && a.px.every((v, i) => v === b.px[i]);

// --- As text, for the browser's storage and for messages --------------------------------------
export function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096));
  return btoa(s);
}
export function fromBase64(s: string): Uint8Array { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
/** The longest a packed skin can be. */
export const SKIN_TEXT = 24_000;
