import { Lecterns } from './lecterns';
import { potionItem } from '../inventory/potions';
import * as B from '../world/blocks';
import { AIR, getBlock } from '../world/blocks';
import { acrossOf, cleanLine, seesFront, shelfSlot, written, type BlockData, type SignSide } from '../world/blockData';
import { blockAnswers, cooksOver, itemWorks } from '../world/uses';
import { IS_SOLID } from '../world/blocks';
import { copyStack, type Hand, type ItemStack } from '../inventory/Inventory';
import { OPPOSITE, lookOf } from './placement';
import { discOf } from '../inventory/discs';
import type { GameServer, ServerPlayer } from './GameServer';
import { RestUses } from './restUses';
import { StructureUses } from './structureUses';
import { Trials } from './trials';
import { Sculk } from './sculk';

/** Ticks food takes over a campfire (vanilla campfire recipes), and how fast it cools when the fire is out. */
export const CAMPFIRE_TICKS = 600;
const COOLING = 2;
/** How far from a sign its writer may be (vanilla: the reach and four blocks). */
const WRITING_RANGE = 8;

/**
 * What using the blocks of Stage 8.5 does: writing, dyeing and waxing signs,
 * putting things on shelves and over campfires, stripping logs, carving
 * pumpkins, setting a compass by a lodestone, playing discs. Everything is
 * decided here, on the server; clients are told what the block then shows.
 */
export class BlockUses {
  /** Who is writing on which sign. */
  private writing = new Map<string, { player: string; x: number; y: number; z: number; front: boolean }>();

  /** What the blocks of the structures do. */
  readonly more: StructureUses;
  /** What cakes, bookshelves one can take from, crafters, beacons, cauldrons and lightning rods do. */
  readonly rest: RestUses;
  readonly lecterns: Lecterns;
  readonly trials: Trials;
  readonly sculk: Sculk;
  constructor(private s: GameServer) { this.more = new StructureUses(s); this.rest = new RestUses(s); this.lecterns = new Lecterns(s); this.trials = new Trials(s); this.sculk = new Sculk(s); this.more.onBell = (x, y, z) => this.s.mobs.bell(x, y, z); }

  /** Using the block itself. Null: it has nothing to say to this, and the item in hand is used instead. */
  use(p: ServerPlayer, x: number, y: number, z: number, face: number, across: number | undefined, hand: Hand, height = 0.5): boolean | null {
    const id = this.s.world.getBlock(x, y, z), held = p.inventory.selectedStack();
    if (!blockAnswers(id, held?.item ?? null, face)) return null;
    if (id === B.DRAGON_EGG) { this.s.eggLeaps(x, y, z); return true; }
    const st = B.ST_STATE[id];
    if (st?.kind === 'cake' || st?.kind === 'candle_cake' || st?.kind === 'books') return this.rest.use(p, x, y, z, st, across ?? acrossOf(face, 0.5, 0.5), height);
    if (st?.kind === 'lectern') { this.lecterns.use(p, x, y, z, st); return true; }
    if (st) return this.more.use(p, x, y, z, face);
    if (B.SIGN_STATE[id]) return this.sign(p, x, y, z, held);
    const kept = this.s.blockEntities.keptAt(x, y, z);
    if (!kept) return false;
    const d = kept.data;
    if (d.kind === 'shelf') {
      // vanilla ShelfBlock.useItemOn: what is in the hand and what lies there change places.
      if (hand === 'off') return false;
      const at = shelfSlot(across ?? acrossOf(face, 0.5, 0.5)), there = d.items[at];
      if (!held && !there) return false;
      const free = p.gameMode === 'creative';
      d.items[at] = held ? copyStack(held) : null;
      if (!(free && !there)) p.inventory.put(p.inventory.selected, there);
      this.s.blockEntities.changed(kept);
      this.s.markInv(p);
      this.s.fx(!held ? 'shelfTake' : there ? 'shelfSwap' : 'shelfPut', x + 0.5, y + 0.5, z + 0.5);
      return true;
    }
    if (d.kind === 'campfire') {
      const at = d.items.indexOf(null);
      if (at < 0 || !held) return true; // full: nothing happens, and the food is not eaten either
      d.items[at] = copyStack(held, 1);
      d.time[at] = 0;
      if (p.gameMode !== 'creative') p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.s.markInv(p);
      this.s.blockEntities.changed(kept);
      this.s.fx('campfireAdd', x + 0.5, y + 0.5, z + 0.5);
      return true;
    }
    if (d.kind === 'jukebox') {
      if (d.disc) {
        const disc = d.disc;
        d.disc = null;
        this.s.blockEntities.changed(kept);
        this.s.entities.popResource(x, y + 1, z, disc);
        this.s.redstone.gaveOther(x, y, z);
        return true;
      }
      const disc = held && discOf(held.item);
      if (!disc) return null;
      d.disc = copyStack(held!, 1);
      if (p.gameMode !== 'creative') p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.s.markInv(p);
      this.s.blockEntities.changed(kept);
      kept.since = this.s.tickCount;
      this.s.redstone.gaveOther(x, y, z);
      return true;
    }
    return null;
  }

