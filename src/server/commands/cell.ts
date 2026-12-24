import { cleanRich, plain, richOf, type Rich, type Value } from '../../commands/rich';

/** The longest command a command block takes (vanilla 32500). */
export const MOST_LETTERS = 32500;

export interface SavedCommandCell {
  type: 'command'; x: number; y: number; z: number;
  command: string; name?: string; out?: Rich; mute?: 1; auto?: 1; powered?: 1; met?: 1; wins?: number; last?: number; wait?: number;
}

/** What a command block, or a cart with one, is told to do and how that went (vanilla BaseCommandBlock). */
export class CommandCell {
  readonly type = 'command' as const;
  command = '';
  name: string | null = null;
  /** What it said last. */
  out: Rich | null = null;
  /** Does it remember what it says? */
  track = true;
  /** Always active: it needs no redstone. */
  auto = false;
  powered = false;
  /** Was the condition met when it was to run (a conditional one: the one behind it succeeded)? */
  met = false;
  /** How often the command worked last time: what a comparator reads. */
  wins = 0;
  /** The tick it last ran. */
  last = -1;
  /** Ticks from being told to run to running (impulse), or from one run to the next (repeating); 0 is as soon as can be. */
  wait = 0;
  removed = false;
  constructor(readonly x: number, readonly y: number, readonly z: number) {}

  save(): SavedCommandCell {
    return {
      type: 'command', x: this.x, y: this.y, z: this.z, command: this.command, ...(this.name ? { name: this.name } : {}), ...(this.out ? { out: this.out } : {}), ...(this.track ? {} : { mute: 1 as const }), ...(this.auto ? { auto: 1 as const } : {}),
      ...(this.powered ? { powered: 1 as const } : {}), ...(this.met ? { met: 1 as const } : {}), ...(this.wins ? { wins: this.wins } : {}), ...(this.last >= 0 ? { last: this.last } : {}), ...(this.wait ? { wait: this.wait } : {}),
    };
  }
  static load(s: SavedCommandCell): CommandCell {
    const c = new CommandCell(s.x, s.y, s.z), n = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : or);
    c.command = typeof s.command === 'string' ? s.command.slice(0, MOST_LETTERS) : '';
    c.name = typeof s.name === 'string' ? s.name.slice(0, 50) : null;
    c.out = s.out ? cleanRich(s.out) : null;
    c.track = !s.mute; c.auto = !!s.auto; c.powered = !!s.powered; c.met = !!s.met;
    c.wins = Math.max(0, n(s.wins, 0)); c.last = n(s.last, -1); c.wait = Math.max(0, Math.min(MOST_WAIT, n(s.wait, 0)));
    return c;
  }
  /** Take one thing of what `/setblock` says it is to hold; false when it knows nothing of the kind. */
  tell(k: string, v: Value): boolean {
    switch (k) {
      case 'Command': this.command = String(v).replace(/[\n\r]/g, '').slice(0, MOST_LETTERS); return true;
      case 'CustomName': this.name = plain(richOf(v, { selector: (s) => s, score: () => '' })).slice(0, 50) || null; return true;
      case 'LastOutput': this.out = richOf(v, { selector: (s) => s, score: () => '' }); return true;
      case 'TrackOutput': this.track = !!v; return true;
      case 'auto': this.auto = !!v; return true;
      case 'powered': this.powered = !!v; return true;
      case 'conditionMet': this.met = !!v; return true;
      case 'SuccessCount': this.wins = Math.max(0, Number(v) | 0); return true;
      case 'TickDelay': this.wait = Math.max(0, Math.min(MOST_WAIT, Number(v) | 0)); return true;
      case 'LastExecution': case 'UpdateLastExecution': return true;
      default: return false;
    }
  }
  /** Is a thing so? */
  is(k: string, v: unknown): boolean {
    switch (k) {
      case 'Command': return this.command === v;
      case 'CustomName': return (this.name ?? '') === v;
      case 'TrackOutput': return this.track === !!v;
      case 'auto': return this.auto === !!v;
      case 'powered': return this.powered === !!v;
      case 'conditionMet': return this.met === !!v;
      case 'SuccessCount': return this.wins === v;
      case 'TickDelay': return this.wait === v;
      default: return false;
    }
  }
  heard(text: Rich): void { this.out = text; }
}
/** An hour is as long as one waits. */
export const MOST_WAIT = 72000;
