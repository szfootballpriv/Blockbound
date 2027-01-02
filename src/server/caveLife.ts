import * as B from '../world/blocks';
import { AIR, FLUID_KIND, FLUID_LAVA, FLUID_WATER } from '../world/blocks';
import type { Crystal } from '../world/caveBlocks';
import type { Random } from '../world/gen/random';
import { MOSS_TAKES, STEPS, holds, lichenSpots, placeDripleaf, wayOfSide, wetSource, withFace } from '../world/growths';
import { RANDOM_TICKING } from '../world/restless';
import { growAzalea, mossPlant } from '../world/gen/features/lush';
import type { World } from '../world/World';

/**
 * What the things of caves do by themselves: amethyst and dripstone grow,
 * spikes come down when their hold is gone, berry vines grow down, big
 * dripleaves give way under whoever stands on them, thin ice cracks, and
 * springs of sulfur blow. Part of the world's simulation.
 */

export interface CaveHost {
  sound(name: string, x: number, y: number, z: number, volume?: number, pitch?: number): void;
  /** A spike without a hold: it comes down as an entity, and hurts whoever is under it `hurts` for each block it fell. */
  drop(x: number, y: number, z: number, hurts: number): void;
  /** Is anybody standing on this block, with their feet over `high`? */
  stoodOn(x: number, y: number, z: number, high: number): boolean;
  /** The redstone about it: a leaf with a signal stays level. */
  powered(x: number, y: number, z: number): boolean;
  /** A spring blows: whoever is over it goes up. */
  geyser(x: number, y: number, z: number, deep: number): void;
  /** It breaks, with its pieces and its noise. */
  shatter(x: number, y: number, z: number, id: number): void;
}

const GROWS: Partial<Record<Crystal, Crystal>> = { small_amethyst_bud: 'medium_amethyst_bud', medium_amethyst_bud: 'large_amethyst_bud', large_amethyst_bud: 'amethyst_cluster' };
/** Ticks until a leaf goes on to its next tilt (vanilla DELAY_UNTIL_NEXT_TILT_STATE), a tick between two stages of cracking ice, and how long a spring rests and blows. */
const TILT = { unstable: 10, partial: 10, full: 100 }, CRACK = 10, REST = 900, BLOW = 100, BEAT = 10;
const LONGEST = 11, TALLEST_GROWTH = 7, REACH = 10;

/** Which blocks have something to do when their time comes. */
export const CAVE_TICKS = Uint8Array.from(B.BLOCKS, (b) => (/^(spike|dripleaf|brittle|potent)$/.test(B.ST_STATE[b.id]?.kind ?? '') ? 1 : 0));
export const CAVE_GROWS = Uint8Array.from(B.BLOCKS, (b) => {
  const s = B.ST_STATE[b.id];
  return b.id === B.BUDDING_AMETHYST || (s?.kind === 'spike' && s.way === 'down') || (s?.kind === 'cave_vines' && s.part === 'tip') || (s?.kind === 'potent' && s.state === 'dormant') ? 1 : 0;
});
CAVE_GROWS.forEach((on, id) => { if (on) RANDOM_TICKING[id] = 1; });

export class CaveLife {
  host: CaveHost | null = null;
  constructor(private w: World, private rng: Random) {}

  private at(x: number, y: number, z: number): number { return this.w.getBlockOr(x, y, z, B.STONE); }
  private put = (x: number, y: number, z: number, id: number): void => { this.w.setBlock(x, y, z, id); };

