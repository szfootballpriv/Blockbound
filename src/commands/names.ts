/** Who may use a command, as an owner sets it; those that are as they come are not listed. */
export type Reach = 'everyone' | 'admins' | 'owner';
export const REACHES: readonly Reach[] = ['everyone', 'admins', 'owner'];
/** Every command there is. (Here, so that screens can list them without the commands themselves.) */
export const COMMAND_NAMES: readonly string[] = [
  'ban', 'banlist', 'clear', 'clone', 'damage', 'defaultgamemode', 'deop', 'difficulty', 'effect', 'enchant', 'execute', 'experience', 'fill', 'gamemode', 'gamerule', 'give', 'help', 'item', 'kick', 'kill', 'list', 'locate', 'me', 'msg', 'op', 'pardon', 'particle',
  'playsound', 'random', 'ride', 'rotate', 'say', 'scoreboard', 'seed', 'setblock', 'setworldspawn', 'spawnpoint', 'spreadplayers', 'stopsound', 'summon', 'tag', 'teleport', 'tell', 'tellraw', 'time', 'title', 'tp', 'trigger', 'w', 'weather', 'xp',
];
/** Levels commands need where it is not 2 (vanilla: LEVEL_ALL, LEVEL_ADMINS and LEVEL_OWNERS). */
export const LEVELS: Readonly<Record<string, number>> = { help: 0, list: 0, me: 0, msg: 0, tell: 0, w: 0, random: 0, trigger: 0, ban: 3, banlist: 3, kick: 3, pardon: 3, op: 3, deop: 3 };
/** Those that only make sense where players come and go. */
export const HOUSE: ReadonlySet<string> = new Set(['ban', 'banlist', 'kick', 'pardon', 'op', 'deop']);
