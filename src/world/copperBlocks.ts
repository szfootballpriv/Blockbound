import type { BlockInit, Box6, ChestState, ChestType, Horizontal } from './blocks';
import { makers, type CaveRegistrar } from './caveBlocks';
import { quadsOf, type Face, type Part, type Vec3 } from './models';

/**
 * Copper chests and the statues copper golems turn into (vanilla
 * CopperChestBlock and CopperGolemStatueBlock): each in four ages, waxed or
 * not. A chest is what a golem takes things out of; a statue strikes one of
 * four poses, which a comparator tells apart.
 */
export const COPPER_AGES = ['', 'exposed_', 'weathered_', 'oxidized_'] as const;
export const STATUE_POSES = ['standing', 'sitting', 'running', 'star'] as const;
export type StatuePose = (typeof STATUE_POSES)[number];
const FACINGS = ['south', 'north', 'east', 'west'] as const;
/** Quarter turns from facing north. */
const TURN: Record<Horizontal, number> = { north: 0, east: 1, south: 2, west: 3 };
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export const COPPER_TILES: readonly string[] = COPPER_AGES.flatMap((a) => [...['side', 'side_half', 'top', 'top_half', 'lock'].map((t) => `${a}copper_chest_${t}`), `${a}copper_golem`, `${a}copper_golem_face`, `${a}copper_golem_statue`]);

/** The little golem in a pose, facing north. */
function golem(age: string, pose: StatuePose): Part[] {
  const skin = `${age}copper_golem`, face = `${age}copper_golem_face`, down = pose === 'sitting' ? -4 : 0, parts: Part[] = [];
  const box = (a: Vec3, b: Vec3, rot?: Part['rot'], front?: Face) => {
    const w = b[0] - a[0], h = b[1] - a[1], d = b[2] - a[2], at = (u: number, v: number): Face => ({ t: skin, uv: [0, 0, u, v] });
    parts.push({ a, b, rot, f: { e: at(d, h), w: at(d, h), u: at(w, d), d: at(w, d), s: at(w, h), n: front ?? at(w, h) } });
  };
  const y = (v: number) => v + down;
  box([4, y(5), 5], [12, y(11), 11]);
  box([4, y(11), 3], [12, y(16), 13], undefined, { t: face, uv: [0, 0, 8, 5] });
  box([7, y(11), 2], [9, y(14), 4]);
  box([7, y(16), 7], [9, y(20), 9]);
  box([6, y(20), 6], [10, y(24), 10]);
  const limb = (x0: number, w: number, top: number, long: number, at: Vec3, axis: 'x' | 'z', by: number) => box([x0, y(top - long), 6], [x0 + w, y(top), 10], by ? { at, axis, by } : undefined);
  const arm = (left: boolean, axis: 'x' | 'z', by: number) => limb(left ? 12 : 1, 3, 12, 10, [left ? 12 : 4, y(11), 8], axis, by);
  const leg = (left: boolean, axis: 'x' | 'z', by: number) => limb(left ? 8 : 4, 4, 5, 5, [left ? 10 : 6, y(5), 8], axis, by);
  if (pose === 'standing') { arm(false, 'x', 0); arm(true, 'x', 0); leg(false, 'x', 0); leg(true, 'x', 0); }
  else if (pose === 'sitting') { arm(false, 'x', 40); arm(true, 'x', 40); box([4, 0, 1], [8, 4, 6]); box([8, 0, 1], [12, 4, 6]); }
  else if (pose === 'running') { arm(false, 'x', 60); arm(true, 'x', -60); leg(false, 'x', -40); leg(true, 'x', 40); }
  else { arm(false, 'z', -125); arm(true, 'z', 125); leg(false, 'z', -18); leg(true, 'z', 18); }
  return parts;
}

export function registerCopper(reg: CaveRegistrar, o: {
  chestState: (ChestState | undefined)[]; chestIds: Map<string, number>; chestBox: (facing: Horizontal, type: ChestType) => Box6;
  next: Map<number, number>; before: Map<number, number>; waxed: Map<number, number>; unwaxed: Map<number, number>;
}): void {
  const { both, model } = makers(reg);
  /** ids[wax][age], for each state in the same order. */
  const aged = (ids: number[][][]) => {
    for (let a = 0; a < 4; a++) ids[0][a].forEach((id, i) => {
      o.waxed.set(id, ids[1][a][i]); o.unwaxed.set(ids[1][a][i], id);
      if (a < 3) { o.next.set(id, ids[0][a + 1][i]); o.before.set(ids[0][a + 1][i], id); }
    });
  };
  const hard = { hardness: 3, resistance: 6, tool: 'pickaxe' as const, harvestLevel: 1, requiresTool: true };
  aged([false, true].map((wax) => COPPER_AGES.map((age, a) => {
    const base = `${wax ? 'waxed_' : ''}${age}copper_chest`, name = `blockbound:${base}`, ids: number[] = [];
    for (const type of ['single', 'left', 'right'] as const) for (const facing of FACINGS) {
      const first = type === 'single' && facing === 'south', box = o.chestBox(facing, type);
      const id = reg.register({
        ...hard, name: first ? name : `${name}_${type}_${facing}`, displayName: title(base), renderType: 'chest', solid: true, opaque: false, ao: false,
        menu: 'chest', facing, creative: first, drops: name, item: name, lightOpacity: 0,
        textures: { all: `${age}copper_chest_side`, top: `${age}copper_chest_top`, bottom: `${age}copper_chest_top` }, selectionBox: box, collisionBox: box,
      }).id;
      o.chestState[id] = { facing, type, base, age: a };
      o.chestIds.set(`${type}|${facing}|${base}`, id);
      ids.push(id);
    }
    return ids;
  })));
  const quads = COPPER_AGES.map((age) => STATUE_POSES.map((pose) => golem(age, pose)));
  const wetAged: number[][][] = [[], []];
  const dry = [false, true].map((wax) => COPPER_AGES.map((age, a) => {
    const base = `${wax ? 'waxed_' : ''}${age}copper_golem_statue`, name = `blockbound:${base}`, ids: number[] = [], wets: number[] = [];
    STATUE_POSES.forEach((pose, k) => { for (const facing of FACINGS) {
      const box: Box6 = [3 / 16, 0, 3 / 16, 13 / 16, 14 / 16, 13 / 16];
      const init: BlockInit = { ...hard, name, displayName: title(base), textures: { all: `${age}copper_golem` }, facing, selectionBox: box, collisionBox: box, solid: true, opaque: false, ao: false, item: name, drops: name };
      const id = both({ kind: 'statue', pose, facing, age: a, waxed: wax, wet: false }, (wet, end) => {
        const first = !k && facing === 'south' && !end;
        const i = model({ ...init, creative: first, name: first ? name : `${name}_${pose}_${facing}${end}`, ...wet }, quadsOf(quads[a][k], [0, TURN[facing]]));
        if (end) wets.push(i);
        return i;
      });
      ids.push(id);
    } });
    wetAged[wax ? 1 : 0].push(wets);
    return ids;
  }));
  aged(dry);
  aged(wetAged);
}
