import type { SoundName } from '../audio/names';
import * as B from '../world/blocks';
import { AIR, FLUID_KIND, FLUID_WATER, IS_SOLID, stBlock, stOf } from '../world/blocks';
import type { BlockData } from '../world/blockData';
import type { Kept } from './blockEntities';
import type { GameServer, ServerPlayer } from './GameServer';
import { signalFrom, wayOf } from '../world/signals';
import type { Mob } from './mobs/Mob';
import { WARDEN_HEARS, busy, isWarden, mindOf, perceives, stir } from './mobs/wardenMind';
import { mortal } from '../game/protocol';

/**
 * What hears, and what that brings (vanilla VibrationSystem, SculkSensorBlock,
 * SculkShriekerBlockEntity, WardenSpawnTracker and SculkSpreader). Whatever
 * makes a stir is told to `hear`; the word of it travels a block a tick to
 * the sensors, and to the wardens. Where there is neither, it costs nothing.
 */
type SculkData = Extract<BlockData, { kind: 'sculk' }>;
type Ear = Kept & { data: SculkData };
/** Who made it: they, and not only the place, is what a shrieker warns and a warden is angry at. */
export interface Stirrer { player?: ServerPlayer | null; mob?: Mob | null; /** Something they threw or shot. */ shot?: boolean }
interface Word { at: number; made: number; far: number; f: number; x: number; y: number; z: number; by: Stirrer }

const EAR_RANGE = 8, ACTIVE = 30, FINE_ACTIVE = 10, RESTING = 10, SHRIEK = 90, BLOOM = 8;
/** Warnings: how near one counts, how long until the next can come, how long one is remembered; at the last of them it comes. */
const WARN_RANGE = 16, WARN_PAUSE = 200, WARN_FADES = 12000, LAST_WARNING = 4, WARDEN_NEAR = 48;
export const DARK = { ticks: 260, range: 40 };

/** How a stir of each sort sounds to a comparator (vanilla VIBRATION_FREQUENCY_FOR_EVENT). */
export const STIR = { step: 1, land: 2, shoot: 3, act: 4, mount: 6, hurt: 7, eat: 8, close: 9, open: 10, change: 11, destroy: 12, place: 13, teleport: 14, die: 15, instrument: 15 } as const;
/** What is heard of it when nothing else says what it was, by the name of its sound. */
const NOISY: [RegExp, number][] = [
  [/^(entity\.(warden|breeze|wind_charge)|block\.(sculk|sculk_\w+|trial_spawner|vault|portal|fire|water|lava|campfire)|ambient|music)\./, 0],
  [/explode|thunder|\.impact$/, STIR.die], [/bucket\.empty|\.place$/, STIR.place], [/bucket\.fill/, STIR.destroy], [/\.insert|\.strip|scrape|wax|flatten|\.dye|pumpkin\.carve/, STIR.change],
  [/open|click_on|turn_on|extend|activate|primed|attach|bell\.use|note_block|flintandsteel|firecharge/, STIR.open], [/close|click_off|turn_off|contract|detach/, STIR.close],
  [/burp|\.eat|\.drink/, STIR.eat], [/arrow\.hit|\.land$/, STIR.land], [/shoot|\.throw/, STIR.shoot],
];
const known = new Map<string, number>();
/** What kinds of effects are heard as. */
const SEEN_AS: Record<string, number> = {
  doorOpen: STIR.open, doorClose: STIR.close, clickOn: STIR.open, clickOff: STIR.close, doorBang: STIR.act, doorBreak: STIR.destroy, bowShoot: STIR.shoot, crossbowShoot: STIR.shoot, eggThrow: STIR.shoot,
  arrowHit: STIR.land, thrownBreak: STIR.land, splash: STIR.land, till: STIR.change, fillWater: STIR.destroy, fillLava: STIR.destroy, emptyWater: STIR.place, emptyLava: STIR.place, ignite: STIR.place,
  extinguish: STIR.change, shearHive: STIR.mount, milk: STIR.mount, dye: STIR.mount, anvilLand: STIR.land, pickBerries: STIR.change, shelfPut: STIR.change, shelfTake: STIR.change, shelfSwap: STIR.change, equip: STIR.act, blink: STIR.teleport, carve: STIR.change, strip: STIR.change,
};

