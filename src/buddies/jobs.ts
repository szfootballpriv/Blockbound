import type { ItemStack } from '../inventory/Inventory';
import { getItem, TIERS } from '../inventory/items';
import { choose, ingredientsOf } from '../inventory/recipeBook';
import type { CraftingRecipe } from '../inventory/recipes';
import { MOBS, type MobType } from '../mobs/defs';
import { MENU_SLOT_BASE } from '../game/protocol';
import type { ItemEntity } from '../server/entities';
import type { ServerPlayer } from '../server/GameServer';
import type { Mob } from '../server/mobs/Mob';
import { CHUNK_SIZE, SECTION_ZERO } from '../world/constants';
import * as B from '../world/blocks';
import { alive, type Battle } from './battle';
import { RUBBLE, type Body, type Doing } from './Body';
import { TRUNKS, display, goodness, isFuel, needs, needsTable, optionsFor, pick, troubleOf, waysTo, type Dig, type Way } from './know';
import type { Cell } from './plans';
import { FULL, NATURAL, WATER, WAY, away, depth, footing, near, standable, touching, type Goal } from './route';

const { abs, floor, hypot, max, min, PI } = Math;
const TRUNKS_ITEMS = new Set([...TRUNKS].map((b) => B.getBlock(b).item ?? ''));
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
export interface Spot { x: number; y: number; z: number }
type Tool = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword';

/** A building several can work on at once: whoever comes takes the next few blocks. */
export class Site {
  readonly left: Cell[];
  /** What is to be there in the end, each place once. */
  readonly all: Cell[];
  readonly taken = new Set<Cell>();
  readonly made: (Spot & { was: number })[] = [];
  /** How often it was gone over at the end. */
  checks = 0;
  /** It is being taken down. */
  undoing = false;
  /** Tried and not to be had. */
  skipped = 0;
  readonly total: number;
  /** What nobody could come by, by item. */
  readonly missing = new Map<string, number>();
  constructor(readonly name: string, cells: Cell[], readonly at: Spot) {
    // From the bottom up, what hangs on something last; what has to go, from the top down.
    const clear = cells.filter((c) => !c.item).sort((a, b) => b.y - a.y || a.z - b.z || a.x - b.x), build = cells.filter((c) => c.item).sort((a, b) => +!!a.late - +!!b.late || a.y - b.y || a.z - b.z || a.x - b.x);
    this.left = [...clear, ...build];
    this.all = [...new Map(this.left.map((c) => [`${c.x},${c.y},${c.z}`, c])).values()];
    this.total = this.left.length;
  }
  get done(): number { return this.total - this.left.length; }
}

/** All that a companion can do with its hands, one thing at a time. */
export class Worker {
  /** Spots that turned out not to be reachable, for a while. */
  private readonly bad = new Map<string, number>();
  /** Until when it does not look for trees again. */
  private treeless = 0;
  /** No meat about: not looked for again before this tick. */
  private lean = 0;
  /** The tunnel it mines in. */
  private tunnel: { dx: number; dz: number; y: number } | null = null;
  private heading = Math.random() * PI * 2;
  /** What it is busy with, in words, for whoever asks. */
  doing = '';
  /** Somebody may hand it things meanwhile: waits a little for that when it is at its wits' end. */
  beg: ((item: string, n: number) => Doing) | null = null;
  /** How many things it is getting for the sake of others. */
  private deep = 0;
  /** Why the last thing did not work, in words. */
  why = '';

  constructor(readonly me: Body, readonly battle: Battle) {}

  private have = (item: string): number => this.me.count(item);
  private avoid(x: number, y: number, z: number): void { this.bad.set(key(x, y, z), this.me.ticks + 2400); if (this.bad.size > 4000) this.bad.clear(); }
  private shunned(x: number, y: number, z: number): boolean { const t = this.bad.get(key(x, y, z)); return t !== undefined && t > this.me.ticks; }

  *wait(ticks: number): Doing { for (let i = 0; i < ticks; i++) yield; return true; }

  // --- Looking for things ---------------------------------------------------------------

