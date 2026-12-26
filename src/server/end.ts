import { MAX_Y } from '../world/constants';
import { EndGenerator } from '../world/gen/EndGenerator';
import { ARRIVAL, gatewayCells, isletCells } from '../world/gen/end/places';
import { DragonFight, type SavedFight } from './dragonFight';
import { tallest } from './endGates';
import type { GameServer } from './GameServer';

type Spot = { x: number; y: number; z: number };
interface Exit extends Spot { /** Just there, not on the ground about. */ exact: boolean }
export interface SavedEnd { exits?: [number, number, number, number, number, number, 0 | 1][]; fight?: SavedFight }

const keyOf = (p: Spot) => `${p.x},${p.y},${p.z}`;

/** What only the End has: gateways that lead somewhere, and the fight with the dragon. Saved with the world. */
export class TheEnd {
  /** The land as it was made, to look up what is where without loading it. */
  readonly land: EndGenerator;
  /** Where the gateways lead that have been gone through (or stand opposite one that has). */
  private readonly exits = new Map<string, Exit>();
  private readonly plans = new Map<string, Spot & { ground: boolean }>();
  readonly fight: DragonFight;

  constructor(private readonly s: GameServer, saved?: SavedEnd) {
    this.land = new EndGenerator(s.land.seed, s.land.version);
    for (const e of Array.isArray(saved?.exits) ? saved.exits : []) {
      if (!Array.isArray(e) || e.length < 7 || !e.every(Number.isInteger)) continue;
      this.exits.set(keyOf({ x: e[0], y: e[1], z: e[2] }), { x: e[3], y: e[4], z: e[5], exact: !!e[6] });
    }
    this.fight = new DragonFight(s, this.land, saved?.fight);
  }

  save(): SavedEnd {
    return { exits: [...this.exits].map(([k, e]) => { const [x, y, z] = k.split(',').map(Number); return [x, y, z, e.x, e.y, e.z, e.exact ? 1 : 0]; }), fight: this.fight.save() };
  }

  tick(): void { this.fight.tick(); }

  // --- Gateways ---------------------------------------------------------------------------

  /** About where a gateway leads: the ground there has to be loaded before anyone goes. */
  beyond(g: Spot): Spot {
    const known = this.exits.get(keyOf(g));
    if (known) return known;
    const own = this.land.gatewayIn(g.x >> 4, g.z >> 4);
    if (own && own.x === g.x && own.y === g.y && own.z === g.z) {
      const home = { x: ARRIVAL.x, y: ARRIVAL.y, z: ARRIVAL.z, exact: true };
      this.exits.set(keyOf(g), home);
      return home;
    }
    let plan = this.plans.get(keyOf(g));
    if (!plan) this.plans.set(keyOf(g), plan = this.plan(g));
    return plan;
  }

  /** Straight outward to the outer islands (vanilla findExitPortalXZPosTentative and findValidSpawnInChunk). */
  private plan(g: Spot): Spot & { ground: boolean } {
    const l = Math.hypot(g.x, g.z) || 1, dx = g.z || g.x ? g.x / l : 1, dz = g.z / l;
    let x = dx * 1024, z = dz * 1024;
    const rock = () => this.land.rocky(Math.floor(x) >> 4, Math.floor(z) >> 4);
    for (let i = 16; rock() && i > 0; i--) { x -= dx * 16; z -= dz * 16; }
    for (let i = 16; !rock() && i > 0; i--) { x += dx * 16; z += dz * 16; }
    const cx = Math.floor(x) >> 4, cz = Math.floor(z) >> 4;
    let best: Spot | null = null, near = Infinity;
    for (let bx = cx * 16; bx < cx * 16 + 16; bx++) for (let bz = cz * 16; bz < cz * 16 + 16; bz++) {
      const y = this.land.surface(bx, bz);
      if (y < 30) continue;
      const d = bx * bx + y * y + bz * bz;
      if (d < near) { near = d; best = { x: bx, y, z: bz }; }
    }
    return best ? { ...best, ground: true } : { x: Math.floor(x), y: 75, z: Math.floor(z), ground: false };
  }

  /** Where one comes out, with the ground there loaded: the gateway back is built the first time. */
  landing(g: Spot, near: Spot): Spot {
    const { s } = this, w = s.world;
    let exit = this.exits.get(keyOf(g));
    if (!exit) {
      if (!this.plans.get(keyOf(g))?.ground) for (const [x, y, z, id] of isletCells(near.x, near.y, near.z, s.rng)) if (w.getBlock(x, y, z) === 0) w.setBlock(x, y, z, id);
      const top = tallest(s, near.x, near.y, near.z, 16, true), at = { x: top.x, y: Math.min(top.y + 10, MAX_Y - 4), z: top.z };
      for (const [x, y, z, id] of gatewayCells(at.x, at.y, at.z)) w.setBlock(x, y, z, id);
      this.exits.set(keyOf(g), exit = { ...at, exact: false });
      this.exits.set(keyOf(at), { x: g.x, y: g.y, z: g.z, exact: false });
      this.plans.delete(keyOf(g));
    }
    if (exit.exact) return { x: exit.x + 0.5, y: exit.y, z: exit.z + 0.5 };
    const to = tallest(s, exit.x, exit.y, exit.z, 5, false);
    return { x: to.x + 0.5, y: to.y + 1, z: to.z + 0.5 };
  }
}
