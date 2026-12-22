import { paintTiles, TINT_A } from '../engine/TexturePainter';
import { TILE_SIZE } from '../engine/tiles';
import { flatIcon, getItem, iconTinted } from '../inventory/items';
import { BLOCKS } from '../world/blocks';
import { BIRCH_FOLIAGE, SPRUCE_FOLIAGE, biomeById, PLAINS } from '../world/biomes';

/**
 * Renders inventory icons from the same procedural tile art used in-world:
 * cubes as isometric blocks, plants as flat sprites. Cached as data URLs.
 */
let tiles: Map<string, Uint8ClampedArray> | null = null;
const cache = new Map<string, string>();
const S = TILE_SIZE;

function tileCanvas(name: string, tint: number, shade: number): HTMLCanvasElement {
  tiles ??= paintTiles();
  const src = tiles.get(name)!;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const tr = ((tint >> 16) & 255) / 255, tg = ((tint >> 8) & 255) / 255, tb = (tint & 255) / 255;
  for (let i = 0; i < S * S; i++) {
    const a = src[i * 4 + 3];
    const tinted = a > 0 && a < 230;
    img.data[i * 4] = src[i * 4] * (tinted ? tr : 1) * shade;
    img.data[i * 4 + 1] = src[i * 4 + 1] * (tinted ? tg : 1) * shade;
    img.data[i * 4 + 2] = src[i * 4 + 2] * (tinted ? tb : 1) * shade;
    img.data[i * 4 + 3] = a === TINT_A ? 255 : a;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function tintFor(kind: string): number {
  switch (kind) {
    case 'grass': return biomeById(PLAINS).grassColor;
    case 'foliage': return biomeById(PLAINS).foliageColor;
    case 'birch': return BIRCH_FOLIAGE;
    case 'spruce': return SPRUCE_FOLIAGE;
    case 'water': return biomeById(PLAINS).waterColor;
    default: return 0xffffff;
  }
}

export function itemIcon(itemId: string): string {
  const hit = cache.get(itemId);
  if (hit) return hit;
  const item = getItem(itemId);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const flat = item ? flatIcon(item) : null;
  if (item && item.block === null && flat) {
    ctx.drawImage(tileCanvas(flat, 0xffffff, 1), 8, 8, 48, 48);
  } else if (item && item.block !== null) {
    const def = BLOCKS[item.block];
    // Item sprites (seeds, carrots, doors) are never biome-tinted; plants are.
    const tint = flat && !iconTinted(item, flat) ? 0xffffff : tintFor(def.tint);
    if (flat) {
      ctx.drawImage(tileCanvas(flat, tint, 1), 8, 8, 48, 48);
    } else if (def.renderType === 'chest') {
      // The box alone (columns 1-14 and rows 2-15 of its tiles) with its lock on the left side, a little bigger to fill the slot.
      const k = 30 / 16, part = (name: string, shade: number, x: number, y: number, w: number, h: number, sx = x, sy = y) => ctx.drawImage(tileCanvas(name, 0xffffff, shade), sx, sy, w, h, x, y, w, h);
      ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 19);
      part('chest_top', 1, 1, 1, 14, 14);
      ctx.setTransform(k, 15 / 16, 0, k, 3.9, 14.3);
      part('chest_side', 0.8, 1, 2, 14, 14);
      part('chest_lock', 1, 7, 5, 2, 4);
      ctx.setTransform(k, -15 / 16, 0, k, 30.1, 30.3);
      part('chest_side', 0.62, 1, 2, 14, 14);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else if (def.renderType === 'fence') {
      // Two posts and their rails, drawn from the far end to the near one.
      const k = 30 / 16, tile = def.textures.south;
      const [lit, front, end] = [tileCanvas(tile, tint, 1), tileCanvas(tile, tint, 0.8), tileCanvas(tile, tint, 0.62)];
      /** A box from (a0, b0) to (a1, b1) on the ground - `a` runs down to the right, `b` up to the right - and h0 to h1 high. */
      const box = (a0: number, b0: number, h0: number, a1: number, b1: number, h1: number) => {
        ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 17 + k * (16 - h1));
        ctx.drawImage(lit, 0, 0, b1 - b0, a1 - a0, b0, a0, b1 - b0, a1 - a0);
        ctx.setTransform(k, 15 / 16, 0, k, 2 + k * b0, 17 - 15 / 16 * b0);
        ctx.drawImage(front, a0, 16 - h1, a1 - a0, h1 - h0, a0, 16 - h1, a1 - a0, h1 - h0);
        ctx.setTransform(k, -15 / 16, 0, k, 2 + k * a1, 17 + 15 / 16 * a1);
        ctx.drawImage(end, b0, 16 - h1, b1 - b0, h1 - h0, b0, 16 - h1, b1 - b0, h1 - h0);
      };
      box(6, 12, 0, 10, 16, 16);
      box(7, 4, 5, 9, 12, 8); box(7, 4, 12, 9, 12, 15);
      box(6, 0, 0, 10, 4, 16);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else if (def.renderType === 'carpet') {
      // A slab one pixel high, lifted to the middle of the slot.
      const k = 30 / 16, top = tileCanvas(def.textures.top, tint, 1);
      ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 31);
      ctx.drawImage(top, 0, 0);
      ctx.setTransform(k, 15 / 16, 0, k, 2, 31);
      ctx.drawImage(tileCanvas(def.textures.south, tint, 0.8), 0, 15, 16, 1, 0, 0, 16, 1.6);
      ctx.setTransform(k, -15 / 16, 0, k, 32, 46);
      ctx.drawImage(tileCanvas(def.textures.east, tint, 0.62), 0, 15, 16, 1, 0, 0, 16, 1.6);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      const k = 30 / 16;
      ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 17);
      ctx.drawImage(tileCanvas(def.textures.top, tint, 1), 0, 0);
      ctx.setTransform(k, 15 / 16, 0, k, 2, 17);
      ctx.drawImage(tileCanvas(def.textures.south, tint, 0.8), 0, 0);
      ctx.setTransform(k, -15 / 16, 0, k, 32, 32);
      ctx.drawImage(tileCanvas(def.textures.east, tint, 0.62), 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  const url = c.toDataURL();
  cache.set(itemId, url);
  return url;
}

/** A tile rendered at a larger pixel size for CSS backgrounds (e.g. dirt). */
export function tileDataUrl(name: string, scale = 4, shade = 1): string {
  const t = tileCanvas(name, 0xffffff, shade);
  const c = document.createElement('canvas');
  c.width = c.height = S * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(t, 0, 0, S * scale, S * scale);
  return c.toDataURL();
}

/**
 * Inner HTML for a slot holding `s`: the icon, the count and, for worn
 * tools, a durability bar (vanilla: 13 px wide, green to red).
 */
export function stackHtml(s: { item: string; count: number; damage?: number } | null): string {
  if (!s) return '';
  let bar = '';
  const max = getItem(s.item)?.maxDamage ?? 0;
  if (max > 0 && s.damage) {
    const f = Math.max(0, (max - s.damage) / max);
    const w = Math.round(f * 13);
    bar = `<span class="dura"><span style="width:${(w / 13) * 100}%;background:hsl(${Math.round(f * 120)},100%,50%)"></span></span>`;
  }
  return `<img src="${itemIcon(s.item)}" alt="">${bar}<span class="count">${s.count > 1 ? s.count : ''}</span>`;
}
