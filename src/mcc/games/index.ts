import type { MatchChoice } from '../games';
import type { MatchHost, MccMatch } from '../match';
import { BattleBox } from './battleBox';

const KINDS: Partial<Record<MatchChoice['game'], new (host: MatchHost, key: string, slot: number, choice: MatchChoice) => MccMatch>> = {
  battle_box: BattleBox,
};
/** Is it built already? */
export const playable = (g: MatchChoice['game']): boolean => !!KINDS[g];
export function newMatch(host: MatchHost, key: string, slot: number, choice: MatchChoice): MccMatch {
  const K = KINDS[choice.game];
  if (!K) throw new Error(`${choice.game} cannot be played yet`);
  return new K(host, key, slot, choice);
}
