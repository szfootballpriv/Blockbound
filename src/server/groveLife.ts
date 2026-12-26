import * as B from '../world/blocks';
import { AIR, FLUID_KIND, FLUID_WATER } from '../world/blocks';
import type { Random } from '../world/gen/random';
import { EARTHY, MOSS_TAKES, STEPS, heartState, holds, paleCarpet, wetSource } from '../world/growths';
import { RANDOM_TICKING } from '../world/restless';
import { canSurvive } from '../world/rules';
import { LIGHT_OPACITY } from '../world/blocks';
import type { World } from '../world/World';

/**
 * What the plants of Stage 12 do by themselves: kelp grows to the light,
 * corals out of water die, eyeblossoms open at night and tell their
 * neighbours, hearts of pale oaks wake, mycelium spreads, propagules ripen,
 * cacti flower; and what bone meal does to them. Part of the simulation.
 */

export interface GroveHost {
  sound(name: string, x: number, y: number, z: number, volume?: number, pitch?: number): void;
  /** A thing thrown out by bone meal. */
  drop(x: number, y: number, z: number, item: string, count: number): void;
  night(): boolean;
  /** A heart is awake: once a second. */
  beats?(x: number, y: number, z: number): void;
}

const FLOWERS_SPREAD = new Set([B.FIREFLY_BUSH, B.BUSH, B.SHORT_DRY_GRASS, B.TALL_DRY_GRASS]);
const BLOSSOM = 3;
const LIVE = (id: number): boolean => { const s = B.ST_STATE[id]; return (s?.kind === 'coral' || s?.kind === 'wall_coral' || s?.kind === 'coral_block') && !s.dead; };
/** Blocks that wait for something once they are put down, or something beside them changes. */
export const GROVE_TICKS = Uint8Array.from(B.BLOCKS, (b) => (LIVE(b.id) || B.ST_STATE[b.id]?.kind === 'heart' || b.id === B.CLOSED_EYEBLOSSOM || b.id === B.OPEN_EYEBLOSSOM ? 1 : 0));
export const GROVE_GROWS = Uint8Array.from(B.BLOCKS, (b) => {
  const s = B.ST_STATE[b.id];
  return (s?.kind === 'kelp' && s.part === 'tip') || (s?.kind === 'propagule' && s.hanging && s.age < 4) || s?.kind === 'heart' || b.id === B.MYCELIUM || b.id === B.CLOSED_EYEBLOSSOM || b.id === B.OPEN_EYEBLOSSOM ? 1 : 0;
});
GROVE_GROWS.forEach((on, id) => { if (on) RANDOM_TICKING[id] = 1; });
for (const id of B.SAPLINGS.mangrove) { RANDOM_TICKING[id] = 1; RANDOM_TICKING[B.WET_OF.get(id)!] = 1; }

export class GroveLife {
  host: GroveHost | null = null;
  constructor(private w: World, private rng: Random) {}

  private at(x: number, y: number, z: number): number { return this.w.getBlockOr(x, y, z, B.STONE); }
  private put = (x: number, y: number, z: number, id: number): void => { this.w.setBlock(x, y, z, id); };
  /** May something stand here: air, or water when it lives in it? */
  private free(x: number, y: number, z: number): boolean { const id = this.at(x, y, z); return id === AIR || wetSource(id); }

  /** It was put down, or something beside it is another now. */
  touched(x: number, y: number, z: number, id: number): void {
    if (LIVE(id)) { if (!this.watered(x, y, z, id)) this.w.ticks.schedule(x, y, z, 60 + this.rng.nextInt(40)); }
    else if (B.ST_STATE[id]?.kind === 'heart') this.w.ticks.schedule(x, y, z, 1);
  }
  /** vanilla BaseCoralPlantTypeBlock.scanForWater. */
  private watered(x: number, y: number, z: number, id: number): boolean {
    if (FLUID_KIND[id] === FLUID_WATER) return true;
    return STEPS.some(([dx, dy, dz]) => FLUID_KIND[this.w.getBlockOr(x + dx, y + dy, z + dz, AIR)] === FLUID_WATER);
  }

