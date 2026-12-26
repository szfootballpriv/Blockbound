import { bonusDamage, enchantLevel } from '../inventory/enchantments';
import { ARMOR_SLOT_BASE, OFFHAND_SLOT, type ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, attackStrengthDelay, getItem } from '../inventory/items';
import { damageAfterArmor } from '../mobs/defs';
import type { Mob } from '../server/mobs/Mob';
import type { ServerPlayer } from '../server/GameServer';
import type { Body, Doing } from './Body';
import { RUBBLE } from './Body';
import { BAD, FREE, FULL, LOW, WATER, WAY, at, away, near, type Goal } from './route';

const { abs, floor, hypot, max, min } = Math;

/** Whom one had better leave alone, unless they began it or somebody says so. */
const LEAVE = new Set(['enderman', 'zombified_piglin', 'piglin', 'warden', 'ender_dragon', 'end_crystal', 'shulker_bullet', 'silverfish', 'wither']);
/** Monsters that shoot: they are come at from the side, behind a shield, or shot back at. */
const SHOOTERS = new Set(['skeleton', 'stray', 'bogged', 'parched', 'frostbite', 'pillager', 'witch', 'blaze', 'ghast', 'guardian', 'elder_guardian', 'breeze', 'shulker', 'evoker', 'illusioner', 'wither']);
const FLYERS = new Set(['ghast', 'phantom', 'blaze', 'vex', 'ender_dragon', 'wither']);

export type Foe = Mob;
export const alive = (m: Mob | undefined): m is Mob => !!m && m.alive && !m.removed;

/** What a stack does to a monster at full strength. */
const bite = (s: ItemStack): number => { const t = getItem(s.item)?.tool; return t ? t.attackDamage + bonusDamage(s, {} as Parameters<typeof bonusDamage>[1]) : 0; };

/** How a companion fights: like somebody who has done it a thousand times. */
export class Battle {
  /** The way to a foe that cannot be walked up to straight. */
  private chase: { foe: number; way: Doing; at: { x: number; y: number; z: number } } | null = null;
  private side = 1;
  private sideFor = 0;
  private drawn = 0;
  private lost = 0;
  constructor(private readonly me: Body, private readonly friends: () => ServerPlayer[]) {}

  /** Is somebody after one of us? */
  private after(m: Mob, ids: ReadonlySet<string>): boolean { return !!m.target && ids.has(m.target); }

  /**
   * Whom to fight now: whoever is after one of us, nearest first, and
   * monsters that would be in a moment. `r`: how far to look from the body,
   * and from the places to be guarded.
   */
  threat(places: { x: number; y: number; z: number; r: number }[], keen: boolean): Mob | null {
    const { me } = this, ids = new Set(this.friends().map((p) => p.id));
    let best: Mob | null = null, least = Infinity;
    for (const m of me.server.mobs.mobs.values()) {
      if (!alive(m) || m.lifeless || m.noAi) continue;
      const d = hypot(m.x - me.x, m.y - me.y, m.z - me.z);
      if (d > 32) continue;
      const hunts = this.after(m, ids), monster = m.def.category === 'monster';
      if (m.type === 'warden' || m.type === 'ender_dragon' || m.type === 'wither') continue;
      if (!hunts && (!monster || LEAVE.has(m.type) || !keen)) continue;
      // Spiders mind their own business by day, and nobody goes down a hole after what is not after us.
      if (!hunts && (m.type === 'spider' || m.type === 'cave_spider') && me.server.isDayNow()) continue;
      let close = d < (hunts ? 16 : 7);
      for (const p of places) if (hypot(m.x - p.x, m.y - p.y, m.z - p.z) < p.r) close = true;
      if (!close) continue;
      const seen = me.sees(m.x, m.y + m.height * 0.7, m.z);
      if (!seen && !(hunts && d < 8)) continue;
      const score = d + (hunts ? -4 : 4) + (seen ? 0 : 6) + (abs(m.y - me.y) > 4 ? 6 : 0) + m.health * 0.1;
      if (score < least) { least = score; best = m; }
    }
    return best;
  }

