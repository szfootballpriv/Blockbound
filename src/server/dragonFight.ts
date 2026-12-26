import { AIR, BEDROCK, DRAGON_EGG } from '../world/blocks';
import { END } from '../world/dimensions';
import type { EndGenerator } from '../world/gen/EndGenerator';
import { fountainCells, gatewayCells, gatewaysOf, pillarCells, type Cell } from '../world/gen/end/places';
import type { GameServer, ServerPlayer } from './GameServer';
import { crystalBroke, setPhase, type DragonHome } from './mobs/dragon';
import type { MobDamage } from './mobs/manager';
import type { Mob } from './mobs/Mob';

/** How the dragon is called back, one after the other (vanilla DragonRespawnAnimation). */
const STAGES = ['start', 'gathering', 'pillars', 'dragon'] as const;
type Stage = (typeof STAGES)[number];

export interface SavedFight {
  /** Beaten just now; beaten ever. */
  slain: boolean; before: boolean;
  /** Which crystals stand on the pillars, a bit for each. */
  crystals: number;
  /** Gateways that have opened. */
  gates: number;
  dragon?: { x: number; y: number; z: number; yaw: number; health: number; dying?: number };
  again?: { stage: Stage; time: number; at: [number, number, number][] };
}
/** Everyone this near to the middle takes part (vanilla: 192 blocks from 0, 128, 0). */
const RANGE = 192;
/** Chunks around the middle that are kept while somebody is there: the pillars, and what it flies over. */
const HELD = 6;
/** Where it comes from, and where the beams meet. */
const HIGH = { x: 0, y: 128, z: 0 };
const NAME = 'fight';

/**
 * The fight for the End (vanilla EndDragonFight). It owns the dragon and the
 * crystals on the pillars: they are kept here and not in their chunks, so
 * that there is never a second one, whatever is loaded, left or restarted.
 */
export class DragonFight implements DragonHome {
  private slain_ = false;
  before = false;
  private standing = (1 << 10) - 1;
  private gates = 0;
  private kept: SavedFight['dragon'];
  private again: { stage: Stage; time: number; at: [number, number, number][]; crystals: Mob[] | null } | null = null;
  dragon: Mob | null = null;
  private readonly stands: (Mob | null)[] = Array(10).fill(null);
  /** Who sees how much health it has, and what they were told last. */
  private readonly told = new Map<string, string>();
  private held = false;

