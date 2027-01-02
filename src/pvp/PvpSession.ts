import { BotClient } from '../bot/BotClient';
import { Brain } from '../bot/Brain';
import { Study } from '../bot/study';
import { SKILLS } from '../bot/skill';
import type { Game } from '../game/Game';
import { CURRENT_GENERATOR } from '../world/gen/TerrainGenerator';
import type { WorldMeta } from '../save/WorldStorage';
import type { ServerPlayer } from '../server/GameServer';
import { ARENAS, ARENA_NAMES, STARTS, startOf } from './arena';
import { DEFAULT_LAYOUT, teamSizes, type BotLevel, type KitLayout, type MatchSetup } from './kit';
import { Match, type MatchState } from './match';
import { DRILL_NAMES, Training, drillSetup, type Drill, type DrillScore } from './training';
import { MateTalk } from './mateTalk';
import { ShieldDummy } from '../bot/ShieldDummy';

export const LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert' };

/** Time of day in each arena: late morning, a bright noon, a low desert sun. */
const HOURS = { colosseum: 3500, glade: 6000, ruins: 9800 };

/** An arena as a world to open: made on the spot and never saved. */
export function arenaMeta(setup: MatchSetup, drill?: Drill): WorldMeta {
  const s = STARTS[0];
  return {
    id: 'pvp-arena', name: `${drill ? DRILL_NAMES[drill.kind ?? 'shield'] : `PvP Bot (${setup.teams === '1v1' ? '' : `${setup.teams}, `}${LEVEL_NAMES[setup.level]})`} - ${ARENA_NAMES[setup.arena]}`, seedText: '', seed: ARENAS.indexOf(setup.arena), gameMode: 'survival',
    dimension: 'blockbound:arena', created: 0, lastPlayed: 0, playTime: 0, spawn: { x: s.x, y: s.y, z: s.z }, version: 1, generator: CURRENT_GENERATOR,
    difficulty: 'normal', difficultyLocked: true, time: { day: HOURS[setup.arena], game: 0 },
  };
}

/** How one fighter stands, for the bars at the top of the screen (the score is the side's). */
export interface Side { name: string; health: number; absorption: number; score: number }
/** `mates` and `foes`: whoever else fights on either side. */
export interface MatchView { you: Side; bot: Side; mates?: Side[]; foes?: Side[]; /** You have fallen, and the others fight on. */ out?: boolean; state: MatchState; rounds: number; /** Training: no rounds, but how it is going. */ drill?: DrillScore }

/** What bots of either side are called: theirs by the level alone where there is one, yours by a name of their own. */
const foeName = (level: BotLevel, i: number, of: number): string => `${LEVEL_NAMES[level]} Bot${of > 1 ? ` ${i + 1}` : ''}`;
const mateName = (i: number, of: number): string => `Teammate${of > 1 ? ` ${i + 1}` : ''}`;

/**
 * A match in the running game: the player at the keyboard, alone or with
 * bots beside them, against the bot or several. It ticks with the game's
 * own server, right after it.
 */
export class PvpSession {
  readonly match: Match;
  readonly setup: MatchSetup;
  /** The first of the other side, and what plays it. */
  readonly bot: BotClient;
  readonly brain: Brain | undefined;
  readonly mates: BotClient[];
  readonly foes: BotClient[];
  readonly brains: Brain[] = [];
  /** What each side has found out about the other in this match: the bots against you, and those beside you. */
  readonly studies = [new Study(), new Study()] as const;
  /** Talking with one's own side, where there is one. */
  readonly talk: MateTalk | null;
  /** Something a mate says. */
  onTalk: ((from: string, text: string, asks: boolean) => void) | null = null;
  /** The match moved on (count, start, a round won, the end). */
  onChange: ((s: MatchState) => void) | null = null;

