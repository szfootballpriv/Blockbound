import { SHELF_SPOTS, shelfAt } from '../inventory/stations';
import { BLOCKS, BOOKSHELF, STAND_BOTTLES, ENCHANTING_TABLE, FIRE_AGE, HIVE_STATE, MAX_HONEY, FLUID_KIND, FLUID_LEVEL, GHAST_STATE, FLUID_LAVA, IGNITE_ODDS, IS_SOLID, AIR, BLOCK_COUNT } from '../world/blocks';
import { sturdyTop } from '../world/rules';
import type { Particles } from './Particles';
import { CAMPFIRE_STATE, CRYING_OBSIDIAN, NETHER_PORTAL_Z, RESPAWN_ANCHORS, SOUL_FIRE, SOUL_TORCH, SOUL_WALL_TORCHES } from '../world/blocks';
import type { BiomeAir } from '../world/biomes';
import { IS_OPAQUE } from '../world/blocks';
import { FLUID_WATER, POTENT_SULFUR, SPORE_BLOSSOM, stOf } from '../world/blocks';
import { DRAGON_EGG, END_GATEWAY, END_PORTAL } from '../world/blocks';
import { CURRENT } from '../world/bubbles';
import { COPPER_TORCH, COPPER_WALL_TORCHES } from '../world/blocks';
import { CANDLE_STICKS } from '../world/restBlocks';
import type { World } from '../world/World';
import { RS_STATE, type RsState } from '../world/blocks';
import { EAST, NORTH, POWER_IN, SOUTH, WEST, dustColour, wireShape, wayOf, DX, DY, DZ } from '../world/signals';

/**
 * Client-side ambient block effects (vanilla ClientLevel.animateTick): every
 * tick, 667 random cells within 16 blocks of the player and 667 within 32 get
 * a chance to show something. Fire smokes, lava spits embers, lit furnaces
 * flicker. Purely visual; the server never sees it. `sound` is the hook the
 * sound system plugs into.
 */
const FURNACE_STEP: Record<string, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
/** Per block id: 0 nothing, 1 fire, 2 lava, 3 lit furnace, 4 torch, 5 a hive full of honey, 6 an enchanting table, 7 a brewing stand, 8 a portal, 9 crying obsidian, 10 a respawn anchor with a charge, 11 a campfire, 12 a bubble column, 13 running water, 14 a dried ghast. */
const KIND = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) {
  const rs = RS_STATE[b.id];
  if (rs) KIND[b.id] = rs.kind === 'wire' && rs.power ? 15 : rs.kind === 'torch' && rs.lit ? 16 : (rs.kind === 'repeater' || rs.kind === 'lever') && rs.powered ? 17 : rs.kind === 'ore' ? 18 : 0;
  else if (/^blockbound:end_rod(_|$)/.test(b.name)) KIND[b.id] = 20;
  else if (stOf(b.id, 'candle')?.lit || stOf(b.id, 'candle_cake')?.lit) KIND[b.id] = 27;
  else if (stOf(b.id, 'ender_chest')) KIND[b.id] = 28;
  else if (b.id === END_PORTAL) KIND[b.id] = 21;
  else if (b.id === END_GATEWAY) KIND[b.id] = 22;
  else if (b.id === DRAGON_EGG) KIND[b.id] = 23;
  else if (stOf(b.id, 'spike')?.way === 'down' && stOf(b.id, 'spike')!.part === 'tip') KIND[b.id] = 24;
  else if (b.id === SPORE_BLOSSOM) KIND[b.id] = 25;
  else if (stOf(b.id, 'potent') && b.id !== POTENT_SULFUR.dry) KIND[b.id] = 26;
  else if (CURRENT[b.id]) KIND[b.id] = 12;
  else if (GHAST_STATE[b.id]) KIND[b.id] = 14;
  else if (FIRE_AGE[b.id] >= 0) KIND[b.id] = 1;
  else if (FLUID_KIND[b.id] === FLUID_LAVA) KIND[b.id] = 2;
  else if (FLUID_KIND[b.id] && FLUID_LEVEL[b.id] > 0 && FLUID_LEVEL[b.id] < 8) KIND[b.id] = 13;
  else if (b.menu === 'furnace' && b.lightEmission > 0) KIND[b.id] = 3;
  else if (b.renderType === 'torch') KIND[b.id] = 4;
  else if (HIVE_STATE[b.id]?.honey === MAX_HONEY) KIND[b.id] = 5;
  else if (b.id === ENCHANTING_TABLE) KIND[b.id] = 6;
  else if (STAND_BOTTLES[b.id] >= 0) KIND[b.id] = 7;
  else if (b.renderType === 'portal') KIND[b.id] = 8;
  else if (b.id === CRYING_OBSIDIAN) KIND[b.id] = 9;
  else if (CAMPFIRE_STATE[b.id]?.lit) KIND[b.id] = 11;
  else if (RESPAWN_ANCHORS.indexOf(b.id) > 0) KIND[b.id] = 10;
}
const SOUL = new Set([SOUL_FIRE, SOUL_TORCH, ...Object.values(SOUL_WALL_TORCHES)]);
const COPPER = new Set([COPPER_TORCH, ...Object.values(COPPER_WALL_TORCHES)]);
/** Motes in the air stop here, or they would crowd out everything else. */
const MOST_IN_AIR = 2600;