  constructor(private readonly s: GameServer, private readonly land: EndGenerator, saved?: SavedFight) {
    if (!saved || typeof saved !== 'object') return;
    this.slain_ = saved.slain === true;
    this.before = saved.before === true;
    if (Number.isInteger(saved.crystals)) this.standing = saved.crystals & 1023;
    if (Number.isInteger(saved.gates)) this.gates = Math.max(0, Math.min(20, saved.gates));
    const d = saved.dragon;
    if (d && [d.x, d.y, d.z, d.yaw, d.health].every(Number.isFinite)) this.kept = { ...d };
    const a = saved.again;
    if (a && STAGES.includes(a.stage) && Array.isArray(a.at)) this.again = { stage: a.stage, time: Math.max(0, Math.floor(a.time) || 0), at: a.at.filter((c) => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite)).slice(0, 4), crystals: null };
  }

  save(): SavedFight {
    this.remember();
    const a = this.again;
    return { slain: this.slain_, before: this.before, crystals: this.standing, gates: this.gates, ...(this.kept ? { dragon: { ...this.kept } } : {}), ...(a ? { again: { stage: a.stage, time: a.time, at: a.at } } : {}) };
  }
  private remember(): void {
    const m = this.dragon;
    if (m && !m.removed) this.kept = { x: m.x, y: m.y, z: m.z, yaw: m.yaw, health: m.health, ...(m.dead ? { dying: m.deathTime } : {}) };
  }

  /** It has been beaten, and nobody has called it back yet. */
  get slainNow(): boolean { return this.slain_; }
  get returning(): boolean { return !!this.again; }
  crystals(): number { let n = 0; for (let i = 0; i < 10; i++) if (this.standing >> i & 1) n++; return n; }
  crystalsNear(m: Mob): Mob | null {
    let best: Mob | null = null, near = 48 * 48;
    for (const o of this.s.mobs.mobs.values()) {
      if (o.type !== 'end_crystal' || o.removed || Math.abs(o.x - m.x) > 41 || Math.abs(o.z - m.z) > 41 || o.y > m.y + 40 || o.y < m.y - 34) continue;
      const d = (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2;
      if (d < near) { near = d; best = o; }
    }
    return best;
  }

  // --- Once a tick -------------------------------------------------------------------------

  tick(): void {
    const { s } = this, chunks = s.dimensions?.get(END.id)?.chunks;
    const here = [...s.players.values()].filter((p) => p.x * p.x + (p.y - HIGH.y) ** 2 + p.z * p.z < RANGE * RANGE);
    if (!here.length || !chunks) {
      if (this.held) { chunks?.letGo(NAME); this.held = false; }
      this.rest();
      this.tell([]);
      return;
    }
    if (!this.held) { chunks.hold(NAME, 0, 0, HELD); this.held = true; }
    if (chunks.around(0, 0, HELD)) {
      this.raiseCrystals();
      if (this.again) this.callBack();
      else if (!this.slain_ && (!this.dragon || this.dragon.removed)) this.bring();
    }
    this.tell(here);
  }

  /** Nobody is there: the dragon waits, as it was. */
  private rest(): void {
    if (!this.dragon) return;
    this.remember();
    const m = this.dragon;
    this.dragon = null;
    if (!m.removed) this.s.mobs.remove(m);
  }

  private bring(): void {
    const k = this.kept, m = this.s.mobs.spawn('ender_dragon', k?.x ?? HIGH.x, k?.y ?? HIGH.y, k?.z ?? HIGH.z, k?.yaw ?? this.s.rand() * Math.PI * 2);
    m.fleeting = m.persistent = true;
    m.dragon!.home = this;
    m.dragon!.middle = { x: 0, z: 0 };
    if (k) { m.health = Math.max(0, Math.min(m.maxHealth, k.health)); if (k.dying !== undefined) { m.dead = true; m.deathTime = k.dying; } }
    if (!m.dead && m.health <= 1 && k) setPhase(m, 'dying');
    this.dragon = m;
  }

  private raiseCrystals(): void {
    this.land.pillars.forEach((p, i) => {
      const m = this.stands[i];
      if (!(this.standing >> i & 1)) { this.stands[i] = null; return; }
      if (m && !m.removed) return;
      this.stands[i] = this.crystal(p.x + 0.5, p.height + 1, p.z + 0.5, true);
    });
  }
  private crystal(x: number, y: number, z: number, based: boolean): Mob {
    const c = this.s.mobs.spawn('end_crystal', x, y, z, 0);
    c.fleeting = c.persistent = true;
    c.based = based;
    return c;
  }

  // --- Crystals that break --------------------------------------------------------------------

  /** Any crystal in the End was broken. */
  broke(c: Mob, src: MobDamage): void {
    const i = this.stands.indexOf(c);
    if (i >= 0) { this.stands[i] = null; this.standing &= ~(1 << i); }
    if (this.again?.crystals?.includes(c)) {
      // One of the four that call it back: nothing comes of it.
      for (const o of this.again.crystals) { o.beam = null; o.extraVersion++; }
      this.again = null;
      this.freeCrystals();
      this.fountain(true);
      return;
    }
    if (this.dragon && !this.dragon.dead) crystalBroke(this.dragon, this.s.mobs, c, src.player ?? null);
  }
  private freeCrystals(): void { for (const m of this.stands) if (m) { m.sacred = false; m.beam = null; m.extraVersion++; } }

  // --- It is beaten -----------------------------------------------------------------------------

  slain(m: Mob): void {
    if (m !== this.dragon || this.slain_) return;
    this.dragon = null;
    this.kept = undefined;
    this.slain_ = true;
    this.fountain(true);
    this.openGateway();
    if (!this.before) {
      const w = this.s.world;
      let y = w.getHeight(0, 0);
      while (y > 1 && w.getBlock(0, y - 1, 0) === AIR) y--;
      this.s.setQuietly(0, y, 0, DRAGON_EGG);
    }
    this.before = true;
  }
  private put(cells: Iterable<Cell>): void { const { s } = this; s.together(() => { for (const [x, y, z, id] of cells) if (s.world.getBlock(x, y, z) !== id) s.setQuietly(x, y, z, id); }); }
  /** The fountain, with its portal or without. */
  private fountain(open: boolean): void { this.put(fountainCells(this.land.fountain, open)); }
  private openGateway(): void {
    const at = gatewaysOf(this.s.land.seed)[this.gates];
    if (!at) return;
    this.gates++;
    this.put(gatewayCells(at.x, at.y, at.z));
    this.s.fx('gatewayOpens', at.x + 0.5, at.y + 0.5, at.z + 0.5);
  }

  // --- It is called back ------------------------------------------------------------------------

  /** Somebody put a crystal down: with one on each side of the fountain it comes back (vanilla tryRespawn). */
  tryAgain(): boolean {
    if (!this.slain_ || this.again) return false;
    const y = this.land.fountain + 1, four: Mob[] = [];
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
      const x = dx * 2, z = dz * 2, c = [...this.s.mobs.touching(x, y, z, x + 1, y + 1, z + 1)].find((o) => o.type === 'end_crystal' && !o.removed);
      if (!c) return false;
      four.push(c);
    }
    this.fountain(false);
    this.again = { stage: 'start', time: 0, at: four.map((c) => [c.x, c.y, c.z]), crystals: four };
    return true;
  }

  private callBack(): void {
    const a = this.again!, { s } = this;
    if (!a.crystals) {
      // After a restart: the four are where they were, or it is over.
      const four = a.at.map(([x, y, z]) => [...s.mobs.touching(x - 0.1, y, z - 0.1, x + 0.1, y + 1, z + 0.1)].find((o) => o.type === 'end_crystal'));
      if (four.length < 4 || four.some((c) => !c)) { this.again = null; this.fountain(true); return; }
      a.crystals = four as Mob[];
    }
    const aim = (at: { x: number; y: number; z: number } | null) => { for (const c of a.crystals!) { c.beam = at && `at:${at.x},${at.y},${at.z}`; c.extraVersion++; } };
    const cry = () => s.fx('dragonGrowl', HIGH.x, HIGH.y, HIGH.z);
    const t = a.time++, go = (stage: Stage) => { a.stage = stage; a.time = 0; };
    switch (a.stage) {
      case 'start': aim(HIGH); go('gathering'); return;
      case 'gathering':
        if (t < 100) { if (t === 0 || t === 50 || t === 51 || t === 52 || t >= 95) cry(); } else go('pillars');
        return;
      case 'pillars': {
        // The pillars are made anew one by one, from the lowest.
        const at = t % 40, all = this.land.pillars.map((p, i) => ({ p, i })).sort((l, r) => l.p.height - r.p.height), one = all[Math.floor(t / 40)];
        if (at !== 0 && at !== 39) return;
        if (!one) { if (at === 0) go('dragon'); return; }
        const { p, i } = one;
        if (at === 0) { aim({ x: p.x, y: p.height + 1, z: p.z }); return; }
        const old = this.stands[i];
        if (old) { this.stands[i] = null; s.mobs.remove(old); }
        this.standing &= ~(1 << i);
        const gone: Cell[] = [];
        for (let y = p.height - 10; y <= p.height + 10; y++) for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
          // (Not what belongs to the pillar beside it.)
          if (this.land.pillars.some((o) => o !== p && Math.abs(o.x - p.x - dx) <= o.r && Math.abs(o.z - p.z - dz) <= o.r)) continue;
          if (s.world.getBlock(p.x + dx, y, p.z + dz) !== BEDROCK) gone.push([p.x + dx, y, p.z + dz, AIR]);
        }
        this.put(gone);
        s.explode({ x: p.x + 0.5, y: p.height, z: p.z + 0.5, power: 5, breaks: false, cause: 'explosion' });
        this.put(pillarCells(p));
        const c = this.stands[i] = this.crystal(p.x + 0.5, p.height + 1, p.z + 0.5, true);
        c.sacred = true; c.beam = `at:${HIGH.x},${HIGH.y},${HIGH.z}`; c.extraVersion++;
        this.standing |= 1 << i;
        return;
      }
      case 'dragon': {
        if (t < 100) { if (t === 0) aim(HIGH); if (t < 5 || t >= 80) cry(); return; }
        this.freeCrystals();
        const four = a.crystals;
        this.again = null;
        this.slain_ = false;
        this.kept = undefined;
        for (const c of four) { s.mobs.remove(c); s.explode({ x: c.x, y: c.y, z: c.z, power: 6, breaks: false, cause: 'explosion' }); }
        this.bring();
        return;
      }
    }
  }

  // --- What everyone sees of it --------------------------------------------------------------------

  private tell(here: ServerPlayer[]): void {
    const m = this.dragon, shown = !this.slain_ && m ? { name: m.displayName, health: Math.max(0, Math.round(m.health / m.maxHealth * 200) / 200) } : null, say = JSON.stringify(shown);
    const now = new Set(here.map((p) => p.id));
    for (const id of [...this.told.keys()]) if (!now.has(id)) { const p = this.s.players.get(id); if (p && this.told.get(id) !== 'null') p.send({ t: 'boss', bar: null }); this.told.delete(id); }
    for (const p of here) if ((this.told.get(p.id) ?? 'null') !== say) { this.told.set(p.id, say); p.send({ t: 'boss', bar: shown }); }
  }
  /** A new client, or one that comes back, knows nothing yet. */
  forget(id: string): void { this.told.delete(id); }
}
