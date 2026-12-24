import { Node } from '../../commands/tree';
import type { Source } from './source';
import { HOUSE_COMMANDS } from './list/house';
import { LOGIC_COMMANDS } from './list/logic';
import { PLAYER_COMMANDS } from './list/players';
import { WORLD_COMMANDS } from './list/world';

export function allCommands(): Node<Source> {
  const root = new Node<Source>('', null);
  return root.add(...PLAYER_COMMANDS(), ...WORLD_COMMANDS(), ...LOGIC_COMMANDS(root), ...HOUSE_COMMANDS());
}