const WOOL = new Uint8Array(B.BLOCK_COUNT), SOFT = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) { if (b.name.endsWith('_wool')) WOOL[b.id] = SOFT[b.id] = 1; else if (b.name.endsWith('_carpet')) SOFT[b.id] = 1; }

/** Is there wool between two places (vanilla VibrationSystem.Listener.isOccluded)? */
export function muffled(w: GameServer['world'], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0, z1 - z0), n = Math.ceil(d * 4);
  for (let i = 0; i <= n; i++) { const k = i / (n || 1); if (WOOL[w.getBlockOr(Math.floor(x0 + (x1 - x0) * k), Math.floor(y0 + (y1 - y0) * k), Math.floor(z0 + (z1 - z0) * k), AIR)]) return true; }
  return false;
}

/** What sculk spreads into (vanilla #sculk_replaceable). */
const TAKES = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) if (/^blockbound:(stone|deepslate|tuff|granite|diorite|andesite|dirt|coarse_dirt|rooted_dirt|(?:\w+_)?grass_block|podzol|mycelium|mud|muddy_mangrove_roots|clay|gravel|sand|red_sand|sandstone|red_sandstone|terracotta|\w+_terracotta|moss_block|netherrack|basalt|smooth_basalt|soul_sand|soul_soil|crimson_nylium|warped_nylium|end_stone|calcite|dripstone_block|snow_block)$/.test(b.name)) TAKES[b.id] = 1;
/** Sculk on its way out from a catalyst: where, and how much is left of it. */
interface Growth { x: number; y: number; z: number; charge: number; wait: number; idle: number; from: Kept }
const MOST_GROWTHS = 32, KEEPS_CLEAR = 4, GROWTH_COST = 10;

export class Sculk {
  private ears: Ear[] = [];
  private coming: Ear[] = [];
  private wardens: Mob[] = [];
  private readonly words = new Map<Ear | Mob, Word>();
  private readonly growing: Growth[] = [];
  /** How far everybody has come since their last footfall. */
  private readonly paces = new WeakMap<object, { x: number; z: number; gone: number; ground: boolean }>();
  constructor(private s: GameServer) {}

  /** Is there anything here that hears? */
  get awake(): boolean { return this.ears.length > 0 || this.wardens.length > 0; }

  // --- Hearing -----------------------------------------------------------------------

  /** A sound or an effect that everybody was told of. */
  noise(name: string, x: number, y: number, z: number): void {
    if (!this.awake) return;
    let f = known.get(name);
    if (f === undefined) known.set(name, f = SEEN_AS[name] ?? NOISY.find(([r]) => r.test(name))?.[1] ?? 0);
    if (f) this.hear(f, x, y, z, { player: this.s.acting });
  }

