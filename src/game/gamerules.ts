/**
 * Game rules (vanilla GameRules, under the names they have since 26.1; the
 * older ones are understood too). Only those that govern something in this
 * game are here.
 */
type Def = { old?: string; group: 'player' | 'mobs' | 'spawning' | 'drops' | 'updates' | 'chat' | 'misc'; tell: string } & ({ is: boolean } | { is: number; min: number; max: number });
const on = (group: Def['group'], tell: string, old?: string): Def & { is: boolean } => ({ is: true, group, tell, ...(old ? { old } : {}) });
const off = (group: Def['group'], tell: string, old?: string): Def & { is: boolean } => ({ is: false, group, tell, ...(old ? { old } : {}) });
const num = (group: Def['group'], is: number, min: number, max: number, tell: string, old?: string): Def & { is: number; min: number; max: number } => ({ is, min, max, group, tell, ...(old ? { old } : {}) });
const MOST = 2147483647;

export const GAME_RULES = {
  advance_time: on('updates', 'The time of day goes on', 'doDaylightCycle'),
  advance_weather: on('updates', 'The weather changes', 'doWeatherCycle'),
  allow_entering_nether_using_portals: on('misc', 'Portals lead to the Nether', 'allowEnteringNetherUsingPortals'),
  block_drops: on('drops', 'Broken blocks drop items', 'doTileDrops'),
  block_explosion_drop_decay: on('drops', 'Of what blocks blow up, some of it is lost', 'blockExplosionDropDecay'),
  command_block_output: on('chat', 'Tell operators what command blocks do', 'commandBlockOutput'),
  command_blocks_work: on('misc', 'Command blocks work', 'enableCommandBlocks'),
  drowning_damage: on('player', 'Drowning hurts', 'drowningDamage'),
  ender_pearls_vanish_on_death: on('player', 'Thrown ender pearls vanish with whoever threw them', 'enderPearlsVanishOnDeath'),
  entity_drops: on('drops', 'Minecarts and boats drop themselves and what is in them', 'doEntityDrops'),
  spawn_wardens: on('spawning', 'Shriekers call wardens', 'doWardenSpawning'),
  fall_damage: on('player', 'Falling hurts', 'fallDamage'),
  fire_damage: on('player', 'Fire hurts', 'fireDamage'),
  fire_spread_radius_around_player: num('updates', 128, -1, MOST, 'How far from players fire spreads (-1: everywhere)'),
  forgive_dead_players: on('mobs', 'Angry mobs calm down when who they are after dies', 'forgiveDeadPlayers'),
  immediate_respawn: off('player', 'Respawn at once', 'doImmediateRespawn'),
  keep_inventory: off('player', 'Keep inventory after death', 'keepInventory'),
  lava_source_conversion: off('updates', 'Lava makes sources', 'lavaSourceConversion'),
  log_admin_commands: on('chat', 'Tell operators what other operators do', 'logAdminCommands'),
  max_block_modifications: num('misc', 32768, 1, MOST, 'Most blocks one command may change', 'commandModificationBlockLimit'),
  max_command_forks: num('misc', 65536, 0, MOST, 'Most times one command may run', 'maxCommandForkCount'),
  max_command_sequence_length: num('misc', 65536, 0, MOST, 'Most commands in a chain in one tick', 'maxCommandChainLength'),
  max_entity_cramming: num('mobs', 24, 0, MOST, 'How many may crowd together before it hurts', 'maxEntityCramming'),
  max_snow_accumulation_height: num('updates', 1, 0, 1, 'Layers of snow that lie where it snows', 'snowAccumulationHeight'),
  mob_drops: on('drops', 'Mobs drop loot', 'doMobLoot'),
  mob_explosion_drop_decay: on('drops', 'Of what mobs blow up, some of it is lost', 'mobExplosionDropDecay'),
  mob_griefing: on('mobs', 'Mobs change blocks and pick up items', 'mobGriefing'),
  natural_health_regeneration: on('player', 'Health comes back by itself', 'naturalRegeneration'),
  players_nether_portal_creative_delay: num('player', 0, 0, MOST, 'Ticks in a portal before it takes a player in Creative', 'playersNetherPortalCreativeDelay'),
  players_nether_portal_default_delay: num('player', 80, 0, MOST, 'Ticks in a portal before it takes a player', 'playersNetherPortalDefaultDelay'),
  players_sleeping_percentage: num('player', 100, 0, MOST, 'How many in a hundred must sleep to skip the night', 'playersSleepingPercentage'),
  pvp: on('player', 'Players can hurt each other'),
  projectiles_can_break_blocks: on('misc', 'Arrows and the like take chorus flowers down', 'projectilesCanBreakBlocks'),
  random_tick_speed: num('updates', 3, 0, MOST, 'How fast plants grow, leaves decay and fire goes out', 'randomTickSpeed'),
  reduced_debug_info: off('misc', 'Hide coordinates', 'reducedDebugInfo'),
  respawn_radius: num('player', 10, 0, MOST, 'How far around the spawn point players begin', 'spawnRadius'),
  send_command_feedback: on('chat', 'Say what commands did', 'sendCommandFeedback'),
  show_death_messages: on('chat', 'Say who died', 'showDeathMessages'),
  spawn_mobs: on('spawning', 'Mobs spawn', 'doMobSpawning'),
  spawn_monsters: on('spawning', 'Monsters spawn'),
  spawn_phantoms: on('spawning', 'Phantoms come for those who do not sleep', 'doInsomnia'),
  spawn_wandering_traders: on('spawning', 'Wandering traders come', 'doTraderSpawning'),
  spawner_blocks_work: on('misc', 'Spawners work', 'spawnerBlocksEnabled'),
  tnt_explodes: on('misc', 'TNT can be lit and goes off', 'tntExplodes'),
  tnt_explosion_drop_decay: off('drops', 'Of what TNT blows up, some of it is lost', 'tntExplosionDropDecay'),
  universal_anger: off('mobs', 'Angry mobs go for any player', 'universalAnger'),
  water_source_conversion: on('updates', 'Water makes sources', 'waterSourceConversion'),
} satisfies Record<string, Def>;
export type RuleName = keyof typeof GAME_RULES;
type Kind<N extends RuleName> = (typeof GAME_RULES)[N] extends { is: boolean } ? boolean : number;
export const RULE_NAMES = Object.keys(GAME_RULES) as RuleName[];

