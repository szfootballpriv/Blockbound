import { Crew, type SavedBuddy } from '../../src/buddies/Crew';
import type { ServerPlayer } from '../../src/server/GameServer';
import type { Buddy } from '../../src/buddies/Buddy';
import { IS_SOLID } from '../../src/world/blocks';
import type { World } from '../../src/world/World';
import { NETHER } from '../../src/world/dimensions';
import { flatWorld, generatedWorld } from './helpers';
import { setup } from './realms';

/** A player in a world of their own with companions, and all that is said there. */
export function company(o: { names?: string[]; world?: World; seed?: number; /** Which land; the old one of Stage 2 if not said. */ version?: number; radius?: number; mode?: 'survival' | 'creative'; hardcore?: boolean; at?: [number, number]; saved?: SavedBuddy[] } = {}) {
  const world = o.world ?? (o.seed !== undefined ? generatedWorld(o.seed, o.radius ?? 6, o.version) : flatWorld(o.radius ?? 5, 64));
  const r = setup({ mode: o.mode, worlds: [world, flatWorld(3, 64, NETHER)] });
  const [x, z] = o.at ?? (() => {
    // Dry, open ground near the middle.
    if (o.seed !== undefined) for (let r = 0; r < 60; r++) for (let dx = -r; dx <= r; dx++) for (const dz of Math.abs(dx) === r ? Array.from({ length: 2 * r + 1 }, (_, i) => i - r) : [-r, r]) {
      const h = world.getHeight(dx, dz);
      if (h > 63 && [0, 1, -1].every((a) => [0, 1, -1].every((b) => world.getHeight(dx + a, dz + b) === h && IS_SOLID[world.getBlock(dx + a, h - 1, dz + b)]))) return [dx, dz] as [number, number];
    }
    return [0, 0];
  })();
  let y = world.getHeight(x, z);
  if (y <= 0) y = 64;
  const { p } = r.join('local', x + 0.5, y, z + 0.5);
  r.settle(p);
  const lines: string[] = [];
  const crew = new Crew(r.dims, 'local', { buddies: o.saved ?? (o.names ?? ['Max']).map((name, look) => ({ name, look })) }, !!o.hardcore, (l) => { lines.push(l.map((s) => s.s).join('')); });
  const watch: { tick: (() => void) | null } = { tick: null };
  const tick = () => { p.onGround = true; r.dims.tick(); crew.tick(); watch.tick?.(); };
  const run = (n: number, until: () => boolean = () => false) => { let i = 0; for (; i < n && !until(); i++) tick(); return i; };
  run(200, () => crew.buddies.length === (o.saved ?? o.names ?? ['Max']).length);
  /** Say something, and let them be until they have done it (or `n` ticks are over). */
  const ask = (text: string, n = 6000) => { crew.heard(text); run(10); return run(n, () => crew.buddies.every((b: Buddy) => !b.busy) && !crew.sites.some((s) => s.taken.size)); };
  return { ...r, watch, crew, me: p as ServerPlayer, world, lines, run, ask, max: crew.buddies[0] };
}
