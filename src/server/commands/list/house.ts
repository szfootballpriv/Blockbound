import { say } from '../../../commands/rich';
import type { House } from '../Commands';
import * as A from '../args';
import { a, command, fail, ok, type C, type N } from './common';

/** Commands about who may be at a server and what they may do there: only where there is somebody who keeps one. */
const act = (what: Parameters<House['act']>[0], more?: string) => (c: C): number => {
  const s = c.source, house = s.commands.house, t = c.get<A.Who | string>('targets'), names = typeof t === 'string' ? [t] : t.all(s).map((b) => b.name), said = more && c.has(more) ? c.get<string>(more) : undefined;
  if (!house) return fail('That can only be done on a server');
  for (const n of names) void house.act(what, n, s.being?.player?.id ?? null, said).then((text) => ok(c, say(text)), (e: Error) => s.out?.([{ s: e.message, c: '#FF5555' }], 'bad'));
  return names.length;
};
const everybody = A.profile((s) => new Set([...[...s.commands.everyone()].map((p) => p.name), ...(s.commands.house?.known().filter((o) => !o.banned).map((o) => o.name) ?? [])])), here = A.profile((s) => [...s.commands.everyone()].map((p) => p.name));

export const HOUSE_COMMANDS = (): N[] => [
  command('kick', a('targets', here).does(act('kick')).add(a('reason', A.text()).does(act('kick', 'reason')))),
  command('ban', a('targets', everybody).does(act('ban')).add(a('reason', A.text()).does(act('ban', 'reason')))),
  command('pardon', a('targets', A.profile((s) => s.commands.house?.known().filter((o) => o.banned).map((b) => b.name) ?? [])).does(act('pardon'))),
  command('op', a('targets', everybody).does(act('op'))),
  command('deop', a('targets', everybody).does(act('deop'))),
  command('banlist').does((c) => {
    void c.source.commands.house!.bans().then((l) => {
      ok(c, say(l.length ? `There are ${l.length} ban(s):` : 'There are no bans'), false);
      for (const b of l) ok(c, say(`${b.name} was banned${b.until ? ` until ${new Date(b.until).toUTCString()}` : ''}${b.reason ? `: ${b.reason}` : ''}`), false);
    }, (e: Error) => c.source.out?.([{ s: e.message, c: '#FF5555' }], 'bad'));
    return 1;
  }),
];
