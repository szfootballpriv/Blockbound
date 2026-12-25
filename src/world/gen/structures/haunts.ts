import type { Structures } from './index';
import type { Box } from './page';

/** Where structures stand that have a say in who comes there by itself and in how the air sounds (server/mobs/haunts.ts), field by field of so many blocks. */
export const HAUNT_FIELD = 128;
export interface HauntPlace { name: string; boxes: Box[] }
/** Those that count in all of their bounds, and those that count only in their rooms. */
const WHOLE: Record<string, boolean> = {
  pillager_outpost: true, witch_hut: false, ocean_monument: true, ancient_city: true, trial_chambers: false,
  mansion: true, stronghold: false, mineshaft: false, desert_pyramid: true, jungle_temple: true, old_vault: false,
}, NAMES = Object.keys(WHOLE);

export function hauntsIn(s: Structures | null, fx: number, fz: number): HauntPlace[] {
  if (!s) return [];
  const x0 = fx * HAUNT_FIELD, z0 = fz * HAUNT_FIELD;
  return s.reaching(NAMES, { x0, y0: -64, z0, x1: x0 + HAUNT_FIELD - 1, y1: 320, z1: z0 + HAUNT_FIELD - 1 })
    .map((p) => ({ name: p.name, boxes: WHOLE[p.name] ? [p.box] : p.parts.filter((q) => !q.ground).map((q) => q.box) }));
}
