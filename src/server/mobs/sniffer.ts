import { BLOCKS, COLLISION } from '../../world/blocks';
import { BreedGoal, FloatGoal, FollowParentGoal, Goal, JUMP, LOOK, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal, setMobGoals, type MobEnv } from './goals';
import { randomWalkTarget } from './pathfinding';
import type { Mob } from './Mob';

/**
 * Sniffers (vanilla Sniffer and SnifferAi): every now and then one puts its
 * nose to the wind, walks to a spot it has not been at, lies down there and
 * digs out a seed of a plant long gone; then it is pleased with itself and
 * leaves it for eight minutes.
 */
export const enum Nose { Nothing, Scents, Sniffs, Searches, Digs, Rises, Glad }
export interface SnifferMind { does: Nose; /** Ticks until it feels like it again. */ rest: number; /** The last places it dug. */ been: [number, number, number][] }
export const newSniffer = (): SnifferMind => ({ does: Nose.Nothing, rest: 0, been: [] });

export const DIG_REST = 9600, PLACES = 20, SEED_AT = 120;
/** vanilla #sniffer_diggable_block. */
const DIGGABLE: ReadonlySet<number> = new Set(BLOCKS.filter((b) => /^blockbound:(dirt|coarse_dirt|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block|(?:\w+_)?grass_block|podzol)$/.test(b.name)).map((b) => b.id));
const FINDS = ['blockbound:torchflower_seeds', 'blockbound:pitcher_pod'];

export const nose = (m: Mob, does: Nose): void => { if (m.sniffer!.does !== does) { m.sniffer!.does = does; m.extraVersion++; } };

/** Its nose is this far ahead of it. */
export const muzzle = (m: Mob): [number, number, number] => [m.x - Math.sin(m.yaw) * 2.25, m.y + 0.2, m.z - Math.cos(m.yaw) * 2.25];

class SniffGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private t = 0;
  private long = 0;
  private to: [number, number, number] | null = null;
  constructor(m: Mob, env: MobEnv) { super(m, env); }
  private get mind(): SnifferMind { return this.m.sniffer!; }
  private get able(): boolean { const m = this.m; return !m.baby && !m.inWater && m.inLove <= 0 && !m.vehicle && !m.leash; }
  private fresh(x: number, y: number, z: number): boolean { return !this.mind.been.some(([a, b, c]) => a === x && b === y && c === z); }
  private diggable(x: number, y: number, z: number): boolean {
    const w = this.env.world;
    return DIGGABLE.has(w.getBlockOr(x, y - 1, z, 0)) && Number.isNaN(COLLISION[w.getBlockOr(x, y, z, 1) * 6]) && this.fresh(x, y - 1, z);
  }
  /** Somewhere new to dig, farther and farther off (vanilla calculateDigPosition). */
  private spot(): [number, number, number] | null {
    for (let i = 0; i < 5; i++) {
      const t = randomWalkTarget(this.env.world, this.m, () => this.env.rand(), 10 + 2 * i, 3, () => this.env.rand(), true);
      if (!t) continue;
      const x = Math.floor(t.x), y = Math.floor(t.y), z = Math.floor(t.z);
      if (this.diggable(x, y, z)) return [x, y, z];
    }
    return null;
  }
  private turnTo(does: Nose, long: number): void { this.t = 0; this.long = long; nose(this.m, does); }
  canUse(): boolean {
    if (!this.able || !this.m.onGround) return false;
    if (this.mind.rest <= 0) return Math.floor(this.env.rand() * 100) === 0;
    return Math.floor(this.env.rand() * 400) === 0; // only a breath of the air
  }
  start(): void {
    this.m.stopNavigation();
    this.to = null;
    const sniffs = this.mind.rest <= 0;
    this.turnTo(sniffs ? Nose.Sniffs : Nose.Scents, 40 + Math.floor(this.env.rand() * 41));
    this.env.sound(this.m, sniffs ? 'entity.sniffer.sniffing' : 'entity.sniffer.scenting');
  }
  canContinue(): boolean { return this.able && this.mind.does !== Nose.Nothing; }
  stop(): void { nose(this.m, Nose.Nothing); this.m.stopNavigation(); }
  tick(): void {
    const { m, env, mind } = this, r = (a: number, b: number) => a + Math.floor(env.rand() * (b - a + 1));
    this.t++;
    switch (mind.does) {
      case Nose.Scents: if (this.t >= this.long) nose(m, Nose.Nothing); break;
      case Nose.Sniffs:
        if (this.t < this.long) break;
        this.to = this.spot();
        if (!this.to) { nose(m, Nose.Nothing); break; }
        this.turnTo(Nose.Searches, 600);
        break;
      case Nose.Searches: {
        const [x, y, z] = this.to!;
        if (this.t % 20 === 1) env.sound(m, 'entity.sniffer.searching');
        if ((x + 0.5 - m.x) ** 2 + (z + 0.5 - m.z) ** 2 < 2.25 && Math.abs(y - m.y) < 1.5) {
          m.stopNavigation();
          // It lies down there and digs where its nose is, so that must be earth too.
          const [a, b, c] = muzzle(m).map(Math.floor), at: [number, number, number] | null = this.diggable(a, b, c) ? [a, b - 1, c] : this.diggable(x, y, z) ? [x, y - 1, z] : null;
          if (!at) { nose(m, Nose.Nothing); break; }
          this.to = at;
          this.turnTo(Nose.Digs, r(160, 180));
          break;
        }
        if (!m.navigating && this.t % 10 === 1 && !m.navigateTo(env.world, x + 0.5, y, z + 0.5, 1.25)) { nose(m, Nose.Nothing); break; }
        if (this.t >= this.long) nose(m, Nose.Nothing);
        break;
      }
      case Nose.Digs: {
        const [x, y, z] = this.to!;
        if (this.t % 10 === 0) { env.sound(m, 'entity.sniffer.digging'); env.blockBroken(x, y, z, env.world.getBlock(x, y, z)); }
        if (this.t === SEED_AT) {
          const [a, b, c] = muzzle(m);
          env.yields?.(a, b, c, FINDS[Math.floor(env.rand() * FINDS.length)]);
          env.sound(m, 'entity.sniffer.drop_seed');
        }
        if (this.t < this.long) break;
        mind.rest = DIG_REST;
        mind.been.unshift([x, y, z]);
        mind.been.length = Math.min(mind.been.length, PLACES);
        env.sound(m, 'entity.sniffer.digging_stop');
        this.turnTo(Nose.Rises, 40);
        break;
      }
      case Nose.Rises:
        if (this.t < this.long) break;
        env.sound(m, 'entity.sniffer.happy');
        this.turnTo(Nose.Glad, r(40, 100));
        break;
      case Nose.Glad: if (this.t >= this.long) nose(m, Nose.Nothing); break;
      default: break;
    }
  }
}

setMobGoals('sniffer', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 2));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(4, new FollowParentGoal(m, env, 1.25));
  goals.add(5, new SniffGoal(m, env));
  goals.add(6, new StrollGoal(m, env, 1, 80));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
});
