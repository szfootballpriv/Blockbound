import { clipBlocks } from '../../server/arrows';
import { AIR, COLLISION } from '../../world/blocks';
import type { World } from '../../world/World';

/** A place behind something, and the step out of it: from the middle block of the arena, as the southern side sees it. `y`: feet, from the floor of the rooms. */
export interface Cover { x: number; y: number; z: number; px: number; pz: number }

/** Where the others may be while they are on their own half. */
const EYES = [-5, -10].flatMap((z) => [-10, -5, -1, 4, 9].map((x) => [x, z] as const)); // (in an arena of 15 by 20)
/** Enough of a body to shoot at: hips and chest. */
const LINES = [[0, 0.6], [-0.2, 1.25], [0.2, 1.25]] as const;
const solid = (id: number): boolean => id !== AIR && !Number.isNaN(COLLISION[id * 6]);

/**
 * All cover on one half of an arena: places one can walk to where most of
 * the other half cannot see one, with a view of most of it one step beside.
 * It looks at the blocks themselves, so every map has it. It is a long look:
 * it can be taken a little at a time.
 */
export function* findCover(world: World, cx: number, floor: number, cz: number, out: Cover[], wide: number, long: number): Generator<void> {
  const side = wide - 1, near = long - 2;
  interface Cell { x: number; z: number; h: number; seen?: number }
  // The top of what one stands on, from a height down or one step up; null where there is no room.
  const stand = (x: number, z: number, h: number): number | null => {
    const y = Math.floor(h + 0.01);
    for (let d = 1; d >= -3; d--) {
      const id = world.getBlock(x, y + d - 1, z);
      if (!solid(id)) continue;
      const top = y + d - 1 + Math.min(1, COLLISION[id * 6 + 4]);
      if (top > h + 1.05 || solid(world.getBlock(x, Math.floor(top + 0.01), z)) && top % 1 === 0 || solid(world.getBlock(x, Math.floor(top + 0.01) + 1, z))) { if (top > h + 1.05) continue; return null; }
      return top;
    }
    return null;
  };
  const name = (x: number, z: number, h: number) => `${x},${z},${Math.round(h)}`, cells = new Map<string, Cell>(), todo: Cell[] = [];
  const add = (x: number, z: number, h: number | null) => { if (h === null || Math.abs(x) > side || z < 2 || z > near) return; const k = name(x, z, h); if (!cells.has(k)) { const c = { x, z, h }; cells.set(k, c); todo.push(c); } };
  for (let x = -5; x <= 5; x++) add(x, near, stand(cx + x, cz + near, floor));
  while (todo.length) {
    const c = todo.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(c.x + dx) <= side) add(c.x + dx, c.z + dz, stand(cx + c.x + dx, cz + c.z + dz, c.h));
  }
  yield;
  const eyes = EYES.map(([x, z]) => [Math.round(x * wide / 15), Math.round(z * long / 20)]).map(([x, z]) => ({ x: cx + x + 0.5, h: stand(cx + x, cz + z, floor), z: cz + z + 0.5 })).filter((e) => e.h !== null).map((e) => ({ ...e, y: e.h! + 1.62 }));
  // By how many of them (0 to 1) somebody there can be shot at.
  const open = (c: Cell): number => (c.seen ??= eyes.filter((e) => LINES.some(([dx, h]) => !clipBlocks(world, e.x, e.y, e.z, cx + c.x + 0.5 + dx - e.x, c.h + h - e.y, cz + c.z + 0.5 - e.z))).length / Math.max(1, eyes.length));
  let n = 0;
  // (Where a hill stands between the halves nobody sees much of the other: there less will do.)
  for (const [hidden, seen] of [[0.25, 0.35], [0.05, 0.12]]) if (out.length < 8) for (const c of cells.values()) {
    // Something to stand behind, close in front.
    const y = Math.floor(c.h + 0.01);
    if (c.z < 3 || c.z > near - 1 || ![1, 2].some((k) => solid(world.getBlock(cx + c.x, y, cz + c.z - k)) || solid(world.getBlock(cx + c.x, y + 1, cz + c.z - k)))) continue;
    if (++n % 3 === 0) yield;
    if (open(c) > hidden) continue;
    let best: Cell | null = null, most = Math.max(seen, open(c) + hidden);
    for (const [dx, dz] of [[-1, 0], [1, 0], [-1, -1], [1, -1], [-2, 0], [2, 0]]) for (const dh of [0, 1, -1]) {
      const o = cells.get(name(c.x + dx, c.z + dz, c.h + dh));
      if (o && open(o) > most) { most = open(o); best = o; }
    }
    if (best) out.push({ x: c.x, y: c.h - floor, z: c.z, px: best.x, pz: best.z });
  }
}
