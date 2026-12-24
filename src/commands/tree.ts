import { CommandError, Reader } from './reader';

/**
 * Commands as a tree of words and arguments, after Brigadier (the library
 * Java Edition reads commands with): what may follow what, what each piece
 * means, who may use it, what to propose while it is written, and what to do
 * in the end. `S` is on whose behalf it runs.
 */
export type Proposal = string | [text: string, tip: string];
/** What could stand here, from the `at`th letter of the argument on. */
export interface Proposals { at: number; list: Iterable<Proposal>; /** They are complete as they stand: not only those that begin with what is written. */ all?: boolean }
export interface Hint<S> { source: S; /** What is written of this argument. */ rest: string; args: ReadonlyMap<string, unknown> }
export interface Arg<T, S> {
  read(r: Reader, source: S): T;
  suggest?(h: Hint<S>): Iterable<Proposal> | Proposals;
  /** How it is described where a literal would name itself. */
  usage?: string;
}
export class Ctx<S> {
  constructor(readonly source: S, readonly args: ReadonlyMap<string, unknown>, readonly input: string) {}
  get<T>(name: string): T { return this.args.get(name) as T; }
  has(name: string): boolean { return this.args.has(name); }
  /** The same command for someone else. */
  as(source: S): Ctx<S> { return new Ctx(source, this.args, this.input); }
}
type Run<S> = (c: Ctx<S>) => number;
type Turn<S> = (c: Ctx<S>) => S[];

export class Node<S> {
  readonly kids: Node<S>[] = [];
  run: Run<S> | null = null;
  needs: ((s: S) => boolean) | null = null;
  /** Reading goes on there, for whoever `turn` says. */
  to: Node<S> | null = null;
  turn: Turn<S> | null = null;
  /** `turn` may give several, and none of them stops the others. */
  forks = false;
  constructor(readonly name: string, readonly arg: Arg<unknown, S> | null) {}

  add(...kids: Node<S>[]): this {
    for (const k of kids) {
      // The same word twice is one way with more to follow.
      const same = this.kids.find((o) => o.name === k.name && !o.arg === !k.arg);
      if (same && !k.arg) { same.add(...k.kids); same.run ??= k.run; if (k.to) { same.to = k.to; same.turn = k.turn; same.forks = k.forks; } } else this.kids.push(k);
    }
    return this;
  }
  does(run: Run<S>): this { this.run = run; return this; }
  only(needs: (s: S) => boolean): this { this.needs = needs; return this; }
  /** What follows is read from `to` on. */
  goes(to: Node<S>, turn: Turn<S> | null = null, forks = false): this { this.to = to; this.turn = turn; this.forks = forks; return this; }
  usage(): string { return this.arg ? `<${this.name}>` : this.name; }
}
export const word = <S>(name: string): Node<S> => new Node<S>(name, null);
export const arg = <T, S>(name: string, a: Arg<T, S>): Node<S> => new Node<S>(name, a as Arg<unknown, S>);

/** A piece that was read: where, and which. */
export interface Piece<S> { node: Node<S>; from: number; to: number }
interface Leg<S> { args: Map<string, unknown>; pieces: Piece<S>[]; last: Node<S> }
export interface Parsed<S> { input: string; legs: Leg<S>[]; /** How far it could be read. */ at: number; error: CommandError | null }

const may = <S>(n: Node<S>, s: S): boolean => !n.needs || n.needs(s);

