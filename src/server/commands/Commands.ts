import { SOUND_NAMES, type SoundName } from '../../audio/names';
import { HOUSE, LEVELS, type Reach } from '../../commands/names';
import { CommandError } from '../../commands/reader';
import { plain, type Fill, type Rich } from '../../commands/rich';
import { parse, run, suggest, type Node, type Parsed } from '../../commands/tree';
import { GameRules, type RuleName } from '../../game/gamerules';
import type { GameMode } from '../../game/protocol';
import type { GameServer, ServerPlayer } from '../GameServer';
import { Being } from './beings';
import { Scoreboard, type SavedScores } from './scoreboard';
import { find, readSelector } from './selectors';
import { change, type Source } from './source';
import { Reader } from '../../commands/reader';

/** What only whoever runs the place players come and go at can do (online servers). */
export interface House {
  /** Those who have been here, too; as far as is known this moment. */
  known(): { name: string; banned: boolean }[];
  bans(): Promise<{ name: string; reason: string; until?: number }[]>;
  /** Does something to a player, by name, in the name of `by`; says what it did, or throws a CommandError. Some take a moment. */
  act(what: 'kick' | 'ban' | 'pardon' | 'op' | 'deop', name: string, by: string | null, more?: string): Promise<string>;
  capacity: number;
  /** Why someone may not write here, or not to somebody; null when they may. */
  mayWrite(from: string, to: string | null): string | null;
  /** Does one player hear what another writes? If so, they have heard it now. */
  hears(to: string, from: string, text: string): boolean;
  /** Text as it may be shown to a player who does not want foul words. */
  tame(text: string, to: string): string;
}

export interface SavedCommands { rules?: Record<string, boolean | number>; scores?: SavedScores; mode?: GameMode; cheats?: boolean }

const GREY = '#AAAAAA', RED = '#FF5555';

/** Commands of a world (vanilla Commands): one for all its dimensions. */
export class Commands {
  readonly rules: GameRules;
  readonly scores: Scoreboard;
  /** What an owner has set differently. */
  reach: Readonly<Partial<Record<string, Reach>>> = {};
  /** May command blocks be placed, edited and run at all? */
  blocks = true;
  house: House | null = null;
  /** In a match, only what everyone may do, and what is about who is there. */
  match = false;
  /** A command has put a player into a mode. */
  onMode: ((p: ServerPlayer, mode: GameMode) => void) | null = null;
  /** The mode players begin in, when it was changed. */
  mode: GameMode | null;
  /** Searches that take longer than a tick may. */
  private readonly jobs: Iterator<unknown>[] = [];
  private shown = -1;
  private side: string | null = null;

  constructor(readonly main: GameServer, saved?: SavedCommands) {
    this.rules = new GameRules(saved?.rules);
    this.scores = new Scoreboard(saved?.scores);
    this.mode = saved?.mode ?? null;
    this.cheats = saved?.cheats ?? null;
  }
  /** `cheats`: may whoever plays alone use commands? (As the world says; kept with it.) */
  cheats: boolean | null = null;
  save(): SavedCommands | undefined {
    const out: SavedCommands = this.cheats === null ? {} : { cheats: this.cheats }, rules = this.rules.save(), scores = this.scores.save();
    if (rules) out.rules = rules;
    if (scores) out.scores = scores;
    if (this.mode) out.mode = this.mode;
    return Object.keys(out).length ? out : undefined;
  }

  *servers(): Generator<GameServer> { if (this.main.dimensions) for (const r of this.main.dimensions.all) yield r.server; else yield this.main; }
  *everyone(): Generator<ServerPlayer> { if (this.main.dimensions) yield* this.main.dimensions.players(); else yield* this.main.players.values(); }
  sounds(): readonly SoundName[] { return SOUND_NAMES; }
  knownTags(): string[] { const out = new Set<string>(); for (const s of this.servers()) { for (const p of s.players.values()) for (const t of p.tags) out.add(t); for (const m of s.mobs.mobs.values()) for (const t of m.tags) out.add(t); } return [...out]; }

