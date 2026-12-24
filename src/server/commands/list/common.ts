import { CommandError } from '../../../commands/reader';
import type { Rich } from '../../../commands/rich';
import { arg as arg_, word as word_, type Arg, type Ctx, type Node } from '../../../commands/tree';
import type { Being } from '../beings';
import type { Source } from '../source';

export type C = Ctx<Source>;
export type N = Node<Source>;
export const w = (name: string): N => word_<Source>(name);
export const a = <T>(name: string, of: Arg<T, Source>): N => arg_<T, Source>(name, of);
/** One command: everything about it hangs on its name. */
export const command = (name: string, ...ways: N[]): N => w(name).only((s) => s.commands.allows(s, name)).add(...ways);
export const fail = (text: string): never => { throw new CommandError(text); };
/** Say it worked; `others`: operators hear of it too. */
export const ok = (c: C, text: Rich, others = true): void => c.source.commands.ok(c.source, text, others);
/** Whoever runs it, who has to be somebody, or a player. */
export const me = (c: C): Being => c.source.being ?? fail('An entity is required to run this command here');
export const myself = (c: C) => c.source.being?.player ?? fail('A player is required to run this command here');
/** "Steve", or "3 players". */
export const whom = (all: Being[], what = 'players'): Rich => (all.length === 1 ? all[0].rich : [{ s: `${all.length} ${what}` }]);
/** Numbers as coordinates are written: without needless zeros. */
export const num = (v: number, places = 6): string => { const s = v.toFixed(places); return s.includes('.') ? s : `${s}.0`; };
export const short = (v: number): string => String(Math.round(v * 1000) / 1000);