/** Read a command (without its slash) as far as it goes. */
export function parse<S>(root: Node<S>, input: string, source: S): Parsed<S> {
  const legs: Leg<S>[] = [{ args: new Map(), pieces: [], last: root }];
  let node = root, at = 0, error: CommandError | null = null;
  for (;;) {
    const leg = legs[legs.length - 1];
    // Which way goes furthest? A word that is written out comes before any argument.
    let best: { node: Node<S>; to: number; value: unknown; clean: boolean } | null = null, worst: CommandError | null = null;
    const next = input.slice(at).split(' ', 1)[0], said = node.kids.find((k) => !k.arg && k.name === next && may(k, source));
    if (said) best = { node: said, to: at + next.length, value: undefined, clean: true };
    else for (const k of node.kids) {
      if (!k.arg || !may(k, source)) continue;
      const r = new Reader(input, at);
      try {
        const value = k.arg.read(r, source);
        if (!r.done && r.peek() !== ' ') throw r.error('Expected whitespace to end one argument, but found trailing data');
        // Of several that fit, the one after which the rest can be read too.
        const clean = r.done || !!k.to || k.kids.some((o) => fits(o, input, r.at + 1, source));
        if (!best || (clean && !best.clean)) best = { node: k, to: r.at, value, clean };
      } catch (e) {
        if (!(e instanceof CommandError)) throw e;
        if (!worst || (e.at ?? 0) > (worst.at ?? 0)) worst = e;
      }
    }
    if (!best) { error = worst ?? (at < input.length || !legs[0].pieces.length ? new CommandError(legs[0].pieces.length ? 'Incorrect argument for command' : 'Unknown or incomplete command. See below for error', input, at) : null); break; }
    leg.pieces.push({ node: best.node, from: at, to: best.to });
    if (best.node.arg) leg.args.set(best.node.name, best.value);
    leg.last = node = best.node;
    at = best.to;
    if (at >= input.length) break;
    // A space, and something after it.
    if (!node.kids.length && !node.to) { error = new CommandError('Incorrect argument for command', input, at); break; }
    at++;
    if (node.to) { node = node.to; legs.push({ args: new Map(), pieces: [], last: node }); }
  }
  // Nothing was read after a redirect: what is written ends there.
  return { input, legs, at, error };
}
function fits<S>(n: Node<S>, input: string, at: number, source: S): boolean {
  if (!may(n, source)) return false;
  if (!n.arg) return input.slice(at).split(' ', 1)[0] === n.name;
  try { const r = new Reader(input, at); n.arg.read(r, source); return r.done || r.peek() === ' '; } catch (e) { if (e instanceof CommandError) return false; throw e; }
}

export interface Outcome { ok: number; total: number }
/** Do what was read. `after` hears of each time it was done, and `most` limits for how many it may be. */
export function run<S>(p: Parsed<S>, source: S, opts: { most: number; after?(source: S, ok: boolean, value: number): void; failed?(source: S, e: CommandError): void }): Outcome {
  if (p.error) throw p.error;
  const last = p.legs[p.legs.length - 1];
  if (!last.pieces.length || !last.last.run) throw new CommandError('Unknown or incomplete command. See below for error', p.input, p.input.length);
  let sources = [source], forked = false;
  for (const leg of p.legs.slice(0, -1)) {
    const { turn, forks } = leg.last;
    forked ||= forks;
    if (!turn) continue;
    const next: S[] = [];
    for (const s of sources) {
      try { next.push(...turn(new Ctx(s, leg.args, p.input))); } catch (e) { if (!(e instanceof CommandError)) throw e; if (!forked) throw e; }
      if (next.length > opts.most) throw new CommandError(`Maximum number of command contexts (${opts.most}) reached`);
    }
    sources = next;
    if (!sources.length) return { ok: 0, total: 0 };
  }
  const out: Outcome = { ok: 0, total: 0 };
  for (const s of sources) {
    try {
      const v = last.last.run(new Ctx(s, last.args, p.input));
      out.total += v; out.ok++;
      opts.after?.(s, true, v);
    } catch (e) {
      if (!(e instanceof CommandError)) throw e;
      opts.after?.(s, false, 0);
      if (!forked) throw e;
      opts.failed?.(s, e);
    }
  }
  return out;
}

export interface Suggestion { text: string; tip?: string }
export interface Suggestions { /** What they stand for: from this letter of the command to the end. */ from: number; list: Suggestion[]; /** What is expected here, when there is nothing to propose. */ usage: string[] }