  /** The best thing to hit with in the bag. */
  weapon(foe: Mob): number {
    return this.me.slotOf((s, d) => (d.tool && d.tool.kind !== 'spear' && d.tool.kind !== 'mace' ? bite(s) * d.tool.attackSpeed ** 0.6 * (d.tool.kind === 'sword' || d.tool.kind === 'axe' ? 1.15 : 1) + (foe.def.undead ? enchantLevel(s, 'smite') : 0) : 0));
  }
  private get bow(): number { return this.me.creative || this.me.inv.ammoSlot() >= 0 ? this.me.inv.slots.findIndex((s) => s?.item === 'blockbound:bow') : -1; }

  /** Put on the best there is, and something in the other hand. */
  dress(): void {
    const { inv } = this.me, worth = (s: ItemStack | null): number => { const a = s && getItem(s.item)?.armor; return a ? a.defense * 2 + a.toughness + Object.values(s.ench ?? {}).reduce((n, l) => n + l, 0) * 0.7 + 0.1 : 0; };
    ARMOR_SLOTS.forEach((part, k) => {
      let best = -1, most = worth(inv.armor[k]);
      inv.slots.forEach((s, i) => { if (s && getItem(s.item)?.armor?.slot === part && getItem(s.item)!.armor!.material !== 'elytra' && worth(s) > most) { most = worth(s); best = i; } });
      if (best >= 0) this.me.swap(best, ARMOR_SLOT_BASE + k);
    });
    const off = inv.offhand?.item, find = (i: string) => inv.slots.findIndex((s) => s?.item === i);
    if (off === 'blockbound:totem_of_undying') return;
    const totem = find('blockbound:totem_of_undying'), shield = find('blockbound:shield');
    if (totem >= 0) this.me.swap(totem, OFFHAND_SLOT);
    else if (off !== 'blockbound:shield' && shield >= 0) this.me.swap(shield, OFFHAND_SLOT);
  }

  /** Shots on their way to it: in how many ticks the first is there. */
  private incoming(): number {
    const { me } = this, ours = new Set(this.friends().map((p) => p.id));
    let soon = Infinity;
    const see = (a: { x: number; y: number; z: number; vx: number; vy: number; vz: number }) => {
      const v = a.vx * a.vx + a.vy * a.vy + a.vz * a.vz, dx = me.x - a.x, dy = me.y + 1 - a.y, dz = me.z - a.z;
      if (v < 0.1) return;
      const t = (dx * a.vx + dy * a.vy + dz * a.vz) / v;
      if (t > 0 && t < 14 && hypot(dx - a.vx * t, dy - a.vy * t, dz - a.vz * t) < 1.4) soon = min(soon, t);
    };
    for (const a of me.server.entities.arrows.values()) if (!a.inGround && !(typeof a.owner === 'string' && ours.has(a.owner))) see(a);
    return soon;
  }

  /** May it go this way without falling far or into something? */
  private safe(dx: number, dz: number): boolean {
    const { me } = this, w = me.world, d = hypot(dx, dz);
    if (d < 0.01) return true;
    for (const k of [0.7, 1.3]) {
      const x = floor(me.x + dx / d * k), z = floor(me.z + dz / d * k), y = floor(me.y + 0.13);
      if (WAY[w.getBlock(x, y, z)] === BAD || WAY[w.getBlock(x, y + 1, z)] === BAD) return false;
      if (WAY[w.getBlock(x, y, z)] !== FREE) continue;
      let k2 = 1; while (k2 < 5 && WAY[w.getBlock(x, y - k2, z)] === FREE) k2++;
      const f = WAY[w.getBlock(x, y - k2, z)];
      if (f === BAD || (k2 > 3 && f !== WATER)) return false;
    }
    return true;
  }
  private move(dx: number, dz: number, pace = 1): boolean {
    if (!this.me.physics.flying && !this.safe(dx, dz)) return false;
    this.me.steer(dx, dz, pace);
    return true;
  }

