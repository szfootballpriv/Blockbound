import { clothCanvas } from '../engine/cloth';
import { chestTiles } from '../engine/itemModels';
import { liveLook } from '../engine/liveLooks';
import { tilePixels, TINT_A } from '../engine/TexturePainter';
import { FACE_ROT, FACE_UP, TILE_SIZE } from '../engine/tiles';
import { FULL, filled, isBundle } from '../inventory/bundles';
import { copyStack, loadedLook, type ItemStack } from '../inventory/Inventory';
import { isSpent } from '../player/glide';
import { glints } from './itemText';
import { flatIcon, getItem, iconTinted } from '../inventory/items';
import { BLOCKS, BLOCK_BOXES, CHEST_STATE } from '../world/blocks';
import { BIRCH_FOLIAGE, SPRUCE_FOLIAGE, biomeById, PLAINS } from '../world/biomes';

/**
 * Renders inventory icons from the same procedural tile art used in-world:
 * cubes as isometric blocks, plants as flat sprites. Cached as data URLs.
 */
const cache = new Map<string, string>();
const S = TILE_SIZE;

function tileCanvas(name: string, tint: number, shade: number): HTMLCanvasElement {
  const src = tilePixels().get(name)!;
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

/** The frames of an animated block one above the other, as a picture for a page. */
export function framesSheet(base: string, count: number): string {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  c.width = S; c.height = S * count;
  for (let k = 0; k < count; k++) ctx.drawImage(tileCanvas(`${base}_${k}`, 0xffffff, 1), 0, k * S);
  return c.toDataURL();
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

/** An item's picture; `look`: the tile it shows instead of its own (a bow being drawn, a loaded crossbow). */
export function itemIcon(itemId: string, look: string | null = null): string {
  const key = look ?? itemId;
  const hit = cache.get(key);
  if (hit) return hit;
  const item = getItem(itemId);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const flat = look ?? (item ? flatIcon(item) : null);
  if (item?.use === 'block') {
    // The shield's whole face (vanilla draws its model in the slot, turned a little), with its edge on the left.
    const k = 2.45, tall = (half: number, part: string, shade: number) => ctx.drawImage(tileCanvas(`shield_front_${part}`, 0xffffff, shade), 0, 0, 12, 11, 0, half * 11, 12, 11);
    ctx.setTransform(1.6, -0.5, 0, k, 13, 6.5);
    ctx.fillStyle = '#5c5e66';
    ctx.fillRect(0, 0, 2, 22);
    ctx.setTransform(k, 0.32, 0, k, 16, 5.5);
    tall(0, 'top', 1); tall(1, 'bottom', 0.94);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } else if (item && item.block === null && flat) {
    ctx.drawImage(tileCanvas(flat, 0xffffff, 1), 8, 8, 48, 48);
  } else if (item && item.block !== null) {
    const def = BLOCKS[item.block];
    // Item sprites (seeds, carrots, doors) are never biome-tinted; plants are.
    const tint = flat && !iconTinted(item, flat) ? 0xffffff : def.dye ?? tintFor(def.tint);
    if (flat) {
      ctx.drawImage(tileCanvas(flat, tint, 1), 8, 8, 48, 48);
    } else if (def.renderType === 'chest') {
      // The box alone (columns 1-14 and rows 2-15 of its tiles) with its lock on the left side, a little bigger to fill the slot.
      const [lock, top, side] = chestTiles(CHEST_STATE[def.id]!), k = 30 / 16, part = (name: string, shade: number, x: number, y: number, w: number, h: number, sx = x, sy = y) => ctx.drawImage(tileCanvas(name, 0xffffff, shade), sx, sy, w, h, x, y, w, h);
      ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 19);
      part(top, 1, 1, 1, 14, 14);
      ctx.setTransform(k, 15 / 16, 0, k, 3.9, 14.3);
      part(side, 0.8, 1, 2, 14, 14);
      part(lock, 1, 7, 5, 2, 4);
      ctx.setTransform(k, -15 / 16, 0, k, 30.1, 30.3);
      part(side, 0.62, 1, 2, 14, 14);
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
    } else if (def.renderType === 'boxes' || def.renderType === 'stairs' || def.renderType === 'wall') {
      // Its boxes from the farthest to the nearest, each with the three faces that show.
      const k = 30 / 16;
      const face = (tile: string | null, shade: number, sx: number, sy: number, w: number, h: number, dx: number, dy: number) => { if (tile && w > 0 && h > 0) ctx.drawImage(tileCanvas(tile, tint, shade), sx, sy, w, h, dx, dy, w, h); };
      const boxes = [...BLOCK_BOXES[def.id]!].sort((p, q) => (p.box[0] + p.box[3] + p.box[2] + p.box[5] + p.box[1] + p.box[4]) - (q.box[0] + q.box[3] + q.box[2] + q.box[5] + q.box[1] + q.box[4]));
      for (const { box: [x0, y0, z0, x1, y1, z1], tiles: [e, , u, , s] } of boxes) {
        ctx.setTransform(k, 15 / 16, -k, 15 / 16, 32, 2 + k * (16 - y1));
        face(u, 1, x0, z0, x1 - x0, z1 - z0, x0, z0);
        ctx.setTransform(k, 15 / 16, 0, k, 32 - k * z1, 2 + 15 / 16 * z1);
        face(s, 0.8, x0, 16 - y1, x1 - x0, y1 - y0, x0, 16 - y1);
        ctx.setTransform(k, -15 / 16, 0, k, 32 + k * x1 - k * 16, 2 + 15 / 16 * (x1 + 16));
        face(e, 0.62, 16 - z1, 16 - y1, z1 - z0, y1 - y0, 16 - z1, 16 - y1);
      }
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
      if (def.renderType === 'jelly') {
        // The core seen through the jelly.
        const [a, b] = def.textures.top === 'slime_block' ? [3, 10] : [1, 14], tile = def.textures.bottom, on = (shade: number) => ctx.drawImage(tileCanvas(tile, 0xffffff, shade), a, a, b, b, a, a, b, b);
        ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 17 + k * a); on(1);
        ctx.setTransform(k, 15 / 16, 0, k, 2 + k * a, 17 - 15 / 16 * a); on(0.8);
        ctx.setTransform(k, -15 / 16, 0, k, 32 - k * a, 32 - 15 / 16 * a); on(0.62);
      }
      ctx.setTransform(k, -15 / 16, k, 15 / 16, 2, 17);
      // (Its picture turned with it: the arrow on an observer.)
      const turn = FACE_ROT[def.id * 6 + FACE_UP];
      if (turn) { ctx.translate(8, 8); ctx.rotate(-turn * Math.PI / 2); ctx.translate(-8, -8); }
      ctx.drawImage(tileCanvas(def.textures.top, tint, 1), 0, 0);
      ctx.setTransform(k, 15 / 16, 0, k, 2, 17);
      ctx.drawImage(tileCanvas(def.textures.south, tint, 0.8), 0, 0);
      ctx.setTransform(k, -15 / 16, 0, k, 32, 32);
      ctx.drawImage(tileCanvas(def.textures.east, tint, 0.62), 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  const url = c.toDataURL();
  cache.set(key, url);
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

/** A banner with something woven into it. */
function bannerIcon(item: string, patterns: NonNullable<ItemStack['patterns']>): string {
  const key = item + JSON.stringify(patterns), hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#6b4f2a'; g.fillRect(30, 8, 4, 54); g.fillStyle = '#8a683a'; g.fillRect(16, 5, 32, 4);
  g.drawImage(clothCanvas(item.slice(11, -7), patterns), 18, 8, 28, 48);
  const url = c.toDataURL();
  if (cache.size > 4000) cache.clear();
  cache.set(key, url);
  return url;
}

/** Turn the needles and wheels of every compass and clock on the page (once a tick). */
export function liveIcons(): void {
  document.querySelectorAll<HTMLImageElement>('img[data-live]').forEach((img) => {
    const [x, y, z, dimension] = img.dataset.live!.split('|'), look = liveLook(img.dataset.item!, dimension === undefined ? undefined : { x: +x, y: +y, z: +z, dimension });
    if (!look || img.dataset.look === look) return;
    img.dataset.look = look;
    img.src = itemIcon(img.dataset.item!, look);
  });
}

/**
 * Inner HTML for a slot holding `s`: the icon, the count and, for worn
 * tools, a durability bar (vanilla: 13 px wide, green to red).
 */
/** Leather in the colour it was dyed: its picture's light and shade, in that colour. */
function dyedIcon(item: string, dye: number): string {
  const key = `${item}#${dye}`, hit = cache.get(key);
  if (hit) return hit;
  const c = tileCanvas(flatIcon(getItem(item)!) ?? '', 0xffffff, 1), g = c.getContext('2d')!, d = g.getImageData(0, 0, S, S), out = document.createElement('canvas');
  for (let i = 0; i < d.data.length; i += 4) { const l = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3 / 108; for (let k = 0; k < 3; k++) d.data[i + k] = Math.min(255, (dye >> (16 - 8 * k) & 255) * l + 6); }
  g.putImageData(d, 0, 0);
  out.width = out.height = 64;
  const o = out.getContext('2d')!;
  o.imageSmoothingEnabled = false;
  o.drawImage(c, 8, 8, 48, 48);
  const url = out.toDataURL();
  cache.set(key, url);
  return url;
}

export function stackHtml(s: ItemStack | null): string {
  if (!s) return '';
  let bar = '';
  const max = getItem(s.item)?.maxDamage ?? 0;
  if (max > 0 && s.damage) {
    const f = Math.max(0, (max - s.damage) / max);
    const w = Math.round(f * 13);
    bar = `<span class="dura"><span style="width:${(w / 13) * 100}%;background:hsl(${Math.round(f * 120)},100%,50%)"></span></span>`;
  }
  // How full a bundle is: blue, and red to the brim (vanilla BundleItem.getBarWidth, getBarColor).
  const full = isBundle(s) ? filled(s) / FULL : 0;
  if (full > 0) bar = `<span class="dura"><span style="width:${(Math.min(13, 1 + Math.floor(full * 12)) / 13) * 100}%;background:${full >= 1 ? 'rgb(255,85,85)' : 'rgb(112,135,255)'}"></span></span>`;
  // Open, with what is to come out next looking out of it.
  const next = s.chosen !== undefined ? s.bundle?.[s.chosen] : undefined, look = s.item.slice(s.item.indexOf(':') + 1);
  if (next) return `<img src="${itemIcon(s.item, `${look}_open_back`)}" data-item="${s.item}" alt=""><span class="peep">${stackHtml(copyStack(next, 1))}</span><img src="${itemIcon(s.item, `${look}_open_front`)}" alt="">${bar}<span class="count"></span>`;
  const at = s.lodestone, live = liveLook(s.item, at);
  const icon = s.dye !== undefined ? dyedIcon(s.item, s.dye) : s.patterns?.length ? bannerIcon(s.item, s.patterns) : itemIcon(s.item, isSpent(s) ? 'elytra_broken' : s.loaded ? loadedLook(s.loaded) : s.map?.kind ? (s.map.kind === 'treasure' ? 'treasure_map' : 'explorer_map') : live);
  // The shimmer of enchanted things: bands of light drifting over the picture, cut to its shape.
  const foil = glints(s) ? `<span class="foil" style="-webkit-mask-image:url(${icon});mask-image:url(${icon})"></span>` : '';
  return `<img src="${icon}" data-item="${s.item}"${live ? ` data-live="${at ? `${at.x}|${at.y}|${at.z}|${at.dimension.replace(/[^\w:]/g, '')}` : ''}"` : ''} alt="">${foil}${bar}<span class="count">${s.count > 1 ? s.count : ''}</span>`;
}

/** The end of a spyglass: a round hole, its rim of worn copper fading into the dark of the tube. */
export function scopeView(): string {
  const c = document.createElement('canvas'), N = 128, g = c.getContext('2d')!, d = g.createImageData(N, N);
  c.width = c.height = N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x - N / 2 + 0.5, y - N / 2 + 0.5), a = Math.atan2(y - N / 2, x - N / 2), i = (y * N + x) * 4, lit = 0.5 + 0.5 * Math.cos(a + 2.2);
    const [cr, cg, cb, ca] = r < 50 ? [0, 0, 0, 0] : r < 54 ? [6, 3, 4, (r - 49) * 38] : r < 56 ? [70 + 70 * lit, 36 + 34 * lit, 24 + 20 * lit, 255] : r < 58 ? [34 + 20 * lit, 17 + 10 * lit, 12 + 8 * lit, 255] : [0, 0, 0, 255];
    d.data[i] = cr; d.data[i + 1] = cg; d.data[i + 2] = cb; d.data[i + 3] = ca;
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL();
}

/** The world as seen from inside a carved pumpkin: dark, but for two eyes and a ragged grin. */
export function pumpkinView(): string {
  const c = document.createElement('canvas'), W = 512, H = 288, g = c.getContext('2d')!;
  c.width = W; c.height = H;
  g.fillStyle = 'rgba(14, 8, 3, 0.93)';
  g.fillRect(0, 0, W, H);
  // Flesh of the pumpkin, faint streaks towards the rim.
  for (let i = 0; i < 90; i++) { const a = i * 2.399, r = 150 + (i * 37) % 130; g.fillStyle = `rgba(${96 + (i * 13) % 40}, ${44 + (i * 7) % 22}, 10, 0.12)`; g.fillRect(W / 2 + Math.cos(a) * r * 1.5, H / 2 + Math.sin(a) * r, 26, 3); }
  g.globalCompositeOperation = 'destination-out';
  const cut = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  for (const blur of [16, 8, 2]) {
    g.filter = `blur(${blur}px)`;
    cut([[70, 118], [118, 34], [214, 118]]);
    cut([[442, 118], [394, 34], [298, 118]]);
    cut([[60, 160], [120, 176], [146, 156], [178, 184], [222, 188], [240, 164], [272, 164], [290, 188], [334, 184], [366, 156], [392, 176], [452, 160], [420, 226], [370, 250], [346, 226], [318, 262], [194, 262], [166, 226], [142, 250], [92, 226]]);
  }
  return c.toDataURL();
}
