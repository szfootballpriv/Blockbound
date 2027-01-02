import { placeCrystal } from './endStrikes';
import { copyStack, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import * as B from '../world/blocks';
import { AIR, FLUID_KIND, FLUID_WATER, stBlock, stOf } from '../world/blocks';
import { bellRings, flattens, pots } from '../world/uses';
import { openPot } from './blockEntities';
import type { Random } from '../world/gen/random';
import type { GameServer, ServerPlayer } from './GameServer';
import { rollLoot } from './loot';
import { useStatue } from './copperWork';

/** What shatters a decorated pot into its sherds (vanilla #breaks_decorated_pots). */
export const SHATTERS: ReadonlySet<string> = new Set(['sword', 'axe', 'pickaxe', 'shovel', 'hoe', 'spear', 'mace']);
/** What is left of a decorated pot: itself, or its sherds and bricks when a tool broke it. */
export function potDrops(sherds: string[] | undefined, broken: boolean): ItemStack[] {
  if (broken) return (sherds ?? ['brick', 'brick', 'brick', 'brick']).map((s) => ({ item: s === 'brick' ? 'blockbound:brick' : `blockbound:${s}_pottery_sherd`, count: 1 }));
  return [{ item: 'blockbound:decorated_pot', count: 1, ...(sherds ? { sherds } : {}) }];
}

const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];
/** Brushings until what is hidden comes out (vanilla BrushableBlockEntity: 10), and how long the sand takes to settle again. */
const BRUSHINGS = 10, BRUSH_EVERY = 8, SETTLES = 40;

/**
 * What the blocks of Stage 10 do when they are used: pots and what stands in
 * them, copper and its wax, candles, paths, sponges, bells, the brush, eyes
 * for the portal of a stronghold. BlockUses asks here first.
 */
export class StructureUses {
  /** Brushed sand and gravel that is being worked on: by place, how often and when last. */
  private brushed = new Map<string, { x: number; y: number; z: number; count: number; at: number }>();
  /** A bell was rung: who lives here, and who does not, hears it. */
  onBell: ((x: number, y: number, z: number) => void) | null = null;
  constructor(private s: GameServer) {}