  hear(f: number, x: number, y: number, z: number, by: Stirrer = {}): void {
    if (!this.awake || (by.mob && isWarden(by.mob)) || by.player?.gameMode === 'spectator') return;
    if (by.player?.sneaking && f <= STIR.shoot) return;
    const w = this.s.world, now = this.s.tickCount;
    for (const k of this.ears) {
      const ear = w.getBlockOr(k.x, k.y, k.z, AIR), fine = stOf(ear, 'calibrated');
      if ((stOf(ear, 'sensor') ?? fine)?.power !== 0) continue;
      const far = Math.hypot(k.x + 0.5 - x, k.y + 0.5 - y, k.z + 0.5 - z);
      // vanilla CalibratedSculkSensorBlock: it hears twice as far, and with a signal at its back only the sound of that strength.
      if (far > (fine ? 2 * EAR_RANGE : EAR_RANGE) || (fine && this.tuned(k, fine.facing, f)) || (f >= STIR.change && f <= STIR.place && far < 0.8)) continue;
      const had = this.words.get(k);
      // Of what comes in the same tick the nearest counts, and of two as near the one with the higher tone.
      if (had && (had.made !== now || had.far < far || (had.far === far && had.f >= f))) continue;
      if (muffled(w, x, y, z, k.x + 0.5, k.y + 0.5, k.z + 0.5)) continue;
      this.words.set(k, { at: now + Math.floor(far), made: now, far, f, x, y, z, by });
      this.s.fx('vibration', x, y, z, `${k.x + 0.5},${k.y + 0.5},${k.z + 0.5}`, Math.floor(far));
    }
    for (const m of this.wardens) {
      const far = Math.hypot(m.x - x, m.eyeY - y, m.z - z), mind = mindOf(m);
      if (far > WARDEN_HEARS || by.mob === m || !m.alive || busy(m) || mind.deaf > 0 || (by.player && !mortal(by.player.gameMode))) continue;
      const had = this.words.get(m);
      if (had && (had.made !== now || had.far <= far)) continue;
      if (muffled(w, x, y, z, m.x, m.eyeY, m.z)) continue;
      this.words.set(m, { at: now + Math.floor(far), made: now, far, f, x, y, z, by });
      this.s.fx('vibration', x, y, z, `${m.x.toFixed(2)},${m.eyeY.toFixed(2)},${m.z.toFixed(2)}`, Math.floor(far));
    }
  }

  /** For every block of this sort, each tick. */
  tick(k: Kept): void {
    const e = k as Ear, w = this.s.world, id = w.getBlockOr(k.x, k.y, k.z, AIR), st = B.ST_STATE[id];
    this.coming.push(e);
    if (!st || e.data.until <= 0) return;
    if (--e.data.until > 0) return;
    const mid = [k.x + 0.5, k.y + 0.5, k.z + 0.5] as const;
    if (st.kind === 'sensor' || st.kind === 'calibrated') {
      if (st.power > 0) {
        e.data.until = RESTING; e.data.heard = 0;
        this.s.redstone.sense(k.x, k.y, k.z, stBlock({ ...st, power: -1 }));
        this.s.sound('block.sculk_sensor.clicking_stop', ...mid, 1, 0.8 + this.s.rand() * 0.2);
      } else if (st.power < 0) w.setBlock(k.x, k.y, k.z, stBlock({ ...st, power: 0 }));
    } else if (st.kind === 'shrieker' && st.shrieking) {
      w.setBlock(k.x, k.y, k.z, stBlock({ ...st, shrieking: false }));
      if (st.summons && e.data.level > 0) this.answer(e);
    } else if (st.kind === 'catalyst' && st.bloom) w.setBlock(k.x, k.y, k.z, stBlock({ kind: 'catalyst', bloom: false }));
  }

  /** Once a tick, when all of them have had their turn. */
  end(): void {
    const s = this.s, now = s.tickCount;
    this.ears = this.coming; this.coming = [];
    if (now % 10 === 0 || this.wardens.length) this.wardens = [...s.mobs.mobs.values()].filter((m) => m.alive && isWarden(m));
    if (this.awake) { this.paced(); this.arrive(now); } else this.words.clear();
    if (this.growing.length) this.grow();
  }

  private arrive(now: number): void {
    for (const [who, v] of [...this.words]) {
      if (v.at > now) continue;
      this.words.delete(who);
      if ('data' in who) { if (this.s.blockEntities.keptAt(who.x, who.y, who.z) === who) this.click(who, v); } else this.told(who, v);
    }
  }
  private told(m: Mob, v: Word): void {
    if (!m.alive) return;
    const p = v.by.player, o = v.by.mob;
    this.s.sound('entity.warden.tendril_clicks', m.x, m.eyeY, m.z, 5);
    perceives(m, { x: v.x, y: v.y, z: v.z }, p && !p.stats.dead ? p.id : o?.alive ? `mob:${o.id}` : null, !!v.by.shot);
  }

