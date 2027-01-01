import type { BotLevel } from '../pvp/kit';

/** The seven minigames, always in this order. */
export const GAME_IDS = ['battle_box', 'parkour_tag', 'sky_battle', 'parkour_warrior', 'tgttos', 'survival_games', 'hole_in_the_wall'] as const;
export type GameId = (typeof GAME_IDS)[number];

export type TeamId = 'red' | 'blue' | 'green' | 'yellow' | 'orange' | 'purple' | 'cyan' | 'pink' | 'white' | 'grey' | 'brown' | 'sky';
export const TEAM_IDS: readonly TeamId[] = ['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'cyan', 'pink', 'white', 'grey', 'brown', 'sky'];
/** The colour of names and signs, of the clothes, and what the wool is called. */
export const TEAMS: Readonly<Record<TeamId, { name: string; css: string; dye: number; wool: string }>> = {
  red: { name: 'Red', css: '#ff6b5e', dye: 0xc8322a, wool: 'red_wool' },
  blue: { name: 'Blue', css: '#6fa8ff', dye: 0x3050c8, wool: 'blue_wool' },
  green: { name: 'Green', css: '#7be36a', dye: 0x4f8f2a, wool: 'lime_wool' },
  yellow: { name: 'Yellow', css: '#ffe15c', dye: 0xe8c030, wool: 'yellow_wool' },
  orange: { name: 'Orange', css: '#ffab4d', dye: 0xe87820, wool: 'orange_wool' },
  purple: { name: 'Purple', css: '#c98bff', dye: 0x8032b8, wool: 'purple_wool' },
  cyan: { name: 'Cyan', css: '#5fe0e0', dye: 0x168a96, wool: 'cyan_wool' },
  pink: { name: 'Pink', css: '#ff9ad0', dye: 0xe07aa8, wool: 'pink_wool' },
  white: { name: 'White', css: '#ffffff', dye: 0xf0f0f0, wool: 'white_wool' },
  grey: { name: 'Grey', css: '#b4b4bc', dye: 0x565a60, wool: 'gray_wool' },
  brown: { name: 'Brown', css: '#c89a6a', dye: 0x7a4c28, wool: 'brown_wool' },
  sky: { name: 'Sky', css: '#9fd4ff', dye: 0x58b0e0, wool: 'light_blue_wool' },
};

/** Ways to play a game: how many sides there are and how many are on each. One a side: everyone for themselves. */
export interface Mode { id: string; name: string; teams: number; size: number }
export interface MapInfo { id: string; name: string; about: string }

export interface GameInfo {
  id: GameId;
  name: string;
  /** The item its card shows. */
  icon: string;
  about: string;
  rules: readonly string[];
  modes: readonly Mode[];
  maps: readonly MapInfo[];
  /** So many rounds unless chosen otherwise, and what can be chosen. */
  rounds: number;
  roundChoices: readonly number[];
  /** What the last column of the results says: points, or who got how many (where the rounds on top decide it). */
  counts?: 'kills' | 'time' | 'walls';
}

export const GAMES: Readonly<Record<GameId, GameInfo>> = {
  battle_box: {
    id: 'battle_box', name: 'Battle Box', icon: 'red_wool',
    about: 'Pick a kit, wait for the glass to break, and fill the middle with your wool.',
    rules: ['Each round begins in your team\'s room: click a kit on the wall. There is one of each, and every map has its own.', '3, 2, 1, and the glass is gone. You have one life, one minute, and no armor but your boots.', 'The middle opens after ten seconds. Fill its nine blocks with your wool to win the round, or hold more of it when time runs out.', 'A healing potion waits on each side of the arena.'],
    modes: [{ id: '4v4', name: '4 v 4', teams: 2, size: 4 }, { id: '2v2', name: '2 v 2', teams: 2, size: 2 }, { id: '1v1', name: '1 v 1', teams: 2, size: 1 }],
    maps: [{ id: 'crossfire', name: 'Crossfire', about: 'A great hall of quartz and copper. The wool lies in a deep basin, galleries and a glass bridge look down on it, and passages lead in from below.' }, { id: 'overgrown', name: 'Overgrown', about: 'A stepped temple in the jungle with the wool on top, tunnels under it, a path along the cliff and a gorge with a cave.' }, { id: 'sakura', name: 'Sakura', about: 'A garden on a river. The wool lies under a great gate you can climb, between tea houses and a hill with a grotto.' }, { id: 'foundry', name: 'Foundry', about: 'The wool stands on a pillar over a pit of fire, with catwalks high above and pipes that lead in from below.' }, { id: 'icecap', name: 'Icecap', about: 'The wool is on top of a glacier with a cave of blue ice right through it, and towers to shoot from.' }, { id: 'sunken', name: 'Sunken', about: 'A temple at the bottom of the sea, under a dome of glass: a pit with the wool, halls round it, and walks above.' }],
    rounds: 9, roundChoices: [3, 5, 7, 9], counts: 'kills',
  },
  parkour_tag: {
    id: 'parkour_tag', name: 'Parkour Tag', icon: 'feather',
    about: 'One hunter from each team chases the other team through a maze of jumps.',
    rules: ['Each round your team chooses a hunter: ring the bell in your room. The others run, in the arena next door.', 'The hunter goes after the runners of the other team. One touch and a runner is out. Both hunts run at the same time, and whoever hunts is a little quicker.', 'Runners get 2 points for every 10 seconds, and 60 for the team if one of them lasts the minute. They can see the hunter through walls with Runner Vision.', 'A tag is worth 6 points, less the later it comes. The hunter who has them all first brings the team 120.'],
    modes: [{ id: '4v4', name: '4 v 4', teams: 2, size: 4 }, { id: '3v3', name: '3 v 3', teams: 2, size: 3 }, { id: '2v2', name: '2 v 2', teams: 2, size: 2 }],
    maps: [{ id: 'rooftops', name: 'Rooftops', about: 'A whole town of brick houses: over the roofs, through the rooms and down the lanes.' }, { id: 'canopy', name: 'Canopy', about: 'Giant trees with huts and branches, from the jungle floor up into the crowns.' }, { id: 'ice_garden', name: 'Ice Garden', about: 'The park of an ice palace: a maze, a frozen lake, towers and slides to get away on.' }, { id: 'obelisks', name: 'Obelisks', about: 'A great dig in the red desert, with terraces, tombs and beams between the obelisks.' }, { id: 'harbour', name: 'Harbour', about: 'A harbour with a ship, halls, stacks of cargo and cranes over all of it.' }, { id: 'lantern_street', name: 'Lantern Street', about: 'Streets full of lanterns, red gates and wide roofs in the evening.' }],
    rounds: 4, roundChoices: [2, 4, 6, 8],
  },
  sky_battle: {
    id: 'sky_battle', name: 'Sky Battle', icon: 'iron_sword',
    about: 'Everyone starts on an island of their own. The last one up wins.',
    rules: ['Open the chests on your island, then bridge to the middle where the best things are.', 'Falling into the void puts you out.', 'The border closes in and drives everyone together.', 'The last player or team left wins the round.'],
    modes: [{ id: 'solo', name: 'Solo', teams: 8, size: 1 }, { id: 'duos', name: 'Duos', teams: 4, size: 2 }, { id: 'squads', name: '4 v 4', teams: 2, size: 4 }],
    maps: [
      { id: 'blossom', name: 'Blossom', about: 'Cherry trees, tea houses and broken bridges, round a temple mountain with tunnels and a tall pagoda.' },
      { id: 'copperworks', name: 'Copperworks', about: 'Airships, giant gears and pipes to run through, round a clock tower with an engine room below.' },
      { id: 'frostfall', name: 'Frostfall', about: 'Igloos, ice caves and arches, round an ice palace behind a crevasse, with a frozen hall below.' },
      { id: 'castaway', name: 'Castaway', about: 'Huts on stilts, lighthouses and shipwrecks, round a volcano with the best chest in its crater.' },
      { id: 'kingdom', name: 'Kingdom', about: 'Farms, windmills and a broken aqueduct, round a castle with a moat, towers and a dungeon.' },
      { id: 'glowcap', name: 'Glowcap', about: 'Mushrooms as big as houses in the dark, round the oldest of all: three hats and a hall between its roots.' },
    ],
    rounds: 3, roundChoices: [1, 3, 5],
  },
  parkour_warrior: {
    id: 'parkour_warrior', name: 'Parkour Warrior', icon: 'golden_boots',
    about: 'A course in five stages that get harder and harder, with side ways for medals.',
    rules: ['Every obstacle ends at a checkpoint. If you fall you go back to the last one.', 'At each stage a harder side way goes off to the left: bronze, silver and gold medals.', 'Three ways lead to the finish. The harder one is worth much more.', 'You have ten minutes. In the last 30 seconds a fall ends your run.'],
    modes: [{ id: 'race', name: 'Race', teams: 8, size: 1 }, { id: 'duos', name: 'Duos', teams: 4, size: 2 }, { id: 'squads', name: 'Squads', teams: 2, size: 4 }],
    maps: [
      { id: 'ascent', name: 'The Ascent', about: 'Out of the woods, past a waterfall and up cliffs into the snow, all round a mountain.' },
      { id: 'depths', name: 'The Depths', about: 'Mine, crystals, fire and ruins, round a shaft of light in a cave without end.' },
      { id: 'playroom', name: 'The Playroom', about: 'As small as a toy: over dominoes, books and pencils, round a rocket.' },
      { id: 'funfair', name: 'The Funfair', about: 'Merry-go-round, roller coaster and cups at nightfall, up to the great wheel.' },
    ],
    rounds: 1, roundChoices: [1, 2, 3], counts: 'time',
  },
  tgttos: {
    id: 'tgttos', name: 'To Get to the Other Side', icon: 'chicken_spawn_egg',
    about: 'Race to the other side, however you can, and hit a chicken.',
    rules: ['Everybody starts at once. Get to the red barn on the other side and hit one of the chickens.', 'The first one through gets 120 points, and each one after that fewer. The first teams that are all through share 100, 75, 50 and 25 more.', 'You may hit others out of the way. Whoever falls is back at the start. Every map has several ways across.', 'On some maps you have wool that never runs out, and shears.', 'A round is 90 seconds, and each is on another map. Some have a modifier: Double Time, One Life, Red Light Green Light, Slapstick, Crumbling Blocks, Early Birds, Crack Shot or TNT Time.'],
    modes: [{ id: 'race', name: 'Solo', teams: 8, size: 1 }, { id: 'duos', name: 'Duos', teams: 4, size: 2 }, { id: 'squads', name: 'Squads', teams: 2, size: 4 }],
    maps: [{ id: 'cliffs', name: 'Red Gorge', about: 'Over a deep gorge: old rope bridges, needles of rock, or through the mine.' }, { id: 'treetops', name: 'Treetops', about: 'From house to house in a forest of giants. The bridges are gone: build your own.' }, { id: 'glacier', name: 'Cold Run', about: 'Down chutes of ice from the top of a mountain, and over the floes at its foot.' }, { id: 'siege', name: 'The Siege', about: 'Up the hill, over the moat and through a castle, with arrows coming the other way.' }, { id: 'span', name: 'The Broken Span', about: 'A great bridge that has come down in five places. Build over the gaps, or find a way beside it.' }, { id: 'rainbow', name: 'Rainbow Run', about: 'Above the clouds: a road of seven colours, and pads that throw you from cloud to cloud.' }, { id: 'well', name: 'The Well', about: 'The other side is down. Eight floors, each of another kind, and a hole in every one.' }, { id: 'walls', name: 'Seven Walls', about: 'Seven walls across an arena. Cut through, climb over, build up, and wait for the doors.' }],
    rounds: 6, roundChoices: [1, 3, 6], counts: 'time',
  },
  survival_games: {
    id: 'survival_games', name: 'Survival Games', icon: 'bow',
    about: 'Find gear on a large map and be the last one standing.',
    rules: ['Teams start all round the map with empty hands. Gear and food are in the chests. Nobody can be hurt for the first 25 seconds.', 'Enchanting tables can be used as often as you have lapis: levels never run out.', 'An airdrop comes down every 90 seconds under a white beam. Green: it has landed. It takes eight seconds to break open and is worth 180 points to the team.', '65 points for an elimination, 3 for everyone you outlive, and more for the team the longer it lasts.', 'The border closes in. After nine minutes everyone slowly loses hearts. The last team with somebody left wins.'],
    modes: [{ id: 'squads', name: 'Squads', teams: 8, size: 4 }, { id: 'duos', name: 'Duos', teams: 8, size: 2 }, { id: 'solo', name: 'Solo', teams: 8, size: 1 }],
    maps: [{ id: 'crossroads', name: 'Crossroads', about: 'Forest, desert, snow and swamp around a ruined citadel.' }, { id: 'harvest', name: 'Harvest', about: 'Autumn farmland: a village, a windmill, red barns and a maze of maize.' }, { id: 'downtown', name: 'Downtown', about: 'A city at dusk: towers, rooftops, a building site and a railway under the streets.' }, { id: 'frostpeak', name: 'Frostpeak', about: 'A snowy mountain with a ski village, an observatory on top and a mine through its heart.' }, { id: 'bonefield', name: 'Bonefield', about: 'An abandoned dinosaur park in the jungle, with giant bones and a smoking hill.' }],
    rounds: 1, roundChoices: [1, 2, 3],
  },
  hole_in_the_wall: {
    id: 'hole_in_the_wall', name: 'Hole in the Wall', icon: 'slime_ball',
    about: 'Walls rush at you. Fit through the holes or be pushed off.',
    rules: ['Stand where the hole is when the wall gets to you.', 'Walls come from all four sides, faster and faster, with fewer and smaller holes.', 'Some holes begin a block up: jump through them. And some walls only pretend.', 'The platform gets smaller. Whoever falls is out, and the last team up ends the round.'],
    modes: [{ id: 'squads', name: 'Squads', teams: 8, size: 4 }, { id: 'duos', name: 'Duos', teams: 8, size: 2 }, { id: 'solo', name: 'Solo', teams: 8, size: 1 }],
    maps: [{ id: 'arcade', name: 'Arcade', about: 'Night in front of four giant machines. Walls come out of their screens.' }, { id: 'magma_heart', name: 'Magma Heart', about: 'Inside a crater, over lava. The platform goes from the middle outwards.' }, { id: 'coral_lagoon', name: 'Coral Lagoon', about: 'Between palms and reefs, through the ribs of something very big.' }, { id: 'moon_temple', name: 'Moon Temple', about: 'Red gates over dark water, cherry trees and a pagoda by moonlight.' }, { id: 'sugar_rush', name: 'Sugar Rush', about: 'A cake over a pool of syrup, and slices of it go one by one.' }, { id: 'orbit', name: 'Orbit', about: 'A dock in space, high over a blue world.' }],
    rounds: 3, roundChoices: [1, 3, 5], counts: 'walls',
  },
};

export const gameOf = (id: unknown): GameInfo | undefined => (typeof id === 'string' && Object.hasOwn(GAMES, id) ? GAMES[id as GameId] : undefined);
export const seatsOf = (m: Mode): number => m.teams * m.size;

/** What somebody chooses who opens a match. */
export interface MatchChoice {
  game: GameId;
  mode: string;
  /** A map, or 'random'. */
  map: string;
  rounds: number;
  /** Bots take the places nobody has when it begins. */
  bots: boolean;
  level: BotLevel;
  /** Nobody comes in who is not of the party of whoever opened it. */
  closed: boolean;
}

const LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard', 'expert'];
export function cleanChoice(d: unknown): MatchChoice | null {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>, g = gameOf(o.game);
  if (!g) return null;
  return {
    game: g.id, mode: g.modes.find((m) => m.id === o.mode)?.id ?? g.modes[0].id, map: g.maps.find((m) => m.id === o.map)?.id ?? 'random',
    rounds: g.roundChoices.includes(o.rounds as number) ? o.rounds as number : g.rounds, bots: o.bots !== false, level: LEVELS.includes(o.level as BotLevel) ? o.level as BotLevel : 'normal', closed: o.closed === true,
  };
}

/** The kits of Battle Box: a side has one of each. */
export const BOX_KITS = ['scrapper', 'sharpshooter', 'gadgeteer', 'flanker', 'healer'] as const;
export type BoxKit = (typeof BOX_KITS)[number];
export const BOX_KIT_NAMES: Record<BoxKit, { name: string; icon: string; about: string }> = {
  scrapper: { name: 'Scrapper', icon: 'iron_sword', about: 'Strong up close' },
  sharpshooter: { name: 'Sharpshooter', icon: 'crossbow', about: 'Fights from afar' },
  gadgeteer: { name: 'Gadgeteer', icon: 'cobweb', about: 'Tricks and traps' },
  flanker: { name: 'Flanker', icon: 'swiftness_potion', about: 'First on the wool' },
  healer: { name: 'Healer', icon: 'splash_healing_potion', about: 'Keeps the team alive' },
};
