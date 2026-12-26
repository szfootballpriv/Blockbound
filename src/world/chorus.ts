import { AIR, CHORUS_FLOWERS, CHORUS_PLANT, END_STONE } from './blocks';

/**
 * How chorus grows (vanilla ChorusFlowerBlock): stems that rise and fork, with
 * a flower at each end that lives until it is five forks old. The land makes
 * whole plants at once; a flower somebody planted does it step by step.
 */
export interface Garden { get(x: number, y: number, z: number): number; set(x: number, y: number, z: number, id: number): void }
export interface Dice { nextInt(n: number): number }
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Forks after which a flower is dead. */
export const DEAD = 5;
/** How far a plant of the land spreads to each side. */
export const SPREAD = 8;

/** Nothing beside a place, but for the side it comes from. */
function free(g: Garden, x: number, y: number, z: number, from = -1): boolean {
  return SIDES.every(([dx, dz], i) => i === from || g.get(x + dx, y, z + dz) === AIR);
}

/** A whole plant from the ground up (vanilla generatePlant). */
export function growPlant(g: Garden, x: number, y: number, z: number, r: Dice): void {
  g.set(x, y, z, CHORUS_PLANT);
  const tree = (bx: number, by: number, bz: number, forks: number) => {
    const tall = r.nextInt(4) + 1 + (forks === 0 ? 1 : 0);
    for (let j = 1; j <= tall; j++) {
      if (!free(g, bx, by + j, bz)) return;
      g.set(bx, by + j, bz, CHORUS_PLANT);
    }
    let forked = false;
    if (forks < 4) for (let k = r.nextInt(4) + (forks === 0 ? 1 : 0); k > 0; k--) {
      const s = r.nextInt(4), nx = bx + SIDES[s][0], nz = bz + SIDES[s][1], ny = by + tall;
      if (Math.abs(nx - x) >= SPREAD || Math.abs(nz - z) >= SPREAD || g.get(nx, ny, nz) !== AIR || g.get(nx, ny - 1, nz) !== AIR || !free(g, nx, ny, nz, (s + 2) % 4)) continue;
      forked = true;
      g.set(nx, ny, nz, CHORUS_PLANT);
      tree(nx, ny, nz, forks + 1);
    }
    if (!forked) g.set(bx, by + tall, bz, CHORUS_FLOWERS[DEAD]);
  };
  tree(x, y, z, 0);
}

/** One step of a living flower (vanilla randomTick): what it did, for the sound of it. */
export function growFlower(g: Garden, x: number, y: number, z: number, age: number, r: Dice, top: number): 'grew' | 'died' | null {
  if (age >= DEAD || y + 1 > top || g.get(x, y + 1, z) !== AIR) return null;
  let up = false, rooted = false;
  const below = g.get(x, y - 1, z);
  if (below === END_STONE || below === AIR) up = true;
  else if (below === CHORUS_PLANT) {
    let stems = 1;
    for (let k = 0; k < 4; k++) {
      const id = g.get(x, y - 1 - stems, z);
      if (id !== CHORUS_PLANT) { rooted = id === END_STONE; break; }
      stems++;
    }
    up = stems < 2 || stems <= r.nextInt(rooted ? 5 : 4);
  }
  if (up && free(g, x, y + 1, z) && g.get(x, y + 2, z) === AIR) {
    g.set(x, y, z, CHORUS_PLANT);
    g.set(x, y + 1, z, CHORUS_FLOWERS[age]);
    return 'grew';
  }
  let forked = false;
  if (age < 4) for (let k = r.nextInt(4) + (rooted ? 1 : 0); k > 0; k--) {
    const s = r.nextInt(4), nx = x + SIDES[s][0], nz = z + SIDES[s][1];
    if (g.get(nx, y, nz) !== AIR || g.get(nx, y - 1, nz) !== AIR || !free(g, nx, y, nz, (s + 2) % 4)) continue;
    g.set(nx, y, nz, CHORUS_FLOWERS[age + 1]);
    forked = true;
  }
  g.set(x, y, z, forked ? CHORUS_PLANT : CHORUS_FLOWERS[DEAD]);
  return forked ? 'grew' : 'died';
}