/** What could be written where the command ends. */
export function suggest<S>(root: Node<S>, input: string, source: S, most = 200): Suggestions {
  // Everything up to the last piece has to stand; that piece is still being written.
  let node = root, at = 0, args = new Map<string, unknown>();
  for (;;) {
    let on: { node: Node<S>; to: number; value: unknown } | null = null;
    const next = input.slice(at).split(' ', 1)[0], said = node.kids.find((k) => !k.arg && k.name === next && may(k, source));
    if (said) { if (at + next.length < input.length) on = { node: said, to: at + next.length, value: undefined }; } else for (const k of node.kids) {
      if (!k.arg || !may(k, source)) continue;
      const r = new Reader(input, at);
      try { const value = k.arg.read(r, source); if (!r.done && r.peek() === ' ' && (!on || r.at > on.to)) on = { node: k, to: r.at, value }; } catch (e) { if (!(e instanceof CommandError)) throw e; }
    }
    if (!on) break;
    if (on.node.arg) args.set(on.node.name, on.value);
    node = on.node; at = on.to + 1;
    if (node.to) { node = node.to; args = new Map(); }
  }
  const rest = input.slice(at), low = rest.toLowerCase(), found = new Map<number, Suggestion[]>();
  const put = (offset: number, text: string, tip?: string) => { const a = found.get(offset); if (!a) found.set(offset, [{ text, ...(tip ? { tip } : {}) }]); else if (!a.some((o) => o.text === text)) a.push({ text, ...(tip ? { tip } : {}) }); };
  for (const k of node.kids) {
    if (!may(k, source)) continue;
    if (!k.arg) { if (k.name.startsWith(low)) put(0, k.name); continue; }
    let from: Proposals | Iterable<Proposal> | undefined;
    try { from = k.arg.suggest?.({ source, rest, args }); } catch (e) { if (!(e instanceof CommandError)) throw e; }
    if (!from) continue;
    const { at: offset, list, all } = 'at' in from && 'list' in from ? from : { at: 0, list: from, all: false }, tail = rest.slice(offset).toLowerCase();
    for (const s of list) { const [text, tip] = typeof s === 'string' ? [s, undefined] : s; if (all || matches(text, tail)) put(offset, text, tip); }
  }
  // Those that go on from furthest are the ones that fit best.
  const offset = Math.max(-1, ...found.keys()), list = offset < 0 ? [] : found.get(offset)!;
  if (!node.arg && node !== root) list.sort((a, b) => a.text.localeCompare(b.text, 'en', { numeric: true })); else if (node === root) list.sort((a, b) => a.text.localeCompare(b.text));
  const done = list.length === 1 && list[0].text === rest.slice(offset);
  return { from: at + Math.max(0, offset), list: done ? [] : list.slice(0, most), usage: rest === '' || !list.length ? usages(node, source, rest === '') : [] };
}
/** Does a name fit what is written of it (vanilla SharedSuggestionProvider.matchesSubStr: also after a `_`, or after its namespace)? */
function matches(text: string, tail: string): boolean {
  const t = text.toLowerCase(), w = tail.replace(/^(minecraft|blockbound):/, '');
  if (t.startsWith(tail) || t.startsWith(w)) return true;
  for (let i = t.indexOf('_'); i >= 0; i = t.indexOf('_', i + 1)) if (t.startsWith(w, i + 1)) return true;
  return false;
}
/** Ways to go on, in short. */
export function usages<S>(node: Node<S>, source: S, args = true): string[] {
  const kids = node.kids.filter((k) => may(k, source));
  return args ? kids.filter((k) => k.arg).map((k) => way(k, source)) : kids.map((k) => way(k, source)).slice(0, 8);
}
function way<S>(n: Node<S>, source: S, depth = 0): string {
  const me = n.usage(), kids = n.kids.filter((k) => may(k, source));
  if (n.to) return `${me} ->${n.to.name ? ` ${n.to.name}` : ' ...'}`;
  if (!kids.length || depth > 3) return me;
  const open = n.run ? ['[', ']'] : ['(', ')'];
  if (kids.length === 1) { const k = way(kids[0], source, depth + 1); return `${me} ${n.run ? `[${k}]` : k}`; }
  return `${me} ${open[0]}${kids.map((k) => k.usage()).join('|')}${open[1]}`;
}
/** All ways a command can be written (what /help tells). */
export function allUsages<S>(node: Node<S>, source: S): string[] {
  return node.kids.filter((k) => may(k, source)).map((k) => way(k, source));
}
