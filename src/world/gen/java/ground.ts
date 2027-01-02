import * as B from '../../blocks';
import * as BIO from '../../biomes';
import { LAND_TOP, SEA_LEVEL } from '../../constants';
import { hashF } from '../proto';
import { named, type Normal } from './noise';
import { Xoro } from './random';

/**
 * What the ground of the new land is made of (Java Edition's surface rules):
 * grass, sand, snow, mud, the bands of the badlands, and the bands of sulfur
 * and ice in the caves that are named after them. Also what Java's
 * SurfaceSystem heaps up: the pillars of eroded badlands and the great
 * icebergs of frozen oceans.
 */
const BAD = new Set([BIO.BADLANDS, BIO.ERODED_BADLANDS, BIO.WOODED_BADLANDS]);
const SANDY = new Set([BIO.WARM_OCEAN, BIO.BEACH, BIO.SNOWY_BEACH, BIO.DESERT]);
const SAND_FLOOR = new Set([BIO.WARM_OCEAN, BIO.LUKEWARM_OCEAN, BIO.DEEP_LUKEWARM_OCEAN]);
const FROZEN = new Set([BIO.FROZEN_OCEAN, BIO.DEEP_FROZEN_OCEAN]);
const SHADES = [B.TERRACOTTA_BLOCK, B.ORANGE_TERRACOTTA, B.YELLOW_TERRACOTTA, B.BROWN_TERRACOTTA, B.RED_TERRACOTTA, B.WHITE_TERRACOTTA, B.LIGHT_GRAY_TERRACOTTA];
const ICE = B.ICE, PACKED = B.PACKED_ICE;

/** One column while it is being laid out. */
export interface Plot {
  x: number; z: number; biome: number;
  /** Is the land steep here, on the sides Java looks at? */
  steep: boolean;
}

export class Ground {
  private readonly n: Record<'surface' | 'second' | 'bands' | 'pillar' | 'roof' | 'spires' | 'bergs' | 'bergRoof' | 'berg' | 'swamp' | 'calcite' | 'gravel' | 'powder' | 'packed' | 'ice' | 'sulfur' | 'cold' | 'small', Normal>;
  private readonly bands = new Uint16Array(192).fill(SHADES[0]);

  constructor(readonly seed: number, private readonly roof = LAND_TOP) {
    const all = Xoro.of(seed).fork(), four = [1, 1, 1, 1], three = [1, 1, 1], one = (name: string, octave: number, amps?: number[]) => named(all, name, octave, amps);
    this.n = {
      surface: one('surface', -6, three), second: one('surface_secondary', -6, [1, 1, 0, 1]), bands: one('clay_bands_offset', -8),
      pillar: one('badlands_pillar', -2, four), roof: one('badlands_pillar_roof', -8), spires: one('badlands_surface', -6, three),
      bergs: one('iceberg_pillar', -6, four), bergRoof: one('iceberg_pillar_roof', -3), berg: one('iceberg_surface', -6, three),
      swamp: one('surface_swamp', -2), calcite: one('calcite', -9, four), gravel: one('gravel', -8, four), powder: one('powder_snow', -6, four),
      packed: one('packed_ice', -7, four), ice: one('ice', -4, four), sulfur: one('sulfur_cave_gradient', -5, [1, 0, 1]), cold: one('ice_cave_gradient', -4, [1, 0, 1]), small: one('small_patch', -3, [3]),
    };
    this.layBands(all.named('minecraft:clay_bands'));
  }

  /** Java's SurfaceSystem.generateBands. */
  private layBands(r: Xoro): void {
    const a = this.bands, flip = () => r.long()[0] < 0;
    for (let i = 0; i < 192; i++) { i += r.int(5) + 1; if (i < 192) a[i] = SHADES[1]; }
    const make = (least: number, id: number) => { for (let n = 6 + r.int(10); n > 0; n--) { const len = least + r.int(3), at = r.int(192); for (let k = 0; at + k < 192 && k < len; k++) a[at + k] = id; } };
    make(1, SHADES[2]); make(2, SHADES[3]); make(1, SHADES[4]);
    for (let n = 9 + r.int(7), k = 0, j = 0; j < n && k < 192; j++, k += r.int(16) + 4) {
      a[k] = SHADES[5];
      if (k - 1 > 0 && flip()) a[k - 1] = SHADES[6];
      if (k + 1 < 192 && flip()) a[k + 1] = SHADES[6];
    }
  }
  band(x: number, y: number, z: number): number { return this.bands[(y + Math.round(this.n.bands.at(x, 0, z) * 4) + 192) % 192]; }

