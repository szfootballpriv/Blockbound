import * as B from '../world/blocks';
import type { World } from '../world/World';
import { fullCube } from '../world/rules';

/**
 * Buttons and pressure plates (vanilla ButtonBlock, PressurePlateBlock)
 * without redstone: a door, gate or trapdoor beside one that is down, or
 * beside the block it sits on, is open for as long as it stays down.
 */

/** Ticks a button stays in (vanilla: wood 30, stone 20), and how often a plate looks whether anyone is still on it. */
const HELD = { wood: 30, stone: 20 }, PLATE_CHECK = 20;
const isStone = (base: string) => base === 'polished_blackstone';
const AROUND: readonly [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** Anything that can be on a plate. Things lying about do not press those of stone. */
export interface Weight { x: number; y: number; z: number; width: number; thing?: boolean }

/** How often a plate looks whether it is still trodden on: weighted ones are twice as quick (vanilla getPressedTime). */
const plateCheck = (base: string): number => (base.endsWith('_weighted') ? PLATE_CHECK / 2 : PLATE_CHECK);

type Switch = Extract<B.ShapeState, { kind: 'button' | 'plate' }>;
const switchOf = (id: number): Switch | null => { const s = B.SHAPE_STATE[id]; return s?.kind === 'button' || s?.kind === 'plate' ? s : null; };
/** The step from a switch to the block it sits on. */
function seat(s: Switch): readonly [number, number, number] {
  if (s.kind === 'plate' || s.face === 'floor') return [0, -1, 0];
  if (s.face === 'ceiling') return [0, 1, 0];
  const [x, z] = B.FACING_STEP[s.facing];
  return [-x, 0, -z];
}

export class Switches {
  constructor(private world: World, private fx: (kind: 'doorOpen' | 'doorClose' | 'clickOn' | 'clickOff', x: number, y: number, z: number, block: string) => void) {}

  /** Is the cell beside a switch that is down, or beside a full block with one on it? */
  powered(x: number, y: number, z: number): boolean {
    const w = this.world;
    for (const [dx, dy, dz] of AROUND) {
      const nx = x + dx, ny = y + dy, nz = z + dz, id = w.getBlockOr(nx, ny, nz, 0);
      if (switchOf(id)?.pressed) return true;
      if (!fullCube(id)) continue;
      for (const [ax, ay, az] of AROUND) {
        const s = switchOf(w.getBlockOr(nx + ax, ny + ay, nz + az, 0));
        if (!s?.pressed) continue;
        const [sx, sy, sz] = seat(s);
        if (sx === -ax && sy === -ay && sz === -az) return true;
      }
    }
    return false;
  }

  /** Open or shut whatever stands at a place. */
  swing(x: number, y: number, z: number, open: boolean): boolean {
    const w = this.world, id = w.getBlockOr(x, y, z, 0), door = B.DOOR_STATE[id], s = B.SHAPE_STATE[id];
    if (door) {
      const ly = door.half === 'lower' ? y : y - 1, lower = B.DOOR_STATE[w.getBlock(x, ly, z)], upper = B.DOOR_STATE[w.getBlock(x, ly + 1, z)];
      if (!lower || !upper || lower.open === open) return false;
      // Set the upper half first so the lower half never sees a mismatched partner.
      w.setBlock(x, ly + 1, z, B.doorBlock({ ...upper, open }));
      w.setBlock(x, ly, z, B.doorBlock({ ...lower, open }));
    } else if ((s?.kind === 'gate' || s?.kind === 'trapdoor') && s.open !== open) w.setBlock(x, y, z, B.shapeBlock({ ...s, open }));
    else return false;
    this.fx(open ? 'doorOpen' : 'doorClose', x + 0.5, y + 0.5, z + 0.5, B.BLOCKS[id].name);
    return true;
  }

  /** Let everything a switch reaches follow it. */
  private follow(x: number, y: number, z: number, s: Switch, down: boolean): void {
    const [sx, sy, sz] = seat(s), w = this.world, reach: [number, number, number][] = AROUND.map(([dx, dy, dz]) => [x + dx, y + dy, z + dz]);
    // (When it shuts, the block may have gone already, and the switch with it.)
    if (!down || fullCube(w.getBlockOr(x + sx, y + sy, z + sz, 0))) for (const [dx, dy, dz] of AROUND) reach.push([x + sx + dx, y + sy + dy, z + sz + dz]);
    for (const [ax, ay, az] of reach) {
      const id = w.getBlockOr(ax, ay, az, 0), door = B.DOOR_STATE[id], ly = door?.half === 'upper' ? ay - 1 : ay;
      if (!door && !B.SHAPE_STATE[id]) continue;
      this.swing(ax, ay, az, down || this.powered(ax, ly, az) || (!!door && this.powered(ax, ly + 1, az)));
    }
  }

  private set(x: number, y: number, z: number, s: Switch, pressed: boolean): void {
    if (!this.world.setBlock(x, y, z, B.shapeBlock({ ...s, pressed }))) return;
    this.fx(pressed ? 'clickOn' : 'clickOff', x + 0.5, y + 0.5, z + 0.5, B.BLOCKS[B.shapeBlock({ ...s, pressed })].name);
    this.follow(x, y, z, s, pressed);
  }

  /** Push a button in. One that is in already stays as it is. */
  press(x: number, y: number, z: number): boolean {
    const s = switchOf(this.world.getBlock(x, y, z));
    if (s?.kind !== 'button') return false;
    if (s.pressed) return true;
    this.set(x, y, z, s, true);
    this.world.ticks.schedule(x, y, z, isStone(s.base) ? HELD.stone : HELD.wood);
    return true;
  }

  /** Someone or something is here: a plate under it goes down. */
  tread(e: Weight): void {
    const h = e.width / 2, y = Math.floor(e.y + 1e-3);
    if (e.y - y > 0.25) return;
    for (let x = Math.floor(e.x - h + 0.0625); x <= Math.floor(e.x + h - 0.0625); x++) for (let z = Math.floor(e.z - h + 0.0625); z <= Math.floor(e.z + h - 0.0625); z++) {
      const s = switchOf(this.world.getBlockOr(x, y, z, 0));
      if (s?.kind !== 'plate' || s.pressed || (e.thing && isStone(s.base))) continue;
      this.set(x, y, z, s, true);
      this.world.ticks.schedule(x, y, z, plateCheck(s.base));
    }
  }

  /** Time is up for a switch that is down: a button comes out again, a plate only when nobody is on it any more. */
  due(x: number, y: number, z: number, on: Iterable<Weight>): void {
    const s = switchOf(this.world.getBlock(x, y, z));
    if (!s?.pressed) return;
    if (s.kind === 'plate') for (const e of on) {
      const h = e.width / 2;
      if ((e.thing && isStone(s.base)) || e.y < y - 0.01 || e.y > y + 0.25 || e.x + h < x + 0.0625 || e.x - h > x + 0.9375 || e.z + h < z + 0.0625 || e.z - h > z + 0.9375) continue;
      this.world.ticks.schedule(x, y, z, plateCheck(s.base));
      return;
    }
    this.set(x, y, z, s, false);
  }

  /** A switch was broken while it was down: what it held open shuts. */
  gone(x: number, y: number, z: number, id: number): void {
    const s = switchOf(id);
    if (s?.pressed) this.follow(x, y, z, s, false);
  }

  /** Right-click on a gate or a trapdoor. A gate opens away from whoever opens it (vanilla FenceGateBlock.useWithoutItem). */
  use(x: number, y: number, z: number, look: B.Horizontal): boolean {
    const s = B.SHAPE_STATE[this.world.getBlock(x, y, z)];
    if (s?.kind === 'button') return this.press(x, y, z);
    if (s?.kind === 'gate' && !s.open && B.FACING_STEP[s.facing].every((v, i) => v === -B.FACING_STEP[look][i])) this.world.setBlock(x, y, z, B.shapeBlock({ ...s, facing: look }));
    return s?.kind === 'gate' || s?.kind === 'trapdoor' ? this.swing(x, y, z, !s.open) : false;
  }
}