  /** Is this not the sound it is set to? (The signal comes in at the side it faces away from.) */
  private tuned(k: Ear, facing: B.Horizontal, f: number): boolean {
    const [dx, dz] = B.FACING_STEP[facing], want = signalFrom(this.s.redstone, k.x - dx, k.y, k.z - dz, wayOf(facing) ^ 1);
    return want > 0 && want !== f;
  }

  /** A sensor has heard something (vanilla SculkSensorBlock.activate). */
  private click(k: Ear, v: Word): void {
    const id = this.s.world.getBlock(k.x, k.y, k.z), st = stOf(id, 'sensor') ?? stOf(id, 'calibrated'), fine = st?.kind === 'calibrated';
    if (st?.power !== 0) return;
    const power = Math.max(1, 15 - Math.floor(v.far / (fine ? 2 * EAR_RANGE : EAR_RANGE) * 15));
    k.data.heard = v.f; k.data.until = fine ? FINE_ACTIVE : ACTIVE;
    this.s.redstone.sense(k.x, k.y, k.z, stBlock({ ...st, power }));
    this.s.blockEntities.markDirty(k);
    this.s.sound('block.sculk_sensor.clicking', k.x + 0.5, k.y + 0.5, k.z + 0.5, 1, 0.8 + this.s.rand() * 0.2);
    // What clicks is heard by the shriekers about, and they ask who it was.
    const p = v.by.player;
    if (p) for (const o of this.ears) if (o !== k && Math.hypot(o.x - k.x, o.y - k.y, o.z - k.z) <= EAR_RANGE && stOf(this.s.world.getBlock(o.x, o.y, o.z), 'shrieker')) this.shriek(o, p);
  }