  /** How deep the soil lies. */
  depth(x: number, z: number): number { return Math.trunc(this.n.surface.at(x, 0, z) * 2.75 + 3 + hashF(this.seed ^ 0x5d, x, z, 0) * 0.25); }

  /** What stands on the land of eroded badlands: up to which height, or the land's own top. */
  spire(x: number, z: number, top: number): number {
    const d = Math.min(Math.abs(this.n.spires.at(x, 0, z) * 8.25), this.n.pillar.at(x * 0.2, 0, z * 0.2) * 15);
    if (d <= 0) return top;
    const f = Math.abs(this.n.roof.at(x * 0.75, 0, z * 0.75) * 1.5), g = Math.floor(64 + Math.min(d * d * 2.5, Math.ceil(f * 50) + 24));
    return top <= g && top >= SEA_LEVEL ? Math.min(g, this.roof - 8) : top;
  }
  /** Do the pools of a swamp take the ground's top block away here? */
  pool(biome: number, x: number, z: number, top: number): boolean {
    return (biome === BIO.SWAMP ? top === SEA_LEVEL : biome === BIO.MANGROVE_SWAMP && top >= SEA_LEVEL - 2 && top <= SEA_LEVEL) && this.n.swamp.at(x, 0, z) > 0;
  }

  /** Below what `set` puts there: bands of sulfur and cinnabar, or of ice and calcite; 0 where it stays rock. */
  bandBelow(biome: number, x: number, y: number, z: number): number {
    if (biome === BIO.SULFUR_CAVES) { const v = this.n.sulfur.at(x, y, z); return v >= 0 ? (v <= 0.4 ? B.SULFUR : B.CINNABAR) : v >= -0.4 && v <= -0.1 ? B.CINNABAR : 0; }
    if (biome === BIO.ICE_CAVES) { const v = this.n.cold.at(x, y, z); return v < -0.6 || v > 0.7 ? 0 : v <= -0.5 || (v > 0.2 && v < 0.3) || v > 0.5 ? B.CALCITE : PACKED; }
    return 0;
  }

