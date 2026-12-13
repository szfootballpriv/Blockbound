import { paintTiles, TINT_A } from '../engine/TexturePainter';
import { TILE_SIZE } from '../engine/tiles';
import { getItem } from '../inventory/items';
import { BLOCKS, blockByName } from '../world/blocks';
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
  if (item && item.block === null && item.icon) {
    ctx.drawImage(tileCanvas(item.icon, 0xffffff, 1), 8, 8, 48, 48);
  } else if (item && item.block !== null) {
    const def = BLOCKS[item.block];
    const tint = tintFor(def.tint);
    const flat = def.renderType === 'cross' || def.renderType === 'flat' || def.renderType === 'vine' || def.renderType === 'torch' || def.renderType === 'bed';
    if (flat) {
      // Two-tall plants show their upper half, like vanilla.
      const partner = def.partner ? blockByName(def.partner) : undefined;
      const tex = item.icon ?? (partner && def.survive === 'double_lower' ? partner.textures.top : def.textures.top);
      ctx.drawImage(tileCanvas(tex, tint, 1), 8, 8, 48, 48);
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
