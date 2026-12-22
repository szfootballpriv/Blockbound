import { SHELF_SPOTS, shelfAt } from '../inventory/stations';
import { BLOCKS, BOOKSHELF, STAND_BOTTLES, ENCHANTING_TABLE, FIRE_AGE, HIVE_STATE, MAX_HONEY, FLUID_KIND, FLUID_LAVA, IGNITE_ODDS, IS_SOLID, AIR, BLOCK_COUNT } from '../world/blocks';
import { sturdyTop } from '../world/rules';
import type { Particles } from './Particles';

/**
 * Client-side ambient block effects (vanilla ClientLevel.animateTick): every
 * tick, 667 random cells within 16 blocks of the player and 667 within 32 get
 * a chance to show something. Fire smokes, lava spits embers, lit furnaces
 * flicker. Purely visual; the server never sees it. `sound` is the hook the
 * sound system plugs into.
 */
export interface BlockGetter {
  getBlock(x: number, y: number, z: number): number;
}

const FURNACE_STEP: Record<string, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
/** Per block id: 0 nothing, 1 fire, 2 lava, 3 lit furnace, 4 torch, 5 a hive full of honey, 6 an enchanting table, 7 a brewing stand. */
const KIND = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) {
  if (FIRE_AGE[b.id] >= 0) KIND[b.id] = 1;
  else if (FLUID_KIND[b.id] === FLUID_LAVA) KIND[b.id] = 2;
  else if (b.menu === 'furnace' && b.lightEmission > 0) KIND[b.id] = 3;
  else if (b.renderType === 'torch') KIND[b.id] = 4;
  else if (HIVE_STATE[b.id]?.honey === MAX_HONEY) KIND[b.id] = 5;
  else if (b.id === ENCHANTING_TABLE) KIND[b.id] = 6;
  else if (STAND_BOTTLES[b.id] >= 0) KIND[b.id] = 7;
}

export class AmbientFx {
  /** Called for ambient sounds (kind, position, chance already rolled). */
  sound: ((kind: 'fire' | 'lavaPop' | 'lava' | 'furnace', x: number, y: number, z: number) => void) | null = null;

  constructor(private world: BlockGetter, private particles: Particles) {}

  tick(px: number, py: number, pz: number): void {
    const bx = Math.floor(px), by = Math.floor(py), bz = Math.floor(pz);
    const r = (n: number) => Math.floor(Math.random() * n);
    for (let i = 0; i < 667; i++) {
      this.at(bx + r(16) - r(16), by + r(16) - r(16), bz + r(16) - r(16));
      this.at(bx + r(32) - r(32), by + r(32) - r(32), bz + r(32) - r(32));
    }
  }

  private at(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    const k = KIND[id];
    if (k === 0) return;
    const w = this.world, p = this.particles, rnd = Math.random;
    if (k === 1) {
      // Vanilla FireBlock.animateTick.
      if (rnd() < 1 / 24) this.sound?.('fire', x + 0.5, y + 0.5, z + 0.5);
      const below = w.getBlock(x, y - 1, z);
      if (IGNITE_ODDS[below] > 0 || sturdyTop(below)) {
        for (let n = 0; n < 3; n++) p.smoke(x + rnd(), y + rnd() * 0.5 + 0.5, z + rnd(), 0, 0, 0, true);
        return;
      }
      // Burning on walls: smoke along the flammable sides.
      if (IGNITE_ODDS[w.getBlock(x - 1, y, z)]) for (let n = 0; n < 2; n++) p.smoke(x + rnd() * 0.1, y + rnd(), z + rnd(), 0, 0, 0, true);
      if (IGNITE_ODDS[w.getBlock(x + 1, y, z)]) for (let n = 0; n < 2; n++) p.smoke(x + 1 - rnd() * 0.1, y + rnd(), z + rnd(), 0, 0, 0, true);
      if (IGNITE_ODDS[w.getBlock(x, y, z - 1)]) for (let n = 0; n < 2; n++) p.smoke(x + rnd(), y + rnd(), z + rnd() * 0.1, 0, 0, 0, true);
      if (IGNITE_ODDS[w.getBlock(x, y, z + 1)]) for (let n = 0; n < 2; n++) p.smoke(x + rnd(), y + rnd(), z + 1 - rnd() * 0.1, 0, 0, 0, true);
      if (IGNITE_ODDS[w.getBlock(x, y + 1, z)]) for (let n = 0; n < 2; n++) p.smoke(x + rnd(), y + 1 - rnd() * 0.1, z + rnd(), 0, 0, 0, true);
    } else if (k === 2) {
      // Vanilla LavaFluid.animateTick: embers pop out of open lava surfaces.
      const above = w.getBlock(x, y + 1, z);
      if (above !== AIR || IS_SOLID[above]) return;
      if (rnd() < 0.01) { p.lavaPop(x + rnd(), y + 1, z + rnd()); this.sound?.('lavaPop', x + 0.5, y + 1, z + 0.5); }
      if (rnd() < 0.005) this.sound?.('lava', x + 0.5, y + 1, z + 0.5);
    } else if (k === 6) {
      // vanilla EnchantingTableBlock.animateTick: signs drift over from each shelf that counts.
      for (const s of SHELF_SPOTS) if (rnd() < 1 / 16 && shelfAt((dx, dy, dz) => w.getBlock(x + dx, y + dy, z + dz) === BOOKSHELF, (dx, dy, dz) => BLOCKS[w.getBlock(x + dx, y + dy, z + dz)].replaceable, s))
        p.glyph(x + 0.5, y + 2, z + 0.5, s[0] + rnd() - 0.5, s[1] - rnd() - 1, s[2] + rnd() - 0.5);
    } else if (k === 7) {
      // vanilla BrewingStandBlock.animateTick.
      p.smoke(x + 0.4 + rnd() * 0.2, y + 0.7 + rnd() * 0.3, z + 0.4 + rnd() * 0.2);
    } else if (k === 5) {
      // vanilla BeehiveBlock.animateTick: honey drips from under it.
      if (rnd() < 0.7 && !IS_SOLID[w.getBlock(x, y - 1, z)]) p.honey(x + rnd(), y - 0.06, z + rnd());
    } else if (k === 4) {
      // Vanilla TorchBlock / WallTorchBlock.animateTick: smoke and a flame at the tip,
      // which leans 0.27 away from the wall and sits 0.22 higher on a wall torch.
      const attach = BLOCKS[id].attach;
      let tx = x + 0.5, ty = y + 0.7, tz = z + 0.5;
      if (attach) {
        const [sx, sz] = FURNACE_STEP[attach];
        tx += sx * 0.27; tz += sz * 0.27; ty += 0.22;
      }
      p.smoke(tx, ty, tz);
      p.flame(tx, ty, tz);
    } else {
      // Vanilla FurnaceBlock.animateTick: smoke and a flame at the mouth.
      if (rnd() < 0.1) this.sound?.('furnace', x + 0.5, y, z + 0.5);
      const [sx, sz] = FURNACE_STEP[BLOCKS[id].facing ?? 'south'];
      const h = rnd() * 0.6 - 0.3;
      const ox = sx !== 0 ? sx * 0.52 : h, oz = sz !== 0 ? sz * 0.52 : h;
      const oy = rnd() * 6 / 16;
      p.smoke(x + 0.5 + ox, y + oy, z + 0.5 + oz);
      p.flame(x + 0.5 + ox, y + oy, z + 0.5 + oz);
    }
  }
}
