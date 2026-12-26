import * as B from '../world/blocks';
import { FLUID_KIND, FLUID_LEVEL, FLUID_WATER } from '../world/blocks';
import { STUCK, fluidSurface, moveBox, eyeHeight, stuckIn } from '../player/physics';
import { ENCHANTMENTS, enchantLevel, selectEnchants, toEnchants } from '../inventory/enchantments';
import { getItem } from '../inventory/items';
import type { Hand, ItemStack } from '../inventory/Inventory';
import type { EntityState } from '../game/protocol';
import { ENCHANTED_BOOK } from '../inventory/enchantments';
import { potionItem } from '../inventory/potions';
import { rayBox } from '../interaction/raycast';
import { biomeById } from '../world/biomes';
import { clipBlocks } from './arrows';
import type { ItemEntity } from './entities';
import type { Mob } from './mobs/Mob';
import type { GameServer, ServerPlayer } from './GameServer';

/**
 * Fishing (vanilla FishingHook, 26.4): the bobber flies out, hooks what it
 * meets or comes to lie on the water; after a wait a fish draws near in a
 * trail of bubbles, and whoever reels in while it bites has it. All of it
 * is the server's doing; clients see a bobber, a line and some spray.
 */
export const ROD = 'blockbound:fishing_rod';
const FAR = 32;
const HALF = 0.125;

type Catch = Mob | ServerPlayer | ItemEntity;
const isPlayer = (o: Catch): o is ServerPlayer => 'gameMode' in o;
const isItem = (o: Catch): o is ItemEntity => 'kind' in o && o.kind === 'item';

export class Bobber {
  readonly kind = 'bobber' as const;
  removed = false;
  stackChanged = false;
  portalWait = 0;
  gripped = 0;
  vx = 0; vy = 0; vz = 0;
  sentX: number; sentY: number; sentZ: number;
  mode: 'flying' | 'hooked' | 'bobbing' = 'flying';
  hooked: Catch | null = null;
  /** Ticks it has lain on the ground. */
  life = 0;
  onGround = false;
  /** Ticks a fish still bites; until one is near; until that one bites. */
  nibble = 0; lured = 0; bites = 0;
  /** Where the fish comes from, in degrees. */
  angle = 0;
  /** In open water, which treasure asks for; and for how long it has been out of any. */
  open = true; dry = 0;

  constructor(readonly id: number, readonly owner: string, readonly hand: Hand, public x: number, public y: number, public z: number, readonly luck: number, readonly lure: number) { this.sentX = x; this.sentY = y; this.sentZ = z; }

  state(): EntityState { return { id: this.id, kind: 'bobber', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: { item: ROD, count: 1 }, bob: 0, owner: this.owner, ...(this.hand === 'off' ? { off: true as const } : {}) }; }
}

type Line = [item: string, weight: number, make?: (r: () => number) => Partial<ItemStack>];
const worn = (most: number) => (item: string) => (r: () => number): Partial<ItemStack> => ({ damage: Math.floor(r() * most * (getItem(`blockbound:${item}`)?.maxDamage ?? 0)) });
const RANDOM = ENCHANTMENTS.filter((e) => !e.elsewhere);
/** Enchanted as a table would with 30 levels (vanilla enchant_with_levels, #on_random_loot). */
const magic = (item: string) => (r: () => number): Partial<ItemStack> => ({ ench: toEnchants(selectEnchants(r, getItem(`blockbound:${item}`)!, 30, RANDOM)), ...(item === 'book' ? { item: ENCHANTED_BOOK } : worn(0.25)(item)(r)) });
export const FISH: Line[] = [['cod', 60], ['salmon', 25], ['tropical_fish', 2], ['pufferfish', 13]];
export const JUNK: Line[] = [['lily_pad', 17], ['leather_boots', 10, worn(0.9)('leather_boots')], ['leather', 10], ['bone', 10], ['potion', 10, () => ({ item: potionItem('water') })], ['string', 5], ['fishing_rod', 2, worn(0.9)('fishing_rod')],
  ['bowl', 10], ['stick', 5], ['ink_sac', 1, () => ({ count: 10 })], ['tripwire_hook', 10], ['rotten_flesh', 10]];
/** (Vanilla has nautilus shells too; there are no conduits here to make of them.) */
export const TREASURE: Line[] = [['name_tag', 1], ['saddle', 1], ['bow', 1, magic('bow')], ['fishing_rod', 1, magic('fishing_rod')], ['book', 1, magic('book')]];

