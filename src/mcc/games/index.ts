import type { MatchChoice } from '../games';
import type { MatchHost, MccMatch } from '../match';
import { BattleBox } from './battleBox';
import { HoleWall } from './holeWall';
import { ParkourTag } from './parkourTag';
import { ParkourWarrior } from './parkourWarrior';
import { SkyBattle } from './skyBattle';
import { SurvivalGames } from './survivalGames';
import { Tgttos } from './tgttos';

const KINDS: Partial<Record<MatchChoice['game'], new (host: MatchHost, key: string, slot: number, choice: MatchChoice) => MccMatch>> = {
  battle_box: BattleBox,
  parkour_tag: ParkourTag,
  sky_battle: SkyBattle,
  parkour_warrior: ParkourWarrior,
  tgttos: Tgttos,
  survival_games: SurvivalGames,
  hole_in_the_wall: HoleWall,
};
/** Still being tried out: not to be chosen yet. (The tests take them off.) */
export const soon = new Set<MatchChoice['game']>();
/** Is it built already? */
export const playable = (g: MatchChoice['game']): boolean => !!KINDS[g] && !soon.has(g);
export function newMatch(host: MatchHost, key: string, slot: number, choice: MatchChoice): MccMatch {
  const K = KINDS[choice.game];
  if (!K) throw new Error(`${choice.game} cannot be played yet`);
  return new K(host, key, slot, choice);
}