  /** A scheduled tick. */
  tick(x: number, y: number, z: number, id: number): void {
    const s = B.ST_STATE[id];
    if (LIVE(id)) { if (!this.watered(x, y, z, id)) this.put(x, y, z, B.stBlock({ ...s, dead: true } as B.StState)); return; }
    if (s?.kind === 'heart') { this.beat(x, y, z, s); return; }
    if (id === B.CLOSED_EYEBLOSSOM || id === B.OPEN_EYEBLOSSOM) this.blink(x, y, z, id, false);
  }

  /** The heart between two logs wakes with the night (vanilla CreakingHeartBlockEntity). */
  private beat(x: number, y: number, z: number, s: Extract<B.StState, { kind: 'heart' }>): void {
    const to = heartState({ getBlock: (a, b, c) => this.at(a, b, c) }, x, y, z, s.axis, this.host?.night() ?? false);
    if (to !== s.state) this.put(x, y, z, B.stBlock({ ...s, state: to }));
    if (to === 'awake') this.host?.beats?.(x, y, z);
    if (to !== 'uprooted') this.w.ticks.schedule(x, y, z, 20);
  }

  /** vanilla EyeblossomBlock.tryChangingState: open by night, closed by day, and those around it follow one after another. */
  private blink(x: number, y: number, z: number, id: number, first: boolean): void {
    if (!this.host || !this.w.dimension.natural) return;
    const open = this.host.night();
    if (open === (id === B.OPEN_EYEBLOSSOM)) return;
    this.put(x, y, z, open ? B.OPEN_EYEBLOSSOM : B.CLOSED_EYEBLOSSOM);
    this.host.sound(`block.eyeblossom.${open ? 'open' : 'close'}${first ? '_long' : ''}`, x + 0.5, y + 0.5, z + 0.5, 0.8, 0.9 + this.rng.next() * 0.2);
    for (let dy = -2; dy <= 2; dy++) for (let dz = -BLOSSOM; dz <= BLOSSOM; dz++) for (let dx = -BLOSSOM; dx <= BLOSSOM; dx++) {
      if (this.at(x + dx, y + dy, z + dz) !== id) continue;
      const far = Math.hypot(dx, dy, dz);
      this.w.ticks.schedule(x + dx, y + dy, z + dz, Math.max(1, Math.round(far * (5 + this.rng.nextInt(6)))));
    }
  }

  randomTick(x: number, y: number, z: number, id: number, light: number): void {
    const s = B.ST_STATE[id], rng = this.rng;
    if (id === B.CLOSED_EYEBLOSSOM || id === B.OPEN_EYEBLOSSOM) { this.blink(x, y, z, id, true); return; }
    if (id === B.MYCELIUM) { this.spread(x, y, z, light); return; }
    if (s?.kind === 'heart') { this.beat(x, y, z, s); return; }
    // vanilla MangrovePropaguleBlock.randomTick: one that hangs ripens a step each time.
    if (s?.kind === 'propagule') { if (s.hanging && s.age < 4) this.put(x, y, z, B.stBlock({ ...s, age: s.age + 1 })); return; }
    // vanilla KelpBlock: 0.14 each time, up to the surface; some stop on the way.
    if (s?.kind === 'kelp' && rng.next() < 0.14) this.growKelp(x, y, z);
  }
  private growKelp(x: number, y: number, z: number): boolean {
    if (y + 1 >= this.w.maxY || !wetSource(this.at(x, y + 1, z)) || B.remnant(this.at(x, y + 1, z)) !== AIR) return false;
    this.put(x, y + 1, z, B.stBlock({ kind: 'kelp', part: this.rng.nextInt(13) === 0 ? 'still' : 'tip' }));
    return true;
  }