/** One catch (vanilla loot table gameplay/fishing): luck brings treasure and drives away junk. */
export function catchOf(r: () => number, luck: number, open: boolean, jungle = false): ItemStack {
  const weigh = (w: number, q: number) => Math.max(0, Math.floor(w + q * luck));
  const kinds: [Line[], number][] = [[jungle ? [...JUNK, ['bamboo', 10]] : JUNK, weigh(10, -2)], ...(open ? [[TREASURE, weigh(5, 2)] as [Line[], number]] : []), [FISH, weigh(85, -1)]];
  const pick = <T>(from: [T, number][]): T => { let n = Math.floor(r() * from.reduce((a, [, w]) => a + w, 0)); return (from.find(([, w]) => (n -= w) < 0) ?? from[from.length - 1])[0]; };
  const [item, , make] = pick(pick(kinds).map((l): [Line, number] => [l, l[1]]));
  return { item: `blockbound:${item}`, count: 1, ...make?.(r) };
}

const between = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
/** Vanilla RandomSource.triangle. */
const tri = (r: () => number, mid: number, dev: number) => mid + dev * (r() - r());

export class Fishing {
  constructor(private s: GameServer) {}
  private rand = () => this.s.rand();

  /** The bobber a player has out, if any. */
  of(p: ServerPlayer): Bobber | null { return p.bobber && !p.bobber.removed ? p.bobber : null; }

  /** Cast, or reel in (vanilla FishingRodItem.use). `hand` is where the rod is. */
  use(p: ServerPlayer, hand: Hand, yaw: number, pitch: number): boolean {
    if (p.stats.dead || p.gameMode === 'spectator') return false;
    const b = this.of(p);
    if (b) {
      const wear = this.reel(p, b);
      if (wear) this.s.damageHeldItem(p, wear);
      this.s.fxAt('reel', p.x, p.y + 1, p.z);
      return true;
    }
    // vanilla FishingHook(Player): from just ahead of the eyes, at a speed of a little over half a block and a bit of chance.
    const rod = p.inventory.selectedStack(), sin = Math.sin(yaw), cos = Math.cos(yaw), tan = Math.tan(pitch);
    const c = this.s.entities.castBobber(p.id, hand, p.x - sin * 0.3, p.y + eyeHeight(p.sneaking, p.prone), p.z - cos * 0.3, enchantLevel(rod, 'luck_of_the_sea'), enchantLevel(rod, 'lure') * 100);
    const v = [-sin, Math.max(-5, Math.min(5, tan)), -cos], d = Math.hypot(...v), k = () => 0.6 / d + tri(this.rand, 0.5, 0.0103365);
    c.vx = v[0] * k(); c.vy = v[1] * k(); c.vz = v[2] * k();
    p.bobber = c;
    this.s.fxAt('cast', p.x, p.y + 1, p.z);
    return true;
  }

  /** Bring it in with whatever is on it (vanilla FishingHook.retrieve): how much that wears the rod. */
  private reel(p: ServerPlayer, b: Bobber): number {
    let wear = 0;
    const dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z;
    if (b.hooked) {
      const o = b.hooked, x = dx * 0.1, y = dy * 0.1, z = dz * 0.1;
      if (isPlayer(o)) this.s.fling(o, x, y, z); else { o.vx += x; o.vy += y; o.vz += z; }
      wear = isItem(o) ? 3 : 5;
    } else if (b.nibble > 0) {
      const got = catchOf(this.rand, b.luck, b.open, this.inJungle(b));
      this.s.entities.spawnItem(b.x, b.y, b.z, got, [dx * 0.1, dy * 0.1 + Math.sqrt(Math.hypot(dx, dy, dz)) * 0.08, dz * 0.1]);
      this.s.entities.dropXp(p.x, p.y + 0.5, p.z + 0.5, between(this.rand, 1, 6));
      wear = 1;
    }
    if (b.onGround) wear = 2;
    this.drop(b);
    return wear;
  }

  private inJungle(b: Bobber): boolean {
    const x = Math.floor(b.x), z = Math.floor(b.z), c = this.s.world.getChunk(x >> 4, z >> 4);
    return !!c && biomeById(c.getBiome(x & 15, z & 15)).name.includes('jungle');
  }

