import type { BlockData } from '../world/blockData';
import { ST_STATE, stBlock, type SpawnerMode, type VaultMode } from '../world/blocks';
import type { SoundName } from '../audio/names';
import type { ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { eyeHeight } from '../player/physics';
import { MOBS, MOB_TYPES, type EquipSlot, type MobType } from '../mobs/defs';
import { clipBlocks } from './arrows';
import type { Kept } from './blockEntities';
import type { GameServer, ServerPlayer } from './GameServer';
import { rollLoot } from './loot';
import type { Mob } from './mobs/Mob';

/**
 * Trial spawners and vaults (vanilla TrialSpawner, VaultBlockEntity).
 *
 * A trial spawner notices who comes near and counts them once each: the more
 * there are, the more it sends out. When all it sent is beaten it gives one
 * reward for everyone it counted, and rests for half an hour. A vault opens
 * once for each player, with a key.
 */
export type TrialData = Extract<BlockData, { kind: 'trial' }>;
export type VaultData = Extract<BlockData, { kind: 'vault' }>;

interface Setup { total: number; more: number; atOnce: number; moreAtOnce: number; every: number }
const DEFAULT: Setup = { total: 6, more: 2, atOnce: 2, moreAtOnce: 1, every: 40 };
const COMMON: Setup = { ...DEFAULT, atOnce: 3, moreAtOnce: 0.5, every: 20 };
/** vanilla data/minecraft/trial_spawner/trial_chamber: what each sends out, plain and ominous. */
export function setupOf(mob: string, ominous: boolean): Setup {
  if (mob === 'breeze') return ominous ? { total: 4, more: 1, atOnce: 2, moreAtOnce: 0.5, every: 20 } : { total: 2, more: 1, atOnce: 1, moreAtOnce: 0.5, every: 20 };
  if (ominous && (mob === 'spider' || mob === 'cave_spider')) return { ...COMMON, atOnce: 4, total: 12 };
  return COMMON;
}
/** Blocks: how near a player starts it, how far about it mobs come out, and how far off they no longer count; how near one wakes a vault, and how far away it sleeps again. */
export const TRIAL_RANGE = 14, TRIAL_SPREAD = 4, TRIAL_LEASH = 47, VAULT_WAKES = 4, VAULT_SLEEPS = 4.5;
/** Ticks: it rests, waits before its first mob, before it opens, between rewards; between the things an ominous one drops. */
export const TRIAL_REST = 36000, FIRST_WAIT = 40, OPENS_AFTER = 40, REWARD_EVERY = 30, OMEN_EVERY = 160;
/** Bad Omen turns into Trial Omen: 15 minutes for each of its levels. */
export const TRIAL_OMEN_TICKS = 18000;
/** A vault remembers this many players (vanilla). */
const REMEMBERS = 128;

type Bare<S> = S extends `block.${infer N}` ? N : never;
type Said = Bare<Extract<SoundName, `block.trial_spawner.${string}` | `block.vault.${string}`>>;
/** What an ominous spawner is about to drop on someone. */
interface Falling { x: number; y: number; z: number; at: number; item: ItemStack; world: string }

const seen = (s: GameServer, x: number, y: number, z: number, tx: number, ty: number, tz: number): boolean => {
  // From the middle of the block, which does not stand in its own way: out of it first.
  const dx = tx - x, dy = ty - y, dz = tz - z, k = 0.87 / Math.max(1e-6, Math.hypot(dx, dy, dz));
  return k >= 1 || clipBlocks(s.world, x + dx * k, y + dy * k, z + dz * k, dx * (1 - k), dy * (1 - k), dz * (1 - k)) === null;
};

export class Trials {
  private falling: Falling[] = [];
  constructor(private s: GameServer) {}
  private get now(): number { return this.s.sim.time.game; }
  private save(k: Kept): void { this.s.blockEntities.markDirty(k); }

  tick(k: Kept): void {
    if (k.data.kind === 'trial') this.trial(k, k.data); else if (k.data.kind === 'vault') this.vault(k, k.data);
  }
  /** What an ominous spawner let hang in the air comes down. */
  settle(): void {
    if (!this.falling.length) return;
    const { s } = this;
    this.falling = this.falling.filter((f) => {
      if (f.at > this.now) { if (f.at - this.now === 36) s.sound('block.trial_spawner.about_to_spawn_item', f.x, f.y, f.z); if ((f.at - this.now) % 4 === 0) s.fx('omen', f.x, f.y, f.z, f.item.item); return true; }
      if (!s.world.isLoadedAt(f.x, f.z)) return false;
      this.drop(f);
      return false;
    });
  }

  // --- Trial spawners ----------------------------------------------------------------------------

  /** Those near enough who take part; `sees`: only the ones it has in sight. */
  private near(k: Kept, r: number, sees: boolean): ServerPlayer[] {
    const x = k.x + 0.5, y = k.y + 0.5, z = k.z + 0.5, out: ServerPlayer[] = [];
    for (const p of this.s.players.values()) {
      if (p.stats.dead || p.gameMode === 'creative' || p.gameMode === 'spectator') continue;
      const ey = p.y + eyeHeight(p.sneaking, p.prone);
      if ((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < r * r && (!sees || seen(this.s, x, y, z, p.x, ey, p.z))) out.push(p);
    }
    return out;
  }
  private set(k: Kept, mode: SpawnerMode, ominous: boolean): void { this.s.world.setBlock(k.x, k.y, k.z, stBlock({ kind: 'trial_spawner', mode, ominous })); this.save(k); }
  private say(k: Kept, name: Said, volume = 1): void { this.s.sound(`block.${name}`, k.x + 0.5, k.y + 0.5, k.z + 0.5, volume, 0.9 + this.s.rand() * 0.2); }

  /** Its mobs that are still about. */
  private *own(k: Kept): Generator<Mob> {
    const id = `${k.x},${k.y},${k.z}`;
    for (const m of this.s.mobs.mobs.values()) if (m.trial === id && m.alive && (m.x - k.x - 0.5) ** 2 + (m.y - k.y) ** 2 + (m.z - k.z - 0.5) ** 2 <= TRIAL_LEASH ** 2) yield m;
  }

  /** Count those who have come (vanilla tryDetectPlayers); says whether there was anyone new. */
  private detect(k: Kept, d: TrialData, mode: SpawnerMode, ominous: boolean): boolean {
    if ((this.now + k.x * 7 + k.z * 13) % 20 !== 0 || (mode === 'cooldown' && ominous)) return false;
    const here = this.near(k, TRIAL_RANGE, d.players.length === 0);
    let turned = false;
    if (!ominous) for (const p of here) {
      const bad = p.stats.effects.get('bad_omen');
      if (!bad && !p.stats.effects.has('trial_omen')) continue;
      if (bad) { p.stats.removeEffect('bad_omen'); p.stats.addEffect('trial_omen', TRIAL_OMEN_TICKS * (bad.amplifier + 1), 0); }
      turned = true;
      break;
    }
    if (turned) this.turnOminous(k, d, mode);
    if (mode === 'cooldown' && !turned) return false;
    const fresh = here.filter((p) => !d.players.includes(p.id));
    if (!fresh.length) return turned;
    d.players.push(...fresh.map((p) => p.id));
    d.next = Math.max(d.next, this.now + FIRST_WAIT);
    this.save(k);
    if (!turned) { this.say(k, 'trial_spawner.detect_player'); this.s.fx('trialNotice', k.x + 0.5, k.y + 0.5, k.z + 0.5, ominous ? 'ominous' : undefined, d.players.length); }
    return true;
  }

  /** Someone with an omen upon them came: what it sent is gone, and it all begins anew, harder. */
  private turnOminous(k: Kept, d: TrialData, mode: SpawnerMode): void {
    for (const m of [...this.own(k)]) { this.s.mobs.vanish(m); }
    d.spawned = 0; d.players = []; d.table = ''; d.until = 0;
    d.next = this.now + FIRST_WAIT;
    this.set(k, mode, true);
    this.say(k, 'trial_spawner.ominous_activate');
    this.s.fx('trialNotice', k.x + 0.5, k.y + 0.5, k.z + 0.5, 'ominous', 4);
  }

  private trial(k: Kept, d: TrialData): void {
    const s = this.s, st = ST_STATE[s.world.getBlockOr(k.x, k.y, k.z, 0)];
    if (st?.kind !== 'trial_spawner') return;
    const { mode, ominous } = st, may = s.difficulty !== 'peaceful' && s.gamerules.get('spawner_blocks_work') && s.gamerules.get('spawn_mobs');
    if (!d.mob) { if (mode !== 'inactive') this.set(k, 'inactive', ominous); return; }
    switch (mode) {
      case 'inactive': this.set(k, 'waiting', ominous); return;
      case 'waiting':
        if (!may) { if (d.players.length || d.spawned) { d.players = []; d.spawned = 0; d.next = 0; this.save(k); } return; }
        this.detect(k, d, mode, ominous);
        if (d.players.length) { const o = ST_STATE[s.world.getBlock(k.x, k.y, k.z)] as { ominous: boolean }; this.set(k, 'active', o.ominous); }
        return;
      case 'active': {
        if (d.until) { // all of them are beaten; it opens in a moment
          if (this.now < d.until) return;
          this.say(k, 'trial_spawner.open_shutter');
          d.until = this.now + REWARD_EVERY;
          this.set(k, 'ejecting', ominous);
          return;
        }
        if (!may) { d.players = []; d.spawned = 0; d.next = 0; this.set(k, 'waiting', ominous); return; }
        if (this.detect(k, d, mode, ominous) && !ominous && (ST_STATE[s.world.getBlock(k.x, k.y, k.z)] as { ominous: boolean }).ominous) return;
        const c = setupOf(d.mob, ominous), others = Math.max(0, d.players.length - 1), total = Math.floor(c.total + c.more * others), atOnce = Math.floor(c.atOnce + c.moreAtOnce * others);
        if (ominous && this.now % OMEN_EVERY === 0) this.omen(k, d);
        if (d.spawned >= total) {
          if (!this.own(k).next().done) return;
          d.until = this.now + OPENS_AFTER;
          d.spawned = 0; d.next = 0;
          this.save(k);
          return;
        }
        if (this.now < d.next) return;
        let alive = 0;
        for (const _ of this.own(k)) alive++;
        if (alive < atOnce && this.send(k, d, ominous)) { d.spawned++; d.next = this.now + c.every; this.save(k); }
        return;
      }
      case 'ejecting': {
        if (this.now < d.until) return;
        if (d.players.length) {
          // One roll for everyone it counted, all of the same kind.
          d.table ||= ominous ? (s.rand() < 0.3 ? 'ominous_spawner_key' : 'ominous_spawner_consumables') : s.rand() < 0.5 ? 'spawner_key' : 'spawner_consumables';
          d.players.shift();
          for (const it of rollLoot(d.table, Math.floor(s.rand() * 2 ** 31))) this.eject(k, it);
          this.say(k, 'trial_spawner.eject_item');
          s.fx('eject', k.x + 0.5, k.y + 1.1, k.z + 0.5, ominous ? 'ominous' : undefined);
          d.until = this.now + REWARD_EVERY;
          this.save(k);
          return;
        }
        this.say(k, 'trial_spawner.close_shutter');
        d.table = '';
        d.until = this.now + TRIAL_REST - OPENS_AFTER;
        this.set(k, 'cooldown', ominous);
        return;
      }
      case 'cooldown':
        if (may && this.detect(k, d, mode, ominous) && d.players.length) { d.spawned = 0; d.until = 0; this.set(k, 'active', true); return; }
        if (this.now >= d.until) { d.until = 0; d.next = 0; d.spawned = 0; d.players = []; this.set(k, 'waiting', false); }
        return;
    }
  }

  /** Upwards out of the block, for whoever is there to take (vanilla DefaultDispenseItemBehavior.spawnItem). */
  private eject(k: Kept, it: ItemStack): void {
    const r = this.s.rand, wide = () => (r() - r()) * 0.0172275 * 2;
    this.s.entities.spawnItem(k.x + 0.5, k.y + 1.2, k.z + 0.5, it, [wide(), 0.2 + r() * 0.1, wide()]);
  }

  /** One more of its mobs, somewhere about it that it can see (vanilla TrialSpawner.spawnMob). */
  private send(k: Kept, d: TrialData, ominous: boolean): boolean {
    const s = this.s, r = s.rand, baby = d.mob.startsWith('baby_'), type = (baby ? d.mob.slice(5) : d.mob) as MobType;
    if (!(MOB_TYPES as readonly string[]).includes(type)) return false;
    const x = k.x + 0.5 + (r() - r()) * TRIAL_SPREAD, y = k.y + Math.floor(r() * 3) - 1, z = k.z + 0.5 + (r() - r()) * TRIAL_SPREAD;
    if (!s.world.isLoadedAt(x, z) || !s.mobs.roomFor(type, x, y, z) || !seen(s, k.x + 0.5, k.y + 0.5, k.z + 0.5, x, y + MOBS[type].height / 2, z)) return false;
    const m = s.mobs.spawnFinalized(type, x, y, z, r() * Math.PI * 2, 'spawner');
    if (baby) m.setGrowAge(-24000);
    m.trial = `${k.x},${k.y},${k.z}`;
    m.persistent = true;
    if (ominous) this.arm(m, type);
    s.mobEvent(m, 'poof');
    this.say(k, 'trial_spawner.spawn_mob');
    s.fx('trialSpawn', k.x + 0.5, k.y + 0.5, k.z + 0.5, ominous ? 'ominous' : undefined);
    s.fx('trialSpawn', x, y + 0.5, z, ominous ? 'ominous' : undefined);
    return true;
  }

  /** What the mobs of an ominous trial wear and hold, which is never left behind (vanilla equipment/trial_chamber*). */
  private arm(m: Mob, type: MobType): void {
    const ranged = type === 'skeleton' || type === 'stray' || type === 'bogged' || type === 'parched', melee = type === 'zombie' || type === 'husk' || type === 'drowned';
    if (!ranged && !melee) return;
    const r = this.s.rand, i = r() * 7, [metal, pattern] = i < 4 ? ['chainmail', 'bolt'] : i < 6 ? ['iron', 'flow'] : ['diamond', 'flow'];
    const put = (slot: EquipSlot, st: ItemStack) => { m.setEquip(slot, st); m.dropChances[slot] = 0; };
    const ench = { fire_protection: 4, projectile_protection: 4, protection: 4 }, trim = { pattern, material: 'copper' };
    if (r() < 0.5) put('head', { item: `blockbound:${metal}_helmet`, count: 1, ench, trim });
    if (r() < 0.5) put('chest', { item: `blockbound:${metal}_chestplate`, count: 1, ench: { ...ench }, trim: { ...trim } });
    const j = r();
    if (ranged) put('mainhand', { item: 'blockbound:bow', count: 1, ...(j < 0.5 ? {} : { ench: j < 0.75 ? { power: 1 } : { punch: 1 } }) });
    else put('mainhand', j * 7 < 6 ? { item: 'blockbound:iron_sword', count: 1, ...(j * 7 < 4 ? {} : { ench: j * 7 < 5 ? { sharpness: 1 } : { knockback: 1 } }) } : { item: 'blockbound:diamond_sword', count: 1 });
  }

  /** Something bad gathers in the air over someone who takes part, or over one of its mobs (vanilla OminousItemSpawner). */
  private omen(k: Kept, d: TrialData): void {
    const s = this.s, r = s.rand, players = d.players.map((id) => s.players.get(id)).filter((p): p is ServerPlayer => !!p && !p.stats.dead && Math.hypot(p.x - k.x, p.y - k.y, p.z - k.z) <= TRIAL_LEASH), mobs = [...this.own(k)];
    const item = rollLoot('spawner_items_to_drop_when_ominous', Math.floor(r() * 2 ** 31));
    const over = (r() < 0.5 && mobs.length) || !players.length ? mobs[Math.floor(r() * mobs.length)] : players[Math.floor(r() * players.length)];
    if (!over || !item.length) return;
    // As high over their head as there is room, up to a few blocks.
    const y0 = over.y + ('inventory' in over ? 1.8 : over.height), up = 2 + r() * 3, hit = clipBlocks(s.world, over.x, y0, over.z, 0, up, 0), y = y0 + (hit ? Math.max(0, up * hit.t - 0.3) : up);
    this.falling.push({ x: over.x, y, z: over.z, at: this.now + 60 + Math.floor(r() * 61), item: { ...item[Math.floor(r() * item.length)] }, world: '' });
  }
  private drop(f: Falling): void {
    const s = this.s, name = f.item.item.slice(11), e = s.entities;
    s.sound('block.trial_spawner.spawn_item', f.x, f.y, f.z);
    s.fx('omen', f.x, f.y, f.z, f.item.item, 3);
    if (/arrow$/.test(name)) { const a = e.spawnArrow(f.x, f.y, f.z); a.as(f.item.item); a.pickup = 'disallowed'; a.shoot(0, -1, 0, 1.1, 6, s.rand); return; }
    const t = e.spawnThrown(f.item.item, f.x, f.y, f.z);
    if (name === 'wind_charge') { t.fireball = 'wind'; t.vy = -1; }
    else if (name === 'fire_charge') { t.fireball = 'small'; t.vy = -0.1; }
    else if (getItem(f.item.item)?.splash) t.vy = -0.1;
  }

  // --- Vaults ------------------------------------------------------------------------------------

  private mode(k: Kept, mode: VaultMode): void {
    const st = ST_STATE[this.s.world.getBlock(k.x, k.y, k.z)];
    if (st?.kind === 'vault' && st.mode !== mode) this.s.world.setBlock(k.x, k.y, k.z, stBlock({ ...st, mode }));
  }
  private lootOf(ominous: boolean): ItemStack[] { return rollLoot(ominous ? 'trial_reward_ominous' : 'trial_reward', Math.floor(this.s.rand() * 2 ** 31)); }

  private vault(k: Kept, d: VaultData): void {
    const st = ST_STATE[this.s.world.getBlockOr(k.x, k.y, k.z, 0)];
    if (st?.kind !== 'vault') return;
    if (st.mode === 'inactive' || st.mode === 'active') {
      if ((this.now + k.x * 7 + k.z * 13) % 20 !== 0) return;
      const awake = this.near(k, st.mode === 'inactive' ? VAULT_WAKES : VAULT_SLEEPS, true).some((p) => !d.given.includes(p.id));
      if (awake !== (st.mode === 'active')) { this.mode(k, awake ? 'active' : 'inactive'); this.say(k, awake ? 'vault.activate' : 'vault.deactivate'); }
      const show = awake ? this.lootOf(st.ominous)[0]?.item ?? null : null;
      if (show !== d.show) { d.show = show; this.s.blockEntities.changed(k); }
      return;
    }
    if (this.now < d.until) return;
    if (st.mode === 'unlocking') { this.say(k, 'vault.open_shutter'); this.mode(k, 'ejecting'); d.until = this.now + 20; this.save(k); return; }
    const next = d.out.pop();
    if (next) {
      this.eject(k, next);
      this.say(k, 'vault.eject_item');
      this.s.fx('eject', k.x + 0.5, k.y + 1.1, k.z + 0.5, st.ominous ? 'ominous' : undefined);
      d.show = d.out[d.out.length - 1]?.item ?? null;
      d.until = this.now + 20;
      this.s.blockEntities.changed(k);
      return;
    }
    this.say(k, 'vault.close_shutter');
    this.mode(k, 'inactive');
  }

  /** A key is put in (vanilla VaultBlockEntity.Server.tryInsertKey): once for each player. */
  unlock(p: ServerPlayer, x: number, y: number, z: number, held: ItemStack | null): boolean {
    const s = this.s, st = ST_STATE[s.world.getBlock(x, y, z)], k = s.blockEntities.keptAt(x, y, z);
    if (st?.kind !== 'vault' || k?.data.kind !== 'vault') return false;
    if (st.mode !== 'active' || !held) return false;
    const d = k.data;
    if (held.item !== `blockbound:${st.ominous ? 'ominous_' : ''}trial_key`) {
      if (!/trial_key$/.test(held.item)) return false;
      this.say(k, 'vault.insert_item_fail');
      return true;
    }
    if (d.given.includes(p.id)) { this.say(k, 'vault.insert_item_fail', 0.8); return true; }
    if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); s.markInv(p); }
    d.given.push(p.id);
    if (d.given.length > REMEMBERS) d.given.shift();
    d.out = this.lootOf(st.ominous);
    d.show = d.out[d.out.length - 1]?.item ?? null;
    d.until = this.now + 14;
    this.mode(k, 'unlocking');
    this.say(k, 'vault.insert_item');
    s.blockEntities.changed(k);
    return true;
  }
}
