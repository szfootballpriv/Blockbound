import type { GameId } from './games';

/** What one may want to tell one's side in a hurry, to be sent with one touch. */
export const QUICK: Readonly<Record<GameId, readonly string[]>> = {
  battle_box: ['Push!', 'Get back!', 'Follow me', 'Help!', 'Fill the wool', 'Go left', 'Go right', 'Heal me', 'Where are they?'],
  parkour_tag: ['I hunt', 'You hunt', 'Follow me', 'Split up', 'Stay here', 'Where is the hunter?', 'How many are left?'],
  sky_battle: ['Follow me', 'Help!', 'Attack!', 'Get back!', 'Stay here', 'Go to the middle', 'Gear up', 'Give me food', 'Where are they?'],
  parkour_warrior: ['Wait for me', 'Go on!', 'Where are you?', 'Good luck!'],
  tgttos: ['Wait for me', 'Go on!', 'Where are you?', 'Good luck!'],
  survival_games: ['Follow me', 'Help!', 'Attack!', 'Get back!', 'Stay here', 'Go to the crate', 'Gear up', 'Give me food', 'Give me armor', 'Enchant', 'Where are they?'],
  hole_in_the_wall: ['Where is the hole?', 'Come to me', 'Go to the middle', 'Stay here', 'How many are left?', 'Good luck!'],
};
