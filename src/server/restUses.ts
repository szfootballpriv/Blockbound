import { staysInGrid } from '../inventory/books';
import { copyStack, type ItemStack } from '../inventory/Inventory';
import { getItem, type EffectId } from '../inventory/items';
import { potionItem } from '../inventory/potions';
import { craftingResult } from '../inventory/recipes';
import { BEACON_EVERY, beaconBeam, beaconLevels, beaconPowers, beaconRange, beaconTicks } from '../world/beacon';
import * as B from '../world/blocks';
import { AIR, FLUID_KIND, FLUID_WATER, stBlock, stOf, type StState } from '../world/blocks';
import { sectionBottom } from '../world/constants';
import { DX, DY, DZ, wayOf } from '../world/signals';
import { bookPlace, candleOf, shelves } from '../world/uses';
import type { Kept } from './blockEntities';
import { insert } from './containers';
import type { GameServer, ServerPlayer } from './GameServer';

const CRAFTING_LOOK = 6, ROD_REACH = 128;
type Cake = Extract<StState, { kind: 'cake' | 'candle_cake' }>;

/** What is in a crafter's grid and can be used: nothing lies in a place that is switched off. */
export const crafts = (items: readonly (ItemStack | null)[]): ItemStack | null => craftingResult(items as (ItemStack | null)[], 3);

/** Places of a crafter that are filled or switched off: what a comparator reads (vanilla CrafterBlockEntity.getRedstoneSignal). */
export const crafterFull = (d: { items: readonly (ItemStack | null)[]; off: number }): number => d.items.reduce((n, s, i) => n + (s || d.off >> i & 1 ? 1 : 0), 0);

/** May a hopper or a dropper put this into a place of a crafter? The places fill evenly (vanilla CrafterBlockEntity.canPlaceItem). */
export function crafterTakes(d: { items: readonly (ItemStack | null)[]; off: number }, i: number, s: ItemStack): boolean {
  if (d.off >> i & 1) return false;
  const there = d.items[i];
  if (!there) return true;
  if (there.count >= (getItem(there.item)?.maxStack ?? 64)) return false;
  for (let k = i + 1; k < 9; k++) {
    if (d.off >> k & 1) continue;
    const o = d.items[k];
    if (!o || (o.item === s.item && o.count < there.count)) return false;
  }
  return true;
}

/**
 * What the blocks do that came last: cakes and the candles on them, the
 * bookshelf one can take from, crafters, beacons, cauldrons with everything
 * that goes into them, and lightning rods. BlockUses and the redstone engine
 * ask here.
 */
export class RestUses {
  constructor(private s: GameServer) {}

