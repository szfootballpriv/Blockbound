import { BotClient } from '../bot/BotClient';
import { Brain } from '../bot/Brain';
import { SKILLS } from '../bot/skill';
import type { Game } from '../game/Game';
import { CURRENT_GENERATOR } from '../world/gen/TerrainGenerator';
import type { WorldMeta } from '../save/WorldStorage';
import type { ServerPlayer } from '../server/GameServer';
import { ARENAS, ARENA_NAMES, STARTS } from './arena';
import { DEFAULT_LAYOUT, type BotLevel, type KitLayout, type MatchSetup } from './kit';
import { Match, type MatchState } from './match';

export const LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert' };

/** Time of day in each arena: late morning, a bright noon, a low desert sun. */
const HOURS = { colosseum: 3500, glade: 6000, ruins: 9800 };

/** An arena as a world to open: made on the spot and never saved. */
export function arenaMeta(setup: MatchSetup): WorldMeta {
  const s = STARTS[0];
  return {
    id: 'pvp-arena', name: `PvP Bot (${LEVEL_NAMES[setup.level]}) - ${ARENA_NAMES[setup.arena]}`, seedText: '', seed: ARENAS.indexOf(setup.arena), gameMode: 'survival',
    dimension: 'blockbound:arena', created: 0, lastPlayed: 0, playTime: 0, spawn: { x: s.x, y: s.y, z: s.z }, version: 1, generator: CURRENT_GENERATOR,
    difficulty: 'normal', difficultyLocked: true, time: { day: HOURS[setup.arena], game: 0 },
  };
}

/** How one side stands, for the bars at the top of the screen. */
export interface Side { name: string; health: number; absorption: number; score: number }
export interface MatchView { you: Side; bot: Side; state: MatchState; rounds: number }

/**
 * A match in the running game: the player at the keyboard against the bot.
 * It ticks with the game's own server, right after it.
 */
export class PvpSession {
  readonly match: Match;
  readonly bot: BotClient;
  readonly brain: Brain;
  /** The match moved on (count, start, a round won, the end). */
  onChange: ((s: MatchState) => void) | null = null;

  constructor(readonly game: Game, readonly setup: MatchSetup, layout: KitLayout) {
    const server = game.server, you = game.playerId;
    this.brain = new Brain({ world: server.world }, SKILLS[setup.level]);
    this.bot = new BotClient(server, 'pvp-bot', `${LEVEL_NAMES[setup.level]} Bot`, this.brain, STARTS[1]);
    this.match = new Match(server, setup, { [you]: layout, 'pvp-bot': DEFAULT_LAYOUT }, [you, 'pvp-bot']);
    this.match.onChange = (s) => this.onChange?.(s);
    game.onTick = () => this.tick();
  }

  start(): void { this.match.start(); }

  private get you(): ServerPlayer { return this.game.server.players.get(this.game.playerId)!; }

  private tick(): void {
    this.match.tick();
    const s = this.you.stats;
    this.bot.rivalHealth = s.health + s.absorption;
    this.bot.tick();
  }

  view(): MatchView {
    const side = (p: ServerPlayer, name: string): Side => ({ name, health: p.stats.dead ? 0 : p.stats.health, absorption: p.stats.dead ? 0 : p.stats.absorption, score: this.match.state.score[p.id] ?? 0 });
    return { you: side(this.you, 'You'), bot: side(this.bot.player, this.bot.player.name), state: this.match.state, rounds: this.setup.rounds };
  }
}
