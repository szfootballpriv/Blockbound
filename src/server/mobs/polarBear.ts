import { StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import type { Mob } from './Mob';
import { NearestMobTargetGoal } from './tamable';
import { DefendGoal, HuntGoal, MaulGoal, RestGoal, TerritoryGoal, common, youngBy } from './wild';

/**
 * The polar bear. It keeps to itself as in Java Edition (vanilla PolarBear):
 * leaves you alone until you hurt it or come near its cub, rears up before
 * it strikes, every grown bear about comes to help, a hurt cub runs, and it
 * hunts foxes. Here it is the strongest of the bears and one of the
 * wildlife (wild.ts): it has it out with the others, hunts seals and has a
 * special blow.
 */
class PolarMaulGoal extends MaulGoal {
  protected strike(p: MobPlayer, sees: boolean, d2: number): void {
    super.strike(p, sees, d2);
    // Up on its hind legs for the great one too, and down with both paws.
    if (this.windup > 1) this.m.standing = true;
  }
}

/** With a cub by its side it goes for players within 10 blocks (vanilla PolarBearAttackPlayersGoal). */
class GuardCubGoal extends TerritoryGoal {
  constructor(m: Mob, env: MobEnv) { super(m, env, () => (youngBy(m, env, 8) ? 10 : 0)); }
}

setMobGoals('polar_bear', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new PolarMaulGoal(m, env, 300));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 2400 : 1 / 700), 8));
  goals.add(10, new StrollGoal(m, env, 1));
  targets.add(2, new GuardCubGoal(m, env));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new NearestMobTargetGoal(m, env, (o) => !m.baby && o.type === 'fox', { mustSee: true }));
  targets.add(4, new HuntGoal(m, env));
});