  /** Who walks, and who comes down (vanilla: a footfall every one and two thirds of a block). */
  private paced(): void {
    const s = this.s;
    const pace = (o: { x: number; y: number; z: number; onGround: boolean }, wet: boolean, by: Stirrer) => {
      let g = this.paces.get(o);
      if (!g) { this.paces.set(o, { x: o.x, z: o.z, gone: 0, ground: o.onGround }); return; }
      const d = Math.hypot(o.x - g.x, o.z - g.z), fell = o.onGround && !g.ground;
      g.x = o.x; g.z = o.z; g.ground = o.onGround;
      if (d > 4) { g.gone = 0; return; }
      if (o.onGround || wet) g.gone += d * 0.6;
      const under = s.world.getBlockOr(Math.floor(o.x), Math.floor(o.y - 0.02), Math.floor(o.z), AIR);
      // Right on top of one, creeping does not help.
      if (o.onGround && (d > 0.003 || fell)) {
        const st = B.ST_STATE[under];
        if ((st?.kind === 'sensor' || st?.kind === 'calibrated') && st.power === 0 && !(by.mob && isWarden(by.mob))) this.trodden(Math.floor(o.x), Math.floor(o.y - 0.02), Math.floor(o.z), o, by);
        else if (st?.kind === 'shrieker' && by.player && !st.shrieking) { const k = s.blockEntities.keptAt(Math.floor(o.x), Math.floor(o.y - 0.02), Math.floor(o.z)); if (k) this.shriek(k as Ear, by.player); }
      }
      if (SOFT[under] || SOFT[s.world.getBlockOr(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z), AIR)]) { if (g.gone >= 1) g.gone = 0; return; }
      if (fell) this.hear(STIR.land, o.x, o.y, o.z, by);
      if (g.gone >= 1) { g.gone = 0; this.hear(STIR.step, o.x, o.y, o.z, by); }
    };
    for (const p of s.players.values()) if (!p.stats.dead && !p.flying && p.riding === null && p.gameMode !== 'spectator') pace(p, false, { player: p });
    for (const m of s.mobs.mobs.values()) if (m.alive && !m.vehicle && !isWarden(m) && !m.craft && !m.cart) pace(m, m.inWater, { mob: m, player: m.riders.length ? s.players.get(m.riders[0]) : null });
  }
  private trodden(x: number, y: number, z: number, o: { x: number; y: number; z: number }, by: Stirrer): void {
    const k = this.s.blockEntities.keptAt(x, y, z);
    if (k?.data.kind === 'sculk' && !this.words.has(k as Ear)) this.click(k as Ear, { at: 0, made: 0, far: 0.5, f: STIR.step, x: o.x, y: o.y, z: o.z, by });
  }

  // --- Shriekers -------------------------------------------------------------------------

  /** vanilla SculkShriekerBlockEntity.tryShriek: one that can call something does so only when that is a new warning. */
  private shriek(k: Ear, p: ServerPlayer): void {
    const s = this.s, st = stOf(s.world.getBlock(k.x, k.y, k.z), 'shrieker');
    if (!st || st.shrieking || p.stats.dead) return;
    let level = 0;
    if (st.summons && s.difficulty !== 'peaceful') { level = this.warn(k, p); if (!level) return; }
    k.data.level = level; k.data.until = SHRIEK;
    s.world.setBlock(k.x, k.y, k.z, stBlock({ ...st, shrieking: true }));
    s.blockEntities.markDirty(k);
    s.sound('block.sculk_shrieker.shriek', k.x + 0.5, k.y + 0.5, k.z + 0.5, 2, 0.6 + s.rand() * 0.4);
    s.fx('shriek', k.x + 0.5, k.y + 0.6, k.z + 0.5);
  }
  /** One more warning for everybody about; 0: not now. */
  private warn(k: Ear, by: ServerPlayer): number {
    const near = (o: { x: number; y: number; z: number }, r: number) => (o.x - k.x - 0.5) ** 2 + (o.y - k.y - 0.5) ** 2 + (o.z - k.z - 0.5) ** 2 < r * r;
    if (this.wardens.some((m) => near(m, WARDEN_NEAR))) return 0;
    const all = [...this.s.players.values()].filter((o) => o === by || (!o.stats.dead && o.gameMode !== 'spectator' && near(o, WARN_RANGE)));
    if (all.some((o) => o.stats.warned.wait > 0)) return 0;
    const level = Math.min(LAST_WARNING, Math.max(...all.map((o) => o.stats.warned.level)) + 1);
    for (const o of all) o.stats.warned = { level, ago: 0, wait: WARN_PAUSE };
    return level;
  }
  /** Warnings are forgotten in time. */
  static forget(p: ServerPlayer): void {
    const w = p.stats.warned;
    if (w.wait > 0) w.wait--;
    if (w.level > 0 && ++w.ago >= WARN_FADES) { w.level--; w.ago = 0; }
  }

  /** What comes back when it has shrieked: something stirs far off, nearer each time, and then it is there (vanilla tryRespond). */
  private answer(k: Ear): void {
    const s = this.s, level = k.data.level, mid = [k.x + 0.5, k.y + 0.5, k.z + 0.5] as const;
    if (level < LAST_WARNING || !this.call(k)) {
      const a = s.rand() * Math.PI * 2, far = 10 - 2 * level, names: SoundName[] = ['entity.warden.ambient', 'entity.warden.listening', 'entity.warden.agitated', 'entity.warden.angry'];
      s.sound(names[Math.min(3, level - 1)], mid[0] + Math.sin(a) * far, mid[1], mid[2] + Math.cos(a) * far, 5);
    }
    this.darken(...mid, DARK.range);
    k.data.level = 0;
  }
  /** Darkness for whoever is near (vanilla Warden.applyDarknessAround). */
  darken(x: number, y: number, z: number, range: number): void {
    for (const p of this.s.players.values()) if (mortal(p.gameMode) && !p.stats.dead && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < range * range) {
      const had = p.stats.effects.get('darkness');
      if (!had || had.duration < DARK.ticks - 60) p.stats.addEffect('darkness', DARK.ticks, 0);
    }
  }
  /** It climbs out of the ground near by, where there is room (vanilla SpawnUtil.trySpawnMob: 20 tries, 5 aside, 6 up and down). */
  private call(k: Kept): boolean {
    const s = this.s, w = s.world;
    if (!s.gamerules.get('spawn_wardens')) return false;
    for (let i = 0; i < 20; i++) {
      const x = k.x + Math.floor(s.rand() * 11) - 5, z = k.z + Math.floor(s.rand() * 11) - 5;
      for (let y = k.y + 6; y >= k.y - 6; y--) {
        // A full floor, and room for all of it.
        if (B.COLLISION[w.getBlockOr(x, y - 1, z, AIR) * 6 + 4] !== 1) continue;
        let room = true;
        for (let h = 0; h < 3 && room; h++) { const id = w.getBlockOr(x, y + h, z, B.BEDROCK); room = Number.isNaN(B.COLLISION[id * 6]) && !FLUID_KIND[id]; }
        if (!room) continue;
        const m = s.mobs.spawnFinalized('warden', x + 0.5, y, z + 0.5, s.rand() * Math.PI * 2, 'command');
        m.persistent = true;
        stir(m, 'emerge');
        this.wardens.push(m);
        return true;
      }
    }
    return false;
  }

  // --- Catalysts ---------------------------------------------------------------------------

  /** Something died: what it knew goes into the ground if a catalyst is near, and does not lie about (vanilla SculkCatalystBlockEntity). */
  died(m: { x: number; y: number; z: number }, xp: number): boolean {
    let best: Ear | null = null, near = EAR_RANGE;
    for (const k of this.ears) {
      const d = Math.hypot(k.x + 0.5 - m.x, k.y + 0.5 - m.y, k.z + 0.5 - m.z);
      if (d <= near && stOf(this.s.world.getBlockOr(k.x, k.y, k.z, AIR), 'catalyst')) { best = k; near = d; }
    }
    if (!best) return false;
    this.s.world.setBlock(best.x, best.y, best.z, stBlock({ kind: 'catalyst', bloom: true }));
    best.data.until = BLOOM;
    this.s.sound('block.sculk_catalyst.bloom', best.x + 0.5, best.y + 0.5, best.z + 0.5, 2, 0.6 + this.s.rand() * 0.4);
    this.s.fx('sculkSoul', best.x + 0.5, best.y + 1.1, best.z + 0.5);
    const y = Math.floor(m.y + 0.5) - 1;
    for (let left = xp; left > 0 && this.growing.length < MOST_GROWTHS; left -= 1000) this.growing.push({ x: Math.floor(m.x), y, z: Math.floor(m.z), charge: Math.min(1000, left), wait: 1, idle: 0, from: best });
    return true;
  }

  private bare(x: number, y: number, z: number): boolean {
    const w = this.s.world;
    for (let d = 0; d < 6; d++) { const id = w.getBlockOr(x + DX[d], y + DY[d], z + DZ[d], 1); if (!IS_SOLID[id]) return true; }
    return false;
  }
  private grow(): void {
    const s = this.s, w = s.world, r = () => s.rand(), roll = (n: number) => Math.floor(r() * n);
    for (let i = this.growing.length - 1; i >= 0; i--) {
      const g = this.growing[i];
      if (g.wait-- > 0) continue;
      g.wait = 0;
      const id = w.getBlockOr(g.x, g.y, g.z, AIR);
      if (id === AIR && !w.isLoadedAt(g.x, g.z)) { this.growing.splice(i, 1); continue; }
      const close = Math.hypot(g.x - g.from.x, g.y - g.from.y, g.z - g.from.z) < KEEPS_CLEAR;
      if (TAKES[id]) {
        if (this.bare(g.x, g.y, g.z) && s.mayChange(g.x, g.y, g.z)) {
          w.setBlock(g.x, g.y, g.z, B.SCULK);
          g.charge--; g.idle = 0;
          s.sound('block.sculk.spread', g.x + 0.5, g.y + 0.5, g.z + 0.5, 0.6, 0.9 + r() * 0.2);
          s.fx('sculkCharge', g.x + 0.5, g.y + 1, g.z + 0.5);
          this.veins(g.x, g.y, g.z);
        }
      } else if (id === B.SCULK && roll(10) === 0) {
        const above = w.getBlockOr(g.x, g.y + 1, g.z, 1);
        if (!close && g.charge >= GROWTH_COST && (above === AIR || stOf(above, 'sculk_vein') || FLUID_KIND[above] === FLUID_WATER) && this.thin(g.x, g.y, g.z)) {
          if (roll(GROWTH_COST) < g.charge) { w.setBlock(g.x, g.y + 1, g.z, roll(11) === 0 ? stBlock({ kind: 'shrieker', shrieking: false, summons: false }) : stBlock({ kind: 'sensor', power: 0 })); s.sound('block.sculk.place', g.x + 0.5, g.y + 1.5, g.z + 0.5); g.charge -= GROWTH_COST; }
        } else if (roll(5) === 0) g.charge -= close ? 1 : Math.max(1, Math.floor(g.charge / 20));
      }
      if (g.charge <= 0) { this.growing.splice(i, 1); continue; }
      // On to a cell beside it, not across a corner, that is sculk or can become it, and where there is air.
      const from = roll(NEARBY.length);
      let moved = false, any: readonly [number, number, number] | null = null;
      for (let n = 0; n < NEARBY.length; n++) {
        const c = NEARBY[(from + n) % NEARBY.length], to = w.getBlockOr(g.x + c[0], g.y + c[1], g.z + c[2], AIR);
        if ((!TAKES[to] && to !== B.SCULK) || !this.bare(g.x + c[0], g.y + c[1], g.z + c[2])) continue;
        // (New ground before old.)
        if (TAKES[to]) { any = c; break; }
        any ??= c;
      }
      if (any) { g.x += any[0]; g.y += any[1]; g.z += any[2]; moved = true; g.wait = 1; }
      if (!moved && ++g.idle > 20) this.growing.splice(i, 1);
      else if (moved && ++g.idle > 400) this.growing.splice(i, 1);
    }
  }
  /** Not more than two of what grows on it close together. */
  private thin(x: number, y: number, z: number): boolean {
    let n = 0;
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = 0; dy <= 2; dy++) { const k = B.ST_STATE[this.s.world.getBlockOr(x + dx, y + dy, z + dz, AIR)]?.kind; if ((k === 'sensor' || k === 'calibrated' || k === 'shrieker') && ++n > 2) return false; }
    return true;
  }
  /** Its edge creeps out over what lies beside it. */
  private veins(x: number, y: number, z: number): void {
    const w = this.s.world;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const id = w.getBlockOr(x + dx, y, z + dz, AIR), above = w.getBlockOr(x + dx, y + 1, z + dz, 1);
      if (TAKES[id] && above === AIR && this.s.rand() < 0.5) w.setBlock(x + dx, y + 1, z + dz, stBlock({ kind: 'sculk_vein', side: 'down' }));
    }
  }
}
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];
/** The cells about one, without those across a corner. */
const NEARBY: (readonly [number, number, number])[] = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const n = Math.abs(x) + Math.abs(y) + Math.abs(z); if (n === 1 || n === 2) NEARBY.push([x, y, z]); }