  drop(b: Bobber): void {
    const p = this.s.players.get(b.owner);
    if (p?.bobber === b) p.bobber = null;
    this.s.entities.remove(b);
  }

  private gone(o: Catch): boolean {
    if (isPlayer(o)) return o.stats.dead || this.s.players.get(o.id) !== o;
    return isItem(o) ? this.s.entities.items.get(o.id) !== o : !o.alive || this.s.mobs.mobs.get(o.id) !== o;
  }

  tick(): void { for (const b of [...this.s.entities.bobbers.values()]) this.move(b); }

  move(b: Bobber): void {
    const p = this.s.players.get(b.owner), w = this.s.world;
    const rod = p && (p.inventory.selectedStack()?.item === ROD || p.inventory.offhand?.item === ROD);
    if (!p || p.bobber !== b || p.stats.dead || p.gameMode === 'spectator' || !rod || (p.x - b.x) ** 2 + (p.y - b.y) ** 2 + (p.z - b.z) ** 2 > FAR * FAR || !w.isLoadedAt(b.x, b.z)) { this.drop(b); return; }
    if (b.onGround) { if (++b.life >= 1200) { this.drop(b); return; } } else b.life = 0;
    const bx = Math.floor(b.x), by = Math.floor(b.y), bz = Math.floor(b.z), wet = FLUID_KIND[w.getBlockOr(bx, by, bz, 0)] === FLUID_WATER;
    const top = wet ? fluidSurface(w.getBlock(bx, by, bz)) : 0;
    if (b.mode === 'flying') {
      if (b.hooked) { b.vx = b.vy = b.vz = 0; b.mode = 'hooked'; return; }
      if (wet) { b.vx *= 0.3; b.vy *= 0.2; b.vz *= 0.3; b.mode = 'bobbing'; this.s.fxAt('bobberSplash', b.x, by + top, b.z); return; }
      this.meet(b, p);
    } else if (b.mode === 'hooked') {
      const o = b.hooked;
      if (!o || this.gone(o)) { b.hooked = null; b.mode = 'flying'; return; }
      const high = isItem(o) ? 0.25 : isPlayer(o) ? 1.8 : o.height;
      b.x = o.x; b.y = o.y + high * 0.8; b.z = o.z;
      return;
    } else {
      let d = b.y + b.vy - by - top;
      if (Math.abs(d) < 0.01) d += Math.sign(d) * 0.1;
      b.vx *= 0.9; b.vy -= d * this.rand() * 0.2; b.vz *= 0.9;
      b.open = b.nibble <= 0 && b.bites <= 0 ? true : b.open && b.dry < 10 && openWater(this.s, bx, by, bz);
      if (wet) {
        b.dry = Math.max(0, b.dry - 1);
        if (b.nibble > 0) b.vy -= 0.1 * this.rand() * this.rand();
        this.fish(b, bx, by, bz);
      } else b.dry = Math.min(10, b.dry + 1);
    }
    if (!wet) b.vy -= 0.03;
    // (A web holds the float too, and takes its motion.)
    const web = stuckIn(w, b.x, b.y, b.z, HALF, HALF * 2, 'web'), k = web * 3, [sx, sy, sz] = web >= 0 ? [STUCK[k], STUCK[k + 1], STUCK[k + 2]] : [1, 1, 1], left = web >= 0 ? 0 : 1;
    const body = { x: b.x, y: b.y, z: b.z, vx: b.vx * left, vy: b.vy * left, vz: b.vz * left, onGround: b.onGround, horizontalCollision: false };
    moveBox(body, HALF, HALF * 2, w, b.vx * sx, b.vy * sy, b.vz * sz, false);
    b.x = body.x; b.y = body.y; b.z = body.z; b.vx = body.vx; b.vy = body.vy; b.vz = body.vz; b.onGround = body.onGround;
    if (b.mode === 'flying' && (body.onGround || body.horizontalCollision)) b.vx = b.vy = b.vz = 0;
    b.vx *= 0.92; b.vy *= 0.92; b.vz *= 0.92;
  }