  /** A scheduled tick. */
  tick(x: number, y: number, z: number, id: number): void {
    const w = this.w, s = B.ST_STATE[id];
    switch (s?.kind) {
      case 'spike': if (!holds(w, x, y, z, id)) this.fall(x, y, z); return;
      case 'dripleaf': {
        if (s.tilt === 'none') return;
        if (this.host?.powered(x, y, z)) this.level(x, y, z, true);
        else if (s.tilt === 'unstable') this.tilt(x, y, z, 'partial');
        else if (s.tilt === 'partial') this.tilt(x, y, z, 'full');
        else this.level(x, y, z, false);
        return;
      }
      case 'brittle': {
        if (!this.host?.stoodOn(x, y, z, 0.9)) return;
        if (s.age < 3) { this.put(x, y, z, B.BRITTLE_ICE[s.age + 1]); this.host.sound('block.glass.hit', x + 0.5, y + 1, z + 0.5, 0.6, 1.2 + s.age * 0.2); w.ticks.schedule(x, y, z, CRACK); return; }
        // One that gives way takes along what is as cracked beside it.
        this.host.shatter(x, y, z, id); this.put(x, y, z, AIR);
        return;
      }
      case 'potent': {
        if (s.state === 'dormant') { this.put(x, y, z, B.POTENT_SULFUR.erupting); this.host?.sound('block.bubble_column.upwards_inside', x + 0.5, y + 1, z + 0.5, 1.5, 0.7); this.blow.set(this.key(x, y, z), BLOW); w.ticks.schedule(x, y, z, 1); return; }
        if (s.state !== 'erupting' && s.state !== 'continuous') return;
        let deep = 0;
        while (deep < 4 && wetSource(this.at(x, y + 1 + deep, z))) deep++;
        this.host?.geyser(x, y, z, deep);
        if (s.state === 'erupting') {
          const k = this.key(x, y, z), left = (this.blow.get(k) ?? BEAT) - BEAT;
          if (left <= 0) { this.blow.delete(k); this.put(x, y, z, B.POTENT_SULFUR.dormant); w.ticks.schedule(x, y, z, REST); return; }
          this.blow.set(k, left);
        }
        w.ticks.schedule(x, y, z, BEAT);
      }
    }
  }
  /** Springs that are blowing: ticks they still have. */
  private readonly blow = new Map<string, number>();
  private key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

  /** It was put here, or changed by what is beside it. */
  placed(x: number, y: number, z: number, id: number): void {
    const s = B.ST_STATE[id];
    if (s?.kind !== 'potent') return;
    if (s.state === 'dormant' && !this.w.ticks.isScheduled(x, y, z)) this.w.ticks.schedule(x, y, z, REST);
    if (s.state === 'continuous') this.w.ticks.schedule(x, y, z, BEAT);
  }

  /** Somebody stands on this block, this tick (`heavy`: one that may break things). */
  underfoot(x: number, y: number, z: number, feet: number, heavy = true): void {
    const id = this.at(x, y, z), s = B.ST_STATE[id];
    if (s?.kind === 'dripleaf' && s.tilt === 'none' && feet > y + 0.6875 && !this.host?.powered(x, y, z)) this.tilt(x, y, z, 'unstable');
    else if (s?.kind === 'brittle' && heavy && !this.w.ticks.isScheduled(x, y, z)) this.w.ticks.schedule(x, y, z, CRACK);
  }
  /** Something flew into it. */
  struck(x: number, y: number, z: number): void { if (B.stOf(this.at(x, y, z), 'dripleaf')) this.tilt(x, y, z, 'full'); }
  private tilt(x: number, y: number, z: number, tilt: 'unstable' | 'partial' | 'full'): void {
    const s = B.stOf(this.at(x, y, z), 'dripleaf');
    if (!s) return;
    this.put(x, y, z, B.stBlock({ ...s, tilt }));
    if (tilt !== 'unstable') this.host?.sound('block.big_dripleaf.tilt_down', x + 0.5, y + 0.9, z + 0.5, 1, 0.8 + this.rng.next() * 0.4);
    this.w.ticks.schedule(x, y, z, TILT[tilt]);
  }
  private level(x: number, y: number, z: number, quiet: boolean): void {
    const s = B.stOf(this.at(x, y, z), 'dripleaf');
    if (!s || s.tilt === 'none') return;
    this.put(x, y, z, B.stBlock({ ...s, tilt: 'none' }));
    if (!quiet || s.tilt !== 'unstable') this.host?.sound('block.big_dripleaf.tilt_up', x + 0.5, y + 0.9, z + 0.5, 1, 0.8 + this.rng.next() * 0.4);
  }

  /** A hanging spike whose hold is gone comes down whole (vanilla spawnFallingStalactite): the tip hits hardest. */
  private fall(x: number, y: number, z: number): void {
    const s = B.stOf(this.at(x, y, z), 'spike');
    if (!s || s.way !== 'down') return;
    for (let cy = y; ; cy--) {
      const o = B.stOf(this.at(x, cy, z), 'spike');
      if (o?.of !== s.of || o.way !== 'down') return;
      const tip = o.part === 'tip' || o.part === 'tip_merge';
      this.host?.drop(x, cy, z, tip ? Math.max(1 + y - cy, 6) : 0);
      if (tip) return;
    }
  }

  // --- Growing ---------------------------------------------------------------------------------------------