  private shield(on: boolean): void {
    const { me } = this, up = me.player.using && getItem(me.player.using.item)?.use === 'block';
    if (on === !!up) return;
    if (on && me.inv.offhand?.item !== 'blockbound:shield') return;
    if (on && me.player.using) return;
    me.say(on ? { t: 'startUse', hand: 'off' } : { t: 'stopUse' });
  }
  /** Lower all it holds up or draws. */
  rest(): void { if (this.me.player.using && this.me.here) this.me.say({ t: 'stopUse' }); this.drawn = 0; this.chase = null; this.lost = 0; }

  /** One tick of a fight. False: it cannot be got at. */
  fight(m: Mob): boolean {
    const { me } = this, p = me.physics, h = m.width / 2;
    const dx = m.x - me.x, dz = m.z - me.z, flat = hypot(dx, dz);
    const eye = me.eyeY, hx = max(0, abs(dx) - h), hz = max(0, abs(dz) - h), hy = max(0, m.y - eye, eye - (m.y + m.height)), reach = hypot(hx, hy, hz);
    const seen = me.sees(m.x, m.y + m.height * 0.6, m.z), shooter = SHOOTERS.has(m.type) || m.equipment.mainhand?.item === 'blockbound:bow', flies = FLYERS.has(m.type);
    if (--this.sideFor <= 0) { this.side = Math.random() < 0.5 ? -1 : 1; this.sideFor = 14 + floor(Math.random() * 22); }

    // From afar: the bow.
    const bow = this.bow;
    if (bow >= 0 && seen && (flat > 7 || (flies && reach > 3) || this.lost > 40) && flat < 40 && !(this.friends().some((f) => f.id !== me.id && this.between(f, m)))) return this.shoot(m, bow, flat);
    if (this.drawn) { this.rest(); }

    // Up to it: straight where that goes, or by a way round.
    const y = floor(me.y + 0.13), level = abs(m.y - me.y) < 1.3;
    const straight = seen && flat < 9 && (level || flat < 2.5) && this.straight(dx, dz, flat);
    if (reach > 2.7 && !straight && !(p.flying && seen)) {
      this.shield(false);
      const c = this.chase;
      if (!c || c.foe !== m.id || hypot(m.x - c.at.x, m.y - c.at.y, m.z - c.at.z) > 3) {
        const at = { x: m.x, y: m.y, z: m.z }, goal: Goal = near(m.x, m.y, m.z, 1.5);
        this.chase = { foe: m.id, at, way: me.go(goal, { dig: this.lost > 30 ? 'land' : 'soft', tries: 2, most: 5000 }) };
      }
      const r = this.chase!.way.next();
      if (r.done) { this.chase = null; this.lost += r.value ? 5 : 25; }
      return this.lost < 130;
    }
    this.chase = null;
    if (straight) this.lost = max(0, this.lost - 1);
    me.aim(m.x, m.y + min(m.height * 0.7, 1.4), m.z);
    if (p.flying) { me.physics.vy += max(-0.1, min(0.1, (m.y - me.y) * 0.1)); }

    const slot = this.weapon(m);
    if (slot >= 0) me.take(slot);
    const delay = attackStrengthDelay(me.inv.selectedStack()?.item, me.player.stats.effects.get('haste') ? 1 : 0), charged = me.rested >= delay, soon = delay - me.rested;
    const coming = shooter ? this.incoming() : Infinity;

    // One that comes by itself is let come, and met at arm's length.
    if (!shooter && !flies && m.target === me.id && level && flat < 7 && seen && !p.inWater && !p.flying && !p.climbing && me.player.riding === null) {
      this.duel(m, dx, dz, flat, reach, delay, y);
      return true;
    }

    // Behind the shield while there is nothing to strike with yet, or while a shot comes.
    const guard = me.inv.offhand?.item === 'blockbound:shield' && ((coming < 9) || (soon > 7 && reach < 3.4 && !shooter));
    if (reach <= 2.95 && charged && seen) {
      this.shield(false);
      // A falling blow is half as strong again: jump for it when there is time.
      const time = me.player.stats.health > 8 || !this.pressed();
      if (time && p.onGround && !p.inWater && !p.flying && !p.climbing && this.headroom(y)) { me.want.jump = true; me.want.sprint = false; this.move(dx, dz, reach > 2.2 ? 0.9 : 0.1); return true; }
      const falling = !p.onGround && p.vy < -0.08;
      if (falling || p.onGround || p.inWater || p.flying || !time || p.climbing) { me.want.sprint = false; me.player.sprinting = falling ? false : me.player.sprinting; me.say({ t: 'attack', id: m.id }); me.rested = 0; }
      else { me.want.sprint = false; if (reach > 2) this.move(dx, dz, 0.7); }
      return true;
    }
    this.shield(guard);
    if (reach > (charged || soon < 6 ? 2.5 : 3.6)) {
      // In: at a shooter in a zigzag.
      const s = shooter && flat > 4 ? 0.7 * this.side : 0;
      if (!this.move(dx / flat - dz / flat * s, dz / flat + dx / flat * s)) this.move(dx, dz, 0.4);
      me.want.sprint = !guard && flat > 3;
      if (p.horizontalCollision && p.onGround) me.want.jump = true;
      return true;
    }
    // Wait out of its reach for the next blow, going round it.
    const back = reach < 2.6 ? -0.8 : 0;
    if (!this.move(dx / max(0.1, flat) * back - dz / max(0.1, flat) * 0.6 * this.side, dz / max(0.1, flat) * back + dx / max(0.1, flat) * 0.6 * this.side)) this.side = -this.side;
    return true;
  }