  // --- Who may ----------------------------------------------------------------------
  /** The level a command needs. */
  needed(name: string): number {
    const usual = LEVELS[name] ?? 2, r = Object.hasOwn(this.reach, name) ? this.reach[name] : undefined;
    return r === 'everyone' ? 0 : r === 'admins' ? Math.max(2, Math.min(3, usual)) : r === 'owner' ? 4 : usual;
  }
  allows(s: Source, name: string): boolean {
    const house = HOUSE.has(name);
    return s.level >= (house ? Math.max(3, this.needed(name)) : this.needed(name)) && (this.house !== null || !house) && (!this.match || house || LEVELS[name] === 0);
  }
  source(server: GameServer, p: ServerPlayer): Source {
    return { commands: this, server, being: new Being(server, p), name: p.name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, eyes: false, level: p.rank, out: (text, tone) => p.send({ t: 'line', text, ...(tone === 'bad' ? { tone } : {}) }), quiet: false, back: [] };
  }

  // --- Running ----------------------------------------------------------------------
  /** A player wrote a command. */
  typed(server: GameServer, p: ServerPlayer, text: string): void { this.run(this.source(server, p), text); }

  /** Run a command, and say how it went. */
  run(source: Source, text: string): { ok: boolean; value: number } {
    const input = text.replace(/^\//, '');
    try {
      const o = run(parse(ROOT(), input, source), source, {
        most: this.rules.get('max_command_forks'),
        after: (s, ok, v) => { for (const b of s.back) b(ok, v); },
      });
      return { ok: o.ok > 0, value: o.total };
    } catch (e) {
      if (e instanceof CommandError) source.out?.(wrong(e), 'bad');
      else { console.error('A command failed:', input, e); source.out?.([{ s: 'An unexpected error occurred trying to execute that command', c: RED }], 'bad'); }
      for (const b of source.back) b(false, 0);
      return { ok: false, value: 0 };
    }
  }

  /** What could come next, for someone who is writing. */
  suggest(server: GameServer, p: ServerPlayer, id: number, text: string): void {
    const source = this.source(server, p), input = text.replace(/^\//, ''), k = text.length - input.length, more = suggest(ROOT(), input, source), read = parse(ROOT(), input, source);
    p.send({
      t: 'suggestions', id, from: more.from + k, list: more.list.map((o) => (o.tip ? [o.text, o.tip] : [o.text])), usage: more.usage, parts: colouring(read).flatMap(([from, to, c]) => [from + k, to + k, c]),
      ...(read.error && input.trim() ? { error: read.error.message, at: (read.error.at ?? 0) + k } : {}),
    });
  }

  // --- Saying -----------------------------------------------------------------------
  /** It worked: tell whoever did it, and, if it matters to them, everyone else who may do such things. */
  ok(s: Source, text: Rich, others = true): void {
    if (!s.quiet && this.rules.get('send_command_feedback')) s.out?.(text, 'ok');
    if (!others || s.quiet || !this.rules.get('send_command_feedback') || !this.rules.get(s.block ? 'command_block_output' : 'log_admin_commands')) return;
    const line: Rich = [{ s: `[${s.name}: `, c: GREY, i: 1 }, ...text.map((r) => ({ ...r, c: GREY, i: 1 as const })), { s: ']', c: GREY, i: 1 }];
    for (const p of this.everyone()) if (p.rank >= 2 && p !== s.being?.player) p.send({ t: 'line', text: line, tone: 'quiet' });
  }
  /** Everyone hears this; `from`: who wrote it, when it was a player. */
  say(text: Rich, from: ServerPlayer | null = null): void {
    const no = from && this.house?.mayWrite(from.id, null);
    if (no) throw new CommandError(no);
    for (const p of this.everyone()) if (!from || p === from || !this.house || this.house.hears(p.id, from.id, plain(text))) p.send({ t: 'line', text: from ? this.tame(text, p) : text });
    this.heard?.(plain(text));
  }
  /** What one player writes, as another gets to see it. */
  tame(text: Rich, to: ServerPlayer): Rich { const { house } = this; return house ? text.map((r) => ({ ...r, s: house.tame(r.s, to.id) })) : text; }
  /** Whoever else wants to know what is said. */
  heard: ((text: string) => void) | null = null;
  fill(s: Source): Fill {
    return {
      selector: (text) => { try { return find(readSelector(new Reader(text), { ...s, level: Math.max(2, s.level) }), s).map((b) => b.name).join(', '); } catch (e) { if (e instanceof CommandError) return text; throw e; } },
      score: (name, objective) => {
        let who = name;
        if (name === '*') who = s.being?.key ?? name; else if (name[0] === '@') try { who = find(readSelector(new Reader(name), { ...s, level: Math.max(2, s.level) }), s)[0]?.key ?? name; } catch { return ''; }
        const v = this.scores.get(who, objective);
        return v === undefined ? '' : String(v);
      },
    };
  }

  // --- Time -------------------------------------------------------------------------
  /** Do something bit by bit, a little each tick. */
  later(job: Iterator<unknown>): void { this.jobs.push(job); }
  tick(): void {
    if (this.jobs.length) {
      const until = performance.now() + 3;
      while (this.jobs.length && performance.now() < until) { try { if (this.jobs[0].next().done) this.jobs.shift(); } catch (e) { console.error(e); this.jobs.shift(); } }
    }
    this.scores.tick(this.everyone());
    if (this.scores.version !== this.shown) {
      this.shown = this.scores.version;
      const v = this.scores.view(), s = v && JSON.stringify(v);
      if (s !== this.side) { this.side = s; for (const p of this.everyone()) p.send({ t: 'sidebar', view: v }); }
    }
  }
  /** What someone who has just come has to know. */
  greet(p: ServerPlayer): void {
    if (this.side) p.send({ t: 'sidebar', view: this.scores.view() });
    p.send({ t: 'rank', level: p.rank, blocks: this.blocks });
    for (const n of TOLD) if (this.rules.get(n)) p.send({ t: 'gamerule', name: n, value: true });
    this.main.waypoints.tell(p);
  }
  /** A player may do more or less than before. */
  promote(p: ServerPlayer, rank: number): void { if (p.rank === rank) return; p.rank = rank; p.send({ t: 'rank', level: rank, blocks: this.blocks }); this.main.waypoints.tell(p); }
  /** Whether command blocks may be used here has changed. */
  allowBlocks(on: boolean): void { if (this.blocks === on) return; this.blocks = on; for (const p of this.everyone()) p.send({ t: 'rank', level: p.rank, blocks: on }); }

  at(server: GameServer, being: Being | null, name: string, x: number, y: number, z: number, more: Partial<Source> = {}): Source {
    return change({ commands: this, server, being, name, x, y, z, yaw: 0, pitch: 0, eyes: false, level: 2, out: null, quiet: false, back: [] }, more);
  }
}
/** Rules the client goes by. */
export const TOLD = ['immediate_respawn', 'reduced_debug_info'] as const satisfies readonly RuleName[];

/** An error, and where in the command it is (vanilla: the last ten letters before it, and `<--[HERE]`). */
export function wrong(e: CommandError): Rich {
  const out: Rich = [{ s: e.message, c: RED }];
  if (e.input === undefined || e.at === undefined || e.at < 0) return out;
  const at = Math.min(e.at, e.input.length), fill = `/${e.input}`;
  out.push({ s: '\n', c: RED });
  if (at > 10) out.push({ s: '...', c: GREY, fill });
  out.push({ s: e.input.slice(Math.max(0, at - 10), at), c: GREY, fill });
  if (at < e.input.length) out.push({ s: e.input.slice(at), c: RED, u: 1, fill });
  out.push({ s: '<--[HERE]', c: RED, i: 1, fill });
  return out;
}

/** Letters of a command by what they are: 0 its words, 1 to 5 its arguments in turn, 6 what cannot be read. */
export function colouring(p: Parsed<Source>): [number, number, number][] {
  const out: [number, number, number][] = [];
  let n = 0, end = 0;
  for (const leg of p.legs) for (const { node, from, to } of leg.pieces) { out.push([from, to, node.arg ? 1 + n++ % 5 : 0]); end = to; }
  if (p.error && end < p.input.length) out.push([end, p.input.length, 6]);
  return out;
}

let root: Node<Source> | null = null;
/** All commands there are; made when the first is needed. */
export const ROOT = (): Node<Source> => (root ??= allCommands());

// (These use what is above: they come last.)
import { allCommands } from './all';