  randomTick(x: number, y: number, z: number, id: number): void {
    const w = this.w, rng = this.rng, s = B.ST_STATE[id];
    if (id === B.BUDDING_AMETHYST) {
      // vanilla BuddingAmethystBlock.randomTick.
      if (rng.nextInt(5) !== 0) return;
      const side = rng.nextInt(6), [dx, dy, dz] = STEPS[side], nx = x + dx, ny = y + dy, nz = z + dz, there = this.at(nx, ny, nz), bud = B.stOf(there, 'crystal'), facing = wayOfSide(side);
      if (there === AIR || wetSource(there) && FLUID_KIND[there] === FLUID_WATER && B.remnant(there) === AIR) this.put(nx, ny, nz, B.stBlock({ kind: 'crystal', of: 'small_amethyst_bud', facing, wet: there !== AIR }));
      else if (bud && bud.facing === facing && GROWS[bud.of]) this.put(nx, ny, nz, B.stBlock({ ...bud, of: GROWS[bud.of]! }));
      return;
    }
    if (s?.kind === 'cave_vines') {
      // vanilla GrowingPlantHeadBlock.randomTick: one time in ten; one new tip in nine has berries.
      if (rng.nextInt(10) !== 0 || y - 1 < w.minY || this.at(x, y - 1, z) !== AIR) return;
      this.put(x, y - 1, z, B.stBlock({ kind: 'cave_vines', part: rng.nextInt(13) === 0 ? 'still' : 'tip', berries: rng.next() < 0.11 }));
      return;
    }
    if (s?.kind === 'potent') { if (!w.ticks.isScheduled(x, y, z)) w.ticks.schedule(x, y, z, 1 + rng.nextInt(REST)); return; }
    if (s?.kind !== 'spike' || B.stOf(this.at(x, y + 1, z), 'spike')) return;
    // Here is the root of a hanging spike, the block it hangs from, and what is over that.
    const root = this.at(x, y + 1, z), over = this.at(x, y + 2, z), roll = rng.next();
    if (s.of === 'icicle') { if (root === B.MAGMA_BLOCK || over === B.MAGMA_BLOCK) this.put(x, y, z, B.remnant(id)); return; }
    let tip = y;
    while (tip > y - LONGEST) { const o = B.stOf(this.at(x, tip, z), 'spike'); if (!o || o.of !== s.of || o.way !== 'down') return; if (o.part === 'tip' || o.part === 'tip_merge') break; tip--; }
    const end = B.stOf(this.at(x, tip, z), 'spike');
    if (!end || end.part !== 'tip' || end.wet) return;
    // vanilla PointedDripstoneBlock.maybeTransferFluid: a drop at a time it fills a cauldron.
    if (over === B.MUD && !w.dimension.ultraWarm) { if (roll < 0.17578125) this.put(x, y + 2, z, B.CLAY); return; } // (the water runs out of it)
    const drips = wetSource(over) && !w.dimension.ultraWarm ? 'water' : FLUID_KIND[over] === FLUID_LAVA || w.dimension.ultraWarm ? 'lava' : null;
    if (drips && roll < (drips === 'water' ? 0.17578125 : 0.05859375)) {
      for (let cy = tip - 1; cy >= tip - LONGEST && cy > w.minY; cy--) {
        const c = this.at(x, cy, z), level = B.CAULDRON_LEVEL[c];
        if (level >= 0) { if (drips === 'water' && level < 3) { this.put(x, cy, z, B.CAULDRONS[level + 1]); this.host?.sound('block.pointed_dripstone.drip_water_into_cauldron', x + 0.5, cy + 0.9, z + 0.5, 0.3 + rng.next() * 0.7); } break; }
        if (drips === 'lava' && level === 0) { this.put(x, cy, z, B.LAVA_CAULDRON); this.host?.sound('block.pointed_dripstone.drip_lava_into_cauldron', x + 0.5, cy + 0.9, z + 0.5, 0.3 + rng.next() * 0.7); }
        if (c !== AIR) break;
      }
    }
    const kin = s.of === 'sulfur_spike' ? B.SULFUR : B.DRIPSTONE_BLOCK;
    if (rng.next() >= 0.011377778 || root !== kin || !wetSource(over) || y - tip >= TALLEST_GROWTH) return;
    const next = this.at(x, tip - 1, z);
    if (rng.nextInt(2) === 0) {
      // Longer by one, or grown together with what stands under it.
      if (next === AIR || wetSource(next) && B.remnant(next) === AIR) this.put(x, tip - 1, z, B.stBlock({ kind: 'spike', of: s.of, way: 'down', part: 'tip', wet: next !== AIR }));
      return;
    }
    for (let cy = tip - 1; cy >= tip - REACH && cy > w.minY; cy--) {
      const c = this.at(x, cy, z), o = B.stOf(c, 'spike');
      if (FLUID_KIND[c]) return;
      if (o?.of === s.of && o.way === 'up' && o.part === 'tip') { if (this.at(x, cy + 1, z) === AIR) this.put(x, cy + 1, z, B.stBlock({ ...o, part: 'tip', wet: false })); return; }
      const stand = B.stBlock({ kind: 'spike', of: s.of, way: 'up', part: 'tip', wet: false });
      if (c === AIR && holds(w, x, cy, z, stand)) { this.put(x, cy, z, stand); return; }
      if (c !== AIR) return;
    }
  }