export class AmbientFx {
  /** Called for ambient sounds (kind, position, chance already rolled). */
  sound: ((kind: 'fire' | 'lavaPop' | 'lava' | 'furnace' | 'portal' | 'campfire' | 'upwelling' | 'whirlpool' | 'anchor' | 'drip' | 'water' | 'ghast' | 'candle', x: number, y: number, z: number) => void) | null = null;

  /** What drifts in the air over a column. */
  airAt: ((x: number, z: number) => BiomeAir | undefined) | null = null;

  /** What a creative player holds: barriers and light show where they are (vanilla ClientLevel.getMarkerParticleTarget). */
  seeks: (() => string | null) | null = null;
  private sought = '';

  private deaf: (() => void) | null = null;
  constructor(private world: World, private particles: Particles) { this.watch(world); }

  /** Look at this world from now on. */
  watch(world: World): void {
    this.deaf?.();
    this.world = world;
    // A frame that is lit fills with sparks.
    this.deaf = world.onBlockChanged(({ x, y, z, prev, id }) => { if (KIND[id] === 8 && KIND[prev] !== 8) for (let n = 0; n < 6; n++) this.portalSparks(x, y, z, id); });
  }

  /** vanilla NetherPortalBlock.animateTick: sparks from both sides. */
  private portalSparks(x: number, y: number, z: number, id: number): void {
    const rnd = Math.random, p = this.particles;
    for (let n = 0; n < 4; n++) {
      const s = rnd() < 0.5 ? -1 : 1, out = rnd() * 2 * s, u = (rnd() - 0.5) * 0.5, v = (rnd() - 0.5) * 0.5;
      if (id === NETHER_PORTAL_Z) p.portal(x + 0.5 + 0.25 * s, y + rnd(), z + rnd(), out, u, v); else p.portal(x + rnd(), y + rnd(), z + 0.5 + 0.25 * s, v, u, out);
    }
  }

  private enderSparks(x: number, y: number, z: number): void {
    const rnd = Math.random;
    for (let n = 0; n < 3; n++) {
      const a = rnd() < 0.5 ? -1 : 1, b = rnd() < 0.5 ? -1 : 1;
      this.particles.portal(x + 0.5 + 0.25 * a, y + rnd(), z + 0.5 + 0.25 * b, rnd() * a, (rnd() - 0.5) * 0.125, rnd() * b);
    }
  }

  /** Specks of redstone about what carries a signal. */
  private red(id: number, x: number, y: number, z: number): void {
    const w = this.world, p = this.particles, rnd = Math.random, s = RS_STATE[id] as RsState, near = () => (rnd() - 0.5) * 0.2;
    if (s.kind === 'wire') {
      // vanilla RedStoneWireBlock.animateTick: along each arm, or close about the middle where there is none.
      const shape = wireShape(w, x, y, z, s.dot), colour = dustColour(POWER_IN[id]);
      [EAST, WEST, SOUTH, NORTH].forEach((d, i) => {
        const on = shape >> i & 1, up = shape >> (i + 4) & 1;
        const along = (a: number, b: number, from: number, to: number) => {
          if (rnd() >= 0.2 * (to - from)) return;
          const t = from + (to - from) * rnd();
          p.dust(x + 0.5 + 0.4375 * DX[a] + t * DX[b], y + 0.5 + 0.4375 * DY[a] + t * DY[b], z + 0.5 + 0.4375 * DZ[a] + t * DZ[b], colour);
        };
        if (up) along(d, 1, -0.5, 0.5);
        along(0, d, 0, on ? 0.5 : 0.3);
      });
    } else if (s.kind === 'torch') {
      const [sx, sz] = s.attach ? FURNACE_STEP[s.attach] : [0, 0], up = s.attach ? 0.22 : 0;
      p.dust(x + 0.5 + near() + sx * 0.27, y + 0.7 + near() + up, z + 0.5 + near() + sz * 0.27);
    } else if (s.kind === 'repeater') {
      // Over the torch that stands still or over the one that is moved.
      const d = wayOf(s.facing), f = (rnd() < 0.5 ? -5 : s.delay * 2 - 1) / 16;
      p.dust(x + 0.5 + near() + f * DX[d], y + 0.4 + near(), z + 0.5 + near() + f * DZ[d]);
    } else if (s.kind === 'lever') {
      if (rnd() >= 0.25) return;
      const d = wayOf(s.facing), o = s.face === 'floor' ? 1 : s.face === 'ceiling' ? 0 : d;
      p.dust(x + 0.5 - 0.1 * DX[d] - 0.2 * DX[o], y + 0.5 - 0.2 * DY[o], z + 0.5 - 0.1 * DZ[d] - 0.2 * DZ[o], 0xff0000, 0.5);
    } else for (let d = 0; d < 6; d++) {
      // vanilla RedStoneOreBlock.spawnParticles: a speck off every open face.
      if (IS_OPAQUE[w.getBlock(x + DX[d], y + DY[d], z + DZ[d])]) continue;
      p.dust(DX[d] ? x + 0.5 + 0.5625 * DX[d] : x + rnd(), DY[d] ? y + 0.5 + 0.5625 * DY[d] : y + rnd(), DZ[d] ? z + 0.5 + 0.5625 * DZ[d] : z + rnd());
    }
  }

