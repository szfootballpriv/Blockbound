/** What is wrong with a command, and where in it. */
export class CommandError extends Error {
  constructor(message: string, readonly input?: string, readonly at?: number) { super(message); this.name = 'CommandError'; }
}

const UNQUOTED = /[0-9A-Za-z_\-.+]/;

/** Reads a command from left to right (Brigadier's StringReader). */
export class Reader {
  constructor(readonly text: string, public at = 0) {}
  get rest(): string { return this.text.slice(this.at); }
  get done(): boolean { return this.at >= this.text.length; }
  can(n = 1): boolean { return this.at + n <= this.text.length; }
  peek(n = 0): string { return this.text[this.at + n] ?? ''; }
  read(): string { return this.text[this.at++] ?? ''; }
  skip(n = 1): void { this.at += n; }
  spaces(): void { while (this.peek() === ' ') this.at++; }
  error(message: string, at = this.at): CommandError { return new CommandError(message, this.text, at); }
  expect(c: string, message = `Expected '${c}'`): void { if (this.peek() !== c) throw this.error(message); this.at++; }

  take(re: RegExp): string { const from = this.at; while (!this.done && re.test(this.peek())) this.at++; return this.text.slice(from, this.at); }
  /** Up to the next space. */
  word(): string { const from = this.at; while (!this.done && this.peek() !== ' ') this.at++; return this.text.slice(from, this.at); }
  unquoted(): string { return this.take(UNQUOTED); }
  quoted(): string {
    const q = this.peek(), from = this.at;
    if (q !== '"' && q !== "'") throw this.error('Expected quote to start a string');
    this.at++;
    let out = '';
    for (;;) {
      if (this.done) throw this.error('Unclosed quoted string');
      const c = this.read();
      if (c === q) return out;
      if (c === '\\') { const e = this.read(); if (e === 'n') out += '\n'; else if (e === q || e === '\\') out += e; else { this.at = Math.max(from, this.at - 1); throw this.error(`Invalid escape sequence '${e}' in quoted string`); } } else out += c;
    }
  }
  string(): string { return this.peek() === '"' || this.peek() === "'" ? this.quoted() : this.unquoted(); }

  private number(what: string, whole: boolean, min: number, max: number): number {
    const from = this.at, s = this.take(/[0-9.\-]/);
    // (`1..5` is a range, not a number with two dots.)
    const cut = s.indexOf('..'), t = cut >= 0 ? s.slice(0, cut) : s;
    if (cut >= 0) this.at = from + cut;
    if (!t) throw this.error(`Expected ${what}`, from);
    const v = Number(t);
    if (!Number.isFinite(v) || (whole && !/^-?\d+$/.test(t))) { this.at = from; throw this.error(`Invalid ${what} '${t}'`); }
    const title = what[0].toUpperCase() + what.slice(1);
    if (v < min) { this.at = from; throw this.error(`${title} must not be less than ${min}, found ${v}`); }
    if (v > max) { this.at = from; throw this.error(`${title} must not be more than ${max}, found ${v}`); }
    return v;
  }
  int(min = -2147483648, max = 2147483647): number { return this.number('integer', true, min, max); }
  float(min = -Infinity, max = Infinity): number { return this.number('float', false, min, max); }
  bool(): boolean {
    const from = this.at, s = this.unquoted();
    if (s === 'true') return true;
    if (s === 'false') return false;
    this.at = from;
    throw this.error(s ? `Invalid bool, expected 'true' or 'false' but found '${s}'` : 'Expected bool');
  }
  /** A name with an optional namespace, without it if it is `minecraft` or ours. */
  id(message = 'Invalid ID'): string {
    const from = this.at, s = this.take(/[0-9a-z_\-.:/]/);
    if (!s || s.split(':').length > 2) { this.at = from; throw this.error(message); }
    return bare(s);
  }
}

/** A name without the namespaces everything here is in. */
export const bare = (s: string): string => s.replace(/^(minecraft|blockbound):/, '');

/** A name as it is written in a command: in quotes when it has more in it than plain letters. */
export const written = (s: string): string => (/^[0-9A-Za-z_\-.+]+$/.test(s) ? s : `"${s.replace(/["\\]/g, '\\$&')}"`);

/** An error as Java shows it: what is wrong, and the last ten letters before it. */
export function errorLines(e: CommandError): string[] {
  if (e.input === undefined || e.at === undefined || e.at < 0) return [e.message];
  const at = Math.min(e.at, e.input.length);
  return [e.message, `${at > 10 ? '...' : ''}${e.input.slice(Math.max(0, at - 10), at)}`];
}