  /** Several at once at close quarters. */
  /**
   * Against one that has to come close to strike: our arm is longer. Stay out
   * of its reach, jump as it walks into ours so that the blow falls on the way
   * down, and give way until the next one is ready - away from all of them.
   */
  private duel(m: Mob, dx: number, dz: number, flat: number, reach: number, delay: number, y: number): void {
    const { me } = this, p = me.physics, soon = delay - me.rested, its = m.width / 2 + 1.13;
    let ax = 0, az = 0, near_ = 0;
    for (const o of me.server.mobs.mobs.values()) {
      if (!alive(o) || o.target !== me.id || abs(o.y - me.y) > 3) continue;
      const x = me.x - o.x, z = me.z - o.z, d = max(0.4, hypot(x, z));
      if (d < 6) { ax += x / d ** 3; az += z / d ** 3; if (d < its + 0.6) near_++; }
    }
    const l = max(1e-6, hypot(ax, az)); ax /= l; az /= l;
    const pace = this.pace.id === m.id ? max(0, min(0.4, ((this.pace.x - m.x) * -dx + (this.pace.z - m.z) * -dz) / max(0.1, flat))) : 0.12;
    this.pace = { id: m.id, x: m.x, z: m.z };
    const back = (k = 1): boolean => {
      for (const turn of [0, 0.7, -0.7, 1.3, -1.3]) { const c = Math.cos(turn * this.side), s = Math.sin(turn * this.side); if (this.move(ax * c - az * s, az * c + ax * s, k)) return true; }
      return false;
    };
    const strike = () => { this.shield(false); me.want.sprint = false; if (!p.onGround) me.player.sprinting = false; me.say({ t: 'attack', id: m.id }); me.rested = 0; };
    me.want.sprint = false;
    if (!p.onGround) {
      if (p.vy < -0.08 && soon <= 0 && reach <= 2.95) { strike(); return; }
      if (flat < its + 0.75) back(); else if (flat > its + 1.5) this.move(dx, dz, 0.8);
      return;
    }
    const then = flat - pace * 7;
    if (soon <= 6 && then < its + 1.6 && then > its - 0.35 && near_ < 2 && this.headroom(y)) {
      this.shield(false);
      me.want.jump = true;
      if (then < its + 0.8) back();
      return;
    }
    if (soon <= 0 && reach <= 2.95) { strike(); return; }
    this.shield(soon > 5 && flat < its + 0.8);
    if (flat < its + (soon > 0 ? 1.3 : 0.9)) { if (!back()) this.move(-dz, dx, this.side); return; }
    if (flat > its + 2.6) this.move(dx, dz, 1);
    else if (pace < 0.03 && soon <= 6) this.move(dx, dz, 0.6);
  }
  /** Where the one it fights was a tick ago. */
  private pace = { id: -1, x: 0, z: 0 };

