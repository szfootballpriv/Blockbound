import { Navigator, runTo } from '../../bot/nav';
import { findWay, type Ground, type Step, type WayOptions } from './ground';

/** A fall of five costs one heart: worth it to get there first. */
export const FALLS = 5;
const WAYS: WayOptions = { drop: FALLS, most: 2200 };

/**
 * Finds the way for a fighter in an arena with more than one floor: up the
 * stairs to somebody above, round by the cellar, off a gallery. The fighter
 * itself only ever asks where to head next.
 */
export class DeepNav extends Navigator {
  private way: Step[] = [];
  private i = 0;
  private looked = -100;
  private aim = { x: 0, y: 0, z: 0 };
  override falls = FALLS;
  constructor(private ground: Ground) { super(ground.world); }
  override reset(): void { this.way = []; this.looked = -100; }

  override toward(now: number, x: number, y: number, z: number, tx: number, ty: number, tz: number): { x: number; z: number; direct: boolean } {
    const flat = Math.hypot(tx - x, tz - z), end = flat < 24 ? runTo(this.world, x, y, z, tx, tz, FALLS) : null;
    if (end !== null && Math.abs(end - ty) < 1.6) { this.way = []; return { x: tx, z: tz, direct: true }; }
    const strayed = Math.hypot(tx - this.aim.x, tz - this.aim.z) + Math.abs(ty - this.aim.y) > 2.5;
    if (now - this.looked >= (this.way.length && !strayed ? 40 : 10) || now < this.looked) {
      const here = this.ground.under(x, y, z);
      if (here) {
        this.looked = now; this.searches++; this.aim = { x: tx, y: ty, z: tz };
        this.way = findWay(this.ground, here, { x: tx, y: ty, z: tz }, WAYS, 1).steps; this.i = 0;
      }
    }
    // The farthest place on the way that can be run to from here.
    while (this.i < this.way.length - 1 && Math.hypot(this.way[this.i].x + 0.5 - x, this.way[this.i].z + 0.5 - z) < 0.6 && Math.abs(this.way[this.i].h - y) < 1.3) this.i++;
    let best = this.way[this.i];
    for (let k = Math.min(this.way.length - 1, this.i + 7); k > this.i; k--) {
      const n = this.way[k], h = runTo(this.world, x, y, z, n.x + 0.5, n.z + 0.5, FALLS);
      if (h !== null && Math.abs(h - n.h) < 1.1) { best = n; break; }
    }
    return best ? { x: best.x + 0.5, z: best.z + 0.5, direct: false } : { x: tx, z: tz, direct: false };
  }
}
