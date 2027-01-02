import { isFoe } from '../mobs/defs';
import type { GameMode, ServerMessage } from '../game/protocol';
import { breakTicks, canHarvest } from '../interaction/breaking';
import { enchantLevel } from '../inventory/enchantments';
import { ARMOR_SLOT_BASE, HOTBAR_SIZE, INVENTORY_SIZE, type Inventory, type ItemStack } from '../inventory/Inventory';
import { getItem, type ItemDef } from '../inventory/items';
import { snowBoots, PLAYER_WIDTH, bodyInsideBlock, createPhysicsState, eyeHeight, tickPhysics, type MoveInput, type PhysicsState } from '../player/physics';
import type { Dimensions } from '../server/Dimensions';
import type { GameServer, ServerPlayer } from '../server/GameServer';
import * as B from '../world/blocks';
import type { World } from '../world/World';
import { BAD, CLIMB, Clock, DOOR, EDGE, FREE, FULL, HOT, LOW, NATURAL, WATER, WAY, findRoute, standable, type Able, type Goal, type Step } from './route';

/** Something that takes a while: it gives way at the end of every tick, and says at last whether it worked. */
export type Doing<T = boolean> = Generator<void, T>;

export interface Manner {
  /** What may be dug on the way: nothing, what grows and lies there by itself, or leaves and the like only. */
  dig?: 'none' | 'land' | 'soft';
  /** May put blocks down to get there. */
  build?: boolean;
  most?: number;
  /** Stop on the way when this says so (it counts as there). */
  until?: () => boolean;
  /** How often to think anew before giving up. */
  tries?: number;
  walk?: boolean;
  fall?: number;
  shun?: Able['shun'];
}