  private pressed(): boolean { let n = 0; for (const m of this.me.server.mobs.mobs.values()) if (alive(m) && m.target && hypot(m.x - this.me.x, m.y - this.me.y, m.z - this.me.z) < 4) n++; return n > 2; }
  private headroom(y: number): boolean { const { me } = this; return WAY[me.world.getBlock(floor(me.x), y + 2, floor(me.z))] === FREE; }
  private straight(dx: number, dz: number, d: number): boolean {
    const { me } = this, w = me.world;
    if (me.physics.flying) return true;
    let y = floor(me.y + 0.13);
    for (let k = 0.6; k < d; k += 0.6) {
      const x = floor(me.x + dx / d * k), z = floor(me.z + dz / d * k), a = WAY[w.getBlock(x, y, z)];
      if (a === FULL) { if (WAY[w.getBlock(x, y + 1, z)] !== FREE) return false; y++; } else if (a !== FREE && a !== LOW && a !== WATER) return false;
      else if (a === FREE && WAY[w.getBlock(x, y - 1, z)] === FREE) { y--; if (WAY[w.getBlock(x, y - 1, z)] === FREE) return false; }
      if (WAY[w.getBlock(x, y + 1, z)] !== FREE) return false;
    }
    return true;
  }
  /** Would a friend catch the arrow? */
  private between(f: ServerPlayer, m: Mob): boolean {
    const { me } = this, dx = m.x - me.x, dz = m.z - me.z, d = hypot(dx, dz), t = ((f.x - me.x) * dx + (f.z - me.z) * dz) / d;
    return t > 0 && t < d && abs((f.x - me.x) * dz - (f.z - me.z) * dx) / d < 1.1;
  }

  private shoot(m: Mob, slot: number, flat: number, still = false): boolean {
    const { me } = this, h = me.inv.slots[slot];
    if (!h) return false;
    if (me.inv.selected !== slot && me.inv.selectedStack() !== h) { this.shield(false); me.take(slot); this.drawn = 0; }
    // Where it will be, and how much the arrow sinks on its way there.
    const t0 = flat / 2.8, mx = m.x + m.vx * t0 * 0.8, mz = m.z + m.vz * t0 * 0.8, my = m.y + m.height * 0.55, d = hypot(mx - me.x, mz - me.z), dy = my - (me.eyeY - 0.1);
    let pitch = Math.atan2(dy, d);
    for (let i = 0; i < 6; i++) { const got = drop(d, pitch); pitch += (dy - got) / max(4, d); }
    me.lookTo(Math.atan2(-(mx - me.x), -(mz - me.z)), pitch); me.yaw = Math.atan2(-(mx - me.x), -(mz - me.z)); me.pitch = pitch;
    if (!me.player.using) { me.say({ t: 'startUse', hand: 'main' }); this.drawn = 1; return true; }
    this.drawn++;
    if (still) { /* up on its pillar */ }
    else if (flat < 14 && !FLYERS.has(m.type)) this.move(-(m.x - me.x), -(m.z - me.z), 0.8);
    else this.move(-(mz - me.z) * this.side, (mx - me.x) * this.side, 0.6);
    if (this.drawn > 21) {
      const pl = me.player; pl.yaw = me.yaw; pl.pitch = pitch;
      me.say({ t: 'stopUse' }); this.drawn = 0; me.rested = 0;
    }
    return true;
  }

