import { MAP_KINDS, MAP_SIZE, MAX_SCALE, mapCentre, packPixels, unpackPixels, type MapKind, type MapMark, type MapRef, type MarkKind } from '../game/maps';
import type { ItemStack } from '../inventory/Inventory';
import { AIR, BANNER_STATE } from '../world/blocks';
import { DYE_LIGHT } from '../world/beacon';
import { MIN_Y } from '../world/constants';
import { MAP, MAP_COLOUR } from '../world/mapColors';
import type { World } from '../world/World';
import { searchStructure, watery } from './commands/locating';
import type { GameServer, ServerPlayer } from './GameServer';

const MAP_ITEM = 'blockbound:filled_map', TELL_EVERY = 5;
/** A place on a map, in the world. */
interface Spot { k: MarkKind; x: number; z: number; /** A frame it hangs in: which way that looks. */ r?: number; /** A banner: at which height, in which colour, called what. */ y?: number; c?: string; n?: string }
/** So many banners at most are on one map (vanilla isTrackedCountOverLimit). */
const MOST_BANNERS = 256;
interface Rect { x0: number; z0: number; x1: number; z1: number }
interface MapData {
  id: number; dimension: string; scale: number; x: number; z: number; locked: boolean;
  /** The colours, row by row from the north-west. */
  px: Uint8Array;
  spots: Spot[];
  /** Leads somewhere that is still being looked for, from here. */
  seek?: { kind: MapKind; x: number; z: number };
  /** What it should lead to is nowhere near. */
  lost?: boolean;
  dirty: boolean; step: number;
}
/** What somebody has not seen of a map yet. */
interface Seen { rect: Rect | null; marks: string }
type Saved = { d: string; s: number; x: number; z: number; l?: 1; p: string; m?: Spot[]; k?: MapData['seek']; n?: 1 };

/**
 * All the maps of a world, in all its dimensions (vanilla MapItem and
 * MapItemSavedData). An item only knows its number: everybody who holds the
 * same map sees the same picture, and whoever carries it is on it.
 */
export class Maps {
  /** How many there are: the next one's number. */
  made = 0;
  /** Where one that is not known yet is read from. */
  fetch: ((id: number) => Promise<string | null>) | null = null;
  private all = new Map<number, MapData>();
  private asked = new Set<number>();
  private seen = new WeakMap<ServerPlayer, Map<number, Seen>>();

  constructor(private main: GameServer) {}

  // --- Making -----------------------------------------------------------------------

  private add(m: Omit<MapData, 'id' | 'px' | 'dirty' | 'step' | 'locked' | 'spots'> & { px?: Uint8Array; locked?: boolean; spots?: Spot[] }): MapData {
    const d: MapData = { locked: false, spots: [], ...m, px: m.px ?? new Uint8Array(MAP_SIZE * MAP_SIZE), id: this.made++, dirty: true, step: 0 };
    this.all.set(d.id, d);
    return d;
  }
  /** A new map of where somebody is (vanilla MapItem.create). */
  start(dimension: string, x: number, z: number, scale = 0): ItemStack {
    return { item: MAP_ITEM, count: 1, map: { id: this.add({ dimension, scale, x: mapCentre(x, scale), z: mapCentre(z, scale) }).id } };
  }
  /** A map to the nearest place of a kind. The place is looked for bit by bit, and stands on the map as soon as it is found. */
  chart(kind: MapKind, x: number, z: number): ItemStack | null {
    if (this.main.land.version === undefined) return null;
    const { scale } = MAP_KINDS[kind], m = this.add({ dimension: this.main.world.dimension.id, scale, x: mapCentre(x, scale), z: mapCentre(z, scale), seek: { kind, x: Math.floor(x), z: Math.floor(z) } });
    this.look(m);
    return { item: MAP_ITEM, count: 1, map: { id: m.id, kind } };
  }
  /** What leads nowhere is not for sale. */
  leads(s: ItemStack): boolean { return !s.map || !this.all.get(s.map.id)?.lost; }