/** What is thrown away first and what a companion builds its bridges of. */
export const RUBBLE = ['cobblestone', 'dirt', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff', 'stone', 'coarse_dirt', 'end_stone', 'blackstone', 'basalt'].map((n) => `blockbound:${n}`);

const FACE_AT = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
const { abs, atan2, cos, floor, hypot, max, min, sin, PI } = Math;
const wrap = (a: number): number => { a %= PI * 2; return a > PI ? a - PI * 2 : a < -PI ? a + PI * 2 : a; };

/**
 * The body of a companion. It is a player of the world like the one at the
 * keyboard: it walks by the same laws, digs as long as they would, places
 * against what is there, carries a bag of the same size, eats, and sends
 * the server the same messages.
 */
export class Body {
  readonly physics: PhysicsState;
  yaw = 0;
  pitch = 0;
  ticks = 0;
  /** What it does with its legs this tick. */
  want: { forward: number; strafe: number; jump: boolean; sneak: boolean; sprint: boolean; dive: boolean; rise: boolean; /** Not to be made to swim up: it keeps this height. */ level: boolean } = Body.still();
  static still() { return { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, dive: false, rise: false, level: false }; }
  /** Where it means to look; it turns that way as fast as a wrist does. */
  private look = { yaw: 0, pitch: 0 };
  /** Blocks it put down only to get somewhere. */
  readonly own = new Set<string>();
  /** Everything it knocked over or was told: hurt this tick by so much. */
  onHurt: ((amount: number) => void) | null = null;
  private teleportId = 0;
  /** Ticks since the last blow. */
  rested = 100;
  readonly clock: Clock;

  constructor(readonly dims: Dimensions, readonly player: ServerPlayer, clock: Clock) {
    this.clock = clock;
    this.physics = createPhysicsState(player.x, player.y, player.z);
    this.look.yaw = this.yaw = player.yaw;
    player.send = (m) => this.receive(m);
  }

  get id(): string { return this.player.id; }
  get server(): GameServer { return this.dims.of(this.id)!.server; }
  get world(): World { return this.server.world; }
  get inv(): Inventory { return this.player.inventory; }
  get mode(): GameMode { return this.player.gameMode; }
  get creative(): boolean { return this.player.gameMode === 'creative'; }
  get dead(): boolean { return this.player.stats.dead; }
  /** In a world, and the ground around it is there. */
  get here(): boolean { return !this.dims.travelling(this.id) && !!this.dims.of(this.id) && this.world.isLoadedAt(this.physics.x, this.physics.z); }
  get x(): number { return this.physics.x; }
  get y(): number { return this.physics.y; }
  get z(): number { return this.physics.z; }
  get eyeY(): number { return this.physics.y + eyeHeight(this.physics.crouching); }
  say(m: Parameters<GameServer['handle']>[1]): void { this.dims.handle(this.id, m); }

  private receive(m: ServerMessage): void {
    const p = this.physics;
    switch (m.t) {
      case 'teleport':
        Object.assign(p, { x: m.x, y: m.y, z: m.z, onGround: false }, m.keeps ? {} : { vx: 0, vy: 0, vz: 0 });
        if (m.yaw !== undefined) this.look.yaw = this.yaw = m.yaw;
        this.teleportId = m.tp;
        break;
      case 'knockback': { const k = m.add ? 1 : 0; p.vx = p.vx * k + m.vx; p.vy = p.vy * k + m.vy; p.vz = p.vz * k + m.vz; break; }
      case 'hurt': this.onHurt?.(m.amount); break;
    }
  }

  // --- Eyes -----------------------------------------------------------------------------

  /** Look at a point. */
  lookAt(x: number, y: number, z: number): void {
    const dx = x - this.x, dy = y - this.eyeY, dz = z - this.z, h = hypot(dx, dz);
    if (h > 0.05) this.look.yaw = atan2(-dx, -dz);
    this.look.pitch = atan2(dy, max(0.001, h));
  }
  lookTo(yaw: number, pitch = 0): void { this.look.yaw = yaw; this.look.pitch = pitch; }
  /** Look there at once: aiming is what its eyes are for. */
  aim(x: number, y: number, z: number): void { this.lookAt(x, y, z); this.yaw = this.look.yaw; this.pitch = this.look.pitch; }
  /** Is it looking where it means to, near enough? */
  get steady(): boolean { return abs(wrap(this.look.yaw - this.yaw)) < 0.12 && abs(this.look.pitch - this.pitch) < 0.12; }

  /** Is there nothing solid between its eyes and a point? */
  sees(x: number, y: number, z: number): boolean {
    const w = this.world, ex = this.x, ey = this.eyeY, ez = this.z, d = hypot(x - ex, y - ey, z - ez), n = Math.ceil(d * 3);
    for (let i = 1; i < n; i++) { const k = i / n, id = w.getBlockOr(floor(ex + (x - ex) * k), floor(ey + (y - ey) * k), floor(ez + (z - ez) * k), B.STONE); if (B.IS_OPAQUE[id]) return false; }
    return true;
  }

  // --- The bag ----------------------------------------------------------------------------

  count(item: string | ((id: string) => boolean)): number {
    let n = 0;
    for (const s of [...this.inv.slots, this.inv.offhand]) if (s && (typeof item === 'string' ? s.item === item : item(s.item))) n += s.count;
    return n;
  }
  /** The slot of the best stack, by a mark above 0. */
  slotOf(mark: (s: ItemStack, def: ItemDef) => number): number {
    let best = -1, most = 0;
    this.inv.slots.forEach((s, i) => { const d = s && getItem(s.item), k = d ? mark(s, d) : 0; if (k > most) { most = k; best = i; } });
    return best;
  }
  get free(): number { return this.inv.slots.filter((s) => !s).length; }
  /** Two stacks change places, as with the bag open. */
  swap(a: number, b: number): void {
    const { inv } = this, worn = (i: number) => i >= ARMOR_SLOT_BASE && i < ARMOR_SLOT_BASE + inv.armor.length, at = (i: number) => (worn(i) ? inv.armor[i - ARMOR_SLOT_BASE] : inv.at(i)), put = (i: number, s: ItemStack | null) => { if (worn(i)) inv.armor[i - ARMOR_SLOT_BASE] = s; else inv.put(i, s); };
    const s = at(a);
    put(a, at(b)); put(b, s);
    this.server.markInv(this.player);
  }
  /** Take a slot in hand; what lies deeper in the bag is moved to the fingers first. */
  take(slot: number): void {
    if (slot >= HOTBAR_SIZE) {
      // An empty place on the belt, or what is needed least there.
      let to = this.inv.slots.findIndex((s, i) => i < HOTBAR_SIZE && !s);
      if (to < 0) {
        let least = Infinity;
        for (let i = 0; i < HOTBAR_SIZE; i++) { const d = getItem(this.inv.slots[i]!.item)!, k = (d.tool ? 10 : d.food ? 6 : d.block !== null ? 2 : 0) + (i === this.inv.selected ? 1 : 0); if (k < least) { least = k; to = i; } }
      }
      this.swap(slot, to);
      slot = to;
    }
    if (slot !== this.inv.selected) { this.say({ t: 'selectSlot', slot }); this.rested = 0; }
  }
  /** Have this in hand. In Creative there is always one more. */
  hold(item: string): boolean {
    let i = this.inv.slots.findIndex((s) => s?.item === item);
    if (i < 0) {
      if (!this.creative || !getItem(item)) return false;
      i = this.inv.slots.findIndex((s, k) => k < HOTBAR_SIZE && !s);
      if (i < 0) i = (this.inv.selected + 1) % HOTBAR_SIZE;
      this.say({ t: 'creativeSetSlot', slot: i, stack: { item, count: 1 } });
    }
    this.take(i);
    return this.inv.selectedStack()?.item === item;
  }
  bare(): void {
    const i = this.inv.slots.findIndex((s, k) => k < HOTBAR_SIZE && (!s || !getItem(s.item)?.tool));
    if (i >= 0) this.take(i);
  }

  private level(id: 'haste' | 'mining_fatigue' | 'jump_boost' | 'slow_falling' | 'dolphins_grace'): number { const e = this.player.stats.effects.get(id); return e ? e.amplifier + 1 : 0; }
  /** Ticks a block takes with what is in this slot (-1: the bare hand). */
  private takes(id: number, slot: number): number {
    return breakTicks(id, 'survival', true, false, slot < 0 ? null : this.inv.at(slot), { haste: this.level('haste'), fatigue: this.level('mining_fatigue') });
  }
  /** The slot of the tool that is best for a block: fast, and one that brings something home; -1 for none. */
  toolFor(id: number): number {
    let best = -1, least = this.takes(id, -1) + (canHarvest(id, null) ? 0 : 5000);
    this.inv.slots.forEach((s, i) => {
      const d = s && getItem(s.item);
      if (!d?.tool || d.tool.kind === 'sword') return;
      // (Not the last of a tool on a trifle.)
      const t = this.takes(id, i) + (canHarvest(id, d) ? 0 : 5000) + (d.maxDamage && (s!.damage ?? 0) > d.maxDamage - 3 ? 40 : 0);
      if (t < least - 0.5) { least = t; best = i; }
    });
    return best;
  }

  // --- Hands ----------------------------------------------------------------------------

  /** Distance from the eyes to a block. */
  reach(x: number, y: number, z: number): number { return hypot(x + 0.5 - this.x, y + 0.5 - this.eyeY, z + 0.5 - this.z); }

  /** Does it stand on that, over a drop or over lava? Nobody digs straight down there. */
  private holds(x: number, y: number, z: number): boolean {
    if (this.creative || !this.physics.onGround || y !== floor(this.y - 0.01) || abs(x + 0.5 - this.x) > 0.8 || abs(z + 0.5 - this.z) > 0.8) return false;
    const w = this.world, most = this.player.stats.health > 12 ? 5 : 3;
    for (let k = 1; k <= most; k++) { const a = WAY[w.getBlock(x, y - k, z)]; if (a === BAD || a === HOT) return true; if (a !== FREE) return false; }
    return true;
  }
  /** Dig a block out. True once it is gone. */
  *dig(x: number, y: number, z: number, best = true): Doing {
    for (let turn = 0; turn < 12; turn++) {
      const w = this.world, id = w.getBlock(x, y, z), def = B.getBlock(id);
      if (id === B.AIR || !def.selectable || B.FLUID_KIND[id]) return true;
      if (def.hardness < 0 || this.reach(x, y, z) > 5.6 || this.holds(x, y, z)) return false;
      if (this.creative) {
        if (getItem(this.inv.selectedStack()?.item ?? '')?.tool?.kind === 'sword') this.bare();
      } else if (best) { const t = this.toolFor(id); if (t >= 0) this.take(t); else if (getItem(this.inv.selectedStack()?.item ?? '')?.maxDamage) this.bare(); }
      this.lookAt(x + 0.5, y + 0.5, z + 0.5);
      for (let i = 0; i < (this.creative ? 2 : 6) && !this.steady; i++) yield;
      this.say({ t: 'startBreak', x, y, z });
      if (!this.creative) {
        const slot = this.inv.selected;
        let done = 0;
        for (let i = 0; done < 1 && i < 1200; i++) {
          if (i % 5 === 0) this.server.playerSync.event(this.player, 'swing');
          this.lookAt(x + 0.5, y + 0.5, z + 0.5);
          // In water or the air it goes five times slower for it too.
          const t = this.takes(id, slot), aqua = enchantLevel(this.inv.armor[0], 'aqua_affinity') > 0;
          const slow = (this.physics.onGround || this.physics.climbing ? 1 : 5) * (this.wetEyes && !aqua ? 5 : 1);
          done += t === 0 ? 1 : 1 / (t * slow);
          if (w.getBlock(x, y, z) !== id || this.inv.selected !== slot) break;
          yield;
        }
      } else this.server.playerSync.event(this.player, 'swing');
      this.say({ t: 'breakBlock', x, y, z });
      this.own.delete(`${x},${y},${z}`);
      yield;
      // What lay on it may come down after it.
      if (w.getBlock(x, y, z) === B.AIR) { if (!/sand|gravel/.test(B.getBlock(w.getBlock(x, y + 1, z)).name)) return true; for (let i = 0; i < 8; i++) yield; }
    }
    return false;
  }

  /** The side of what is there against which a block would go into this cell; null: it would hang in the air. */
  against(x: number, y: number, z: number, down = true): { x: number; y: number; z: number; face: number } | null {
    const w = this.world, order = down ? [2, 0, 1, 4, 5, 3] : [0, 1, 4, 5, 2, 3];
    let near: { x: number; y: number; z: number; face: number } | null = null, least = Infinity;
    for (const f of order) {
      const [dx, dy, dz] = FACE_AT[f], nx = x - dx, ny = y - dy, nz = z - dz, id = w.getBlock(nx, ny, nz);
      if (id === B.AIR || B.IS_REPLACEABLE[id] || B.FLUID_KIND[id] || !B.getBlock(id).selectable) continue;
      if (f === order[0]) return { x: nx, y: ny, z: nz, face: f };
      const d = this.reach(nx, ny, nz);
      if (d < least) { least = d; near = { x: nx, y: ny, z: nz, face: f }; }
    }
    return near;
  }
  /** All the solid neighbours of a cell. */
  *around(x: number, y: number, z: number): Generator<{ x: number; y: number; z: number; face: number }> {
    for (const f of [2, 0, 1, 4, 5]) { const [dx, dy, dz] = FACE_AT[f], id = this.world.getBlock(x - dx, y - dy, z - dz); if (B.IS_SOLID[id] && !B.getBlock(id).menu) yield { x: x - dx, y: y - dy, z: z - dz, face: f }; }
  }
  /** The face of a neighbour of that cell which it can see from here, and where to look for it. */
  shown(x: number, y: number, z: number): { face: number; at: [number, number, number] } | null {
    let best: { face: number; at: [number, number, number] } | null = null, most = 0.06;
    for (const n of this.around(x, y, z)) {
      const [dx, dy, dz] = FACE_AT[n.face], at: [number, number, number] = [n.x + 0.5 + dx * 0.49, n.y + 0.5 + dy * 0.49, n.z + 0.5 + dz * 0.49], ex = this.x - at[0], ey = this.eyeY - at[1], ez = this.z - at[2], d = hypot(ex, ey, ez), c = (ex * dx + ey * dy + ez * dz) / d;
      if (c > most && d < 4.9 && this.sees(at[0] + dx * 0.08, at[1] + dy * 0.08, at[2] + dz * 0.08)) { most = c; best = { face: n.face, at }; }
    }
    return best;
  }
  /** Put what is named into a cell, now. `half` 1: the upper half of it. `yaw`: standing so. */
  put(x: number, y: number, z: number, item: string, o: { half?: number; yaw?: number; on?: { x: number; y: number; z: number; face: number } } = {}): boolean {
    const w = this.world, before = w.getBlock(x, y, z), on = o.on ?? this.against(x, y, z);
    if (!on || !this.hold(item)) return false;
    this.aim(on.x + 0.5 + FACE_AT[on.face][0] * 0.5, on.y + 0.5 + FACE_AT[on.face][1] * 0.5, on.z + 0.5 + FACE_AT[on.face][2] * 0.5);
    if (o.yaw !== undefined) this.look.yaw = this.yaw = o.yaw;
    // The server goes by where one looks, and by whether one creeps: then nothing is opened.
    const p = this.player, was = { yaw: p.yaw, pitch: p.pitch, sneaking: p.sneaking };
    p.yaw = this.yaw; p.pitch = this.pitch; p.sneaking = true;
    this.say({ t: 'placeBlock', x: on.x, y: on.y, z: on.z, face: on.face, height: o.half ? 0.9 : 0.1 });
    Object.assign(p, was);
    return w.getBlock(x, y, z) !== before;
  }
  /** Use what is there: open it, sleep in it, push it. */
  use(x: number, y: number, z: number, face = 2): void {
    this.aim(x + 0.5, y + 0.5, z + 0.5);
    this.player.sneaking = false;
    this.say({ t: 'placeBlock', x, y, z, face });
  }
  /** Something to build with on the way, that nobody would miss. */
  scrap(): string | null {
    if (this.creative) return 'blockbound:dirt';
    let best: string | null = null, most = 0;
    for (const item of RUBBLE) { const n = this.count(item); if (n > most) { most = n; best = item; } }
    return best;
  }

  // --- Legs -----------------------------------------------------------------------------

  get wetEyes(): boolean { return B.FLUID_KIND[this.world.getBlock(floor(this.x), floor(this.eyeY), floor(this.z))] === B.FLUID_WATER; }
  /** The cell its feet are in; where it stands on an edge, the one that holds it. */
  cell(): { x: number; y: number; z: number } {
    const { x, z } = this.physics, y = floor(this.y + 0.13), c = { x: floor(x), y, z: floor(z) }, w = this.world;
    if (this.physics.onGround && !standable(w, c.x, y, c.z)) for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) {
      const ax = floor(x + dx), az = floor(z + dz);
      if (standable(w, ax, y, az)) return { x: ax, y, z: az };
    }
    return c;
  }
  private able(o: Manner): Able {
    const cache = new Map<number, number>(), kind = o.dig ?? 'soft', mine = !this.creative;
    return {
      dig: (id, x, y, z) => {
        if (this.own.has(`${x},${y},${z}`)) return mine ? this.takes(id, this.toolFor(id)) : 1;
        if (kind === 'none' || !NATURAL[id] || (kind === 'soft' && !B.ANY_LEAF_KIND[id] && B.getBlock(id).hardness > 0.6)) return Infinity;
        let t = cache.get(id);
        if (t === undefined) { t = mine ? this.takes(id, this.toolFor(id)) : 1; cache.set(id, t = t > 400 ? Infinity : t); }
        return t;
      },
      blocks: o.build === false ? 0 : this.creative ? 64 : min(64, RUBBLE.reduce((n, i) => n + this.count(i), 0)),
      fall: o.fall ?? (this.player.stats.health > 12 ? 4 : 3), fly: this.creative && this.physics.flying, shun: this.creative ? o.shun : this.wary(o.shun),
    };
  }
  /** Whom it means to go up to, however dangerous. */
  prey: number | null = null;
  /** What a careful player keeps clear of: beasts that could kill it, monsters, lava, and the edges of deep holes. */
  private wary(also?: Able['shun']): NonNullable<Able['shun']> {
    const w = this.world, foes: [number, number, number, number, number][] = [], st = this.player.stats, gills = st.effects.has('water_breathing');
    for (const m of this.server.mobs.mobs.values()) {
      if (!m.alive || m.removed || m.id === this.prey || m.lifeless || abs(m.x - this.x) > 48 || abs(m.z - this.z) > 48) continue;
      if (m.def.wild && m.def.attack >= 4 && !m.baby) foes.push([m.x, m.y, m.z, /lion|tiger|leopard|bear|crocodile|hippo|gorilla|shark|rhino|jaguar|anaconda|orca|seal/.test(m.type) ? 12 : 6, 9]);
      else if (m.type === 'warden' || m.type === 'wither') foes.push([m.x, m.y, m.z, 20, 20]);
      else if (isFoe(m.def) && m.type !== 'enderman' && m.type !== 'zombified_piglin') foes.push([m.x, m.y, m.z, 5, 3]);
    }
    return (x, y, z) => {
      let c = also ? also(x, y, z) : 0;
      // Deep down or under a roof there is no breath to be had: a few strokes, rather than a journey.
      if (!gills && WAY[w.getBlock(x, y + 1, z)] === WATER) { let k = 2; while (k < 8 && WAY[w.getBlock(x, y + k, z)] === WATER) k++; if (k > 6 || WAY[w.getBlock(x, y + k, z)] !== FREE) c += 25; }
      for (const [fx, fy, fz, r, k] of foes) if (abs(y - fy) < 6) { const d = hypot(x + 0.5 - fx, z + 0.5 - fz); if (d < r) c += (r - d) * k; }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = WAY[w.getBlock(x + dx, y, z + dz)], b = WAY[w.getBlock(x + dx, y - 1, z + dz)];
        if (a === BAD || b === BAD) c += 14;
        else if (a === FREE && b === FREE) { let k = 2; while (k < 6 && WAY[w.getBlock(x + dx, y - k, z + dz)] === FREE) k++; const f = WAY[w.getBlock(x + dx, y - k, z + dz)]; if (f === BAD) c += 14; else if (k > 5) c += 4; }
      }
      return c;
    };
  }
  /** Would it come down badly there: in lava or fire, or from too high? */
  deadly(px: number, pz: number): boolean {
    const w = this.world, x = floor(px), z = floor(pz);
    for (let y = floor(this.y + 0.13), k = 0; k < 24; k++, y--) { const a = WAY[w.getBlock(x, y, z)]; if (a === BAD) return true; if (a === EDGE || a === WATER || a === CLIMB) return false; if (a !== FREE) return k > (this.player.stats.health > 12 ? 7 : 5); }
    return true;
  }
  /** The last place it stood, to get back to when it is about to come down somewhere bad. */
  private stood = { x: 0, z: 0 };
  /** It means to jump over that. */
  private bold = false;
  /** How far ahead what it does now takes it: a step up beside a deep hole ends on that step. */
  private span = Infinity;
  /** Nobody who can play runs over an edge: on the ground hold back, in the air steer back. */
  private mind(): void {
    const p = this.physics, w = this.want;
    if (this.creative || p.flying || p.inWater || p.climbing || this.bold || this.player.riding !== null) { this.stood = { x: p.x, z: p.z }; return; }
    if (!p.onGround) { if (this.deadly(p.x, p.z)) { this.steer(this.stood.x - p.x, this.stood.z - p.z); w.sprint = false; } return; }
    this.stood = { x: p.x, z: p.z };
    const s = sin(this.yaw), c = cos(this.yaw), dx = -s * w.forward - c * w.strafe, dz = -c * w.forward + s * w.strafe, d = hypot(dx, dz);
    if (d < 0.05 && hypot(p.vx, p.vz) < 0.05) return;
    for (const k of w.jump ? [0.6, 1.2, 1.9] : [0.45, 0.9]) {
      if (k > this.span) break;
      const x = p.x + p.vx * 2 + (d > 0.05 ? dx / d * k : 0), z = p.z + p.vz * 2 + (d > 0.05 ? dz / d * k : 0);
      if (!this.deadly(x, z)) continue;
      w.sneak = true; w.sprint = false; w.jump = false;
      return;
    }
  }

  /** Get there. */
  *go(goal: Goal, o: Manner = {}): Doing {
    let least = Infinity, idle = 0;
    for (let turn = 0; turn < (o.tries ?? 8); turn++) {
      if (o.until?.()) return true;
      // On its feet first, or in the water: thinking starts from somewhere.
      for (let i = 0; i < 30 && !this.physics.onGround && !this.physics.inWater && !this.physics.climbing && !this.physics.flying; i++) yield;
      const from = this.cell();
      if (goal.test(from.x, from.y, from.z)) return true;
      const r = yield* findRoute(this.world, from, goal, this.able(o), this.clock, o.most);
      if (!r) return false;
      if (r.left >= least - 1) { if (++idle > 2) return false; } else { least = r.left; idle = 0; }
      if (yield* this.follow(r.steps, o)) { if (r.whole) return true; turn--; }
      if (o.until?.()) return true;
      yield;
    }
    return false;
  }

  /** Is the way straight ahead to this step free, on ground as level as here? */
  private clear(s: Step): boolean {
    const w = this.world, d = hypot(s.x + 0.5 - this.x, s.z + 0.5 - this.z), n = Math.ceil(d * 4), h = PLAYER_WIDTH / 2 + 0.02;
    for (let i = 1; i <= n; i++) {
      const k = i / n, x = this.x + (s.x + 0.5 - this.x) * k, z = this.z + (s.z + 0.5 - this.z) * k;
      for (const ax of [-h, h]) for (const az of [-h, h]) {
        const cx = floor(x + ax), cz = floor(z + az), a = WAY[w.getBlock(cx, s.y, cz)], f = WAY[w.getBlock(cx, s.y - 1, cz)];
        if ((a !== FREE && a !== LOW) || WAY[w.getBlock(cx, s.y + 1, cz)] !== FREE || (f !== FULL && a !== LOW)) return false;
      }
    }
    return true;
  }

  /** Walk a way that was found. False when something is not as it was thought. */
  private *follow(steps: Step[], o: Manner): Doing {
    if (this.creative && this.physics.flying) {
      for (let i = 0; i < steps.length;) {
        // As far along as the air is clear.
        let k = i;
        if (!steps[i].dig.length) while (k + 1 < steps.length && !steps[k + 1].dig.length && k - i < 40 && this.airy(steps[k + 1])) k++;
        for (const d of steps[i].dig) if (!(yield* this.dig(...d))) return false;
        if (!(yield* this.flyTo(steps[k].x + 0.5, steps[k].y + 0.1, steps[k].z + 0.5, k === steps.length - 1 ? 0.35 : 0.8, o.until))) return false;
        if (o.until?.()) return true;
        i = k + 1;
      }
      return true;
    }
    for (let i = 0; i < steps.length; i++) {
      // Corners are cut where the ground lets one.
      if (steps[i].how === 'walk' && !steps[i].put) while (i + 1 < steps.length && steps[i + 1].how === 'walk' && !steps[i + 1].put && !steps[i + 1].dig.length && !steps[i].dig.length && steps[i + 1].y === steps[i].y && this.near(steps[i + 1], 9) && this.clear(steps[i + 1])) i++;
      if (!(yield* this.step(steps[i], steps[i + 1], o))) return false;
      if (o.until?.()) return true;
    }
    return true;
  }
  private near(s: Step, d: number): boolean { return hypot(s.x + 0.5 - this.x, s.z + 0.5 - this.z) < d; }

  private *step(s: Step, next: Step | undefined, o: Manner): Doing {
    const p = this.physics, w = this.world, tx = s.x + 0.5, tz = s.z + 0.5, y0 = p.y;
    if (s.how === 'pillar' || s.how === 'sink') if (!(yield* this.centre(floor(p.x), floor(p.z), 0.24))) return false;
    for (const d of s.dig) {
      // Out of the way of its own feet: what is dug is in reach from here.
      if (!(yield* this.dig(...d))) return false;
    }
    if (s.how === 'pillar') {
      if (!s.put) return false;
      const [bx, by, bz] = s.put;
      for (let i = 0; i < 30; i++) {
        const item = this.scrap();
        if (!item) return false;
        this.lookTo(this.look.yaw, -1.5);
        this.want.jump = p.onGround;
        if (p.y >= by + 1 && p.y < by + 1.35) { if (this.put(bx, by, bz, item, { on: { x: bx, y: by - 1, z: bz, face: 2 } })) { this.own.add(`${bx},${by},${bz}`); break; } }
        yield;
      }
      for (let i = 0; i < 12 && !p.onGround; i++) yield;
      return p.y > by + 0.9;
    }
    if (s.put) {
      const [bx, by, bz] = s.put, item = this.scrap();
      if (!item) return false;
      if (B.IS_REPLACEABLE[w.getBlock(bx, by, bz)]) {
        if (!this.put(bx, by, bz, item)) return false;
        this.own.add(`${bx},${by},${bz}`);
        yield;
      }
    }
    // A door in the way is opened, and shut behind.
    const doors: [number, number, number][] = [];
    for (const [dx, dy, dz] of [[s.x, s.y, s.z], [floor(p.x), s.y, floor(p.z)]]) {
      const id = w.getBlock(dx, dy, dz);
      if (WAY[id] !== DOOR || !this.barred(dx, dy, dz, s)) continue;
      this.use(dx, dy, dz, 0);
      doors.push([dx, dy, dz]);
      yield;
    }
    this.bold = s.how === 'jump';
    const sx = p.x, sz = p.z, last = !next, line = next && next.how === 'walk' && s.how === 'walk';
    let best = Infinity, stuck = 0;
    for (let i = 0; i < 160; i++) {
      this.bold = s.how === 'jump';
      const dx = tx - p.x, dz = tz - p.z, d = hypot(dx, dz);
      if (s.how === 'up') this.span = d + 0.35;
      const near = d < (last ? 0.3 : line ? 0.55 : 0.36);
      const cell = floor(p.y + 0.13);
      if (s.how === 'swim') { if (near && abs(p.y - s.y) < 1.1) break; }
      else if (s.how === 'climb') { if (near && abs(p.y - s.y) < 0.4) break; }
      else if (near && cell === s.y && (p.onGround || p.inWater || p.climbing)) break;
      else if (s.how === 'drop' && near && WAY[w.getBlock(s.x, s.y, s.z)] === WATER && p.inWater) break;
      // Fell off the way: think again.
      if (p.onGround && cell < s.y - 1 && s.how !== 'jump') return false;
      if (p.onGround && s.how !== 'drop' && s.how !== 'sink' && cell < min(floor(y0 + 0.13), s.y) - 0.5) return false;
      if (d > 0.12) { this.lookTo(atan2(-dx, -dz), s.how === 'up' ? 0.15 : s.how === 'drop' ? -0.35 : -0.08); }
      const turn = abs(wrap(atan2(-dx, -dz) - this.yaw));
      const go = turn < 1.2 ? (turn < 0.6 ? 1 : 0.4) : 0;
      this.want.forward = near && s.how !== 'jump' ? 0 : go;
      this.want.sprint = !o.walk && (s.how === 'jump' || (s.how === 'walk' && d > 1.4 && turn < 0.4)) && p.vx * p.vx + p.vz * p.vz > 0.004;
      if (s.how === 'up') this.want.jump = p.onGround ? d < 1.45 && p.y < s.y - 0.1 && turn < 0.8 && go > 0 : p.inWater;
      else if (s.how === 'jump') { const gone = hypot(p.x - sx, p.z - sz); this.want.jump = p.onGround && gone > 0.35 && turn < 0.5; if (gone > 0.35 && !p.onGround) this.want.sprint = true; }
      else if (s.how === 'swim') {
        // Through a gap no higher than itself it keeps its height, or its head is against the edge of it for ever.
        const roof = (x: number, z: number) => { const a = WAY[w.getBlock(x, s.y + 2, z)]; return a !== FREE && a !== WATER; };
        const low = abs(p.y - s.y) < 1.2 && (roof(s.x, s.z) || (!!next && next.y === s.y && roof(next.x, next.z)));
        this.want.level = low;
        this.want.jump = low ? p.y < s.y + 0.04 : s.y >= p.y - 0.3; this.want.dive = low ? p.y > s.y + 0.12 : s.y < p.y - 0.3;
      }
      else if (s.how === 'climb') { this.want.jump = s.y > p.y; if (near) this.want.forward = 0; }
      else if (p.horizontalCollision && p.onGround && i % 6 === 5) this.want.jump = true;
      if (p.inWater && s.how !== 'swim') { 
        // Up to the height it is to be at and no further: it would float past, and never have been there.
        const there = p.y > s.y + 0.3 || ((s.how === 'sink' || s.how === 'drop') && s.y < p.y - 0.2), stay = p.y >= s.y && WAY[w.getBlock(s.x, s.y, s.z)] === WATER;
        this.want.dive = there; this.want.level = stay; this.want.jump = !there && !stay;
      }
      const togo = d + abs(p.y - s.y) * 0.5;
      if (togo < best - 0.05) { best = togo; stuck = 0; } else if (++stuck > (s.how === 'swim' || s.how === 'climb' ? 50 : 24)) return false;
      yield;
      if (o.until?.()) return true;
    }
    for (const d of doors) { const id = w.getBlock(...d); if (WAY[id] === DOOR && !this.barred(...d, s, true) && this.reach(...d) < 5) { this.server.handle(this.id, { t: 'placeBlock', x: d[0], y: d[1], z: d[2], face: 0 }); } }
    return true;
  }
  /** Does this door stand in the way as it is? (`shut`: would it, once shut?) */
  private barred(x: number, y: number, z: number, _s: Step, shut = false): boolean {
    const id = this.world.getBlock(x, y, z), d = B.DOOR_STATE[id], g = B.SHAPE_STATE[id];
    const open = d ? d.open : !!(g as { open?: boolean } | null)?.open;
    return shut ? !open : !open;
  }

  /** Stand in the middle of a cell. */
  *centre(x: number, z: number, r = 0.2): Doing {
    const p = this.physics;
    for (let i = 0; i < 24; i++) {
      const dx = x + 0.5 - p.x, dz = z + 0.5 - p.z, d = hypot(dx, dz);
      if (d < r && hypot(p.vx, p.vz) < 0.05) return true;
      if (d >= r) { this.steer(dx, dz, min(1, d * 1.6)); }
      this.want.sneak = d < 0.6;
      yield;
    }
    return hypot(x + 0.5 - p.x, z + 0.5 - p.z) < r + 0.12;
  }
  /** Go this way without turning the head. */
  steer(dx: number, dz: number, pace = 1): void {
    const a = atan2(-dx, -dz) - this.yaw;
    this.want.forward = cos(a) * pace; this.want.strafe = sin(a) * pace;
  }

  private airy(s: Step): boolean {
    const d = hypot(s.x + 0.5 - this.x, s.y + 0.1 - this.y, s.z + 0.5 - this.z), n = Math.ceil(d * 2);
    for (let i = 1; i <= n; i++) { const k = i / n; if (bodyInsideBlock({ x: this.x + (s.x + 0.5 - this.x) * k, y: this.y + (s.y + 0.1 - this.y) * k, z: this.z + (s.z + 0.5 - this.z) * k }, PLAYER_WIDTH / 2 + 0.05, 1.85, this.world)) return false; }
    return true;
  }
  /** Fly straight to a point. */
  *flyTo(x: number, y: number, z: number, r = 0.4, until?: () => boolean): Doing {
    const p = this.physics;
    let best = Infinity, stuck = 0;
    for (let i = 0; i < 1200; i++) {
      p.flying = this.creative;
      if (!p.flying) return false;
      const dx = x - p.x, dy = y - p.y, dz = z - p.z, h = hypot(dx, dz), d = hypot(h, dy);
      if ((h < r && abs(dy) < max(0.35, r)) || until?.()) return true;
      if (h > 0.6) this.lookTo(atan2(-dx, -dz), max(-1, min(1, atan2(dy, h))) * 0.7);
      // Let go in time: the air takes a while to stop one.
      const v = hypot(p.vx, p.vz);
      if (h > max(r * 0.6, v * 9)) this.steer(dx, dz, h > 1 ? 1 : 0.5);
      this.want.sprint = h > 7 && abs(wrap(this.look.yaw - this.yaw)) < 0.3;
      if (abs(dy) > 0.25) { if (dy > p.vy * 2) this.want.rise = true; else if (dy < p.vy * 2) this.want.dive = true; }
      if (d < best - 0.05) { best = d; stuck = 0; } else if (++stuck > 30) return false;
      yield;
    }
    return false;
  }

  // --- A tick ----------------------------------------------------------------------------

  begin(): void { this.want = Body.still(); this.bold = false; this.span = Infinity; this.rested++; }

  /** After all is decided: turn, move, and tell the server. */
  end(): void {
    this.ticks++;
    const p = this.physics, w = this.want, pl = this.player, using = pl.using && getItem(pl.using.item)?.use !== 'spear';
    const turn = 0.55, dy = wrap(this.look.yaw - this.yaw);
    this.yaw = wrap(this.yaw + max(-turn, min(turn, abs(dy) < 0.02 ? dy : dy * 0.6)));
    this.pitch += max(-turn, min(turn, (this.look.pitch - this.pitch) * 0.6));
    this.pitch = max(-1.55, min(1.55, this.pitch));
    if (!this.creative) p.flying = false;
    // Nobody who can swim goes under without meaning to.
    if (p.inWater && !w.dive && !w.level && (this.wetEyes || w.forward > 0)) w.jump = true;
    if (p.inLava) w.jump = true;
    this.mind();
    if (pl.sleeping || pl.riding !== null) { this.say({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, onGround: true, flying: false, tp: this.teleportId }); return; }
    const slow = using ? 0.2 : 1, sprint = w.sprint && pl.stats.canSprint(this.creative) && !using, boots = this.inv.armor[3];
    const input: MoveInput = {
      forward: w.forward * slow, strafe: w.strafe * slow, jump: p.flying ? w.rise : w.jump, descend: p.flying && w.dive, sneak: w.sneak && !p.flying, sprint, sprintOn: sprint, yaw: this.yaw, pitch: this.pitch,
      speed: pl.stats.speedFactor(), leap: this.level('jump_boost'), slowFalling: this.level('slow_falling') > 0, grace: this.level('dolphins_grace') > 0, weaves: this.player.stats.effects.has('weaving'),
      snowshoes: snowBoots(boots?.item), strider: enchantLevel(boots, 'depth_strider'), soul: enchantLevel(boots, 'soul_speed'),
    };
    this.apart();
    tickPhysics(p, input, this.world);
    this.say({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, onGround: p.onGround, flying: p.flying, sprinting: p.sprinting, sneaking: p.crouching, jumped: p.jumped, tp: this.teleportId });
  }

  /** Bodies push one another apart, as everybody's do. */
  private apart(): void {
    const p = this.physics;
    for (const o of this.server.players.values()) {
      if (o === this.player || o.stats.dead || o.gameMode === 'spectator' || abs(p.x - o.x) >= PLAYER_WIDTH || abs(p.z - o.z) >= PLAYER_WIDTH || o.y >= p.y + 1.8 || o.y + 1.8 <= p.y) continue;
      const dx = o.x - p.x, dz = o.z - p.z, m = max(abs(dx), abs(dz));
      if (m < 0.01) { p.vx += 0.02; continue; }
      const d = Math.sqrt(m), e = min(1, 1 / d) * 0.05;
      p.vx -= dx / d * e; p.vz -= dz / d * e;
    }
  }

  /** Is this cell one it could not stay in? */
  get burning(): boolean { const w = this.world, x = floor(this.x), z = floor(this.z), y = floor(this.y + 0.1); return [0, 1].some((k) => WAY[w.getBlock(x, y + k, z)] === BAD) || WAY[w.getBlock(x, y - 1, z)] === HOT; }
}
export { CLIMB, WATER, INVENTORY_SIZE };