  /** vanilla SpreadingSnowyDirtBlock, as grass does it. */
  private spread(x: number, y: number, z: number, light: number): void {
    const w = this.w, covered = (a: number, b: number, c: number) => { const over = w.getBlockOr(a, b + 1, c, AIR); return over !== B.SNOW && (FLUID_KIND[over] === FLUID_WATER || LIGHT_OPACITY[over] >= 15); };
    if (covered(x, y, z)) { this.put(x, y, z, B.DIRT); return; }
    if (light < 9) return;
    for (let k = 0; k < 4; k++) {
      const a = x + this.rng.nextInt(3) - 1, b = y + this.rng.nextInt(5) - 3, c = z + this.rng.nextInt(3) - 1;
      if (this.at(a, b, c) === B.DIRT && !covered(a, b, c)) this.put(a, b, c, B.MYCELIUM);
    }
  }

  /** Bone meal on one of these: false when it does nothing, 'wide' when it spreads about. */
  fertilize(x: number, y: number, z: number, id: number): boolean | 'wide' {
    const rng = this.rng, s = B.ST_STATE[id];
    if (id === B.PALE_MOSS) { if (this.at(x, y + 1, z) !== AIR) return false; this.moss(x, y, z); return 'wide'; }
    if (B.LEAF_NAMES[B.ANY_LEAF_KIND[id] - 1] === 'mangrove') { if (this.at(x, y - 1, z) !== AIR) return false; this.put(x, y - 1, z, B.HANGING_PROPAGULE[0]); return true; }
    if (id === B.SUNFLOWER || id === B.SUNFLOWER_UPPER) { this.host?.drop(x, y, z, 'blockbound:sunflower', 1); return true; }
    if (id === B.SHORT_DRY_GRASS) { this.put(x, y, z, B.TALL_DRY_GRASS); return true; }
    if (FLOWERS_SPREAD.has(id)) {
      // vanilla BushBlock, FireflyBushBlock and TallDryGrassBlock: another one beside it.
      const to = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, c]) => [x + a, z + c]).filter(([a, c]) => this.at(a, y, c) === AIR && canSurvive(this.w, a, y, c, id));
      if (!to.length) return false;
      const [a, c] = to[rng.nextInt(to.length)];
      this.put(a, y, c, id === B.TALL_DRY_GRASS ? B.SHORT_DRY_GRASS : id);
      return true;
    }
    switch (s?.kind) {
      case 'petals':
        if (s.of === 'leaf_litter') return false;
        if (s.amount < 4) this.put(x, y, z, B.stBlock({ ...s, amount: s.amount + 1 })); else this.host?.drop(x, y, z, `blockbound:${s.of}`, 1);
        return true;
      case 'propagule': if (!s.hanging || s.age > 3) return false; this.put(x, y, z, B.stBlock({ ...s, age: s.age + 1 })); return true;
      case 'shelf_mushroom': if (s.age) return false; this.put(x, y, z, B.stBlock({ ...s, age: 1 })); return true;
      case 'kelp': { let top = y; while (B.stOf(this.at(x, top + 1, z), 'kelp')) top++; return this.growKelp(x, top, z); }
      case 'hanging_moss': { let low = y; while (B.stOf(this.at(x, low - 1, z), 'hanging_moss')) low--; if (this.at(x, low - 1, z) !== AIR || low - 1 < this.w.minY) return false; this.put(x, low - 1, z, B.stBlock({ kind: 'hanging_moss', tip: true })); return true; }
      case 'pale_carpet': {
        if (!s.base) return false;
        const top = this.at(x, y + 1, z);
        if (top !== AIR && B.ST_STATE[top]?.kind !== 'pale_carpet') return false;
        return this.climb(x, y, z, () => true);
      }
      case 'pickle': {
        // vanilla SeaPickleBlock.performBonemeal: over living coral, all round, and four of them here.
        if (!s.wet || !LIVE(this.at(x, y - 1, z)) || B.ST_STATE[this.at(x, y - 1, z)]?.kind !== 'coral_block') return false;
        for (let dx = -2; dx <= 2; dx++) for (let dz = -(2 - Math.abs(dx)); dz <= 2 - Math.abs(dx); dz++) for (let dy = -1; dy <= 1; dy++) {
          if ((!dx && !dz && !dy) || rng.nextInt(6) !== 0) continue;
          const under = this.at(x + dx, y + dy - 1, z + dz);
          if (wetSource(this.at(x + dx, y + dy, z + dz)) && B.remnant(this.at(x + dx, y + dy, z + dz)) === AIR && B.ST_STATE[under]?.kind === 'coral_block' && LIVE(under)) this.put(x + dx, y + dy, z + dz, B.stBlock({ kind: 'pickle', count: 1 + rng.nextInt(4), wet: true }));
        }
        this.put(x, y, z, B.stBlock({ ...s, count: 4 }));
        return 'wide';
      }
    }
    return false;
  }

  /** What a pale moss carpet has at its sides goes on up the walls (vanilla MossyCarpetBlock.createTopperWithSideChance). */
  climb(x: number, y: number, z: number, dice: () => boolean): boolean {
    const reader = { getBlock: (a: number, b: number, c: number) => this.at(a, b, c) };
    const top = paleCarpet(reader, x, y + 1, z, false, true, dice);
    if (top === AIR || top === this.at(x, y + 1, z) || (this.at(x, y + 1, z) !== AIR && B.ST_STATE[this.at(x, y + 1, z)]?.kind !== 'pale_carpet')) return false;
    this.put(x, y + 1, z, top);
    this.put(x, y, z, paleCarpet(reader, x, y, z, true, false));
    return true;
  }

  /** Pale moss spreads over the ground about, and things come up on it (vanilla pale_moss_patch_bonemeal). */
  private moss(x: number, y: number, z: number): void {
    const w = this.w, rng = this.rng, rx = 2 + rng.nextInt(2), rz = 2 + rng.nextInt(2);
    for (let dx = -rx; dx <= rx; dx++) for (let dz = -rz; dz <= rz; dz++) {
      const ex = Math.abs(dx) === rx, ez = Math.abs(dz) === rz, a = x + dx, c = z + dz;
      if ((ex && ez) || ((ex || ez) && rng.next() > 0.75) || !w.isLoadedAt(a, c)) continue;
      let b = y + 1;
      for (let i = 0; i < 5 && this.at(a, b, c) === AIR; i++) b--;
      for (let i = 0; i < 5 && this.at(a, b, c) !== AIR; i++) b++;
      if (this.at(a, b, c) !== AIR || !MOSS_TAKES[this.at(a, b - 1, c)]) continue;
      if (this.at(a, b - 1, c) !== B.PALE_MOSS) this.put(a, b - 1, c, B.PALE_MOSS);
      if (rng.next() >= 0.6) continue;
      const k = rng.nextInt(60);
      if (k < 25) { this.put(a, b, c, paleCarpet({ getBlock: (i, j, l) => this.at(i, j, l) }, a, b, c, true, true)); this.climb(a, b, c, () => rng.nextInt(2) === 0); }
      else if (k < 50) this.put(a, b, c, B.SHORT_GRASS);
      else if (this.at(a, b + 1, c) === AIR) { this.put(a, b, c, B.TALL_GRASS); this.put(a, b + 1, c, B.TALL_GRASS_UPPER); }
    }
  }
  /** A flower on top of a cactus (vanilla CactusBlock.randomTick at age 8): one time in ten on a short one, one in four on a tall one. */
  flowerOn(x: number, y: number, z: number, high: number): boolean {
    if (!this.free(x, y + 1, z) || this.at(x, y + 1, z) !== AIR || !holds(this.w, x, y + 1, z, B.CACTUS_FLOWER)) return false;
    if (high >= 3 ? (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) & 3 : this.rng.next() >= 0.1) return false;
    this.put(x, y + 1, z, B.CACTUS_FLOWER);
    return true;
  }
}
/** Ground that mushrooms and saplings know as earth. */
export const isEarth = (id: number): boolean => EARTHY[id] === 1;