  private look(m: MapData): void {
    const { seed, version, explored } = this.main.land, { commands } = this.main, { kind, x, z } = m.seek!;
    const self = this;
    commands.later((function* () {
      const search = searchStructure(m.dimension, { seed, version: version!, explored }, MAP_KINDS[kind].to, x, z);
      let r = search.next();
      while (!r.done) { yield; r = search.next(); }
      delete m.seek;
      m.dirty = true;
      if (!r.value) { m.lost = true; return; }
      const [px, , pz] = r.value;
      m.x = mapCentre(px, m.scale); m.z = mapCentre(pz, m.scale);
      m.spots.push({ k: MAP_KINDS[kind].mark, x: px, z: pz });
      self.changed(m, 0, 0, MAP_SIZE - 1, MAP_SIZE - 1);
      yield* self.sketch(m, watery(m.dimension, { seed, version: version!, explored }));
    })());
  }

  /** Coasts and waves, as whoever drew it remembered them (vanilla MapItem.renderBiomePreviewMap). */
  private *sketch(m: MapData, wetAt: (x: number, z: number) => boolean): Generator<void> {
    const N = MAP_SIZE, wet = new Uint8Array(N * N), size = 1 << m.scale;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (wetAt(m.x + (i - 64) * size, m.z + (j - 64) * size)) wet[j * N + i] = 1;
      if (i % 32 === 31) yield;
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      let n = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) n += wet[(j + b) * N + i + a];
      let c = 0;
      if (wet[j * N + i]) {
        if (n > 7) { if (j % 2 === 0) c = MAP.orange * 4 + [0, 1, 2, 1, 0][Math.floor(((i + Math.floor(Math.sin(j) * 7)) / 8) % 5 + 5) % 5]; }
        else if (n > 1) c = MAP.orange * 4 + (n > 5 ? 1 : 0);
      } else if (n > 0) c = MAP.brown * 4 + (n > 3 ? 1 : 3);
      // (Where somebody has been since, it is what they saw.)
      if (c && !m.px[j * N + i]) m.px[j * N + i] = c;
    }
    this.changed(m, 0, 0, N - 1, N - 1);
  }

  /** A bigger one of the same place, or one that will stay as it is (vanilla MapItem.scaleMap and lockMap). */
  private turned(from: MapData, how: 'grow' | 'lock'): MapData {
    if (how === 'lock') return this.add({ ...from, px: from.px.slice(), locked: true, spots: from.spots.filter((s) => s.k !== 'frame') });
    const scale = Math.min(MAX_SCALE, from.scale + 1);
    return this.add({ dimension: from.dimension, scale, x: mapCentre(from.x, scale), z: mapCentre(from.z, scale), spots: from.spots.filter((s) => s.k !== 'frame') });
  }

  /** A banner comes onto a map it is clicked with, or off it again (vanilla MapItemSavedData.toggleBanner). */
  banner(world: World, map: MapRef, x: number, y: number, z: number, name?: string): boolean {
    const m = this.get(map.id), b = BANNER_STATE[world.getBlock(x, y, z)], size = 1 << (m?.scale ?? 0);
    if (!m || !b || world.dimension.id !== m.dimension || Math.abs((x + 0.5 - m.x) / size) > 63 || Math.abs((z + 0.5 - m.z) / size) > 63) return false;
    const at = m.spots.findIndex((s) => s.k === 'banner' && s.x === x && s.z === z && s.y === y);
    if (at >= 0) m.spots.splice(at, 1);
    else if (m.spots.filter((s) => s.k === 'banner').length >= MOST_BANNERS) return false;
    else m.spots.push({ k: 'banner', x, z, y, c: b.colour, ...(name ? { n: name } : {}) });
    m.dirty = true;
    return true;
  }
  /** Banners that are gone, as somebody carries the map past, are gone from it too (vanilla checkBanners). */
  private missed(m: MapData, world: World): void {
    const keep = m.spots.filter((s) => s.k !== 'banner' || !world.isLoadedAt(s.x, s.z) || BANNER_STATE[world.getBlock(s.x, s.y!, s.z)]?.colour === s.c);
    if (keep.length !== m.spots.length) { m.spots = keep; m.dirty = true; }
  }

  // --- Reading and writing ------------------------------------------------------------

  /** One by its number; one that is still in the store comes a little later. */
  get(id: number): MapData | null {
    const m = this.all.get(id);
    if (m) return m;
    if (id < this.made && this.fetch && !this.asked.has(id)) {
      this.asked.add(id);
      this.fetch(id).then((text) => { if (text && !this.all.has(id)) this.read(id, text); }, () => { this.asked.delete(id); });
    }
    return null;
  }
  private read(id: number, text: string): void {
    let s: Saved;
    try { s = JSON.parse(text) as Saved; } catch { return; }
    const px = typeof s.p === 'string' ? unpackPixels(s.p, MAP_SIZE * MAP_SIZE) : null, int = Number.isInteger;
    if (!px || typeof s.d !== 'string' || !int(s.s) || s.s < 0 || s.s > MAX_SCALE || !int(s.x) || !int(s.z)) return;
    const m: MapData = { id, dimension: s.d, scale: s.s, x: s.x, z: s.z, locked: !!s.l, px, spots: (Array.isArray(s.m) ? s.m : []).slice(0, 8 + MOST_BANNERS), dirty: false, step: 0, ...(s.n ? { lost: true } : {}) };
    this.all.set(id, m);
    if (s.k && Object.hasOwn(MAP_KINDS, s.k.kind)) { m.seek = s.k; this.look(m); }
  }
  /** Those that changed since they were last kept, as text. If keeping them fails, `again` has them kept the next time. */
  collect(): { maps: [id: number, data: string][]; again: () => void } {
    const list = [...this.all.values()].filter((m) => m.dirty);
    for (const m of list) m.dirty = false;
    return {
      maps: list.map((m) => [m.id, JSON.stringify({ d: m.dimension, s: m.scale, x: m.x, z: m.z, ...(m.locked ? { l: 1 } : {}), p: packPixels(m.px), ...(m.spots.length ? { m: m.spots } : {}), ...(m.seek ? { k: m.seek } : {}), ...(m.lost ? { n: 1 } : {}) } satisfies Saved)]),
      again: () => { for (const m of list) m.dirty = true; },
    };
  }

  // --- Every tick ---------------------------------------------------------------------

  /** Those held in this dimension are drawn on; those who hold one are shown it. */
  tick(s: GameServer): void {
    const tell = s.tickCount % TELL_EVERY === 0;
    if (s.tickCount % 10 === 0) this.hanging(s);
    for (const p of s.players.values()) {
      const inv = p.inventory;
      if (tell) for (const st of [...inv.slots, inv.offhand]) if (st?.map?.turn) this.finish(p, st, s);
      const hands = [inv.selectedStack(), inv.offhand];
      for (const st of hands) {
        const m = st?.map && !st.map.turn ? this.get(st.map.id) : null;
        if (!m) continue;
        if (tell && m.dimension === s.world.dimension.id) this.missed(m, s.world);
        if (!m.locked && m.dimension === s.world.dimension.id && !m.seek) this.draw(m, s.world, p.x, p.z);
        if (tell) this.tell(p, m);
      }
      // The one on a cartography table is shown there too.
      const lies = tell && p.menu?.kind === 'cartography' ? p.menu.slots[0]?.map : undefined, m = lies && !lies.turn ? this.get(lies.id) : null;
      if (m) this.tell(p, m);
    }
  }
  /** A map hangs in a frame: it says so itself, and whoever is near sees what is on it (vanilla ServerEntity.sendChanges, every half second). */
  private hanging(s: GameServer): void {
    for (const f of s.mobs.mobs.values()) {
      const at = f.prop?.at, ref = at && f.prop!.item?.map;
      if (!ref || ref.turn) continue;
      const m = this.get(ref.id);
      if (!m) continue;
      const [x, y, z] = at;
      if (m.dimension === s.world.dimension.id && !m.spots.some((o) => o.k === 'frame' && o.x === x && o.y === y && o.z === z)) {
        m.spots.push({ k: 'frame', x, y, z, r: [4, 12, 0, 0, 8, 0][f.prop!.face!] });
        m.dirty = true;
      }
      for (const p of s.players.values()) if (p.tracked.has(f.id)) this.tell(p, m);
    }
  }
  /** It is out of the frame again. */
  unhung(id: number, x: number, y: number, z: number): void {
    const m = this.all.get(id), i = m ? m.spots.findIndex((o) => o.k === 'frame' && o.x === x && o.y === y && o.z === z) : -1;
    if (i >= 0) { m!.spots.splice(i, 1); m!.dirty = true; }
  }

  private finish(p: ServerPlayer, st: ItemStack, s: GameServer): void {
    const from = this.get(st.map!.id);
    if (!from) return;
    st.map = { id: this.turned(from, st.map!.turn!).id, ...(st.map!.kind ? { kind: st.map!.kind } : {}) };
    s.markInv(p);
  }

  /** Draw a sixteenth of what lies around on it (vanilla MapItem.update). */
  draw(m: MapData, w: World, wx: number, wz: number): void {
    const size = 1 << m.scale, ci = Math.floor((wx - m.x) / size) + 64, cj = Math.floor((wz - m.z) / size) + 64, roof = w.dimension.hasCeiling, r = (roof ? 64 : 128) >> m.scale;
    if (ci < -r || ci > MAP_SIZE + r || cj < -r || cj > MAP_SIZE + r) return;
    m.step++;
    const taps = size > 1 ? 2 : 1, votes = [0, 0, 0, 0];
    let again = false;
    for (let i = Math.max(0, ci - r + 1); i < Math.min(MAP_SIZE, ci + r); i++) {
      if ((i & 15) !== (m.step & 15) && !again) continue;
      again = false;
      let before = 0;
      for (let j = Math.max(-1, cj - r - 1); j < Math.min(MAP_SIZE, cj + r); j++) {
        const far = (i - ci) ** 2 + (j - cj) ** 2, edge = far > (r - 2) ** 2, x0 = m.x + (i - 64) * size, z0 = m.z + (j - 64) * size;
        const c = w.getChunk(x0 >> 4, z0 >> 4);
        if (!c) continue;
        let high = 0, deep = 0, n = 0;
        if (roof) {
          // The ceiling hides everything (vanilla: a pattern in dirt and stone).
          let v = Math.imul(x0 + Math.imul(z0, 231871), Math.imul(x0 + Math.imul(z0, 231871), 31287121) + (x0 + Math.imul(z0, 231871)) * 11);
          v = v >> 20 & 1;
          votes[0] = v ? MAP.stone : MAP.dirt; n = 1; high = 100;
        } else for (let a = 0; a < taps; a++) for (let b = 0; b < taps; b++) {
          const x = (x0 + a * (size >> 1)) & 15, z = (z0 + b * (size >> 1)) & 15;
          let y = (c.topSection() << 4) + MIN_Y + 15, id: number = AIR;
          for (; y >= MIN_Y; y--) { id = c.get(x, y, z); if (id !== AIR && MAP_COLOUR[id]) break; }
          const col = y < MIN_Y ? 0 : MAP_COLOUR[id];
          votes[n++] = col; high += y / (taps * taps);
          if (col === MAP.water) { let d = 1; while (d < 12 && MAP_COLOUR[c.get(x, y - d, z)] === MAP.water) d++; deep += d; }
        }
        let best = votes[0], most = 0;
        for (let a = 0; a < n; a++) { let k = 0; for (let b = 0; b < n; b++) if (votes[b] === votes[a]) k++; if (k > most) { most = k; best = votes[a]; } }
        let shade: number;
        if (best === MAP.water) { const d = (deep / n) * 0.1 + ((i + j) & 1) * 0.2; shade = d < 0.5 ? 2 : d > 0.9 ? 0 : 1; }
        else { const d = ((high - before) * 4) / (size + 4) + (((i + j) & 1) - 0.5) * 0.4; shade = d > 0.6 ? 2 : d < -0.6 ? 0 : 1; }
        before = high;
        if (j < 0 || far >= r * r || (edge && !((i + j) & 1))) continue;
        const v = best ? best * 4 + shade : 0, at = j * MAP_SIZE + i;
        if (m.px[at] !== v) { m.px[at] = v; again = true; this.changed(m, i, j, i, j); }
      }
    }
  }
  private changed(m: MapData, x0: number, z0: number, x1: number, z1: number): void {
    m.dirty = true;
    for (const p of this.main.commands.everyone()) {
      const s = this.seen.get(p)?.get(m.id);
      if (!s) continue;
      const r = s.rect;
      if (!r) s.rect = { x0, z0, x1, z1 };
      else { r.x0 = Math.min(r.x0, x0); r.z0 = Math.min(r.z0, z0); r.x1 = Math.max(r.x1, x1); r.z1 = Math.max(r.z1, z1); }
    }
  }

  // --- Showing it -----------------------------------------------------------------------

  private tell(p: ServerPlayer, m: MapData): void {
    let all = this.seen.get(p);
    if (!all) this.seen.set(p, all = new Map());
    let s = all.get(m.id);
    if (!s) all.set(m.id, s = { rect: { x0: 0, z0: 0, x1: MAP_SIZE - 1, z1: MAP_SIZE - 1 }, marks: '' });
    const marks = this.marks(p, m), text = JSON.stringify([marks, m.locked]), { rect } = s;
    if (!rect && text === s.marks) return;
    s.rect = null; s.marks = text;
    let patch;
    if (rect) {
      const w = rect.x1 - rect.x0 + 1, h = rect.z1 - rect.z0 + 1, px = new Uint8Array(w * h);
      for (let j = 0; j < h; j++) px.set(m.px.subarray((rect.z0 + j) * MAP_SIZE + rect.x0, (rect.z0 + j) * MAP_SIZE + rect.x1 + 1), j * w);
      patch = { x: rect.x0, z: rect.z0, w, h, px: packPixels(px) };
    }
    p.send({ t: 'map', id: m.id, scale: m.scale, locked: m.locked, marks, ...(patch ? { patch } : {}) });
  }

  /** Whoever carries it, and what it leads to (vanilla MapItemSavedData.addDecoration). */
  private marks(viewer: ServerPlayer, m: MapData): MapMark[] {
    const out: MapMark[] = [], size = 1 << m.scale, place = (v: number, mid: number) => (v - mid) / size, on = (v: number) => Math.max(-128, Math.min(127, Math.round(v * 2)));
    for (const s of m.spots) out.push({ k: s.k, x: on(place(s.x, m.x)), z: on(place(s.z, m.z)), r: s.r ?? 0, ...(s.c ? { c: DYE_LIGHT[s.c] ?? 0xffffff } : {}), ...(s.n ? { n: s.n } : {}) });
    for (const q of this.main.commands.everyone()) {
      if (q !== viewer && (q.gameMode === 'spectator' || !this.has(q, m.id))) continue;
      const there = q === viewer ? viewer.dimension : q.dimension;
      if (there !== m.dimension) continue;
      const x = place(q.x, m.x), z = place(q.z, m.z), inside = Math.abs(x) <= 63 && Math.abs(z) <= 63;
      const k: MarkKind = inside ? (q === viewer ? 'you' : 'other') : Math.abs(x) <= 320 && Math.abs(z) <= 320 ? 'far' : 'farther';
      if (k === 'farther' && !m.spots.some((s) => s.k !== 'banner' && s.k !== 'frame')) continue; // (vanilla: only maps that lead somewhere show those so far away)
      out.push({ k, x: on(x), z: on(z), r: inside ? ((Math.round((-q.yaw / (Math.PI * 2)) * 16) % 16) + 16) % 16 : 0 });
    }
    return out;
  }
  private has(p: ServerPlayer, id: number): boolean {
    if (p.inventory.offhand?.map?.id === id) return true;
    return p.inventory.slots.some((s) => s?.map?.id === id && !s.map.turn);
  }
}