  /** What it flies into: whoever is nearest on its way, or something lying there. */
  private meet(b: Bobber, by: ServerPlayer): void {
    const wall = clipBlocks(this.s.world, b.x, b.y, b.z, b.vx, b.vy, b.vz), reach = wall ? wall.t : 1;
    let best = reach, hit: Bobber['hooked'] = null;
    const test = (o: Mob | ServerPlayer | ItemEntity, half: number, high: number) => {
      const r = rayBox(b.x, b.y, b.z, b.vx, b.vy, b.vz, o.x - half - 0.3, o.y - 0.3, o.z - half - 0.3, o.x + half + 0.3, o.y + high + 0.3, o.z + half + 0.3);
      if (r && r.t <= best) { best = r.t; hit = o; }
    };
    if (Math.hypot(b.vx, b.vy, b.vz) < 1e-6) return;
    for (const m of this.s.mobs.touching(b.x - 3, b.y - 3, b.z - 3, b.x + 3, b.y + 3, b.z + 3)) if (m.id !== by.riding) test(m, m.width / 2, m.height);
    for (const o of this.s.players.values()) if (o !== by && !o.stats.dead && o.gameMode !== 'spectator') test(o, 0.3, 1.8);
    for (const i of this.s.entities.items.values()) if (Math.abs(i.x - b.x) < 3 && Math.abs(i.y - b.y) < 3 && Math.abs(i.z - b.z) < 3) test(i, 0.125, 0.25);
    if (hit) b.hooked = hit;
  }

  /** Vanilla FishingHook.catchingFish: rain hurries them on, a roof keeps them waiting. */
  private fish(b: Bobber, x: number, y: number, z: number): void {
    const r = this.rand, w = this.s.world;
    let n = 1;
    if (r() < 0.25 && this.s.sim.isRainingAt(x, y + 1, z)) n++;
    if (r() < 0.5 && y + 1 < w.getHeight(x, z)) n--;
    if (b.nibble > 0) { if (--b.nibble <= 0) { b.lured = 0; b.bites = 0; } return; }
    if (b.bites > 0) {
      b.bites -= n;
      if (b.bites > 0) {
        b.angle += tri(r, 0, 9.188);
        const a = b.angle * Math.PI / 180, fx = b.x + Math.sin(a) * b.bites * 0.1, fz = b.z + Math.cos(a) * b.bites * 0.1;
        if (FLUID_KIND[w.getBlockOr(Math.floor(fx), y, Math.floor(fz), 0)] === FLUID_WATER) this.s.fxAt('fishTrail', fx, y + 1, fz);
      } else {
        b.nibble = between(r, 20, 40);
        b.vy = -0.4 * (0.6 + r() * 0.4);
        this.s.fxAt('fishBites', b.x, y + 1, b.z);
      }
      return;
    }
    if (b.lured > 0) {
      b.lured -= n;
      const chance = 0.15 + (b.lured < 20 ? (20 - b.lured) * 0.05 : b.lured < 40 ? (40 - b.lured) * 0.02 : b.lured < 60 ? (60 - b.lured) * 0.01 : 0);
      if (r() < chance) {
        const a = r() * Math.PI * 2, d = (25 + r() * 35) * 0.1, fx = b.x + Math.sin(a) * d, fz = b.z + Math.cos(a) * d;
        if (FLUID_KIND[w.getBlockOr(Math.floor(fx), y, Math.floor(fz), 0)] === FLUID_WATER) this.s.fxAt('fishRipple', fx, y + 1, fz);
      }
      if (b.lured <= 0) { b.angle = r() * 360; b.bites = between(r, 20, 80); }
      return;
    }
    b.lured = between(r, 100, 600) - b.lure;
  }
}

/** Five by five of nothing but water, air (or lily pads) above it (vanilla calculateOpenWater). */
export function openWater(s: Pick<GameServer, 'world'>, x: number, y: number, z: number): boolean {
  const w = s.world;
  let last: 'none' | 'water' | 'air' = 'none';
  for (let dy = -1; dy <= 2; dy++) {
    let layer: 'none' | 'water' | 'air' | null = null;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const id = w.getBlockOr(x + dx, y + dy, z + dz, B.STONE);
      const t = id === B.AIR || id === B.LILY_PAD ? 'air' : FLUID_KIND[id] === FLUID_WATER && FLUID_LEVEL[id] === 0 && Number.isNaN(B.COLLISION[id * 6]) ? 'water' : 'none';
      layer = layer === null || layer === t ? t : 'none';
    }
    if (layer === 'none' || (layer === 'air' && last === 'none') || (layer === 'water' && last === 'air')) return false;
    last = layer!;
  }
  return true;
}