  /** The nearest of these blocks there is, best to get at first. `bare`: only what can be seen from somewhere (as ore is in the wall of a cave). */
  *seek(ids: ReadonlySet<number>, chunks: number, o: { bare?: boolean; dry?: boolean; near?: Spot; r?: number; ok?: (x: number, y: number, z: number) => boolean } = {}): Doing<Spot | null> {
    const { me } = this, w = me.world, c = o.near ?? me, cx = floor(c.x / CHUNK_SIZE), cz = floor(c.z / CHUNK_SIZE);
    const mark = new Uint8Array(B.BLOCK_COUNT);
    for (const id of ids) mark[id] = 1;
    // Not the ground out from under somebody's feet.
    const feet = [...me.server.players.values()].filter((p) => !p.helper);
    let best: Spot | null = null, least = o.r ?? Infinity;
    for (let ring = 0; ring <= chunks; ring++) {
      if (best && (ring - 1) * CHUNK_SIZE > least) break;
      for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) {
        if (max(abs(dx), abs(dz)) !== ring) continue;
        const ch = w.getChunk(cx + dx, cz + dz);
        if (!ch) continue;
        for (let si = 0; si < ch.sections.length; si++) {
          const s = ch.sections[si], y0 = (si - SECTION_ZERO) * 16;
          if (!s || (best && max(0, y0 - c.y - 16, c.y - y0 - 16) > least)) continue;
          for (let i = 0; i < 4096; i++) {
            if (!mark[s[i]]) continue;
            const x = (cx + dx) * 16 + (i & 15), y = y0 + (i >> 8), z = (cz + dz) * 16 + ((i >> 4) & 15), d = hypot(x + 0.5 - c.x, (y - c.y) * 1.3, z + 0.5 - c.z);
            if (d >= least || this.shunned(x, y, z) || feet.some((p) => y < p.y && y > p.y - 4 && abs(x + 0.5 - p.x) < 2 && abs(z + 0.5 - p.z) < 2) || (o.bare && !this.bare(x, y, z, o.dry)) || (o.ok && !o.ok(x, y, z))) continue;
            least = d; best = { x, y, z };
          }
        }
        if (me.clock.over) yield;
      }
    }
    return best;
  }
  /** `dry`: not only from under deep water, where nobody has the breath to dig. */
  private bare(x: number, y: number, z: number, dry = false): boolean {
    const w = this.me.world;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (!B.IS_OPAQUE[w.getBlockOr(x + dx, y + dy, z + dz, B.STONE)] && !(dry && [0, 1, 2].every((k) => B.FLUID_KIND[w.getBlockOr(x + dx, y + dy + k, z + dz, B.STONE)] === B.FLUID_WATER))) return true;
    return false;
  }

  /** Walk on into the unknown, much in one direction. */
  *explore(far = 36): Doing {
    const { me } = this, w = me.world;
    // Not out to sea, nor to where nothing is yet: rather on as before, else wherever there is land.
    if (w.dimension.natural && me.y > 55) {
      let least = Infinity, to = this.heading;
      for (let k = 0; k < 12; k++) {
        const a = this.heading + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * PI / 6;
        let bad = Math.ceil(k / 2) * 0.7;
        for (const d of [12, 24, far]) { const x = floor(me.x - Math.sin(a) * d), z = floor(me.z - Math.cos(a) * d); if (!w.isLoadedAt(x, z)) bad += 4; else { const h = w.getHeight(x, z); if (B.FLUID_KIND[w.getBlock(x, h - 1, z)]) bad += 2; bad += abs(h - me.y) * 0.04; } }
        if (bad < least) { least = bad; to = a; }
      }
      this.heading = to;
    }
    for (let turn = 0; turn < 4; turn++) {
      const x0 = me.x, z0 = me.z, dx = -Math.sin(this.heading), dz = -Math.cos(this.heading), gone = (x: number, z: number) => (x - x0) * dx + (z - z0) * dz;
      const goal: Goal = { test: (x, _y, z) => gone(x, z) >= far, guess: (x, y, z) => max(0, far - gone(x, z)) + max(0, 58 - y) * 0.5 };
      yield* me.go(goal, { dig: 'soft', tries: 2, most: 6000 });
      if (gone(me.x, me.z) > far * 0.5) return true;
      this.heading += PI / 2 + Math.random() * 0.8;
    }
    return false;
  }

  // --- Digging --------------------------------------------------------------------------

  /** Go up to a block and dig it, and first whatever hides it. */
  *digAt(s: Spot, land = true): Doing {
    const { me } = this;
    if (!(yield* this.upClose(s, land ? 'land' : 'soft', 4))) return false;
    for (let i = 0; i < 6; i++) {
      const hid = this.hiding(s);
      if (!hid) break;
      if (!NATURAL[me.world.getBlock(hid.x, hid.y, hid.z)] || this.beside(hid, B.FLUID_LAVA)) return false;
      if (!(yield* me.dig(hid.x, hid.y, hid.z))) return false;
    }
    if (this.beside(s, B.FLUID_LAVA) && !(yield* this.plug(s))) return false;
    return yield* me.dig(s.x, s.y, s.z);
  }
  /** Somewhere to dig it from: on firm ground if there is any, for in the water that takes for ever. */
  private *upClose(s: Spot, dig: 'land' | 'soft', tries: number, r = 4.4, most?: number): Doing {
    const { me } = this, w = me.world, wet = () => me.physics.inWater && !me.creative;
    if (me.reach(s.x, s.y, s.z) <= 4.5 && !wet()) return true;
    const any_ = touching(s.x, s.y, s.z, r), dry: Goal = { guess: any_.guess, test: (x, y, z) => any_.test(x, y, z) && WAY[w.getBlock(x, y, z)] !== WATER && WAY[w.getBlock(x, y - 1, z)] !== WATER };
    if (!me.creative && (yield* me.go(dry, { dig, tries, most: most ?? 5000 }))) return true;
    return me.reach(s.x, s.y, s.z) <= 4.5 || (yield* me.go(any_, { dig, tries, most }));
  }
  /** The first solid block between its eyes and that one. */
  private hiding(s: Spot): Spot | null {
    const { me } = this, w = me.world, tx = s.x + 0.5, ty = s.y + 0.5, tz = s.z + 0.5, d = hypot(tx - me.x, ty - me.eyeY, tz - me.z), n = Math.ceil(d * 6);
    for (let i = 1; i < n; i++) {
      const k = i / n, x = floor(me.x + (tx - me.x) * k), y = floor(me.eyeY + (ty - me.eyeY) * k), z = floor(me.z + (tz - me.z) * k);
      if (x === s.x && y === s.y && z === s.z) return null;
      if (B.IS_OPAQUE[w.getBlock(x, y, z)]) return { x, y, z };
    }
    return null;
  }
  private beside(s: Spot, kind: number): boolean {
    const w = this.me.world;
    return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => B.FLUID_KIND[w.getBlock(s.x + dx, s.y + dy, s.z + dz)] === kind);
  }
  /** Stop up the lava beside a block with stone, before it is dug. */
  private *plug(s: Spot): Doing {
    const { me } = this, w = me.world;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
      const x = s.x + dx, y = s.y + dy, z = s.z + dz;
      if (B.FLUID_KIND[w.getBlock(x, y, z)] !== B.FLUID_LAVA) continue;
      const item = me.scrap();
      if (!item || me.reach(x, y, z) > 5 || !me.put(x, y, z, item)) return false;
      yield;
    }
    return true;
  }

  /** Pick up what lies about. */
  *collect(r = 7, want: (e: ItemEntity) => boolean = () => true, ticks = 160): Doing {
    const { me } = this, tried = new Set<number>();
    for (let until = me.ticks + ticks; me.ticks < until;) {
      let best: ItemEntity | null = null, least = r;
      for (const e of me.server.entities.items.values()) {
        const d = hypot(e.x - me.x, e.y - me.y, e.z - me.z);
        if (d < least && !e.removed && !tried.has(e.id) && want(e) && me.inv.roomFor(e.stack) > 0) { least = d; best = e; }
      }
      if (!best) return true;
      const e: ItemEntity = best;
      if (e.pickupDelay > 0 && least < 1.4) { yield; if (e.pickupDelay > 40) tried.add(e.id); continue; }
      const got = yield* me.go(near(e.x, e.y, e.z, 1), { dig: 'soft', tries: 2, most: 2500, until: () => e.removed });
      if (!got && !e.removed) { tried.add(e.id); continue; }
      // (Into the hole it lies in, if it lies in one: at its edge one only stands above it.)
      for (let i = 0; i < 24 && !e.removed; i++) { const deep = e.y < me.y - 0.4, x = (deep ? floor(e.x) + 0.5 : e.x) - me.x, z = (deep ? floor(e.z) + 0.5 : e.z) - me.z; me.steer(x, z, min(1, hypot(x, z) * (deep ? 2 : 1))); yield; }
      if (!e.removed) tried.add(e.id);
    }
    return true;
  }

  /** Throw out what is of no use when the bag is about full. */
  *tidy(): Doing {
    const { me } = this;
    if (me.creative || me.free > 2) return true;
    const junk = (s: ItemStack) => /:(dirt|granite|diorite|andesite|tuff|gravel|netherrack|rotten_flesh|wheat_seeds|\w+_sapling|cobbled_deepslate|coarse_dirt|calcite|dandelion|poppy|oxeye_daisy|azure_bluet|flint|egg|poisonous_potato|spider_eye|snowball|kelp|seagrass)$/.test(s.item);
    let kept = 0;
    for (let i = 0; i < me.inv.slots.length; i++) {
      const s = me.inv.slots[i];
      if (!s || !junk(s)) continue;
      if (RUBBLE.includes(s.item) && ++kept <= 1) continue;
      me.take(i);
      me.lookTo(me.yaw + PI, 0.1);
      yield* this.wait(4);
      me.say({ t: 'drop', all: true });
      if (me.free > 5) break;
    }
    return true;
  }

  /** The trunk of the tree here, or nothing: logs without leaves are somebody's house or hold up a mine, and are let alone. */
  trunk(at: Spot): Spot[] | null {
    const w = this.me.world, trunk: Spot[] = [], seen = new Set<string>(), open: Spot[] = [at];
    let leaves = 0;
    while (open.length && trunk.length < 120) {
      const c = open.pop()!;
      if (seen.has(key(c.x, c.y, c.z))) continue;
      seen.add(key(c.x, c.y, c.z));
      const id = w.getBlock(c.x, c.y, c.z);
      if (B.ANY_LEAF_KIND[id] && NATURAL[id]) leaves++;
      if (!TRUNKS.has(id)) continue;
      trunk.push(c);
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) open.push({ x: c.x + dx, y: c.y + dy, z: c.z + dz });
    }
    if (leaves < 3) { for (const t of trunk) this.avoid(t.x, t.y, t.z); return null; }
    return trunk.sort((a, b) => a.y - b.y);
  }
  /** The nearest tree; `far` to go about looking for one where none is in sight. */
  *tree(blocks: ReadonlySet<number>, far = false): Doing<Spot | null> {
    const began = this.me.ticks;
    for (let turn = 0; turn < 60; turn++) {
      const s = yield* this.seek(blocks, 5, { r: 90 });
      if (s) { if (this.trunk(s)) return s; this.avoid(s.x, s.y, s.z); continue; }
      if (!far) return null;
      if (this.me.ticks - began > 3000) break;
      yield* this.explore();
    }
    if (far) this.treeless = this.me.ticks + 2400;
    return null;
  }

  /** Fell a tree from the ground up: all of it, and a sapling in its place. */
  *fell(at: Spot, enough: () => boolean = () => false): Doing {
    const { me } = this, w = me.world, trunk = this.trunk(at);
    if (!trunk) return false;
    const root = trunk[0], kind = B.getBlock(w.getBlock(root.x, root.y, root.z)).name.replace(/^blockbound:|_log.*$/g, '');
    let got = 0;
    // (Half a small tree is not left standing in the air; the great ones of a dark forest grow into each other, and nobody fells all that for a few logs.)
    const great = trunk.length > 24;
    for (const t of trunk) {
      if (great && got && enough()) break;
      if (!TRUNKS.has(w.getBlock(t.x, t.y, t.z))) continue;
      if (!(yield* this.upClose(t, 'soft', 2, 4.4, 3000))) { this.avoid(t.x, t.y, t.z); continue; }
      if (yield* me.dig(t.x, t.y, t.z)) got++;
    }
    yield* this.collect(9);
    const sapling = `blockbound:${kind}_sapling`;
    if (got && me.count(sapling) > 0 && /dirt|(?:\w+_)?grass_block|podzol/.test(B.getBlock(w.getBlock(root.x, root.y - 1, root.z)).name) && me.reach(root.x, root.y, root.z) < 4.5 && w.getBlock(root.x, root.y, root.z) === B.AIR) me.put(root.x, root.y, root.z, sapling);
    yield* this.sweep();
    return got > 0;
  }

  /** Take away what it put down only to get somewhere. */
  *sweep(r = 7): Doing {
    const { me } = this;
    if (me.own.size > 400) me.own.clear();
    for (let i = 0; i < 24; i++) {
      let best: Spot | null = null, least = r;
      for (const k of me.own) { const [x, y, z] = k.split(',').map(Number), d = me.reach(x, y, z); if (!RUBBLE.includes(B.getBlock(me.world.getBlock(x, y, z)).item ?? '')) { me.own.delete(k); continue; } if (d < least) { least = d; best = { x, y, z }; } }
      if (!best) return true;
      const b: Spot = best;
      // From the top down: the one it stands on goes too, when that is no long way to fall.
      if (least > 4.5 && !(yield* me.go(touching(b.x, b.y, b.z), { dig: 'soft', build: false, tries: 1, most: 1500 }))) { me.own.delete(key(b.x, b.y, b.z)); continue; }
      if (!(yield* me.dig(b.x, b.y, b.z))) me.own.delete(key(b.x, b.y, b.z));
    }
    return true;
  }

  /** Dig for something until there are `n` of it. */
  *gather(d: Dig, item: string, n: number, end?: () => boolean, patience = typeof d.where === 'number' ? 12000 : 3600): Doing {
    const { me } = this, start = me.count(item), began = me.ticks, trees = d.where === 'trees' && [...d.blocks].some((b) => TRUNKS.has(b));
    // (Where no tree stands, none of another kind does either.)
    if (trees && me.ticks < this.treeless) return false;
    let roams = 0, fails = 0;
    const deep = typeof d.where === 'number', enough = () => me.count(item) >= n || !!end?.();
    for (let turn = 0; turn < 1500 && !enough(); turn++) {
      if (me.ticks - began > patience && me.count(item) === start) break;
      if (d.tool && !this.toolOf(d.tool, d.level) && !(yield* this.tool(d.tool, d.level))) return false;
      // Stone lasts twice as long as wood, and is faster.
      if (d.tool === 'pickaxe' && !me.creative && n - me.count(item) >= 6 && !this.toolOf('pickaxe', 1) && me.count('blockbound:cobblestone') >= 3) yield* this.obtain('blockbound:stone_pickaxe', 1, new Set([item === 'blockbound:cobblestone' ? '' : item]), false);
      if (me.free <= 1) yield* this.tidy();
      if (d.where === 'trees' && [...d.blocks].some((b) => TRUNKS.has(b))) {
        // For a whole load of it an axe is made first.
        if (n - me.count(item) >= 20 && !me.creative && !this.toolOf('axe', 0) && [...TRUNKS_ITEMS].reduce((k, i) => k + me.count(i), 0) >= 4) yield* this.tool('axe', this.toolOf('pickaxe', 0) && me.count('blockbound:cobblestone') >= 3 ? 1 : 0);
        const t = yield* this.seek(d.blocks, 5, { r: 90 });
        if (t) { if (!(yield* this.fell(t, () => me.count(item) + this.items(item, 9) >= n))) { this.avoid(t.x, t.y, t.z); if (++fails > 12) return false; } else fails = 0; continue; }
      } else {
        const s = yield* this.seek(d.blocks, deep ? 3 : 5, { bare: deep || d.where === 'water' || !d.tool, dry: deep, r: deep ? 34 : 80 });
        if (s) {
          if (yield* this.digAt(s)) { fails = 0; if (this.items(item, 4) > 0 && this.items(item, 4) + me.count(item) >= n) yield* this.collect(5); else if (turn % 3 === 2 || !this.dense(s, d.blocks)) yield* this.collect(4, undefined, 60); } else { this.avoid(s.x, s.y, s.z); if (++fails > 25) { yield* this.explore(); if (fails > 60) return false; } }
          continue;
        }
      }
      if (deep && me.world.dimension.natural) { if (!(yield* this.tunnelOn(d.where as number))) { if (++roams > 4) return false; yield* this.explore(24); } continue; }
      if (!deep || roams < 12) { if (++roams > 12) break; if (!(yield* this.explore())) fails += 5; }
      if (fails > 40) break;
    }
    // Nobody leaves half a vein behind.
    if (deep && !me.creative) for (let k = 0; k < 12; k++) { const s = yield* this.seek(d.blocks, 1, { r: 5.5, bare: true, dry: true }); if (!s || !(yield* this.digAt(s))) break; }
    yield* this.collect(6);
    if (trees && item && me.count(item) === start && !(yield* this.seek(TRUNKS, 5, { r: 90 }))) this.treeless = me.ticks + 2400;
    return me.count(item) >= n || (!!end?.() && me.count(item) > start);
  }
  private items(item: string, r: number): number { let n = 0; for (const e of this.me.server.entities.items.values()) if (e.stack.item === item && hypot(e.x - this.me.x, e.y - this.me.y, e.z - this.me.z) < r) n += e.stack.count; return n; }
  /** Is there more of it right beside? */
  private dense(s: Spot, ids: ReadonlySet<number>): boolean { const w = this.me.world; for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (ids.has(w.getBlock(s.x + dx, s.y + dy, s.z + dz))) return true; return false; }

  /** A piece of a mine: down to the right height, then on through the rock, two high. */
  *tunnelOn(y: number): Doing {
    const { me } = this;
    const here = floor(me.y + 0.13);
    if (abs(here - y) > 2) {
      this.tunnel = null;
      // (In pieces: a way of a hundred blocks at once is long to think out.)
      const to = here > y ? max(y, here - 12) : min(y, here + 12);
      return yield* me.go(depth(to), { dig: 'land', tries: 3, most: 9000 });
    }
    const t = this.tunnel ??= (() => { const k = floor(Math.random() * 4); return { dx: [1, -1, 0, 0][k], dz: [0, 0, 1, -1][k], y }; })();
    const c = me.cell(), gx = c.x + t.dx * 6, gz = c.z + t.dz * 6;
    if (yield* me.go({ test: (x, ay, z) => (x - c.x) * t.dx + (z - c.z) * t.dz >= 6 && abs(ay - y) < 4, guess: (x, ay, z) => hypot(x - gx, z - gz) + abs(ay - y) * 0.5 }, { dig: 'land', tries: 2, most: 5000 })) { yield* this.light(); return true; }
    this.tunnel = { dx: t.dz, dz: -t.dx, y };
    return yield* me.go(away(me.x, me.z, 5), { dig: 'land', tries: 2, most: 4000 });
  }
  /** A torch where it is dark, if there is one. */
  *light(): Doing {
    const { me } = this, c = me.cell(), w = me.world;
    if (!(me.count('blockbound:torch') > 0) || w.getBlockLight(c.x, c.y, c.z) > 4 || (w.dimension.natural && w.getSkyLight(c.x, c.y, c.z) > 6)) return true;
    if (w.getBlock(c.x, c.y, c.z) === B.AIR && WAY[w.getBlock(c.x, c.y - 1, c.z)] === FULL) { me.put(c.x, c.y, c.z, 'blockbound:torch', { on: { x: c.x, y: c.y - 1, z: c.z, face: 2 } }); yield* this.wait(2); }
    return true;
  }

  // --- Tools and making things ------------------------------------------------------------

  toolOf(kind: Tool | string, level: number): boolean { return this.me.creative || this.me.inv.slots.some((s) => { const t = s && getItem(s.item)?.tool; return t && t.kind === kind && !!t.tier && t.tier.level >= level && !(getItem(s!.item)!.maxDamage && (s!.damage ?? 0) > getItem(s!.item)!.maxDamage - 2); }); }
  /** Come by a tool that good, the easiest that will do. */
  *tool(kind: string, level: number): Doing {
    if (this.toolOf(kind, level)) return true;
    let best = '', least = Infinity;
    for (const t of ['wooden', 'stone', 'iron', 'diamond']) {
      if ((TIERS as Record<string, { level: number }>)[t].level < level) continue;
      // (A better one is worth a little more trouble than the least that will do.)
      const way = waysTo(`blockbound:${t}_${kind}`, this.have)[0];
      if (way?.how !== 'craft') continue;
      let c = 0;
      for (const [ing, n] of needs(way.recipe)) { const o = pick(ing, n, this.have); c += o ? max(0, n - this.have(o)) * troubleOf(o) : Infinity; }
      if (c < least - 12) { least = c; best = t; }
    }
    return best ? yield* this.obtain(`blockbound:${best}_${kind}`, 1) : false;
  }

  /** Where one of these blocks stands within reach of a short walk. */
  private *around(names: RegExp, r = 20): Doing<Spot | null> { return yield* this.seek(new Set(B.BLOCKS.filter((b) => names.test(b.name.slice(11))).map((b) => b.id)), 2, { r }); }
  /** Stand at a crafting table or a furnace: one near by, or one of its own. `mine`: it is to be taken along again. */
  *station(kind: 'crafting_table' | 'furnace' | 'chest', again = true, another = false): Doing<(Spot & { mine: boolean }) | null> {
    const { me } = this, there = another ? null : yield* this.around(new RegExp(`^${kind}`));
    if (there && (yield* me.go(touching(there.x, there.y, there.z, 3.6), { dig: 'soft', tries: 2, most: 4000 }))) return { ...there, mine: false };
    const item = `blockbound:${kind}`;
    if (!me.count(item) && !me.creative && !(yield* this.obtain(item, 1))) return null;
    const w = me.world, c = me.cell();
    for (let r = 1; r <= 3; r++) for (let dy = 0; dy >= -1; dy--) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const x = c.x + dx, y = c.y + dy, z = c.z + dz;
      if ((!dx && !dz) || max(abs(dx), abs(dz)) !== r || !B.IS_REPLACEABLE[w.getBlock(x, y, z)] || B.FLUID_KIND[w.getBlock(x, y, z)] || WAY[w.getBlock(x, y - 1, z)] !== FULL || B.getBlock(w.getBlock(x, y - 1, z)).menu) continue;
      if (me.put(x, y, z, item)) { yield* this.wait(3); return { x, y, z, mine: true }; }
    }
    // Shut in on all sides: make room.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + dx, z = c.z + dz;
      if (!NATURAL[w.getBlock(x, c.y + 1, z)] || this.beside({ x, y: c.y + 1, z }, B.FLUID_LAVA) || !(yield* me.dig(x, c.y + 1, z))) continue;
      if (me.put(x, c.y + 1, z, item)) return { x, y: c.y + 1, z, mine: true };
    }
    // Up to the neck in water, or on a ledge: to where there is room beside one.
    const room = (x: number, y: number, z: number) => (x !== c.x || z !== c.z) && standable(w, x, y, z) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => w.getBlock(x + dx, y, z + dz) === B.AIR && WAY[w.getBlock(x + dx, y - 1, z + dz)] === FULL);
    if (again && (yield* me.go({ test: room, guess: () => 0 }, { dig: 'land', tries: 3, most: 3000 }))) return yield* this.station(kind, false, another);
    return null;
  }
  /** Take its own table along again. */
  private *pack(s: (Spot & { mine: boolean }) | null): Doing { if (s?.mine && !this.me.creative) { yield* this.me.dig(s.x, s.y, s.z); yield* this.collect(4, undefined, 40); } return true; }

  private stock(): Map<string, number> { const m = new Map<string, number>(); for (const s of this.me.inv.slots) if (s && !s.damage && !s.ench) m.set(s.item, (m.get(s.item) ?? 0) + s.count); return m; }
  /** Make something `times` over, of what is in the bag. */
  *make(r: CraftingRecipe, times: number): Doing {
    const { me } = this, table = needsTable(r) ? yield* this.station('crafting_table') : null;
    if (needsTable(r) && !table) return false;
    if (table) me.use(table.x, table.y, table.z); else me.say({ t: 'openInventory' });
    yield* this.wait(2);
    let made = 0;
    for (; made < times && choose(ingredientsOf(r), this.stock(), 1); made++) {
      const before = me.count(r.result.item);
      me.say({ t: 'placeRecipe', id: r.id, most: false });
      yield;
      me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true });
      if (me.count(r.result.item) <= before) break;
      if (made % 2) yield;
    }
    me.say({ t: 'closeInventory' });
    yield;
    yield* this.pack(table);
    return made > 0;
  }

  /** Melt or cook so many. */
  *smelt(input: string, output: string, n: number): Doing {
    const { me } = this, burn = (i: string) => getItem(i)?.fuel ?? 0;
    // Fuel first: what burns longest of what is no loss, else logs.
    const fuelFor = () => {
      const left = new Map<string, number>();
      for (const s of me.inv.slots) if (s && isFuel(s.item) && s.item !== input && !getItem(s.item)!.tool && !/lava|door|fence|chest|crafting|bow|boat|blaze/.test(s.item)) left.set(s.item, (left.get(s.item) ?? 0) + s.count);
      const good = [...left].filter(([i, c]) => burn(i) * c >= n * 200).sort((a, b) => (/coal/.test(b[0]) ? 1 : 0) - (/coal/.test(a[0]) ? 1 : 0) || burn(b[0]) - burn(a[0]));
      return good[0]?.[0] ?? null;
    };
    let fuel = fuelFor();
    if (!fuel) {
      const near_ = this.toolOf('pickaxe', 0) && (yield* this.seek(waysTo('blockbound:coal', this.have).flatMap((w) => (w.how === 'dig' ? [...w.dig.blocks] : [])).reduce((s, b) => s.add(b), new Set<number>()), 2, { bare: true, r: 26 }));
      if (near_) yield* this.obtain('blockbound:coal', Math.ceil(n / 8));
      if (!fuelFor()) { const log = pick('#logs', 1, this.have) ?? 'blockbound:oak_log'; yield* this.obtain(log, this.have(log) + Math.ceil(n * 200 / 300) + (input === log ? n : 0)); }
      fuel = fuelFor();
    }
    if (!fuel) return false;
    const f = yield* this.station('furnace');
    if (!f) return false;
    // A lot of it goes into several at once, as anyone in a hurry does.
    const all = [f], start = me.count(output), begin = me.ticks;
    while (all.length < min(3, Math.ceil(n / 7)) && n >= 10) {
      if (!me.count('blockbound:furnace') && !(me.count('blockbound:cobblestone') >= 8 && (yield* this.obtain('blockbound:furnace', 1, new Set(), false)))) break;
      const g = yield* this.station('furnace', false, true);
      if (!g) break;
      all.push(g);
    }
    const load = (item: string, slot: number, count: number) => {
      const i = me.inv.slots.findIndex((s) => s?.item === item);
      if (i < 0) return;
      me.say({ t: 'inventoryClick', slot: i, button: 0, shift: false });
      if (me.inv.cursor && me.inv.cursor.count <= count) me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE + slot, button: 0, shift: false });
      else for (let k = 0; k < count; k++) me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE + slot, button: 1, shift: false });
      if (me.inv.cursor) me.say({ t: 'inventoryClick', slot: i, button: 0, shift: false });
    };
    const to = function* (o: Spot): Doing { if (me.reach(o.x, o.y, o.z) > 4.4 && !(yield* me.go(touching(o.x, o.y, o.z, 3.6), { dig: 'soft', tries: 2 }))) return false; me.use(o.x, o.y, o.z); return true; };
    const count = min(n, me.count(input)), part = Math.ceil(count / all.length);
    let put = 0, most = 0;
    for (const o of all) {
      const mine = min(part, count - put);
      if (mine <= 0 || !(yield* to(o))) continue;
      yield* this.wait(2);
      for (const k of [0, 2]) me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE + k, button: 0, shift: true });
      load(fuel, 1, Math.ceil(mine * 200 / burn(fuel)));
      yield;
      let here = 0;
      while (here < mine && here < 64) { const i = me.inv.slots.find((s) => s?.item === input); if (!i) break; const k = min(mine - here, i.count); load(input, 0, k); here += k; yield; }
      put += here; most = max(most, here);
      me.say({ t: 'closeInventory' });
      yield;
    }
    // Stay by it meanwhile, and look in now and then.
    const from = me.count(output);
    while (me.count(output) - from < put && me.ticks - begin < most * 215 + 600) {
      yield* this.wait(min(most * 200 + 10, 400));
      for (const o of all) {
        if (!B.getBlock(me.world.getBlock(o.x, o.y, o.z)).name.includes('furnace') || !(yield* to(o))) continue;
        yield;
        me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: true });
        me.say({ t: 'closeInventory' });
        yield;
      }
    }
    // (What is not done by then is taken along as it is.)
    for (const o of all) {
      if (me.count(output) - from < put && (yield* to(o))) { yield; for (const k of [0, 2]) me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE + k, button: 0, shift: true }); me.say({ t: 'closeInventory' }); yield; }
      if (o.mine && (o === f || B.getBlock(me.world.getBlock(o.x, o.y, o.z)).name.includes('furnace'))) yield* this.pack(o);
    }
    return me.count(output) > start;
  }

  // --- Coming by things ------------------------------------------------------------------

  /** Have so many of something in the bag, whatever that takes. */
  *obtain(item: string, n: number, without: ReadonlySet<string> = new Set(), asked = true, patience?: number): Doing {
    const { me } = this;
    if (me.creative) return me.hold(item);
    if (without.size > 14) return false;
    const inner = new Set(without).add(item);
    for (let turn = 0; turn < 40 && me.count(item) < n; turn++) {
      const before = me.count(item);
      let ok = false;
      for (const way of waysTo(item, this.have, inner).slice(0, 3)) {
        if (this.deep === 0) this.doing = `getting ${display(item, n)}`;
        this.deep++;
        try { ok = yield* this.byWay(way, item, n, inner, patience); } finally { this.deep--; }
        if (me.count(item) > before) { ok = true; break; }
        ok = false;
      }
      if (ok) continue;
      if (asked && this.beg && (yield* this.beg(item, n - me.count(item)))) continue;
      this.why ||= `I can't find any ${display(item, 2)}`;
      return false;
    }
    return me.count(item) >= n;
  }
  private *byWay(way: Way, item: string, n: number, without: ReadonlySet<string>, patience?: number): Doing {
    const { me } = this;
    switch (way.how) {
      case 'dig': {
        const here = me.world.dimension.id;
        if (way.dig.dimension ? !here.includes(way.dig.dimension === 'nether' ? 'nether' : 'end') : !me.world.dimension.natural) { this.why = way.dig.dimension ? `for ${display(item, 2)} we'd have to go to the ${way.dig.dimension === 'nether' ? 'Nether' : 'End'}` : 'there is none of that here'; return false; }
        return yield* this.gather(way.dig, item, n, undefined, patience);
      }
      case 'hunt': return yield* this.hunt(way.hunt.mobs, () => me.count(item) >= n);
      case 'craft': {
        const r = way.recipe, times = Math.ceil((n - me.count(item)) / r.result.count);
        // The table first: it takes of the same wood.
        if (needsTable(r) && !me.count('blockbound:crafting_table') && !(yield* this.around(/^crafting_table/)) && !(yield* this.obtain('blockbound:crafting_table', 1, without, false))) return false;
        // What was looked for in vain: then something else that does as well (charcoal for coal).
        const vain = new Set(without);
        for (let turn = 0; turn < 6; turn++) {
          let short = false;
          for (const [ing, k] of needs(r)) {
            const all = optionsFor(ing).reduce((m, o) => m + this.have(o), 0);
            if (all >= k * times && choose(ingredientsOf(r), this.stock(), 1)) continue;
            const o = pick(ing, k * times, this.have, vain);
            if (!o) return false;
            if (this.have(o) >= k * times) continue;
            short = true;
            const other = pick(ing, k * times, this.have, new Set(vain).add(o));
            if (!(yield* this.obtain(o, k * times, without, false, other && isFinite(troubleOf(other)) ? 1800 : patience)) && !choose(ingredientsOf(r), this.stock(), 1)) { if (!other) return false; vain.add(o); }
          }
          if (!short) break;
        }
        return yield* this.make(r, times);
      }
      case 'smelt': {
        const k = min(64, n - me.count(item)), input = pick(way.recipe.input, k, this.have, without);
        if (!input || !(yield* this.obtain(input, k, without, false)) && !this.have(input)) return false;
        return yield* this.smelt(input, item, min(k, this.have(input)));
      }
    }
  }

  // --- Animals and monsters ----------------------------------------------------------------

  findMob(types: readonly string[], r = 80, ok: (m: Mob) => boolean = () => true): Mob | null {
    const { me } = this;
    let best: Mob | null = null, least = r;
    for (const m of me.server.mobs.mobs.values()) {
      if (!alive(m) || !types.includes(m.type) || m.baby || (m as { owner?: string | null }).owner || (m as { customName?: string | null }).customName || !ok(m) || this.shunned(m.id, 0, -1)) continue;
      const d = hypot(m.x - me.x, (m.y - me.y) * 2, m.z - me.z);
      if (d < least) { least = d; best = m; }
    }
    return best;
  }
  /** Fight one to the end. */
  *kill(m: Mob): Doing {
    this.me.prey = m.id;
    try { return yield* this.slay(m); } finally { this.me.prey = null; }
  }
  /** How many `hunt` has killed. */
  kills = 0;
  private *slay(m: Mob): Doing {
    const begin = this.me.ticks;
    while (alive(m) && this.me.ticks - begin < 2400) {
      if (!this.battle.fight(m)) { this.battle.rest(); this.avoid(m.id, 0, -1); return false; }
      yield;
    }
    this.battle.rest();
    return !alive(m);
  }
  *hunt(types: readonly string[], enough: () => boolean, most = 80, far = 8): Doing {
    let roams = 0, since = this.me.ticks;
    this.kills = 0;
    for (let k = 0; k < most && !enough();) {
      const m = this.findMob(types);
      if (!m) { if (++roams > far || this.me.ticks - since > 2400) { this.why = `I can't find a ${MOBS[types[0] as MobType]?.displayName.toLowerCase() ?? types[0]}`; return false; } yield* this.explore(); continue; }
      const { x, y, z } = m;
      if (hypot(x - this.me.x, z - this.me.z) > 12) yield* this.me.go(near(x, y, z, 6), { tries: 2, until: () => !alive(m) || hypot(m.x - x, m.z - z) > 10 });
      if (yield* this.kill(m)) { k++; this.kills++; since = this.me.ticks; yield* this.wait(22); yield* this.collect(8); }
    }
    return enough();
  }

  // --- Eating -----------------------------------------------------------------------------

  /** The slot of the best thing to eat; `gold`: what heals counts most. */
  food(gold = false): number {
    const p = this.me.player, starving = p.stats.food <= 4;
    return this.me.slotOf((s, d) => {
      if (!d.food || /poisonous|spider_eye|pufferfish|suspicious|chorus/.test(s.item)) return 0;
      if (/golden_apple/.test(s.item)) return gold ? 100 : 0.01;
      const raw = d.food.effects?.length ? (starving ? 0.2 : 0) : 1;
      return d.food.nutrition * (1 + d.food.saturationModifier) * raw * (/:(beef|porkchop|mutton|rabbit|cod|salmon|potato)$/.test(s.item) ? 0.3 : 1);
    });
  }
  *eat(gold = false): Doing {
    const { me } = this, slot = this.food(gold);
    if (slot < 0) return false;
    me.take(slot);
    if (me.player.using) me.say({ t: 'stopUse' });
    me.say({ t: 'startUse', hand: 'main' });
    for (let i = 0; i < 60 && me.player.using; i++) yield;
    return true;
  }

  // --- Giving and keeping -------------------------------------------------------------------

  /** Take somebody so many of what it has. */
  *give(to: ServerPlayer, mark: (s: ItemStack) => boolean, n = Infinity, tries = 3): Doing<number> {
    // On a level with them and in sight: out of a hole it would only hit the edge.
    const { me } = this, first = tries === 3, close = first ? 2.5 : 0.6, there = () => hypot(to.x - me.x, to.y - me.y, to.z - me.z) < close && to.y - me.y < 0.6 && me.y - to.y < 2 && me.sees(to.x, to.y + 0.4, to.z);
    if (!(yield* me.go(near(to.x, to.y, to.z, first ? 1.5 : 0.7), { tries: 6, until: there })) && hypot(to.x - me.x, to.y - me.y, to.z - me.z) > 6) return 0;
    if (!first) for (let i = 0; i < 20 && hypot(to.x - me.x, to.z - me.z) > 0.25; i++) { me.steer(to.x - me.x, to.z - me.z, min(1, hypot(to.x - me.x, to.z - me.z) * 2)); yield; }
    let given = 0;
    for (let i = 0; i < me.inv.slots.length && given < n; i++) {
      const s = me.inv.slots[i];
      if (!s || !mark(s)) continue;
      if (me.creative) { given += s.count; }
      me.take(i);
      me.aim(to.x, to.y - 0.6, to.z);
      yield* this.wait(3);
      me.aim(to.x, to.y - 0.6, to.z);
      const held = me.inv.selectedStack();
      if (!held || !mark(held)) continue;
      me.player.yaw = me.yaw; me.player.pitch = me.pitch;
      if (held.count <= n - given) { given += held.count; me.say({ t: 'drop', all: true }); } else for (let k = n - given; k > 0; k--) { me.say({ t: 'drop', all: false }); given++; }
      yield* this.wait(2);
      i = -1; // (what was in hand has changed places)
      if (given > 2000) break;
    }
    // A step back, so as not to pick it up again itself; and a look whether it got there.
    if (given) yield* me.go(away(to.x, to.z, 4), { dig: 'none', tries: 1, most: 1500 });
    if (given && tries > 1) {
      const lies = () => [...me.server.entities.items.values()].filter((e) => mark(e.stack) && hypot(e.x - to.x, e.y - to.y, e.z - to.z) < 5);
      for (let i = 0; i < 45 && lies().length; i++) yield;
      const l = lies();
      if (l.length && hypot(to.x - me.x, to.z - me.z) < 14 && to.inventory.roomFor(l[0].stack) > 0) {
        const had = me.count((s) => mark({ item: s, count: 1 }));
        for (let i = 0; i < 3 && lies().length; i++) yield* this.collect(9, (e) => mark(e.stack), 100);
        const back = me.count((s) => mark({ item: s, count: 1 })) - had;
        // (Closer this time: right at the feet.)
        if (back > 0) yield* this.give(to, mark, back, tries - 1);
      }
    }
    return given;
  }

  /** Put all it does not need into a chest; one near by, or a new one. */
  *stash(keep: (s: ItemStack) => boolean): Doing<number> {
    const { me } = this, c = yield* this.station('chest');
    if (!c) return -1;
    me.use(c.x, c.y, c.z);
    yield* this.wait(4);
    let n = 0;
    for (let i = 0; i < me.inv.slots.length; i++) {
      const s = me.inv.slots[i];
      if (!s || keep(s)) continue;
      const before = s.count;
      me.say({ t: 'inventoryClick', slot: i, button: 0, shift: true });
      n += before - (me.inv.slots[i]?.count ?? 0);
      yield;
    }
    me.say({ t: 'closeInventory' });
    return n;
  }
  /** Look for something in the chests around, and take it. */
  *fromChests(item: string, n: number, r = 24): Doing {
    const { me } = this, start = me.count(item), ids = new Set(B.BLOCKS.filter((b) => /^(((waxed_)?((exposed|weathered|oxidized)_)?copper_)?chest|barrel|trapped_chest)/.test(b.name.slice(11))).map((b) => b.id)), been = new Set<string>();
    for (let k = 0; k < 8 && me.count(item) - start < n; k++) {
      const c = yield* this.seek(ids, 2, { r, ok: (x, y, z) => !been.has(key(x, y, z)) });
      if (!c) break;
      been.add(key(c.x, c.y, c.z));
      if (!(yield* me.go(touching(c.x, c.y, c.z, 3.6), { tries: 2 }))) continue;
      me.use(c.x, c.y, c.z);
      yield* this.wait(5);
      const slots = me.player.menu?.slots ?? [];
      for (let i = 0; i < slots.length && me.count(item) - start < n; i++) if (slots[i]?.item === item) { me.say({ t: 'inventoryClick', slot: MENU_SLOT_BASE + i, button: 0, shift: true }); yield; }
      me.say({ t: 'closeInventory' });
    }
    return me.count(item) > start;
  }

  // --- Farming ------------------------------------------------------------------------------

  /** Bring in what is ripe around here, and sow again. */
  *harvest(): Doing<number> {
    const { me } = this, w = me.world, ripe = new Set(B.BLOCKS.filter((b) => (B.CROP_KIND[b.id] === 4 && B.CROP_AGE[b.id] === 3) || (B.CROP_KIND[b.id] && B.CROP_AGE[b.id] === 7) || B.WHEAT_AGE[b.id] === 7 || B.WART_AGE[b.id] === 3).map((b) => b.id));
    let n = 0;
    for (; n < 300;) {
      const s = yield* this.seek(ripe, 2, { r: 40 });
      if (!s) break;
      const id = w.getBlock(s.x, s.y, s.z), seed = B.WHEAT_AGE[id] >= 0 ? 'wheat_seeds' : B.CROP_KIND[id] === 2 ? 'carrot' : B.CROP_KIND[id] === 3 ? 'potato' : B.CROP_KIND[id] === 4 ? 'beetroot_seeds' : B.WART_AGE[id] >= 0 ? 'nether_wart' : '';
      if (!(yield* this.digAt(s, false))) { this.avoid(s.x, s.y, s.z); continue; }
      n++;
      if (seed) { if (!me.count(`blockbound:${seed}`)) yield* this.collect(4, undefined, 40); if (me.count(`blockbound:${seed}`) || me.creative) { me.put(s.x, s.y, s.z, `blockbound:${seed}`, { on: { x: s.x, y: s.y - 1, z: s.z, face: 2 } }); yield; } }
    }
    yield* this.collect(12);
    return n;
  }
  /** Feed two of a kind, so that there are three. */
  *breed(type: string): Doing {
    const { me } = this, food = MOBS[type as MobType]?.food[0];
    if (!food) return false;
    if (!(yield* this.obtain(food, 2))) return false;
    let fed = 0;
    for (let k = 0; k < 6 && fed < 2; k++) {
      const m = this.findMob([type], 60, (a) => a.growAge === 0 && !(a.inLove > 0));
      if (!m) break;
      for (let i = 0; i < 200 && hypot(m.x - me.x, m.z - me.z) > 2.4; i++) { const { x, y, z } = m; yield* me.go(near(x, y, z, 2), { tries: 1, until: () => hypot(m.x - x, m.z - z) > 3 }); yield; }
      if (!me.hold(food)) return false;
      me.aim(m.x, m.y + m.height / 2, m.z);
      me.say({ t: 'interact', id: m.id });
      yield* this.wait(8);
      if (m.inLove > 0) fed++; else this.avoid(m.id, 0, -1);
    }
    return fed >= 2;
  }

  // --- Building -------------------------------------------------------------------------------

  /** Where to stand (or hang in the air) to put a block there. */
  private *upTo(c: Cell): Doing {
    const { me } = this;
    if (me.reach(c.x, c.y, c.z) < 4.6 && !this.inside(c)) return true;
    if (me.creative) {
      me.physics.flying = true;
      // From above, for there most of the next ones are in reach too; else from a side, where the air is free.
      const spots: (Spot & { cost: number })[] = [], w = me.world;
      for (const dy of [2, 3, 1, 0, -1, 4]) for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]]) {
        if ((!dx && !dz && dy < 2) || hypot(dx, dy + 1.12, dz) > 4.5) continue;
        const s = { x: c.x + dx + 0.5, y: c.y + dy + 0.05, z: c.z + dz + 0.5, cost: 0 };
        if ([0, 1].some((k) => B.IS_SOLID[w.getBlock(c.x + dx, c.y + dy + k, c.z + dz)])) continue;
        s.cost = hypot(s.x - me.x, s.y - me.y, s.z - me.z) + (dx || dz ? 2.5 : 0) + (dy < 1 ? 2 : 0);
        spots.push(s);
      }
      spots.sort((p, q) => p.cost - q.cost);
      const s = spots[0], there = () => me.reach(c.x, c.y, c.z) < 4.7 && !this.inside(c);
      if (!s) return (yield* me.go(touching(c.x, c.y, c.z, 4.3), { dig: 'soft', tries: 2, most: 4000 })) && !this.inside(c);
      if ((yield* me.flyTo(s.x, s.y, s.z, 0.5, () => hypot(s.x - me.x, s.y - me.y, s.z - me.z) < 1.6 && there())) && there()) return true;
      if ((yield* me.go(near(s.x, s.y, s.z, 1), { dig: 'soft', tries: 2, most: 3000 })) && there()) return true;
      // Somewhere it cannot fly into: be there.
      me.server.teleport(me.player, s.x, s.y, s.z);
      yield; yield;
      return there();
    }
    return yield* me.go(touching(c.x, c.y, c.z, 4.2), { dig: 'soft', tries: 3, most: 5000 });
  }
  /** Would it stand in the way itself? */
  private inside(c: Spot): boolean { const { me } = this; return abs(me.x - c.x - 0.5) < 0.82 && abs(me.z - c.z - 0.5) < 0.82 && c.y < me.y + 1.85 && c.y + 1 > me.y; }

  /** Is this cell as the plan wants it? */
  private built(c: Cell): boolean {
    const id = this.me.world.getBlock(c.x, c.y, c.z), b = B.getBlock(id);
    if (!c.item) return id === B.AIR || !!(b.replaceable && !b.fluid);
    if (c.kind === 'water') return B.FLUID_KIND[id] === B.FLUID_WATER && B.FLUID_LEVEL[id] === 0;
    if (c.kind === 'till') return b.name.startsWith('blockbound:farmland');
    if (c.item === 'blockbound:wheat_seeds') return B.WHEAT_AGE[id] >= 0;
    return b.item === c.item;
  }

  private *place(c: Cell, site: Site): Doing {
    const { me } = this, w = me.world, id = w.getBlock(c.x, c.y, c.z);
    if (this.built(c)) return true;
    if (!(yield* this.upTo(c))) return false;
    const note = () => { site.made.push({ x: c.x, y: c.y, z: c.z, was: id }); };
    if (!c.item) { if ((B.getBlock(id).menu && !site.undoing) || !(yield* me.dig(c.x, c.y, c.z))) return false; note(); return true; }
    if (c.kind === 'water') {
      if (id !== B.AIR && !B.getBlock(id).replaceable && !(yield* me.dig(c.x, c.y, c.z))) return false;
      if (!me.hold(c.item)) return false;
      let f = me.shown(c.x, c.y, c.z);
      // It is poured onto a face one sees: so rather from the other side.
      if (!f) for (const e of me.around(c.x, c.y, c.z)) {
        const [nx, ny, nz] = [c.x - e.x, c.y - e.y, c.z - e.z], x = c.x + nx * 2, z = c.z + nz * 2;
        if (me.creative) yield* me.flyTo(x + 0.5, c.y + 1.1 + ny, z + 0.5, 0.5); else yield* me.go(near(x + 0.5, c.y + 1, z + 0.5, 1.5), { dig: 'none', tries: 1, most: 2000 });
        if (me.reach(c.x, c.y, c.z) < 4.6 && (f = me.shown(c.x, c.y, c.z))) break;
      }
      // Out in the middle the water comes together by itself, once there is some all around.
      if (!f) { yield* this.wait(3); if (this.built(c)) { note(); return true; } return false; }
      if (!me.creative || me.reach(c.x, c.y, c.z) > 4) yield* this.wait(1);
      me.aim(f.at[0], f.at[1], f.at[2]);
      Object.assign(me.player, { yaw: me.yaw, pitch: me.pitch });
      me.say({ t: 'useItem', yaw: me.yaw, pitch: me.pitch });
      yield;
      if (this.built(c)) { note(); return true; }
      return false;
    }
    // The bed it is sown in has dried out meanwhile: hoe it again.
    if (c.item === 'blockbound:wheat_seeds' && !B.getBlock(w.getBlock(c.x, c.y - 1, c.z)).name.startsWith('blockbound:farmland')) this.till(c.x, c.y - 1, c.z);
    // What is there already and is something else goes first; the ground itself is as good as the plan's where it is only filling.
    if (id !== B.AIR && !B.getBlock(id).replaceable) {
      if (c.kind === 'till' && /^blockbound:(dirt|(?:\w+_)?grass_block)$/.test(B.getBlock(id).name)) { /* as it should be */ } else { if (B.getBlock(id).menu || !(yield* me.dig(c.x, c.y, c.z))) return false; }
    }
    if (w.getBlock(c.x, c.y, c.z) === B.AIR || B.getBlock(w.getBlock(c.x, c.y, c.z)).replaceable) {
      const on = c.on ? { x: c.x + c.on[0], y: c.y + c.on[1], z: c.z + c.on[2], face: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].findIndex(([a, b, d]) => a === -c.on![0] && b === -c.on![1] && d === -c.on![2]) } : undefined;
      let ok = me.put(c.x, c.y, c.z, c.item, { half: c.half, yaw: c.yaw, on });
      if (!ok && !on && !me.against(c.x, c.y, c.z)) {
        // Nothing to put it against: a post up to it, which goes again afterwards.
        const scrap = me.scrap();
        for (let y = c.y - 1; scrap && y > c.y - 6; y--) if (me.against(c.x, y, c.z)) { let k = y; for (; k < c.y; k++) { if (!me.put(c.x, k, c.z, scrap)) break; me.own.add(key(c.x, k, c.z)); yield; } ok = k === c.y && me.put(c.x, c.y, c.z, c.item, { half: c.half, yaw: c.yaw }); for (k = c.y - 1; k >= y; k--) if (B.getBlock(w.getBlock(c.x, k, c.z)).item === scrap) yield* me.dig(c.x, k, c.z); break; }
      }
      if (!ok) return false;
    }
    note();
    if (c.kind === 'till') {
      if (w.getBlock(c.x, c.y + 1, c.z) !== B.AIR) yield* me.dig(c.x, c.y + 1, c.z);
      if (!this.till(c.x, c.y, c.z)) return false;
    }
    return true;
  }

  private till(x: number, y: number, z: number): boolean {
    const { me } = this, hoe = me.creative ? 'blockbound:iron_hoe' : me.inv.slots.find((s) => s && getItem(s.item)?.tool?.kind === 'hoe')?.item;
    if (!hoe || !me.hold(hoe)) return false;
    me.aim(x + 0.5, y + 1, z + 0.5);
    me.say({ t: 'placeBlock', x, y, z, face: 2 });
    return true;
  }

  /** Work on a building until nothing of it is left to do. */
  *build(site: Site): Doing {
    const { me } = this;
    const misses = new Map<Cell, number>();
    for (;;) {
      if (me.creative) me.physics.flying = true;
      // The next few that nobody else has taken: the nearest of those whose turn it is.
      const open = site.left.filter((c) => !site.taken.has(c));
      if (!open.length) { if (!site.left.length) { if (this.recheck(site)) { site.checks++; continue; } break; }
        // Out of the way of whoever sets the last ones.
        if (site.left.some((c) => c.item && hypot(c.x + 0.5 - me.x, c.y - me.y, c.z + 0.5 - me.z) < 2.6)) { if (me.creative) yield* me.flyTo(me.x + 2.5 * (me.x > site.at.x ? 1 : -1), me.y + 3.5, me.z + 1, 0.8); else yield* me.go(away(site.at.x, site.at.z, 9), { dig: 'none', tries: 1, most: 1500 }); }
        yield* this.wait(10); if (![...site.taken].length) break; continue; }
      // (Water runs on from what holds it.)
      const firm = open[0].kind === 'water' ? new Set(open.filter((c) => c.kind === 'water' && me.against(c.x, c.y, c.z))) : null;
      const c0 = firm?.size ? [...firm][0] : open[0], far = (c: Cell, f: Spot) => hypot(c.x + 0.5 - f.x, (c.y - f.y) * 0.8, c.z + 0.5 - f.z) + (c.item ? (c.y - c0.y) * 1.2 : 0), batch: Cell[] = [], chosen = new Set<string>();
      // Who flies builds a few courses at once, each on what is there already.
      const lifts = me.creative && !c0.late ? 2 : 0;
      const first = open.filter((c) => (!firm?.size || firm.has(c)) && !c.item === !c0.item && !!c.late === !!c0.late && (c.item ? c.y <= c0.y + lifts : me.creative ? c.y >= c0.y - 4 : c.y === c0.y)).map((c) => ({ c, d: far(c, me) })).sort((a, b) => a.d - b.d).slice(0, 150).map((e) => e.c);
      let from: Spot = { x: me.x, y: me.y, z: me.z };
      for (let k = 0; k < (me.creative ? 30 : 40) && first.length; k++) {
        let best = -1, least = Infinity;
        first.forEach((c, i) => { if (c.item && c.y > c0.y && !chosen.has(key(c.x, c.y - 1, c.z)) && !B.IS_SOLID[me.world.getBlock(c.x, c.y - 1, c.z)]) return; const d = far(c, from); if (d < least) { least = d; best = i; } });
        if (best < 0) break;
        const [c] = first.splice(best, 1);
        batch.push(c); chosen.add(key(c.x, c.y, c.z)); site.taken.add(c); from = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
      }
      // (All that is near may stand on what is not there yet.)
      if (!batch.length) { batch.push(c0); site.taken.add(c0); }
      try {
        if (!me.creative) yield* this.materials(batch.filter((c) => c.item && !this.built(c)), site);
        for (const c of batch) {
          let ok = false;
          if (c.item && site.missing.has(c.item)) { site.skipped++; this.drop(site, c); continue; }
          ok = yield* this.place(c, site);
          if (ok || this.built(c)) this.drop(site, c);
          else { const n = (misses.get(c) ?? 0) + (!c.item || me.against(c.x, c.y, c.z) ? 1 : site.taken.size > 1 ? 0.05 : 0.3); misses.set(c, n); if (n % 1) yield* this.wait(2); site.taken.delete(c); if (n > (c.kind === 'water' ? 12 : 4)) { site.skipped++; this.drop(site, c); } else { site.left.splice(site.left.indexOf(c), 1); site.left.push(c); } }
          this.doing = `building the ${site.name} (${Math.floor(site.done / site.total * 100)}%)`;
          yield;
        }
      } finally { for (const c of batch) site.taken.delete(c); }
    }
    if (!me.creative) yield* this.sweep(24);
    return true;
  }
  /** Gone over once more at the end: what is still not as it should be, is done again. */
  private recheck(site: Site): boolean {
    const more = site.all.filter((c) => !this.built(c) && !(c.item && site.missing.has(c.item)) && (c.item || !B.getBlock(this.me.world.getBlock(c.x, c.y, c.z)).menu || site.undoing));
    if (site.checks < 3) site.left.push(...more);
    site.skipped = site.checks < 3 ? 0 : more.length;
    return site.checks < 3 && more.length > 0;
  }
  private drop(site: Site, c: Cell): void { const i = site.left.indexOf(c); if (i >= 0) site.left.splice(i, 1); site.taken.delete(c); }

  /** Have what the next blocks take. */
  private *materials(cells: Cell[], site: Site): Doing {
    const { me } = this, want = new Map<string, number>();
    for (const c of cells) if (c.item) want.set(c.item, (want.get(c.item) ?? 0) + 1);
    if (cells.some((c) => c.kind === 'till')) want.set('hoe', 1);
    for (const [item, n] of want) {
      if (site.missing.has(item)) continue;
      const back = { x: me.x, y: me.y, z: me.z };
      if (item === 'hoe') { yield* this.tool('hoe', 0); continue; }
      if (me.count(item) >= n) continue;
      // (Water is fetched with the bucket, one at a time.)
      if (item === 'blockbound:water_bucket') { if (!(yield* this.water())) site.missing.set(item, n); continue; }
      if (yield* this.fromChests(item, n - me.count(item), 16)) if (me.count(item) >= n) continue;
      if (!(yield* this.obtain(item, n)) && !me.count(item)) site.missing.set(item, n);
      if (hypot(me.x - back.x, me.z - back.z) > 20) yield* me.go(near(site.at.x, site.at.y, site.at.z, 8), { dig: 'land', tries: 8 });
    }
    return true;
  }
  /** Fill a bucket. */
  *water(): Doing {
    const { me } = this;
    if (me.count('blockbound:water_bucket') || me.creative) return true;
    if (!(yield* this.obtain('blockbound:bucket', 1))) return false;
    const s = yield* this.seek(new Set([B.WATER]), 5, { bare: true, r: 90, ok: (x, y, z) => me.world.getBlock(x, y + 1, z) === B.AIR });
    if (!s || !(yield* me.go(touching(s.x, s.y, s.z, 3.8), { dig: 'soft', tries: 4 })) || !me.hold('blockbound:bucket')) return false;
    me.aim(s.x + 0.5, s.y + 0.8, s.z + 0.5);
    Object.assign(me.player, { yaw: me.yaw, pitch: me.pitch });
    me.say({ t: 'useItem', yaw: me.yaw, pitch: me.pitch });
    yield* this.wait(3);
    return me.count('blockbound:water_bucket') > 0;
  }
  /** Take down again what it built last. */
  *undo(site: Site): Doing<number> {
    const { me } = this, cells: Cell[] = [...site.made].reverse().map((m) => { const it = B.getBlock(m.was).item; return { x: m.x, y: m.y, z: m.z, item: m.was === B.AIR || B.getBlock(m.was).replaceable ? null : it }; });
    site.made.length = 0;
    const s = new Site(site.name, cells, site.at);
    s.undoing = true;
    if (!me.creative) for (const c of s.left) if (c.item && !me.count(c.item)) c.item = null;
    yield* this.build(s);
    return s.total - s.skipped;
  }

  /** Light up all the dark spots around a place. */
  *lightUp(at: Spot, r = 14): Doing<number> {
    const { me } = this, w = me.world;
    let n = 0;
    for (let k = 0; k < 40; k++) {
      let best: Spot | null = null, least = Infinity;
      for (let z = floor(at.z) - r; z <= at.z + r; z++) { for (let x = floor(at.x) - r; x <= at.x + r; x++) for (let y = floor(at.y) - 5; y <= at.y + 5; y++) {
        if (WAY[w.getBlock(x, y - 1, z)] !== FULL || w.getBlock(x, y, z) !== B.AIR || w.getBlock(x, y + 1, z) !== B.AIR || w.getBlockLight(x, y, z) > 5 || this.shunned(x, y, z)) continue;
        const d = hypot(x - me.x, y - me.y, z - me.z);
        if (d > 2 && d < least) { least = d; best = { x, y, z }; }
      } if (me.clock.over) yield; }
      if (!best) break;
      if (!me.creative && !me.count('blockbound:torch') && !(yield* this.obtain('blockbound:torch', 16))) return n || -1;
      const b: Spot = best;
      if (!(yield* this.upTo({ ...b, item: 'blockbound:torch' })) || !me.put(b.x, b.y, b.z, 'blockbound:torch', { on: { x: b.x, y: b.y - 1, z: b.z, face: 2 } })) { this.avoid(b.x, b.y, b.z); continue; }
      n++;
      yield* this.wait(2);
    }
    return n;
  }

  /** Dig a space out, or level it, from the top down. */
  *excavate(cells: Spot[]): Doing<number> {
    const { me } = this;
    let n = 0;
    cells.sort((a, b) => b.y - a.y || a.z - b.z || (a.z % 2 ? a.x - b.x : b.x - a.x));
    for (const c of cells) {
      const id = me.world.getBlock(c.x, c.y, c.z);
      if (id === B.AIR || B.FLUID_KIND[id] || !NATURAL[id] && !TRUNKS.has(id) && !B.getBlock(id).replaceable) continue;
      if (me.creative ? yield* this.upTo({ ...c, item: null }) : me.reach(c.x, c.y, c.z) < 4.5 || (yield* me.go(touching(c.x, c.y, c.z), { dig: 'land', tries: 2, most: 3000 }))) { if (!me.creative && this.beside(c, B.FLUID_LAVA) && !(yield* this.plug(c))) continue; if (yield* me.dig(c.x, c.y, c.z)) n++; }
      if (me.free <= 1) yield* this.tidy();
    }
    if (!me.creative) yield* this.collect(8);
    return n;
  }

  // --- Night ---------------------------------------------------------------------------------

  /** Lie down in a bed near by, or one of its own. */
  *sleep(): Doing<string | null> {
    const { me } = this, w = me.world;
    if (me.server.isDayNow() && !me.server.sim.weather.thundering) return "it's not night yet";
    const heads = new Set(B.BLOCKS.filter((b) => b.bedPart).map((b) => b.id));
    let bed = yield* this.seek(heads, 3, { r: 40, ok: (x, y, z) => ![...me.server.players.values()].some((p) => p.sleeping && hypot(p.sleeping.x - x, p.sleeping.y - y, p.sleeping.z - z) < 1.5) });
    if (!bed) {
      if (!me.count('blockbound:white_bed') && !me.creative && !(yield* this.obtain('blockbound:white_bed', 1))) return "I can't find a bed or wool for one";
      const c = me.cell();
      for (const [dx, dz, yaw] of [[1, 0, -PI / 2], [-1, 0, PI / 2], [0, 1, PI], [0, -1, 0]]) if (standable(w, c.x + dx, c.y, c.z + dz) && standable(w, c.x + dx * 2, c.y, c.z + dz * 2) && me.put(c.x + dx, c.y, c.z + dz, 'blockbound:white_bed', { yaw })) { bed = { x: c.x + dx, y: c.y, z: c.z + dz }; break; }
      if (!bed) return 'there is no room for a bed here';
    }
    if (!(yield* me.go(touching(bed.x, bed.y, bed.z, 2.6), { tries: 3 }))) return "I can't get to the bed";
    me.use(bed.x, bed.y, bed.z);
    yield* this.wait(3);
    if (!me.player.sleeping) return "I can't sleep now, there are monsters around";
    while (me.player.sleeping) yield;
    return null;
  }

  // --- Getting on by itself ------------------------------------------------------------------

  /** What somebody who knows the game would do next, with what it has. Null: there is nothing left to want. */
  next(): { say: string; how: () => Doing } | null {
    const { me } = this, c = (n: string) => me.count(`blockbound:${n}`), tool = (k: string, l: number) => this.toolOf(k, l);
    const get = (item: string, n: number, say: string) => ({ say, how: () => this.obtain(`blockbound:${item}`, n) });
    const meals = me.inv.slots.reduce((n, s) => n + (s && getItem(s.item)?.food && !getItem(s.item)!.food!.effects?.length ? s.count : 0), 0);
    if (!tool('pickaxe', 0)) return get('wooden_pickaxe', 1, 'getting wood for tools');
    if (!tool('pickaxe', 1)) return get('stone_pickaxe', 1, 'making stone tools');
    if (!tool('sword', 1)) return get('stone_sword', 1, 'making a sword');
    if (!tool('axe', 1)) return get('stone_axe', 1, 'making an axe');
    if (meals < 5 && me.ticks > this.lean) return { say: 'getting food', how: () => this.meals(6) };
    if (c('torch') < 8) return get('torch', 16, 'making torches');
    const worn = (k: number) => me.inv.armor[k] !== null, iron = ['helmet', 'chestplate', 'leggings', 'boots'];
    // Iron all at once, for what is still to be made of it.
    const wants = (c('shield') < 1 && me.inv.offhand?.item !== 'blockbound:shield' ? 1 : 0) + (tool('pickaxe', 2) ? 0 : 3) + (tool('sword', 2) ? 0 : 2), suit = [5, 8, 7, 4].reduce((n, k, i) => n + (worn(i) ? 0 : k), 0), need = wants || (tool('pickaxe', 3) ? 0 : suit), ingots = c('iron_ingot');
    if (need > 1 && ingots < need && c('raw_iron') + ingots < need) return { say: wants ? 'getting iron for tools' : 'getting iron for armor', how: () => this.obtain('blockbound:raw_iron', need - ingots) };
    if (need > 1 && ingots < need) return { say: 'smelting iron', how: () => this.obtain('blockbound:iron_ingot', need) };
    if (c('shield') < 1 && me.inv.offhand?.item !== 'blockbound:shield') return get('shield', 1, 'getting iron for a shield');
    if (!tool('pickaxe', 2)) return get('iron_pickaxe', 1, 'getting iron for a pickaxe');
    if (!tool('sword', 2)) return get('iron_sword', 1, 'getting iron for a sword');
    for (const [k, part] of [[1, 1], [2, 2], [0, 0], [3, 3]]) if (!worn(k)) return get(`iron_${iron[part]}`, 1, `getting iron for a ${iron[part]}`.replace('a leggings', 'leggings').replace('a boots', 'boots'));
    if (!tool('pickaxe', 3)) return get('diamond_pickaxe', 1, 'looking for diamonds');
    if (!tool('sword', 3)) return get('diamond_sword', 1, 'looking for diamonds for a sword');
    for (const part of ['chestplate', 'leggings', 'helmet', 'boots']) if (!me.inv.armor.some((s) => s?.item === `blockbound:diamond_${part}` || s?.item === `blockbound:netherite_${part}`)) return get(`diamond_${part}`, 1, `looking for diamonds for ${part === 'leggings' || part === 'boots' ? part : `a ${part}`}`);
    return null;
  }
  /** Meat for so many meals, cooked. */
  *meals(n: number): Doing {
    const { me } = this, raws = ['beef', 'porkchop', 'mutton', 'chicken'], count = () => raws.reduce((k, r) => k + me.count(`blockbound:${r}`), 0), cooked = () => raws.reduce((k, r) => k + me.count(`blockbound:cooked_${r}`), 0) + me.count('blockbound:bread');
    if (cooked() >= n) return true;
    if (!(yield* this.hunt(['cow', 'pig', 'sheep', 'chicken'], () => count() + cooked() >= n, 12)) && !count()) { this.lean = me.ticks + 6000; return cooked() > 0; }
    for (const r of raws) { const k = me.count(`blockbound:${r}`); if (k) yield* this.smelt(`blockbound:${r}`, `blockbound:cooked_${r}`, min(k, 32)); }
    return cooked() > 0;
  }
}
export { goodness, footing, WATER };