  /** The block on top, where no water lies over it; then the ones under it. */
  private top(p: Plot): number { return this.first(p) || B.GRASS_BLOCK; }
  private first(p: Plot): number {
    const { x, z, biome } = p, n = this.n, snow = () => { const v = n.powder.at(x, 0, z); return v >= 0.35 && v <= 0.6 ? B.POWDER_SNOW : B.SNOW_BLOCK; };
    switch (biome) {
      case BIO.FROZEN_PEAKS: { if (p.steep) return PACKED; const v = n.packed.at(x, 0, z), w = n.ice.at(x, 0, z); return v >= 0 && v <= 0.2 ? PACKED : w >= 0 && w <= 0.025 ? ICE : B.SNOW_BLOCK; }
      case BIO.SNOWY_SLOPES: return p.steep ? B.STONE : snow();
      case BIO.JAGGED_PEAKS: return p.steep ? B.STONE : B.SNOW_BLOCK;
      case BIO.GROVE: return snow();
      case BIO.WINDSWEPT_SAVANNA: { const v = n.surface.at(x, 0, z); return v >= 0.21212 ? B.STONE : v >= -0.060606 ? B.COARSE_DIRT : 0; }
      case BIO.OLD_GROWTH_PINE_TAIGA: case BIO.OLD_GROWTH_SPRUCE_TAIGA: { const v = n.surface.at(x, 0, z); return v >= 0.21212 ? B.COARSE_DIRT : v >= -0.11515 ? B.PODZOL : 0; }
      case BIO.ICE_SPIKES: return B.SNOW_BLOCK;
      case BIO.MUSHROOM_FIELDS: return B.MYCELIUM;
      case BIO.DAPPLED_FOREST: return n.small.at(x, 0, z) >= 1.2 ? B.COARSE_DIRT : 0;
      default: return this.both(p, true);
    }
  }
  /** Rules that hold on top and below it alike. */
  private both(p: Plot, onTop = false): number {
    const { x, z, biome } = p, n = this.n;
    switch (biome) {
      case BIO.STONY_PEAKS: return Math.abs(n.calcite.at(x, 0, z)) <= 0.0125 ? B.CALCITE : B.STONE;
      case BIO.STONY_SHORE: return Math.abs(n.gravel.at(x, 0, z)) <= 0.05 ? B.GRAVEL : B.STONE;
      case BIO.WINDSWEPT_HILLS: return n.surface.at(x, 0, z) >= 0.12121 ? B.STONE : 0;
      case BIO.WINDSWEPT_GRAVELLY_HILLS: { const v = n.surface.at(x, 0, z); return v >= 0.24242 ? B.GRAVEL : v >= 0.12121 ? B.STONE : v >= -0.12121 ? (onTop ? 0 : B.DIRT) : B.GRAVEL; }
      case BIO.MANGROVE_SWAMP: return B.MUD;
      default: return SANDY.has(biome) ? B.SAND : 0;
    }
  }
  private under(p: Plot): number {
    const { x, z, biome } = p, n = this.n, powder = () => { const v = n.powder.at(x, 0, z); return v >= 0.45 && v <= 0.58; };
    switch (biome) {
      case BIO.FROZEN_PEAKS: { if (p.steep) return PACKED; const v = n.packed.at(x, 0, z), w = n.ice.at(x, 0, z); return v >= -0.5 && v <= 0.2 ? PACKED : w >= -0.0625 && w <= 0.025 ? ICE : B.SNOW_BLOCK; }
      case BIO.SNOWY_SLOPES: return p.steep ? B.STONE : powder() ? B.POWDER_SNOW : B.SNOW_BLOCK;
      case BIO.JAGGED_PEAKS: return B.STONE;
      case BIO.GROVE: return powder() ? B.POWDER_SNOW : B.DIRT;
      case BIO.WINDSWEPT_SAVANNA: return n.surface.at(x, 0, z) >= 0.21212 ? B.STONE : B.DIRT;
      default: return this.both(p) || B.DIRT;
    }
  }

  /** The topmost block of dry land here, for whoever wants to stand a tree on it. */
  onTop(p: Plot, top: number): number {
    if (BAD.has(p.biome)) return p.biome === BIO.WOODED_BADLANDS && top >= 97 + this.depth(p.x, p.z) * 2 && !this.wooded(p) ? B.GRASS_BLOCK : p.biome === BIO.WOODED_BADLANDS && top >= 97 + this.depth(p.x, p.z) * 2 ? B.COARSE_DIRT : B.RED_SAND;
    return this.top(p);
  }
  private wooded(p: Plot): boolean { const v = this.n.surface.at(p.x, 0, p.z); return (v >= -0.909 && v <= -0.5454) || (v >= -0.1818 && v <= 0.1818) || (v >= 0.5454 && v <= 0.909); }