  /** `drill`: training in place of a match. */
  constructor(readonly game: Game, setup: MatchSetup, layout: KitLayout, readonly drill?: Drill) {
    this.setup = setup = drill ? drillSetup(drill, setup) : setup;
    const server = game.server, you = game.playerId, [yours, theirs] = teamSizes(setup.teams);
    const make = (id: string, name: string, side: number, i: number): BotClient => {
      const brain = drill ? null : new Brain({ world: server.world }, SKILLS[setup.level]), bot = new BotClient(server, id, name, brain ?? new ShieldDummy(drill!, server.world), startOf(side, i), side === 1);
      if (brain) { this.brains.push(brain); brain.share(this.studies[side]); }
      bot.bars = (p) => this.left(p);
      return bot;
    };
    this.foes = Array.from({ length: theirs }, (_, i) => make(i ? `pvp-bot-${i + 1}` : 'pvp-bot', drill ? { shield: 'Shield Bot', mace: 'Mace Bot', stun: 'Shield Bot', immortal: 'Immortal Bot' }[drill.kind ?? 'shield'] : foeName(setup.level, i, theirs), 1, i));
    this.mates = Array.from({ length: yours - 1 }, (_, i) => make(`pvp-mate-${i + 1}`, mateName(i, yours - 1), 0, i + 1));
    [this.bot, this.brain] = [this.foes[0], this.brains[0]];
    const sides = [[you, ...this.mates.map((b) => b.player.id)], this.foes.map((b) => b.player.id)] as const;
    [this.mates, this.foes].forEach((bots, side) => { for (const b of bots) { b.mates = new Set(sides[side].filter((id) => id !== b.player.id)); b.partners = bots.filter((o) => o !== b); } });
    const layouts = { [you]: layout, ...Object.fromEntries(this.bots.map((b) => [b.player.id, DEFAULT_LAYOUT])) };
    this.match = drill ? new Training(server, setup, layouts, sides, drill.kind) : new Match(server, setup, layouts, sides);
    const fighting = this.brains.slice(this.foes.length);
    this.talk = this.mates.length && !drill ? new MateTalk(this.match, () => this.you, this.mates.map((client, i) => ({ client, brain: fighting[i] })), this.foes.map((b) => ({ id: b.player.id, name: b.player.name })), (from, text, asks) => this.onTalk?.(from, text, asks)) : null;
    this.match.watchers = new Set([you]);
    this.match.onChange = (s) => this.onChange?.(s);
    // Whose side somebody is on is written in the colour of their name.
    if (yours + theirs > 2) game.others.nameColour = (id) => (sides[0].includes(id) ? '#8fdcff' : '#ff9a8a');
    game.onTick = () => this.tick();
  }

  get bots(): BotClient[] { return [...this.foes, ...this.mates]; }

  start(): void { this.match.start(); }

  private get you(): ServerPlayer { return this.game.server.players.get(this.game.playerId)!; }
  /** Health and absorption left, as everyone's bars show it. */
  private left(id: string): number { const s = this.standing(id); return s.health + s.absorption; }
  private standing(id: string): { health: number; absorption: number } {
    const p = this.game.server.players.get(id);
    return !p || p.stats.dead || this.match.isOut(id) ? { health: 0, absorption: 0 } : { health: p.stats.health, absorption: p.stats.absorption };
  }

  private turn = 0;
  private round = 1;
  private tick(): void {
    this.match.tick();
    // One more round they have met: from now on they know a little more.
    if (this.match.state.round > this.round) { this.round = this.match.state.round; for (const s of this.studies) s.round(); }
    this.talk?.tick();
    // Whoever acts first within a tick has a slight edge: take turns.
    const all = this.bots, n = all.length;
    for (let i = 0; i < n; i++) all[(i + this.turn) % n].tick();
    this.turn++;
  }

  view(): MatchView {
    const { sides, state } = this.match, side = (p: ServerPlayer, name: string, k: 0 | 1): Side => ({ name, ...this.standing(p.id), score: state.score[sides[k][0]] ?? 0 });
    return {
      you: side(this.you, 'You', 0), bot: side(this.bot.player, this.bot.player.name, 1), state, rounds: this.setup.rounds,
      mates: this.mates.map((b) => side(b.player, b.player.name, 0)), foes: this.foes.slice(1).map((b) => side(b.player, b.player.name, 1)),
      out: state.phase === 'fight' && this.match.isOut(this.you.id),
      ...(this.match instanceof Training ? { drill: this.match.drill } : {}),
    };
  }

  /** What each side has done in the whole match. */
  tally(): { you: { hits: number; damage: number }; bot: { hits: number; damage: number } } {
    const sum = (ids: readonly string[]) => ids.reduce((n, id) => { const t = this.match.tally[id]; return { hits: n.hits + t.hits, damage: n.damage + t.damage }; }, { hits: 0, damage: 0 });
    return { you: sum(this.match.sides[0]), bot: sum(this.match.sides[1]) };
  }
}