  tick(px: number, py: number, pz: number): void {
    const bx = Math.floor(px), by = Math.floor(py), bz = Math.floor(pz);
    const r = (n: number) => Math.floor(Math.random() * n), held = this.seeks?.() ?? '';
    this.sought = held === 'blockbound:barrier' || held === 'blockbound:light' ? held : '';
    for (let i = 0; i < 667; i++) {
      this.at(bx + r(16) - r(16), by + r(16) - r(16), bz + r(16) - r(16));
      this.at(bx + r(32) - r(32), by + r(32) - r(32), bz + r(32) - r(32));
    }
  }

  private at(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    const k = KIND[id], p = this.particles, rnd = Math.random;
    if (id === AIR && this.airAt) {
      const air = this.airAt(x, z);
      if (air && rnd() <= air.chance && p.liveCount < MOST_IN_AIR) p.mote(air.particle, x + rnd(), y + rnd(), z + rnd());
    }
    if (this.sought && BLOCKS[id].item === this.sought) { p.mark(x + 0.5, y + 0.5, z + 0.5, this.sought === 'blockbound:light' ? `light_${stOf(id, 'light')!.level}` : 'barrier_item'); return; }
    if (k === 0) return;
    if (k >= 20) {
      if (k === 20) { if (rnd() < 0.2) { const g = () => (rnd() - 0.5) * 0.012; p.rod(x + 0.5 + (rnd() - 0.5) * 0.5, y + 0.5 + (rnd() - 0.5) * 0.5, z + 0.5 + (rnd() - 0.5) * 0.5, g(), g(), g()); } }
      else if (k === 24) {
        // vanilla PointedDripstoneBlock.animateTick: water and lava over its root seep through; without either it drips too, seldom.
        const s = stOf(id, 'spike')!;
        if (s.wet || rnd() > 0.12) return;
        let top = y + 1;
        while (stOf(this.world.getBlockOr(x, top, z, 0), 'spike') && top < y + 11) top++;
        const over = FLUID_KIND[this.world.getBlockOr(x, top + 1, z, 0)], hot = over === FLUID_LAVA;
        if (!over && rnd() > 0.17) return;
        p.drip(x + 0.5, y + 0.28, z + 0.5, hot ? 1 : 0.24, hot ? 0.45 : 0.4, hot ? 0.08 : 1);
      } else if (k === 25) {
        // vanilla SporeBlossomBlock.animateTick: one falls from it, and a haze of them hangs about.
        p.mote('spore', x + rnd(), y + 0.7, z + rnd());
        for (let n = 0; n < 14; n++) { const mx = x + Math.floor((rnd() * 2 - 1) * 10), my = y - Math.floor(rnd() * 10), mz = z + Math.floor((rnd() * 2 - 1) * 10); if (!IS_SOLID[this.world.getBlockOr(mx, my, mz, 1)]) p.mote('spore', mx + rnd(), my + rnd(), mz + rnd()); }
      } else if (k === 26) {
        // Bubbles under water, and the gas that lies on it.
        let top = y + 1;
        while (FLUID_KIND[this.world.getBlockOr(x, top, z, 0)] === FLUID_WATER && top < y + 6) top++;
        p.bubble(x + rnd(), y + 1 + rnd() * 0.5, z + rnd());
        for (let n = 0; n < 2; n++) p.effect(x + 0.5 + (rnd() - 0.5) * 3, top + rnd() * 1.2, z + 0.5 + (rnd() - 0.5) * 3, rnd() < 0.5 ? 0xd9d65a : 0xa9b43c);
      } else if (k === 27) {
        // vanilla AbstractCandleBlock.addParticlesAndSound, over every wick.
        const on = stOf(id, 'candle'), wicks: readonly (readonly number[])[] = on ? CANDLE_STICKS[on.count - 1] : [[8, 8, 14]];
        for (const [wx, wz, high] of wicks) {
          const at = [x + wx / 16, y + (high + 2) / 16, z + wz / 16] as const, chance = rnd();
          if (chance < 0.3) { p.smoke(...at); if (chance < 0.17) this.sound?.('candle', ...at); }
          p.flame(...at, 0, 0, 0, false, true);
        }
      } else if (k === 28) this.enderSparks(x, y, z); // vanilla EnderChestBlock.animateTick
      else if (k === 21) p.smoke(x + rnd(), y + 0.8, z + rnd()); // vanilla EndPortalBlock.animateTick
      else for (let n = k === 22 ? 4 : 1; n > 0; n--) { const s = () => (rnd() - 0.5) * (k === 22 ? 2 : 1); p.portal(x + rnd(), y + rnd(), z + rnd(), s(), s(), s()); }
      return;
    }
    if (k >= 15) { this.red(id, x, y, z); return; }
    const w = this.world;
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
      const above = w.getBlock(x, y + 1, z), below = w.getBlock(x, y - 1, z);
      // Drops gather under a ceiling with lava on it.
      if (IS_OPAQUE[below] && w.getBlock(x, y - 2, z) === AIR && rnd() < 0.1) p.drip(x + rnd(), y - 1.06, z + rnd(), 1, 0.45, 0.08);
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
      if (rnd() < 0.7 && !IS_SOLID[w.getBlock(x, y - 1, z)]) { p.honey(x + rnd(), y - 0.06, z + rnd()); if (rnd() < 0.04) this.sound?.('drip', x + 0.5, y, z + 0.5); }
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
      p.flame(tx, ty, tz, 0, 0, 0, SOUL.has(id) || (COPPER.has(id) && 'copper'));
    } else if (k === 8) {
      if (rnd() < 0.01) this.sound?.('portal', x + 0.5, y + 0.5, z + 0.5);
      this.portalSparks(x, y, z, id);
    } else if (k === 9) {
      // vanilla CryingObsidianBlock.animateTick: tears from its sides and from below.
      if (rnd() >= 0.2) return;
      const [dx, dy, dz] = [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][Math.floor(rnd() * 5)];
      if (IS_OPAQUE[w.getBlock(x + dx, y + dy, z + dz)]) return;
      p.drip(dx ? x + 0.5 + dx * 0.56 : x + rnd(), dy ? y - 0.06 : y + rnd(), dz ? z + 0.5 + dz * 0.56 : z + rnd(), 0.51, 0.13, 0.95);
    } else if (k === 11) {
      // vanilla CampfireBlock.animateTick.
      if (rnd() < 0.1) this.sound?.('campfire', x + 0.5, y + 0.5, z + 0.5);
      if (!CAMPFIRE_STATE[id]!.soul && rnd() < 0.2) p.lavaPop(x + 0.5, y + 0.5, z + 0.5);
    } else if (k === 12) {
      // vanilla BubbleColumnBlock.animateTick.
      const down = CURRENT[id] < 0;
      if (down) p.bubble(x + 0.5, y + 0.8, z + 0.5, true);
      else { p.bubble(x + 0.5, y, z + 0.5); p.bubble(x + rnd(), y + rnd(), z + rnd()); }
      if (rnd() < 0.005) this.sound?.(down ? 'whirlpool' : 'upwelling', x + 0.5, y + 0.5, z + 0.5);
    } else if (k === 14) {
      // vanilla DriedGhastBlock.animateTick: 1 time in 40, livelier in water.
      if (rnd() < 1 / 40) this.sound?.('ghast', x + 0.5, y + 0.5, z + 0.5);
    } else if (k === 13) {
      // vanilla WaterFluid.animateTick: a stream murmurs.
      if (rnd() < 1 / 64) this.sound?.('water', x + 0.5, y + 0.5, z + 0.5);
    } else if (k === 10) {
      // vanilla RespawnAnchorBlock.animateTick.
      if (rnd() < 0.01) this.sound?.('anchor', x + 0.5, y + 0.5, z + 0.5);
      p.portal(x + rnd(), y + 1, z + rnd(), 0, rnd() * 0.6, 0, true);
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