  /**
   * Lay the ground of a column whose rock is there already, from `top` down.
   * `wet`: where the water over it ends (the first block above), or nothing
   * for dry land. Openings in between start it anew; under `firm` there are none.
   */
  lay(p: Plot, top: number, low: number, firm: number, get: (y: number) => number, set: (y: number, id: number) => void): void {
    const soil = this.depth(p.x, p.z), { biome, x, z } = p, bad = BAD.has(biome), sand = SANDY.has(biome);
    const more = sand ? Math.trunc(((this.n.second.at(x, 0, z) + 1) / 2) * (biome === BIO.DESERT ? 30 : 6)) : 0, deep = soil + Math.max(0, more), hole = soil <= 0;
    let d = 0, wet = NaN, first = 0, next = 0, strips = false, striped = 0;
    if (bad) { striped = Math.round(this.n.bands.at(x, 0, z) * 4) + 192; const v = this.n.surface.at(x, 0, z); strips = (v >= -0.909 && v <= -0.5454) || (v >= -0.1818 && v <= 0.1818) || (v >= 0.5454 && v <= 0.909); }
    for (let y = top; y >= low; y--) {
      const cur = get(y);
      if (cur !== B.STONE) {
        if (B.FLUID_KIND[cur]) { if (wet !== wet) wet = y + 1; } else if (cur === B.AIR) wet = NaN;
        d = 0;
        continue;
      }
      // Java counts what is over a block from one.
      const above = d + 1, floor = d === 0, dry = wet !== wet || y >= wet - 1, near = wet !== wet || y + above >= wet - 6 - soil, roof = floor && (get(y - 1) === B.AIR || B.FLUID_KIND[get(y - 1)] !== 0);
      d++;
      let id = 0;
      if (floor && biome === BIO.WOODED_BADLANDS && y >= 97 + soil * 2) id = strips ? B.COARSE_DIRT : dry ? B.GRASS_BLOCK : B.DIRT;
      else if (bad) {
        if (floor) {
          if (y >= 74 + soil - above) id = strips ? B.TERRACOTTA_BLOCK : this.bands[(y + striped) % 192];
          else if (dry) id = roof ? B.RED_SANDSTONE : B.RED_SAND;
          else if (!hole) id = B.ORANGE_TERRACOTTA;
          else id = near ? B.WHITE_TERRACOTTA : B.GRAVEL;
        } else if (d <= 30 && y + above >= 63 - soil) id = y >= 63 && y + above < 74 + soil ? B.ORANGE_TERRACOTTA : this.bands[(y + striped) % 192];
        else if (d <= soil + 1 && near) id = B.WHITE_TERRACOTTA;
      }
      if (!id) {
        if (floor && dry) id = first ||= this.top(p);
        else if (near && d <= soil + 1) id = next ||= this.under(p);
        else if (near && sand && d <= deep + 1) id = B.SANDSTONE;
        else if (floor) id = biome === BIO.FROZEN_PEAKS || biome === BIO.JAGGED_PEAKS ? B.STONE : SAND_FLOOR.has(biome) ? B.SAND : B.GRAVEL;
        else if (d > (bad ? 30 : deep + 1)) { if (y < firm) break; continue; }
      }
      // Loose ground that would hang in the air is firm.
      if (roof) id = id === B.SAND ? B.SANDSTONE : id === B.GRAVEL || id === B.POWDER_SNOW ? B.STONE : id;
      if (id && id !== B.STONE) set(y, id);
    }
  }

  /** A great iceberg over a frozen sea (Java's frozenOceanExtension): what stands at a height, or nothing. */
  berg(biome: number, x: number, z: number, mild: boolean): ((y: number, water: boolean) => number) | null {
    if (!FROZEN.has(biome)) return null;
    const d = Math.min(Math.abs(this.n.berg.at(x, 0, z) * 8.25), this.n.bergs.at(x * 1.28, 0, z * 1.28) * 15);
    if (d <= 1.8) return null;
    let g = Math.min(d * d * 1.2, Math.ceil(Math.abs(this.n.bergRoof.at(x * 1.17, 0, z * 1.17) * 1.5) * 40) + 14);
    if (mild) g -= 2;
    if (g <= 2) return null;
    const sea = SEA_LEVEL + 1, low = sea - g - 7, high = sea + g, caps = 2 + Math.floor(hashF(this.seed ^ 0xbe49, x, z, 1) * 4), line = sea + 18 + Math.floor(hashF(this.seed ^ 0xbe49, x, z, 2) * 10);
    let snow = 0;
    return (y, water) => {
      const r = hashF(this.seed ^ 0xbe49, x, y, z);
      if (water ? !(y > Math.floor(low) && r > 0.15) : !(y < Math.floor(high) && r > 0.01)) return 0;
      if (snow <= caps && y > line) { snow++; return B.SNOW_BLOCK; }
      return PACKED;
    };
  }
}
