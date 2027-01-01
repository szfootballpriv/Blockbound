import type { BoxKit, GameId, MatchChoice, TeamId } from './games';
import type { Glider } from '../world/gliding';
import type { GameStats, PastMatch } from './stats';

/** What a player's screen shows of the minigames; the same offline and online. */

export type Phase = 'waiting' | 'ready' | 'count' | 'play' | 'over' | 'done';

export interface Row {
  id: string; name: string; bot?: true; team: TeamId;
  score: number; kills: number;
  /** Still in this round. */
  up: boolean;
  /** The connection is gone; the place is kept for a while. */
  away?: true;
  /** What else there is to say: a time, a place, a stage, "Hunter". */
  note?: string;
}
/** `score`: what decides the match (rounds, or points). `points`: all its people have made together. `of`: how many it has. */
export interface TeamRow { id: TeamId; score: number; points: number; up: number; of: number }

export interface Who { id: string; name: string; team: TeamId }
/** How somebody was put out, in the word that goes across the screen. */
export type How = 'killed' | 'tagged' | 'eliminated' | 'knocked out' | 'fell';
/**
 * Something that happened. Every match numbers its own from one on: a screen
 * makes something of each number once, whatever comes in between, so that
 * nobody is told of anything twice.
 */
export interface News {
  n: number;
  /** The server's tick it happened at. */
  at: number;
  /** `line`: a line of words. `out`: somebody was put out. `points`: earned by the viewer. `stage`: a checkpoint of theirs. `finish`: somebody is through. `big`: an important moment, for everybody. */
  what: 'line' | 'out' | 'points' | 'stage' | 'finish' | 'big';
  text?: string; sub?: string;
  who?: Who; by?: Who; how?: How;
  pts?: number;
  /** So many are left of those the other is up against. */
  left?: number;
  team?: TeamId;
  /** How a big moment sounds: a warning, or something coming from the sky. */
  tone?: 'alarm' | 'sky';
  place?: number; ticks?: number;
  /** Better than ever before. */
}

/** A match as the lobby lists it. */
export interface MatchCard { key: string; game: GameId; map: string; mode: string; phase: Phase; people: number; bots: number; seats: number; closed?: true; round: number; rounds: number }

/** The border: where it is now, and where it will be at a tick of the server. */
export interface Ring {
  x: number; z: number; from: number; to: number; start: number; end: number;
  /** It is a circle, not a square. */
  round?: true;
  /** It closes in from above as well: how high it is, in the same ticks. */
  lid?: { from: number; to: number };
}

/** A crate that comes down from the sky, has landed, or has been opened. `since`, `lands`: ticks of the server. */
export interface Drop { n: number; x: number; y: number; z: number; state: 'falling' | 'landed' | 'broken'; since: number; lands: number; high: number; by?: string }

export interface ResultRow { id: string; name: string; bot?: true; team: TeamId; place: number; score: number; kills: number; note?: string }

export interface MatchViewM {
  key: string; game: GameId; map: string; mode: string; phase: Phase;
  /** Ticks left of what is going on, or null. */
  left: number | null;
  round: number; rounds: number;
  /** The words across the middle, and under them. `kind`: how they are shown. */
  call: { kind: 'count' | 'go' | 'won' | 'lost' | 'draw' | 'info' | 'out' | 'title' | ''; big: string; sub: string; n: number; /** The server's tick it was said at. */ at: number; /** In whose colour. */ team?: TeamId };
  /** The line at the top that says what to do. */
  task: string;
  rows: Row[];
  /** Sides, where there are sides of several. */
  teams?: TeamRow[];
  you?: { team: TeamId; up: boolean; seat: boolean; kills: number; deaths: number; /** They opened it, and may begin early. */ host?: true; kit?: BoxKit };
  /** What has happened in the last seconds. */
  news: News[];
  /** Whose each round was that has been played; nothing for a draw. */
  won: (TeamId | '')[];
  /** The run of somebody in a race: stage, how many, ticks since the start. */
  run?: { stage: number; stages: number; ticks: number; /** Parkour Warrior: how many medals of each side way. */ medals?: number[]; /** They are through. */ done?: true };
  /** To Get to the Other Side: the time, the place one is at right now, how far everybody is (0 to 100), and what is different about the round. */
  race?: { ticks: number; of: number; place: number; all: { id: string; far: number; done?: true; out?: true }[]; mod?: string; light?: 'green' | 'yellow' | 'red'; done?: true };
  ring?: Ring;
  /** Survival Games: crates in the air and on the ground. */
  drops?: Drop[];
  /** Hole in the Wall: every wall under way, as in world/gliding.ts. */
  walls?: readonly Glider[];
  /** Where the middle of their floor is, and how wide they are; how fast it goes by now, and what sorts of walls there are. */
  walled?: { x: number; y: number; z: number; half: number; level: number; of: number; kinds: string[] };
  /** Battle Box: what lies on the nine places of the middle. */
  square?: (TeamId | 'none' | 'white')[];
  /** Battle Box, before a round: the kits of one's side, and who has which. */
  kits?: { kit: BoxKit; by?: string; mine?: true }[];
  /** Parkour Tag, before a round: who hunts for one's side, and how often one still may. */
  hunt?: { by?: string; mine?: true; left: number };
  /** Whom one sees through walls right now, by player id. */
  outline?: string[];
  results?: ResultRow[];
  /** The end: from where the podium is looked at. */
  stage?: { x: number; y: number; z: number; yaw: number; pitch: number };
  /** People walk through one another. */
  ghosts?: true;
  seats: number; people: number; bots: number; closed?: true;
}

export interface MccView {
  /** The server's tick this was said at. */
  tick: number;
  /** Where they are. */
  at: 'lobby' | 'match' | 'watching';
  /** Real players in this minigame world, and how many of them are in the lobby. */
  here: number; inLobby: number;
  matches: MatchCard[];
  match?: MatchViewM;
}

/** What a player asks of the minigames. */
export type Ask =
  | { do: 'play'; choice: MatchChoice }
  | { do: 'join'; key: string }
  | { do: 'begin' }
  | { do: 'leave' }
  | { do: 'watch'; key: string }
  | { do: 'next'; back?: boolean }
  | { do: 'kit'; kit: string }
  | { do: 'hunt' }
  | { do: 'team'; team: string }
  | { do: 'stats'; who?: string }
  | { do: 'records'; game: string; map: string };

export interface StatsAnswer { name: string; games: Partial<Record<GameId, GameStats>>; past: PastMatch[] }
export interface RecordsAnswer { rows: { name: string; ticks: number; at: number }[] }