  private spend(p: ServerPlayer): void { if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.s.markInv(p); } }
  private hand(p: ServerPlayer, st: ItemStack): void { if (p.inventory.addStack(st) > 0) this.s.throwItem(p, st); this.s.markInv(p); }

  /** The block itself answers. Null: it does not. */
  use(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean | null {
    const w = this.s.world, id = w.getBlock(x, y, z), st = B.ST_STATE[id], held = p.inventory.selectedStack(), mid = [x + 0.5, y + 0.5, z + 0.5] as const;
    if (!st || !this.s.mayChange(x, y, z)) return null;
    if (st.kind === 'pot') {
      const plant = pots(held?.item ?? null);
      if (st.plant) {
        // (With a plant in hand nothing happens to a full pot, but it is not planted beside it either: vanilla FlowerPotBlock.)
        if (plant) return true;
        w.setBlock(x, y, z, stBlock({ kind: 'pot', plant: '' }));
        this.hand(p, { item: `blockbound:${st.plant}`, count: 1 });
        return true;
      }
      if (!plant) return null;
      w.setBlock(x, y, z, stBlock({ kind: 'pot', plant }));
      this.spend(p);
      this.s.sound('block.grass.place', ...mid, 0.8);
      return true;
    }
    if (st.kind === 'statue') return p.sneaking && held ? null : useStatue(this.s, p, x, y, z, st);
    if (st.kind === 'candle' && st.lit && !held) {
      w.setBlock(x, y, z, stBlock({ ...st, lit: false }));
      this.s.sound('block.candle.extinguish', ...mid);
      this.s.fx('fizz', ...mid);
      return true;
    }
    if (st.kind === 'vault') return this.s.uses.trials.unlock(p, x, y, z, held) || null;
    if (st.kind === 'decorated_pot') return this.fillPot(p, x, y, z, held);
    if (bellRings(id, face)) { this.ring(x, y, z); return true; }
    return null;
  }

  /** What is in hand does something to the block. Null: nothing. */
  work(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean | null {
    const w = this.s.world, id = w.getBlock(x, y, z), held = p.inventory.selectedStack(), st = B.ST_STATE[id], mid = [x + 0.5, y + 0.5, z + 0.5] as const;
    if (!held || !this.s.mayChange(x, y, z)) return null;
    const item = held.item.slice(11), tool = getItem(held.item)?.tool?.kind;
    if (tool === 'axe') {
      // vanilla AxeItem: the wax first, then an age of copper.
      const bare = B.UNWAXED.get(id), young = B.COPPER_BEFORE.get(id), to = bare ?? young;
      if (to === undefined) return null;
      if (p.inventory.offhand?.item === 'blockbound:shield' && !p.sneaking) return null;
      this.change(x, y, z, to);
      this.s.damageHeldItem(p, 1);
      this.s.sound(bare !== undefined ? 'item.axe.wax_off' : 'item.axe.scrape', ...mid);
      this.s.fx('glints', ...mid, bare !== undefined ? 'ffffff' : '53c3a0');
      return true;
    }
    if (item === 'honeycomb' && B.WAXED.has(id)) {
      this.change(x, y, z, B.WAXED.get(id)!);
      this.spend(p);
      this.s.sound('item.honeycomb.wax_on', ...mid);
      this.s.fx('glints', ...mid, 'f0a13a');
      return true;
    }
    if (tool === 'shovel' && flattens(id)) {
      // vanilla ShovelItem: not from below, and only under open air.
      if (face === 3 || w.getBlockOr(x, y + 1, z, 0) !== AIR) return null;
      w.setBlock(x, y, z, B.DIRT_PATH);
      this.s.damageHeldItem(p, 1);
      this.s.sound('item.shovel.flatten', ...mid);
      return true;
    }
    if (item === 'brush' && st?.kind === 'suspicious') return this.brush(p, x, y, z, face, st);
    if (item === 'end_crystal') return placeCrystal(this.s, p, x, y, z);
    if (item === 'ender_eye' && st?.kind === 'frame' && !st.eye) {
      w.setBlock(x, y, z, stBlock({ ...st, eye: true }));
      this.spend(p);
      this.s.sound('block.end_portal_frame.fill', ...mid);
      this.s.fx('fizz', x + 0.5, y + 1, z + 0.5);
      this.openEnd(x, y, z);
      return true;
    }
    return null;
  }

  /** Another block here that keeps what the old one was turned to (both halves of a door). */
  change(x: number, y: number, z: number, to: number): void {
    const w = this.s.world, id = w.getBlock(x, y, z), door = B.DOOR_STATE[id];
    if (!door) { w.setBlock(x, y, z, to); return; }
    const oy = door.half === 'lower' ? y + 1 : y - 1, kind = B.DOOR_STATE[to]!.kind, other = B.DOOR_STATE[w.getBlock(x, oy, z)];
    this.s.together(() => { w.setBlock(x, y, z, to); if (other && other.half !== door.half) w.setBlock(x, oy, z, B.doorBlock({ ...other, kind })); });
  }

  /** Flint and steel or a fire charge on a candle. */
  kindle(x: number, y: number, z: number): boolean {
    const w = this.s.world, id = w.getBlock(x, y, z), st = stOf(id, 'candle') ?? stOf(id, 'candle_cake');
    if (!st || st.lit) return false;
    w.setBlock(x, y, z, stBlock({ ...st, lit: true }));
    return true;
  }

  // --- Decorated pots ----------------------------------------------------------------------------

  /** One of what is in hand goes in, if there is none or some of the same there already (vanilla DecoratedPotBlock). */
  private fillPot(p: ServerPlayer, x: number, y: number, z: number, held: ItemStack | null): boolean {
    const kept = this.s.blockEntities.keptAt(x, y, z), d = kept?.data, mid = [x + 0.5, y + 0.5, z + 0.5] as const;
    if (d?.kind !== 'pot') return false;
    openPot(d);
    const same = held && d.item && d.item.item === held.item && JSON.stringify({ ...d.item, count: 1 }) === JSON.stringify({ ...held, count: 1 });
    if (held && (!d.item || (same && d.item.count < getItem(held.item)!.maxStack))) {
      if (d.item) d.item.count++; else d.item = copyStack(held, 1);
      this.spend(p);
      this.s.sound('block.decorated_pot.insert', ...mid, 1, 0.7 + 0.5 * d.item.count / getItem(d.item.item)!.maxStack);
      this.s.fx('brushed', x + 0.5, y + 1.1, z + 0.5, 'blockbound:gravel');
    } else this.s.sound('block.decorated_pot.insert_fail', ...mid);
    this.s.blockEntities.changed(kept!);
    return true;
  }

  // --- The brush ----------------------------------------------------------------------------------------

  private brush(p: ServerPlayer, x: number, y: number, z: number, face: number, st: B.StOf<'suspicious'>): boolean {
    const w = this.s.world, key = `${x},${y},${z}`, now = this.s.tickCount;
    let b = this.brushed.get(key);
    if (b && now - b.at < BRUSH_EVERY) return true;
    if (!b) this.brushed.set(key, b = { x, y, z, count: st.dusted * 3, at: now });
    b.count++; b.at = now;
    const f = [x + 0.5 + DX[face] * 0.55, y + 0.5 + DY[face] * 0.55, z + 0.5 + DZ[face] * 0.55] as const, sound = `item.brush.brushing.${st.base}` as const;
    this.s.sound(sound, ...f);
    this.s.fx('brushed', ...f, `blockbound:${st.base}`);
    if (b.count < BRUSHINGS) {
      const dusted = b.count < 3 ? 0 : b.count < 6 ? 1 : b.count < 8 ? 2 : 3;
      if (dusted !== st.dusted) w.setBlock(x, y, z, stBlock({ ...st, dusted }));
      return true;
    }
    this.brushed.delete(key);
    const kept = this.s.blockEntities.keptAt(x, y, z), d = kept?.data;
    const found = d?.kind === 'buried' && d.loot ? rollLoot(d.loot, d.seed)[0] : undefined;
    if (d?.kind === 'buried') d.loot = '';
    w.setBlock(x, y, z, st.base === 'sand' ? B.SAND : B.GRAVEL);
    this.s.sound('item.brush.brushing.sand.complete', x + 0.5, y + 0.5, z + 0.5);
    if (found) this.s.entities.popResource(x + DX[face], y + DY[face], z + DZ[face], found);
    this.s.damageHeldItem(p, 1);
    return true;
  }

  /** Sand left alone hides its find again (vanilla BrushableBlockEntity.checkReset). */
  tick(): void {
    if (!this.brushed.size || this.s.tickCount % 4) return;
    for (const [k, b] of this.brushed) {
      if (this.s.tickCount - b.at < SETTLES) continue;
      const st = stOf(this.s.world.getBlockOr(b.x, b.y, b.z, 0), 'suspicious');
      if (!st) { this.brushed.delete(k); continue; }
      b.count = Math.max(0, b.count - 2); b.at += 4;
      const dusted = b.count < 3 ? 0 : b.count < 6 ? 1 : b.count < 8 ? 2 : 3;
      if (dusted !== st.dusted) this.s.world.setBlock(b.x, b.y, b.z, stBlock({ ...st, dusted }));
      if (!b.count) this.brushed.delete(k);
    }
  }

  // --- Bells --------------------------------------------------------------------------------------------

  ring(x: number, y: number, z: number): void {
    this.s.sound('block.bell.use', x + 0.5, y + 0.5, z + 0.5, 2);
    this.onBell?.(x, y, z);
  }

  // --- Sponges, and the portal of a stronghold ------------------------------------------------------------

  /** A sponge put into or beside water drinks it: 65 cells, up to 6 blocks away (vanilla SpongeBlock). */
  sponge(x: number, y: number, z: number, id: number): void {
    const w = this.s.world;
    if (id === B.WET_SPONGE) {
      // In the heat of the Nether it is dry at once.
      if (w.dimension.ultraWarm && w.setBlock(x, y, z, B.SPONGE)) this.s.fx('boil', x + 0.5, y + 0.5, z + 0.5);
      return;
    }
    const seen = new Set([`${x},${y},${z}`]), queue: [number, number, number, number][] = [[x, y, z, 0]], wet: [number, number, number][] = [];
    while (queue.length && wet.length < 65) {
      const [cx, cy, cz, d] = queue.shift()!;
      for (let f = 0; f < 6 && wet.length < 65; f++) {
        const nx = cx + DX[f], ny = cy + DY[f], nz = cz + DZ[f], k = `${nx},${ny},${nz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const id = w.getBlockOr(nx, ny, nz, AIR);
        if (FLUID_KIND[id] !== FLUID_WATER) continue;
        wet.push([nx, ny, nz]);
        if (d < 6) queue.push([nx, ny, nz, d + 1]);
      }
    }
    if (!wet.length) return;
    this.s.together(() => {
      w.setBlock(x, y, z, B.WET_SPONGE);
      for (const [a, b, c] of wet) w.setBlock(a, b, c, AIR);
    });
    this.s.sound('block.sponge.absorb', x + 0.5, y + 0.5, z + 0.5);
  }

  /** Twelve eyes about a square of three, all looking in: the way to the End is open (vanilla EndPortalFrameBlock.getOrCreatePortalShape). */
  private openEnd(x: number, y: number, z: number): void {
    const w = this.s.world, looks = (bx: number, bz: number, facing: string) => { const f = stOf(w.getBlockOr(bx, y, bz, 0), 'frame'); return !!f?.eye && f.facing === facing; };
    for (let cx = x - 2; cx <= x + 2; cx++) for (let cz = z - 2; cz <= z + 2; cz++) {
      if (![-1, 0, 1].every((i) => looks(cx + i, cz - 2, 'south') && looks(cx + i, cz + 2, 'north') && looks(cx - 2, cz + i, 'east') && looks(cx + 2, cz + i, 'west'))) continue;
      this.s.together(() => { for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) w.setBlock(cx + dx, y, cz + dz, B.END_PORTAL); });
      // vanilla: heard in the whole world.
      for (const p of this.s.players.values()) p.send({ t: 'sound', name: 'block.end_portal.spawn', x: p.x, y: p.y + 1, z: p.z, volume: 1, pitch: 1 });
      this.s.fx('portalOpens', cx + 0.5, y + 0.8, cz + 0.5);
      return;
    }
  }

  /** Before the End was there, a stronghold took its twelve eyes and stayed shut. Whoever comes near such a one finds it opening now. */
  oldPortals(): void {
    const w = this.s.world;
    for (const p of this.s.players.values()) {
      const X = Math.floor(p.x), Y = Math.floor(p.y), Z = Math.floor(p.z);
      look: for (let y = Y - 2; y <= Y + 1; y++) for (let x = X - 3; x <= X + 3; x++) for (let z = Z - 3; z <= Z + 3; z++) {
        const f = stOf(w.getBlockOr(x, y, z, 0), 'frame');
        if (!f?.eye) continue;
        // Straight in from here is the middle of a side or a corner of it: open already, or something stands in it?
        const [dx, dz] = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[f.facing];
        if (w.getBlockOr(x + dx, y, z + dz, 0) === AIR) this.openEnd(x, y, z);
        break look;
      }
    }
  }

  /** Copper left to the weather ages (vanilla WeatheringCopper.changeOverTime): slower among older copper, not while there is younger about. */
  weather(x: number, y: number, z: number, id: number, r: Random): void {
    const next = B.COPPER_NEXT.get(id);
    if (next === undefined || r.next() >= 0.05688889) return;
    const w = this.s.world, age = AGE.get(id)!;
    let older = 0, same = 0;
    for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) {
      if ((!dx && !dy && !dz) || Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 4) continue;
      const a = AGE.get(w.getBlockOr(x + dx, y + dy, z + dz, 0));
      if (a === undefined) continue;
      if (a < age) return;
      if (a > age) older++; else same++;
    }
    const share = (older + 1) / (older + same + 1);
    if (r.next() < share * share * (age === 0 ? 0.75 : 1)) this.change(x, y, z, next);
  }
}
/** How old copper is, 0 to 3, by its block (waxed copper takes no part). */
const AGE = new Map<number, number>();
for (const id of B.COPPER_NEXT.keys()) { let a = 0, i: number | undefined = id; while ((i = B.COPPER_BEFORE.get(i)) !== undefined) a++; AGE.set(id, a); }
for (const id of B.COPPER_BEFORE.keys()) if (!AGE.has(id)) AGE.set(id, 3);