  /** Using what is in hand on a block that takes it, sneaking or not. Null: it does nothing to it. */
  work(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean | null {
    const w = this.s.world, id = w.getBlock(x, y, z), held = p.inventory.selectedStack();
    if (!held || held.item === 'blockbound:water_bucket' || !itemWorks(id, held.item) || !this.s.mayChange(x, y, z)) return null;
    const mid = [x + 0.5, y + 0.5, z + 0.5] as const, fire = B.CAMPFIRE_STATE[id], more = fire ? null : this.more.work(p, x, y, z, face);
    if (more !== null) return more;
    if (held.map) {
      const kept = this.s.blockEntities.keptAt(x, y, z)?.data;
      return this.s.maps.banner(w, held.map, x, y, z, kept?.kind === 'banner' ? kept.name : undefined);
    }
    if (held.item === potionItem('water')) {
      // vanilla PotionItem.useOn: earth and water make mud.
      if (face === 3) return null;
      w.setBlock(x, y, z, B.MUD);
      this.s.sound('item.bottle.empty', ...mid);
      this.s.turnInto(p, 'blockbound:glass_bottle');
      return true;
    }
    if (fire) {
      this.douse(x, y, z);
      this.s.damageHeldItem(p, 1);
      return true;
    }
    if (id === B.PUMPKIN) {
      // vanilla PumpkinBlock.useItemOn: the face goes on the side that was cut, or towards whoever cut it from above.
      const side = (['east', 'west', null, null, 'south', 'north'] as const)[face] ?? OPPOSITE[lookOf(p.yaw)];
      w.setBlock(x, y, z, B.CARVED_PUMPKINS[side]);
      this.s.dropBlock(x, y, z, { item: 'blockbound:pumpkin_seeds', count: 4 });
      this.s.damageHeldItem(p, 1);
      this.s.fx('carve', ...mid);
      return true;
    }
    if (id === B.LODESTONE) {
      // vanilla CompassItem.useOn: one of them points here from now on.
      const at = { x, y, z, dimension: w.dimension.id };
      if (held.count === 1 && p.gameMode !== 'creative') held.lodestone = at;
      else {
        const one = { ...copyStack(held, 1), lodestone: at };
        if (p.gameMode !== 'creative') p.inventory.removeFromSlot(p.inventory.selected, 1);
        if (p.inventory.addStack(one) > 0) this.s.throwItem(p, one);
      }
      this.s.markInv(p);
      this.s.fx('lodestone', ...mid);
      return true;
    }
    const bare = B.STRIPPED.get(id);
    if (bare === undefined) return null;
    // vanilla AxeItem: not while there is a shield to raise with the other hand.
    if (p.inventory.offhand?.item === 'blockbound:shield' && !p.sneaking) return null;
    w.setBlock(x, y, z, bare);
    this.s.damageHeldItem(p, 1);
    this.s.fx('strip', ...mid);
    return true;
  }

  // --- Signs ---------------------------------------------------------------------

  private sign(p: ServerPlayer, x: number, y: number, z: number, held: ItemStack | null): boolean {
    const kept = this.s.blockEntities.keptAt(x, y, z), state = B.SIGN_STATE[this.s.world.getBlock(x, y, z)]!;
    if (kept?.data.kind !== 'sign') return false;
    const d = kept.data, key = `${x},${y},${z}`;
    if (d.waxed) { this.s.fx('signWaxed', x + 0.5, y + 0.5, z + 0.5); return true; }
    const front = seesFront(state.turn, x, z, p.x, p.z), side = front ? d.front : d.back;
    if (this.writing.has(key) && this.writing.get(key)!.player !== p.id) return false; // someone else is at it
    const kind = held && this.s.mayChange(x, y, z) ? this.apply(held.item, d, side) : null;
    if (kind) {
      this.s.blockEntities.changed(kept);
      if (p.gameMode !== 'creative') p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.s.markInv(p);
      this.s.fx(kind, x + 0.5, y + 0.5, z + 0.5);
      return true;
    }
    if (!this.s.mayChange(x, y, z)) return false;
    this.write(p, x, y, z, front);
    return true;
  }

  /** Dye, ink and wax (vanilla SignApplicator): what it did, or null when it changes nothing. */
  private apply(item: string, d: Extract<BlockData, { kind: 'sign' }>, side: SignSide): 'dye' | 'signGlow' | 'signWax' | null {
    if (item === 'blockbound:honeycomb') { d.waxed = true; return 'signWax'; }
    if (!written(side)) return null;
    const dye = /^blockbound:(\w+)_dye$/.exec(item)?.[1];
    if (dye) {
      if ((side.colour ?? 'black') === dye) return null;
      if (dye === 'black') delete side.colour; else side.colour = dye;
      return 'dye';
    }
    if (item === 'blockbound:glow_ink_sac' && !side.glow) { side.glow = true; return 'signGlow'; }
    if (item === 'blockbound:ink_sac' && side.glow) { delete side.glow; return 'signGlow'; }
    return null;
  }

  /** Hand someone the pen. */
  write(p: ServerPlayer, x: number, y: number, z: number, front: boolean): void {
    this.stop(p.id);
    this.writing.set(`${x},${y},${z}`, { player: p.id, x, y, z, front });
    const d = this.s.blockEntities.keptAt(x, y, z)?.data;
    p.send({ t: 'editSign', x, y, z, front, lines: d?.kind === 'sign' ? d[front ? 'front' : 'back'].lines : ['', '', '', ''], block: getBlock(this.s.world.getBlock(x, y, z)).name });
  }

  /** What someone wrote. Only whoever has the pen, and only on that side. */
  written(p: ServerPlayer, x: number, y: number, z: number, lines: string[]): void {
    const key = `${x},${y},${z}`, w = this.writing.get(key), kept = this.s.blockEntities.keptAt(x, y, z);
    if (w?.player !== p.id) { this.s.reject(p, 'signText', 'not writing'); return; }
    this.writing.delete(key);
    if (kept?.data.kind !== 'sign' || kept.data.waxed || p.stats.dead || !this.near(p, x, y, z)) return;
    const side = kept.data[w.front ? 'front' : 'back'], next = [0, 1, 2, 3].map((i) => cleanLine(lines[i]));
    if (next.every((l, i) => l === side.lines[i])) return;
    side.lines = next;
    this.s.blockEntities.changed(kept);
  }

  private near(p: ServerPlayer, x: number, y: number, z: number): boolean { return Math.hypot(p.x - x - 0.5, p.y + 1.5 - y - 0.5, p.z - z - 0.5) <= WRITING_RANGE; }
  /** Someone is gone or has other things to do. */
  stop(player: string): void { this.lecterns.leave(player); for (const [k, w] of this.writing) if (w.player === player) this.writing.delete(k); }

  // --- Campfires -----------------------------------------------------------------

  /** Put a campfire out. */
  douse(x: number, y: number, z: number): boolean {
    const st = B.CAMPFIRE_STATE[this.s.world.getBlock(x, y, z)];
    if (!st?.lit) return false;
    this.s.world.setBlock(x, y, z, B.campfireBlock({ ...st, lit: false }));
    this.s.fx('campfireOut', x + 0.5, y + 0.5, z + 0.5);
    return true;
  }
  /** Set one alight. */
  kindle(x: number, y: number, z: number): boolean {
    const st = B.CAMPFIRE_STATE[this.s.world.getBlock(x, y, z)];
    if (!st || st.lit) return false;
    this.s.world.setBlock(x, y, z, B.campfireBlock({ ...st, lit: true }));
    return true;
  }
  /** Is a hive here lulled by smoke (vanilla CampfireBlock.isSmokeyPos: a fire within five blocks below, and nothing in between)? */
  smoky(x: number, y: number, z: number): boolean {
    const lit = (at: number) => !!B.CAMPFIRE_STATE[this.s.world.getBlockOr(x, at, z, AIR)]?.lit;
    for (let i = 1; i <= 5; i++) {
      if (lit(y - i)) return true;
      if (IS_SOLID[this.s.world.getBlockOr(x, y - i, z, AIR)]) return lit(y - i - 1);
    }
    return false;
  }

  /** Compasses set by a lodestone that is gone have nothing to point at any more (vanilla LodestoneTracker.tick). */
  private compasses(): void {
    const w = this.s.world;
    for (const p of this.s.players.values()) {
      let lost = false;
      for (const s of [...p.inventory.slots, p.inventory.offhand]) {
        const at = s?.lodestone;
        if (at?.dimension === w.dimension.id && w.isLoadedAt(at.x, at.z) && w.getBlock(at.x, at.y, at.z) !== B.LODESTONE) { s!.lodestone = { ...at, dimension: '' }; lost = true; }
      }
      if (lost) this.s.markInv(p);
    }
  }

  tick(): void {
    this.more.tick();
    this.trials.settle();
    this.lecterns.tick();
    if (this.s.tickCount % 20 === 7) { this.compasses(); this.more.oldPortals(); }
    for (const w of this.writing.values()) {
      const p = this.s.players.get(w.player);
      if (!p || p.stats.dead || !this.near(p, w.x, w.y, w.z) || !B.SIGN_STATE[this.s.world.getBlockOr(w.x, w.y, w.z, AIR)]) this.stop(w.player);
    }
    for (const k of this.s.blockEntities.kept.values()) {
      const d = k.data;
      if (d.kind === 'sculk') { this.sculk.tick(k); continue; }
      if (d.kind === 'trial' || d.kind === 'vault') { this.trials.tick(k); continue; }
      if (d.kind === 'crafter' || d.kind === 'beacon') { this.rest.tick(k); continue; }
      if (d.kind === 'jukebox') {
        if (d.disc && this.s.tickCount - k.since >= (discOf(d.disc.item)?.seconds ?? 0) * 20 && k.since >= 0) { k.since = -1; this.s.redstone.gaveOther(k.x, k.y, k.z); }
        continue;
      }
      if (d.kind !== 'campfire' || !d.items.some(Boolean)) continue;
      const lit = !!B.CAMPFIRE_STATE[this.s.world.getBlockOr(k.x, k.y, k.z, AIR)]?.lit;
      for (let i = 0; i < 4; i++) {
        const it = d.items[i];
        if (!it) continue;
        d.time[i] = lit ? d.time[i] + 1 : Math.max(0, d.time[i] - COOLING);
        if (d.time[i] < CAMPFIRE_TICKS) continue;
        d.items[i] = null; d.time[i] = 0;
        this.s.entities.popResource(k.x, k.y, k.z, { item: cooksOver(it.item) ?? it.item, count: 1 });
        this.s.blockEntities.changed(k);
      }
      this.s.blockEntities.markDirty(k);
    }
    this.sculk.end();
  }
}