  private spend(p: ServerPlayer): void { if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.s.markInv(p); } }
  private hand(p: ServerPlayer, st: ItemStack): void { if (p.inventory.addStack(st) > 0) this.s.throwItem(p, st); this.s.markInv(p); }

  /** The block itself answers to a hand. Null: it does not. `across` and `height`: where on the face, as parts of it. */
  use(p: ServerPlayer, x: number, y: number, z: number, st: StState, across: number, height: number): boolean | null {
    if (!this.s.mayChange(x, y, z)) return null;
    if (st.kind === 'books') return this.book(p, x, y, z, bookPlace(across, height));
    return st.kind === 'cake' || st.kind === 'candle_cake' ? this.cake(p, x, y, z, st, height) : null;
  }

  // --- Cakes (vanilla CakeBlock, CandleCakeBlock) ----------------------------------------------------------

  private cake(p: ServerPlayer, x: number, y: number, z: number, st: Cake, height: number): boolean | null {
    const w = this.s.world, held = p.inventory.selectedStack(), mid = [x + 0.5, y + 0.5, z + 0.5] as const;
    if (st.kind === 'cake' && !st.bites) {
      const colour = candleOf(held?.item);
      if (colour !== null) {
        w.setBlock(x, y, z, stBlock({ kind: 'candle_cake', colour, lit: false }));
        this.spend(p);
        this.s.sound('block.cake.add_candle', ...mid);
        return true;
      }
    }
    if (st.kind === 'candle_cake' && st.lit && !held && height > 0.5) {
      w.setBlock(x, y, z, stBlock({ ...st, lit: false }));
      this.s.sound('block.candle.extinguish', ...mid);
      this.s.fx('fizz', x + 0.5, y + 1, z + 0.5);
      return true;
    }
    if (!p.stats.canEat(p.gameMode === 'creative')) return null;
    p.stats.eat(2, 0.1);
    const bites = (st.kind === 'cake' ? st.bites : 0) + 1;
    this.s.together(() => {
      if (st.kind === 'candle_cake') this.s.dropBlock(x, y, z, { item: `blockbound:${st.colour ? `${st.colour}_` : ''}candle`, count: 1 });
      w.setBlock(x, y, z, bites < 7 ? stBlock({ kind: 'cake', bites }) : AIR);
    });
    return true;
  }

  // --- The bookshelf one can take from (vanilla ChiseledBookShelfBlock) -----------------------------------------

  private book(p: ServerPlayer, x: number, y: number, z: number, at: number): boolean {
    const kept = this.s.blockEntities.keptAt(x, y, z), d = kept?.data, held = p.inventory.selectedStack();
    if (d?.kind !== 'books') return true;
    const there = d.items[at], mid = [x + 0.5, y + 0.5, z + 0.5] as const, voice = (s: ItemStack) => (s.item === 'blockbound:enchanted_book' ? '.enchanted' as const : '' as const);
    if (!there && held && shelves(held.item)) {
      const one = copyStack(held, 1);
      this.shelve(kept!, at, one);
      this.spend(p);
      this.s.sound(`block.chiseled_bookshelf.insert${voice(one)}`, ...mid);
    } else if (there) {
      this.shelve(kept!, at, null);
      this.s.sound(`block.chiseled_bookshelf.pickup${voice(there)}`, ...mid);
      this.hand(p, there);
    }
    return true;
  }
  /** A book goes into a place of the shelf, or what is there out of it: the block shows it. */
  shelve(k: Kept, at: number, s: ItemStack | null): void {
    const w = this.s.world, st = stOf(w.getBlock(k.x, k.y, k.z), 'books');
    if (k.data.kind !== 'books' || !st) return;
    k.data.items[at] = s;
    k.data.last = at;
    w.setBlock(k.x, k.y, k.z, stBlock({ ...st, books: s ? st.books | 1 << at : st.books & ~(1 << at) }));
    this.s.blockEntities.changed(k);
  }

  // --- Crafters (vanilla CrafterBlock) ----------------------------------------------------------------------

  /** Four ticks after the signal: one thing is made and comes out of the front. */
  craft(x: number, y: number, z: number, id: number): void {
    const st = stOf(id, 'crafter'), k = this.s.blockEntities.keptAt(x, y, z), d = k?.data, mid = [x + 0.5, y + 0.5, z + 0.5] as const;
    if (!st || d?.kind !== 'crafter') return;
    const made = crafts(d.items);
    if (!made) { this.s.sound('block.crafter.fail', ...mid); return; }
    d.busy = CRAFTING_LOOK;
    this.s.world.setBlock(x, y, z, stBlock({ ...st, crafting: true }));
    const way = wayOf(st.front.split('_')[0] as 'up'), rests: ItemStack[] = [];
    for (const s of d.items) { const rest = s && getItem(s.item)?.craftRemainder; if (rest) rests.push({ item: rest, count: 1 }); }
    d.items.forEach((s, i) => { if (s && !staysInGrid(made, s) && --s.count <= 0) d.items[i] = null; });
    this.s.blockEntities.changed(k!);
    for (const s of [made, ...rests]) this.giveOut(x, y, z, way, s);
  }
  /** Into what stands before it, or else out into the world. */
  private giveOut(x: number, y: number, z: number, d: number, s: ItemStack): void {
    const to = this.s.containerNear(x + DX[d], y + DY[d], z + DZ[d]);
    let left: ItemStack | null = s;
    if (to) {
      // (Another crafter fills evenly: one thing at a time.)
      if (stOf(this.s.world.getBlock(x + DX[d], y + DY[d], z + DZ[d]), 'crafter')) { while (left && !insert(null, to, copyStack(left, 1), d ^ 1)) left = left.count > 1 ? copyStack(left, left.count - 1) : null; }
      else left = insert(null, to, left, d ^ 1);
    }
    if (!left) return;
    const r = this.s.rand, wide = () => (r() - r()) * 0.0172275 * 6, push = r() * 0.1 + 0.2, mid = [x + 0.5 + DX[d] * 0.7, y + 0.5 + DY[d] * 0.7, z + 0.5 + DZ[d] * 0.7] as const;
    this.s.entities.spawnItem(mid[0], mid[1] - (DY[d] ? 0.125 : 0.15625), mid[2], left, [DX[d] * push + wide(), 0.2 + wide(), DZ[d] * push + wide()], 0);
    this.s.sound('block.crafter.craft', x + 0.5, y + 0.5, z + 0.5);
    this.s.fxAt('puff', ...mid, 5);
  }

  // --- Beacons (vanilla BeaconBlockEntity) --------------------------------------------------------------------

  private beacon(k: Kept): void {
    const d = k.data, w = this.s.world;
    if (d.kind !== 'beacon') return;
    const levels = beaconBeam(w, k.x, k.y, k.z) ? beaconLevels(w, k.x, k.y, k.z) : 0, mid = [k.x + 0.5, k.y + 0.5, k.z + 0.5] as const;
    if (levels !== d.levels) {
      if (!d.levels || !levels) this.s.sound(levels ? 'block.beacon.activate' : 'block.beacon.deactivate', ...mid);
      d.levels = levels;
      this.s.blockEntities.changed(k);
    }
    if (!levels) return;
    this.s.sound('block.beacon.ambient', ...mid);
    // (What it was given stays with it while its pyramid is smaller; it gives what it still can.)
    const { primary, secondary } = beaconPowers(levels, d.primary, d.secondary);
    if (!primary) return;
    const r = beaconRange(levels), ticks = beaconTicks(levels), twice = secondary === primary;
    for (const p of this.s.players.values()) {
      if (p.stats.dead || p.gameMode === 'spectator' || Math.abs(p.x - mid[0]) > r + 0.5 || Math.abs(p.z - mid[2]) > r + 0.5 || p.y < k.y - r - 1.8) continue;
      p.stats.addEffect(primary as EffectId, ticks, twice ? 1 : 0);
      if (secondary && !twice) p.stats.addEffect(secondary as EffectId, ticks, 0);
    }
  }

  tick(k: Kept): void {
    const d = k.data;
    if (d.kind === 'beacon') { if (this.s.tickCount % BEACON_EVERY === 0) this.beacon(k); return; }
    if (d.kind !== 'crafter' || d.busy <= 0 || --d.busy > 0) return;
    const st = stOf(this.s.world.getBlockOr(k.x, k.y, k.z, 0), 'crafter');
    if (st?.crafting) this.s.world.setBlock(k.x, k.y, k.z, stBlock({ ...st, crafting: false }));
  }

  // --- Cauldrons (vanilla CauldronInteraction) -----------------------------------------------------------------

  /** What is in hand fills it, empties it, or is washed in it; false when nothing of that happens. */
  cauldron(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const { s } = this, w = s.world, id = w.getBlock(x, y, z), water = B.CAULDRON_LEVEL[id], full = stOf(id, 'full_cauldron'), st = p.inventory.selectedStack();
    if ((water < 0 && !full) || !st) return false;
    const item = st.item.slice(11), mid = [x + 0.5, y + 0.5, z + 0.5] as const, free = p.gameMode === 'creative';
    const turn = (to: string) => s.turnInto(p, `blockbound:${to}`);
    // Full buckets go into any cauldron, whatever was in it. (Lava and snow not under water.)
    if (item === 'water_bucket') { w.setBlock(x, y, z, B.CAULDRONS[3]); s.fx('emptyWater', ...mid); if (!free) turn('bucket'); return true; }
    if (item === 'lava_bucket' || item === 'powder_snow_bucket') {
      if (FLUID_KIND[w.getBlockOr(x, y + 1, z, AIR)] === FLUID_WATER) return true;
      w.setBlock(x, y, z, item === 'lava_bucket' ? B.LAVA_CAULDRON : B.SNOW_CAULDRONS[2]);
      if (item === 'lava_bucket') s.fx('emptyLava', ...mid); else s.sound('item.bucket.empty_powder_snow', ...mid);
      if (!free) turn('bucket');
      return true;
    }
    if (item === 'bucket') {
      if (water === 3) { s.fx('fillWater', ...mid); turn('water_bucket'); } else if (full?.of === 'lava') { s.fx('fillLava', ...mid); turn('lava_bucket'); }
      else if (full?.level === 3) { s.sound('item.bucket.fill_powder_snow', ...mid); turn('powder_snow_bucket'); } else return false;
      w.setBlock(x, y, z, B.CAULDRONS[0]);
      return true;
    }
    if (water < 0) return false;
    // A bottle holds a third of it, either way.
    if ((item === 'glass_bottle' && water > 0) || (st.item === potionItem('water') && water < 3)) {
      const out = item === 'glass_bottle';
      w.setBlock(x, y, z, B.CAULDRONS[water + (out ? -1 : 1)]);
      if (out) s.fx('fillBottle', ...mid); else s.sound('item.bottle.empty', ...mid);
      s.turnInto(p, out ? potionItem('water') : 'blockbound:glass_bottle');
      return true;
    }
    if (!water) return false;
    // The dye washes off shulker boxes and leather, and the uppermost pattern off a banner.
    let washed: ItemStack | null = null;
    if (/_shulker_box$/.test(item)) washed = { ...copyStack(st), item: 'blockbound:shulker_box' };
    else if (st.dye !== undefined) { washed = copyStack(st); delete washed.dye; }
    else if (/_banner$/.test(item) && st.patterns?.length) { washed = { ...copyStack(st, 1), patterns: st.patterns.slice(0, -1) }; if (!washed.patterns!.length) delete washed.patterns; }
    if (!washed) return false;
    w.setBlock(x, y, z, B.CAULDRONS[water - 1]);
    if (st.count > washed.count) { if (!free) this.spend(p); this.hand(p, washed); } else { p.inventory.put(p.inventory.selected, washed); s.markInv(p); }
    return true;
  }

  // --- Lightning (vanilla ServerLevel.findLightningRod, LightningBolt) --------------------------------------------

  /** Where lightning meant for a place strikes: a rod within reach that stands free under the sky draws it to itself. */
  drawn(x: number, y: number, z: number): [x: number, y: number, z: number] {
    let best: Kept | null = null, near = ROD_REACH * ROD_REACH;
    for (const k of this.s.blockEntities.kept.values()) {
      if (k.data.kind !== 'rod') continue;
      const d = (k.x - x) ** 2 + (k.y - y) ** 2 + (k.z - z) ** 2;
      if (d < near && this.free(k)) { best = k; near = d; }
    }
    return best ? [best.x, best.y + 1, best.z] : [x, y, z];
  }
  /** Nothing at all stands over it (vanilla: it is the top of the world's surface there). */
  private free(k: Kept): boolean {
    const w = this.s.world, c = w.getChunk(Math.floor(k.x / 16), Math.floor(k.z / 16));
    if (!c || w.getHeight(k.x, k.z) > k.y + 1) return false;
    for (let y = sectionBottom(c.topSection() + 1) - 1; y > k.y; y--) if (w.getBlock(k.x, y, k.z) !== AIR) return false;
    return true;
  }
  /** It struck above the block here: a rod gives a signal, and green copper about it becomes bright again. */
  struck(x: number, y: number, z: number): void {
    const w = this.s.world, rod = stOf(w.getBlockOr(x, y, z, 0), 'rod');
    if (rod) {
      this.s.sound('block.lightning_rod.strike', x + 0.5, y + 0.5, z + 0.5, 2);
      this.s.fxAt('glints', x + 0.5, y + 0.5, z + 0.5, 12, 'e8f4ff');
      this.s.redstone.strikeRod(x, y, z);
      const d = wayOf(rod.facing) ^ 1;
      x += DX[d]; y += DY[d]; z += DZ[d];
    }
    const first = (id: number): number => { let i = id; for (let b = B.COPPER_BEFORE.get(i); b !== undefined; b = B.COPPER_BEFORE.get(i)) i = b; return i; };
    const ages = (id: number) => B.COPPER_BEFORE.has(id) || B.COPPER_NEXT.has(id), id = w.getBlockOr(x, y, z, 0), r = this.s.rand;
    if (!ages(id)) return;
    const shine = (cx: number, cy: number, cz: number, to: number) => { if (w.getBlock(cx, cy, cz) !== to) { this.s.uses.more.change(cx, cy, cz, to); this.s.fxAt('glints', cx + 0.5, cy + 0.5, cz + 0.5, 6, 'e8f4ff'); } };
    shine(x, y, z, first(id));
    for (let walks = 3 + Math.floor(r() * 3); walks > 0; walks--) {
      let [cx, cy, cz] = [x, y, z];
      steps: for (let n = 1 + Math.floor(r() * 8); n > 0; n--) {
        for (let tries = 0; tries < 10; tries++) {
          const nx = cx + Math.floor(r() * 3) - 1, ny = cy + Math.floor(r() * 3) - 1, nz = cz + Math.floor(r() * 3) - 1, there = w.getBlockOr(nx, ny, nz, 0);
          if (!ages(there)) continue;
          shine(nx, ny, nz, B.COPPER_BEFORE.get(there) ?? there);
          [cx, cy, cz] = [nx, ny, nz];
          continue steps;
        }
        break;
      }
    }
  }
}