  /** Bone meal on one of these: false when it does nothing, 'wide' when it spreads about. */
  fertilize(x: number, y: number, z: number, id: number): boolean | 'wide' {
    const w = this.w, rng = this.rng, s = B.ST_STATE[id];
    if (id === B.MOSS_BLOCK) {
      if (this.at(x, y + 1, z) !== AIR) return false;
      this.moss(x, y, z);
      return 'wide';
    }
    if (id === B.ROOTED_DIRT) { if (this.at(x, y - 1, z) !== AIR) return false; this.put(x, y - 1, z, B.HANGING_ROOTS); return true; }
    if (id === B.AZALEA || id === B.FLOWERING_AZALEA) {
      if (rng.next() < 0.45) growAzalea({ get: (a, b, c) => this.at(a, b, c), set: this.put }, x, y, z, rng);
      return true;
    }
    switch (s?.kind) {
      case 'cave_vines': { if (s.berries) return false; this.put(x, y, z, B.stBlock({ ...s, berries: true })); return true; }
      case 'growth': {
        if (s.of !== 'glow_lichen') return false;
        const to = lichenSpots(w, x, y, z, s.of);
        if (!to.length) return false;
        const [a, b, c, side] = to[rng.nextInt(to.length)];
        this.put(a, b, c, withFace(this.at(a, b, c), side, s.of));
        return true;
      }
      case 'small_dripleaf': {
        const foot = s.upper ? y - 1 : y;
        this.quietly(() => placeDripleaf(w, this.put, x, foot, z, 2 + rng.nextInt(4), s.facing));
        return true;
      }
      case 'dripleaf': case 'dripleaf_stem': {
        let top = y;
        while (B.stOf(this.at(x, top, z), 'dripleaf_stem')) top++;
        const head = B.stOf(this.at(x, top, z), 'dripleaf'), over = this.at(x, top + 1, z);
        if (!head || top + 1 >= w.maxY || (over !== AIR && !(wetSource(over) && B.remnant(over) === AIR))) return false;
        this.quietly(() => { this.put(x, top + 1, z, B.stBlock({ kind: 'dripleaf', facing: head.facing, tilt: 'none', wet: over !== AIR })); this.put(x, top, z, B.stBlock({ kind: 'dripleaf_stem', facing: head.facing, wet: head.wet })); });
        return true;
      }
    }
    return false;
  }
  /** Several blocks that need each other are put down at once. */
  quietly: (f: () => void) => void = (f) => f();

  /** Moss spreads over the ground about, and plants come up on it (vanilla moss_patch_bonemeal). */
  private moss(x: number, y: number, z: number): void {
    const w = this.w, rng = this.rng, rx = 1 + rng.nextInt(2) + 1, rz = 1 + rng.nextInt(2) + 1, grown: [number, number, number][] = [];
    for (let dx = -rx; dx <= rx; dx++) for (let dz = -rz; dz <= rz; dz++) {
      const ex = Math.abs(dx) === rx, ez = Math.abs(dz) === rz;
      if ((ex && ez) || ((ex || ez) && rng.next() > 0.75)) continue;
      let cy = y + 1;
      for (let i = 0; i < 5 && this.at(x + dx, cy, z + dz) === AIR; i++) cy--;
      for (let i = 0; i < 5 && this.at(x + dx, cy, z + dz) !== AIR; i++) cy++;
      if (this.at(x + dx, cy, z + dz) !== AIR || !w.isLoadedAt(x + dx, z + dz) || !MOSS_TAKES[this.at(x + dx, cy - 1, z + dz)]) continue;
      if (this.at(x + dx, cy - 1, z + dz) !== B.MOSS_BLOCK) this.put(x + dx, cy - 1, z + dz, B.MOSS_BLOCK);
      grown.push([x + dx, cy, z + dz]);
    }
    for (const [a, b, c] of grown) if (rng.next() < 0.6 && this.at(a, b, c) === AIR) mossPlant({ get: (i, j, k) => this.at(i, j, k), set: this.put }, a, b, c, rng);
  }
}
