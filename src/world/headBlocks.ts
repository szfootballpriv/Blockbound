import type { BlockInit, Box6, Horizontal, ModelBox } from './blocks';
import { turnBox } from './netherBlocks';
import type { SkullKind, StState } from './structureBlocks';

/**
 * The heads of zombies, creepers, piglins and players (vanilla SkullBlock,
 * WallSkullBlock, PiglinWallSkullBlock): on the ground by the sixteenth of a
 * turn, or on a wall. A creeper that lightning struck leaves them behind.
 */
const FACINGS = ['south', 'north', 'east', 'west'] as const;
const TURN: Record<Horizontal, number> = { south: 0, west: 4, north: 8, east: 12 };
const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
export const HEADS = ['zombie', 'creeper', 'piglin', 'player'] as const satisfies readonly SkullKind[];

export function registerHeads(o: { boxed: (init: BlockInit, boxes: ModelBox[]) => number; put: (st: StState, id: number) => number; turns: (number | undefined)[] }): void {
  const turned = (init: BlockInit, turn: number, boxes: ModelBox[]): number => { const i = o.boxed(init, boxes); if (turn) o.turns[i] = turn * Math.PI / 8; return i; };
  for (const skull of HEADS) {
    const t = `${skull}_head`, name = `blockbound:${t}`, pig = skull === 'piglin', half = pig ? 5 : 4;
    const face = (b: Box6): ModelBox => ({ box: b, tiles: [`${t}_side`, `${t}_side`, `${t}_top`, `${t}_top`, `${t}_front`, `${t}_side`], uv: [4, 0, 4, 12, 8, 12] });
    // (A piglin's face is ten pixels wide; ears hang at its sides and a snout sticks out.)
    const boxes = (dy: number, dz: number): ModelBox[] => {
      const at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box6 => [x0, y0 + dy, z0 + dz, x1, y1 + dy, z1 + dz];
      const all: ModelBox[] = [pig ? { ...face(at(3, 0, 4, 13, 8, 12)), uv: [3, 0, 4, 13, 8, 12] } : face(at(4, 0, 4, 12, 8, 12))];
      if (pig) {
        const ear = `${t}_ear`, six = (tile: string): ModelBox['tiles'] => [tile, tile, tile, tile, tile, tile];
        all.push({ box: at(6, 0, 12, 10, 4, 13), tiles: six(`${t}_snout`), uv: [6, 0, 12, 10, 4, 13] }, { box: at(2, 2, 6, 3, 7, 10), tiles: six(ear), uv: [6, 0, 6, 10, 5, 10] }, { box: at(13, 2, 6, 14, 7, 10), tiles: six(ear), uv: [6, 0, 6, 10, 5, 10] });
      }
      return all;
    };
    const common = { displayName: `${skull[0].toUpperCase()}${skull.slice(1)} Head`, hardness: 1, item: name, drops: name, textures: { all: `${t}_side` } };
    for (let turn = 0; turn < 16; turn++) {
      const b = cell([8 - half, 0, 4, 8 + half, 8, 12]);
      o.put({ kind: 'skull', skull, on: 'floor', turn }, turned({ ...common, name: turn ? `${name}_floor_${turn}` : name, creative: !turn, selectionBox: b, collisionBox: b }, turn, boxes(0, 0)));
    }
    for (const facing of FACINGS) {
      const b = cell(turnBox([8 - half, 4, 0, 8 + half, 12, 8], facing));
      o.put({ kind: 'skull', skull, on: 'wall', turn: TURN[facing] }, turned({ ...common, name: `${name}_wall_${facing}`, facing, creative: false, selectionBox: b, collisionBox: b }, TURN[facing], boxes(4, -4)));
    }
  }
}
export const HEAD_TILES: readonly string[] = [...HEADS.flatMap((h) => ['front', 'side', 'top'].map((f) => `${h}_head_${f}`)), 'piglin_head_snout', 'piglin_head_ear'];
