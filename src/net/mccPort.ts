import type { MccPort } from '../mcc/port';
import type { Ask, MccView, RecordsAnswer, StatsAnswer } from '../mcc/view';
import { PLANS } from '../mcc/maps';
import { PLOT, drawn, plotOf, slotOf } from '../mcc/world';
import type { Online } from './Online';

/** The minigames on a server. */
export class OnlineMcc implements MccPort {
  readonly online = true;
  constructor(private readonly net: Online) {}
  get view(): MccView | null { return this.net.mcc; }
  async ask(a: Ask): Promise<string | null> {
    try { return (await this.net.ask<{ why: string | null }>('mcc', a)).why; } catch (e) { return e instanceof Error ? e.message : String(e); }
  }
  stats(who?: string): Promise<StatsAnswer> { return this.net.ask('mccStats', { username: who }); }
  records(game: string, map: string): Promise<RecordsAnswer> { return this.net.ask('mccRecords', { game, map }); }
}

/**
 * What may be built on and taken away in the match one is in, as the server
 * will have it: what stands otherwise than the map has it was put there, and
 * only that and what the map calls loose comes away.
 */
export function mccTouched(world: () => { getBlock(x: number, y: number, z: number): number }, view: () => MccView | null): { has(k: string): boolean; add(): void; place(x: number, y: number, z: number): boolean } {
  const here = (x: number, y: number, z: number) => {
    const m = view()?.match;
    if (!m || m.phase !== 'play' || view()!.at !== 'match') return null;
    const plot = plotOf(x), c = PLANS[plot]?.id === m.map ? drawn(PLANS[plot]) : null, lx = x - plot * PLOT, lz = z - slotOf(z) * PLOT;
    return c && { block: c.at(lx, y, lz), zone: (n: string) => !!c.zones[n]?.some((q) => lx >= q.x0 && lx <= q.x1 && y >= q.y0 && y <= q.y1 && lz >= q.z0 && lz <= q.z1) };
  };
  return {
    add: () => undefined,
    has: (k) => { const [x, y, z] = k.split(',').map(Number), h = here(x, y, z); return !!h && (h.zone('loose') || h.block !== world().getBlock(x, y, z)); },
    place: (x, y, z) => !!here(x, y, z)?.zone('build'),
  };
}