const OLD = new Map<string, RuleName>();
for (const n of RULE_NAMES) { const old = (GAME_RULES[n] as Def).old; if (old) OLD.set(old.toLowerCase(), n); }
/** A rule by its name, new or old. */
export const ruleCalled = (s: string): RuleName | null => (Object.hasOwn(GAME_RULES, s) ? s as RuleName : OLD.get(s.toLowerCase()) ?? null);

export class GameRules {
  private readonly set_ = new Map<RuleName, boolean | number>();
  /** Told of every change. */
  readonly heard: ((name: RuleName, value: boolean | number) => void)[] = [];

  constructor(saved?: unknown) {
    if (!saved || typeof saved !== 'object') return;
    for (const [k, v] of Object.entries(saved)) { const n = ruleCalled(k), w = n && this.fit(n, v); if (n && w !== null && w !== GAME_RULES[n].is) this.set_.set(n, w!); }
  }
  /** A value as the rule can have it, or null. */
  private fit(n: RuleName, v: unknown): boolean | number | null {
    const d = GAME_RULES[n] as Def;
    if (typeof d.is === 'boolean') return typeof v === 'boolean' ? v : null;
    return Number.isInteger(v) ? Math.max((d as { min: number }).min, Math.min((d as { max: number }).max, v as number)) : null;
  }
  get<N extends RuleName>(name: N): Kind<N> { return (this.set_.get(name) ?? GAME_RULES[name].is) as Kind<N>; }
  set(name: RuleName, value: boolean | number): boolean {
    const v = this.fit(name, value);
    if (v === null || v === this.get(name)) return false;
    if (v === GAME_RULES[name].is) this.set_.delete(name); else this.set_.set(name, v);
    for (const f of this.heard) f(name, v);
    return true;
  }
  /** Those that are not as they come. */
  save(): Record<string, boolean | number> | undefined { return this.set_.size ? Object.fromEntries(this.set_) : undefined; }
}
