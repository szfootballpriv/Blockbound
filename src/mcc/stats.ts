import { GAME_IDS, type GameId } from './games';

/** What is kept of a player's minigames. Nothing of it touches the statistics of survival worlds. */
export interface GameStats {
  played: number; wins: number; losses: number; draws: number;
  /** Others put out by them (tags, in Parkour Tag), and how often they were. */
  kills: number; deaths: number;
  /** Got to the end of a course or a crossing, and how often not. (In Hole in the Wall: walls one was still there after.) */
  finishes: number; missed: number;
  points: number;
  /** Best times in ticks, by map. */
  best: Record<string, number>;
  streak: number; bestStreak: number;
}
/** One match, as one player had it. */
export interface PastMatch { key: string; game: GameId; map: string; mode: string; at: number; place: number; of: number; won: boolean; draw?: true; score: number; kills: number; ticks?: number }

/** What a match says of one player when it is over. */
export interface Outcome extends PastMatch { deaths: number; finishes: number; missed: number; /** Best times made in it, by map. */ times: Record<string, number> }

export const noStats = (): GameStats => ({ played: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, finishes: 0, missed: 0, points: 0, best: {}, streak: 0, bestStreak: 0 });
/** So many matches of the past are kept for each player. */
export const PAST_MOST = 40;

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
/** Whatever was stored, as numbers that make sense. */
export function readStats(d: unknown): GameStats {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>, s = noStats();
  for (const k of Object.keys(s) as (keyof GameStats)[]) if (k !== 'best') s[k] = count(o[k]);
  if (o.best && typeof o.best === 'object') for (const [m, t] of Object.entries(o.best)) if (count(t) && /^[a-z_]{1,32}$/.test(m)) s.best[m] = count(t);
  return s;
}

export function addOutcome(s: GameStats, o: Outcome): GameStats {
  const r: GameStats = { ...s, best: { ...s.best } };
  r.played++;
  if (o.won) r.wins++; else if (o.draw) r.draws++; else r.losses++;
  r.kills += o.kills; r.deaths += o.deaths; r.finishes += o.finishes; r.missed += o.missed; r.points += o.score;
  r.streak = o.won ? r.streak + 1 : 0;
  r.bestStreak = Math.max(r.bestStreak, r.streak);
  for (const [m, t] of Object.entries(o.times)) if (!r.best[m] || t < r.best[m]) r.best[m] = t;
  return r;
}

export const pastOf = ({ key, game, map, mode, at, place, of, won, draw, score, kills, ticks }: Outcome): PastMatch => ({ key, game, map, mode, at, place, of, won, ...(draw ? { draw } : {}), score, kills, ...(ticks ? { ticks } : {}) });

/** Minutes, seconds and hundredths of a number of ticks. */
export function clock(ticks: number, fine = true): string {
  const s = ticks / 20, m = Math.floor(s / 60), r = s - m * 60;
  return fine ? `${m}:${r.toFixed(2).padStart(5, '0')}` : `${m}:${String(Math.floor(r)).padStart(2, '0')}`;
}

/** Where a browser keeps them for matches of one's own. */
const KEY = 'blockbound.mcc';
interface Kept { games: Partial<Record<GameId, GameStats>>; past: PastMatch[] }
export class OwnStats {
  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null) {}
  read(): Kept {
    let d: Record<string, unknown> = {};
    try { d = JSON.parse(this.store?.getItem(KEY) ?? '{}') as Record<string, unknown>; } catch { /* unreadable: begin anew */ }
    const games = (d.games && typeof d.games === 'object' ? d.games : {}) as Record<string, unknown>;
    return { games: Object.fromEntries(GAME_IDS.filter((g) => games[g]).map((g) => [g, readStats(games[g])])), past: Array.isArray(d.past) ? (d.past as PastMatch[]).filter((p) => p && typeof p.key === 'string').slice(0, PAST_MOST) : [] };
  }
  /** False: this match was counted before. */
  add(o: Outcome): boolean {
    const k = this.read();
    if (k.past.some((p) => p.key === o.key)) return false;
    k.games[o.game] = addOutcome(k.games[o.game] ?? noStats(), o);
    k.past = [pastOf(o), ...k.past].slice(0, PAST_MOST);
    try { this.store?.setItem(KEY, JSON.stringify(k)); } catch { return false; }
    return true;
  }
}