  /** Is this more than it can win, going by what each does to the other and how much each can take? */
  outmatched(foe: Mob): boolean {
    const { me } = this, st = me.player.stats, slot = this.weapon(foe), it = slot >= 0 ? me.inv.slots[slot] : null;
    const mine = (it ? bite(it) : 1) * 1.2 * 20 / attackStrengthDelay(it?.item, 0);
    let work = 0, pain = 0;
    for (const m of me.server.mobs.mobs.values()) {
      if (!alive(m) || m.lifeless || (m !== foe && !(m.target === me.id && hypot(m.x - me.x, m.y - me.y, m.z - me.z) < 9))) continue;
      const { defense, toughness } = me.inv.armorValue(), hit = damageAfterArmor(m.def.attack, defense, toughness);
      work += m.health / mine;
      // (Wild beasts strike hard now and then; the rest is kept off with good footwork most of the time.)
      pain += hit * 20 / m.def.attackEvery * (m.def.wild ? 1 : SHOOTERS.has(m.type) ? 0.4 : 0.25);
    }
    return pain > 0 && st.health / pain < work * (foe.def.wild ? 1.1 : 0.7);
  }
  /**
   * From one that is too strong: up on a pillar where it cannot reach, and
   * with a bow, shoot it from there; or run, where there is nothing to build
   * with or it is too close.
   */
  *escape(from: Mob, to: ServerPlayer | null, eat: () => Doing | null = () => null): Doing {
    const { me } = this, reach = Math.ceil(from.height) + (from.def.wild ? 3 : 2),
      shot = () => { for (const m of me.server.mobs.mobs.values()) if (m.target === me.id && (SHOOTERS.has(m.type) || FLYERS.has(m.type)) && alive(m)) return true; return false; },
      rubble = () => me.count((i) => RUBBLE.includes(i));
    this.rest();
    for (let turn = 0, free_ = 0; turn < 6 && alive(from); turn++) {
      // (It may lose sight for a moment and go on.)
      while (from.target !== me.id && free_ < 30) { free_++; me.lookAt(from.x, from.y + 1, from.z); yield; }
      if (from.target !== me.id) return true;
      free_ = 0;
      const d = hypot(from.x - me.x, from.z - me.z), c = me.cell();
      let free = 0; while (free < reach + 2 && WAY[me.world.getBlock(c.x, c.y + free, c.z)] === FREE) free++;
      if (d > (from.def.sprint > 5.5 ? 2 : 3.2) && rubble() >= reach && free >= reach + 2 && !shot() && WAY[me.world.getBlock(c.x, c.y - 1, c.z)] === FULL) {
        if (yield* me.go(at(c.x, c.y + reach, c.z), { dig: 'none', tries: 1, most: 300 })) {
          // (Until it has gone its way; one that lies down right under it is not waited for for ever.)
          for (let calm = 0, i = 0; i < 1800 && calm < 60 && alive(from); i++) {
            const mine = from.target === me.id, off = hypot(from.x - me.x, from.z - me.z);
            calm = mine ? (off < 20 ? 0 : calm + 1) : off > 12 ? calm + 1 : calm + 0.1;
            if (me.player.stats.health < me.player.stats.maxHealth - 1 && i % 20 === 5) { const meal = eat(); if (meal) { this.rest(); yield* meal; } }
            const arrows = this.bow >= 0;
            if (arrows && mine) this.shoot(from, this.bow, max(1, hypot(from.x - me.x, from.z - me.z)), true);
            else me.lookAt(from.x, from.y + 1, from.z);
            yield;
          }
          this.rest();
          return true;
        }
      }
      yield* this.flee(from, to);
    }
    return true;
  }

  /** Get away from whoever is near, towards a friend where that is not towards them too. */
  *flee(from: Mob, to: ServerPlayer | null): Doing {
    const { me } = this;
    this.rest();
    const toFriend = to && hypot(to.x - me.x, to.z - me.z) > 5 && (to.x - me.x) * (from.x - me.x) + (to.z - me.z) * (from.z - me.z) < 0;
    const goal = toFriend ? near(to.x, to.y, to.z, 2) : away(from.x, from.z, 22);
    return yield* me.go(goal, { dig: 'none', tries: 2, most: 4000, shun: (x, _y, z) => max(0, 6 - hypot(x - from.x, z - from.z)) * 6 });
  }
}

/** How high a full-drawn arrow is after so far, loosed at this pitch. */
function drop(d: number, pitch: number): number {
  let x = 0, y = 0, vx = Math.cos(pitch) * 3, vy = Math.sin(pitch) * 3;
  for (let i = 0; i < 80 && x < d; i++) { const k = min(1, (d - x) / max(0.01, vx)); x += vx * k; y += vy * k; vx *= 0.99; vy = vy * 0.99 - 0.05; }
  return y;
}
