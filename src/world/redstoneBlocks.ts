import type { BlockInit, Box6, Horizontal } from './blocks';
import { trapdoors, type Registrar } from './netherBlocks';
import { TURNS, quadsOf, turnCube, turnPoint, type Part, type Quad, type Side, type Vec3 } from './models';

/**
 * The blocks of Stage 9: everything that carries, makes or answers to a
 * redstone signal, what moves things about, rails, and command blocks. Called
 * once by blocks.ts after everything older, so that the ids of older blocks
 * stay as they were. What the blocks do is in server/redstone; how a signal
 * passes from one to the next is in world/signals.ts.
 */

export type Way = Horizontal | 'up' | 'down';
export const WAYS: readonly Way[] = ['down', 'up', 'north', 'south', 'west', 'east'];
export type RailShape = 'north_south' | 'east_west' | 'ascending_east' | 'ascending_west' | 'ascending_north' | 'ascending_south' | 'south_east' | 'south_west' | 'north_west' | 'north_east';
export const RAIL_SHAPES: readonly RailShape[] = ['north_south', 'east_west', 'ascending_east', 'ascending_west', 'ascending_north', 'ascending_south', 'south_east', 'south_west', 'north_west', 'north_east'];
export type RailKind = 'rail' | 'powered_rail' | 'detector_rail' | 'activator_rail';
export type CommandMode = 'impulse' | 'repeating' | 'chain';

/** What a block of Stage 9 is, state by state (vanilla's block states of the same names). */
export type RsState =
  /** `dot`: put down as a dot, joined to nothing. How a wire lies otherwise comes from its neighbours (signals.ts, wireShape). */
  | { kind: 'wire'; power: number; dot: boolean }
  /** `attach`: the side of its cell a wall torch hangs on; null for a standing one. */
  | { kind: 'torch'; attach: Horizontal | null; lit: boolean }
  | { kind: 'power' }
  | { kind: 'lever'; face: 'floor' | 'wall' | 'ceiling'; facing: Horizontal; powered: boolean }
  /** `facing` is the side the signal comes in from (as in vanilla), for repeaters, comparators and observers. */
  | { kind: 'repeater'; facing: Horizontal; delay: number; locked: boolean; powered: boolean }
  | { kind: 'comparator'; facing: Horizontal; subtract: boolean; power: number }
  | { kind: 'observer'; facing: Way; powered: boolean }
  | { kind: 'target'; power: number }
  | { kind: 'daylight'; inverted: boolean; power: number }
  | { kind: 'hook'; facing: Horizontal; attached: boolean; powered: boolean }
  | { kind: 'string'; attached: boolean; disarmed: boolean; powered: boolean }
  | { kind: 'lamp'; lit: boolean }
  | { kind: 'note'; note: number; powered: boolean }
  | { kind: 'tnt' }
  | { kind: 'ore'; deep: boolean }
  | { kind: 'piston'; sticky: boolean; facing: Way; extended: boolean }
  | { kind: 'head'; sticky: boolean; facing: Way }
  | { kind: 'moving' }
  | { kind: 'slime' } | { kind: 'honey' }
  | { kind: 'dispenser'; facing: Way; triggered: boolean }
  | { kind: 'dropper'; facing: Way; triggered: boolean }
  | { kind: 'hopper'; facing: Horizontal | 'down'; enabled: boolean }
  | { kind: 'rail'; rail: RailKind; shape: RailShape; powered: boolean }
  | { kind: 'command'; mode: CommandMode; facing: Way; conditional: boolean };
export type RsKind = RsState['kind'];
export type RsOf<K extends RsKind> = Extract<RsState, { kind: K }>;

/** Block id to its state, and back. */
export const RS_STATE: (RsState | undefined)[] = [];
const byState = new Map<string, number>();
const key = (s: RsState): string => {
  switch (s.kind) {
    case 'wire': return `wire|${s.power}|${s.dot}`;
    case 'torch': return `torch|${s.attach}|${s.lit}`;
    case 'lever': return `lever|${s.face}|${s.facing}|${s.powered}`;
    case 'repeater': return `repeater|${s.facing}|${s.delay}|${s.locked}|${s.powered}`;
    case 'comparator': return `comparator|${s.facing}|${s.subtract}|${s.power}`;
    case 'observer': return `observer|${s.facing}|${s.powered}`;
    case 'target': return `target|${s.power}`;
    case 'daylight': return `daylight|${s.inverted}|${s.power}`;
    case 'hook': return `hook|${s.facing}|${s.attached}|${s.powered}`;
    case 'string': return `string|${s.attached}|${s.disarmed}|${s.powered}`;
    case 'lamp': return `lamp|${s.lit}`;
    case 'note': return `note|${s.note}|${s.powered}`;
    case 'ore': return `ore|${s.deep}`;
    case 'piston': return `piston|${s.sticky}|${s.facing}|${s.extended}`;
    case 'head': return `head|${s.sticky}|${s.facing}`;
    case 'dispenser': case 'dropper': return `${s.kind}|${s.facing}|${s.triggered}`;
    case 'hopper': return `hopper|${s.facing}|${s.enabled}`;
    case 'rail': return `${s.rail}|${s.shape}|${s.powered && s.rail !== 'rail'}`;
    case 'command': return `command|${s.mode}|${s.facing}|${s.conditional}`;
    default: return s.kind;
  }
};
/** The block with this state. */
export function rsBlock(s: RsState): number { return byState.get(key(s))!; }

/** How blocks with a shape of their own are drawn (render type 'model'); what 'wire' and 'string' look like depends on their neighbours. */
export const MODEL_QUADS: (Quad[] | undefined)[] = [];
/** The heads of pistons with a short arm, as they are while they are still close to their piston. */
export const SHORT_QUADS: (Quad[] | undefined)[] = [];
/** Blocks whose body or outline is more than one box: in block units. */
export const PART_BOXES: ({ body: Box6[]; aim: Box6[] } | undefined)[] = [];

const FACINGS = ['north', 'south', 'west', 'east'] as const;
const cell = (b: number[]): Box6 => b.map((v) => v / 16) as Box6;
/** A box made for something facing north, turned like its model. */
function turnedBox(b: number[], [qx, qy]: readonly [number, number]): Box6 {
  const p = turnPoint([b[0], b[1], b[2]] as Vec3, qx, qy), q = turnPoint([b[3], b[4], b[5]] as Vec3, qx, qy);
  return cell([Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])]);
}
const all = (t: string): Record<Side, string> => ({ e: t, w: t, u: t, d: t, s: t, n: t });

// --- Models, drawn facing north ---------------------------------------------------------

/** A redstone torch: a stick with a head, which shines when it is lit. `y` is where its foot is, `x` and `z` its low corner. */
function torchParts(x: number, y: number, z: number, lit: boolean, high = 10): Part[] {
  const t = lit ? 'redstone_torch' : 'redstone_torch_off';
  // Its picture: the stick is columns 7 and 8, from row 6 down.
  const cut: [number, number, number, number] = [7, 6, 9, 6 + high];
  const parts: Part[] = [
    { a: [x, y, z], b: [x + 2, y + high, z + 2], f: { n: { t, uv: cut }, s: { t, uv: cut }, e: { t, uv: cut }, w: { t, uv: cut }, u: { t, uv: [7, 6, 9, 8] } }, glow: lit },
  ];
  // The light about its head.
  if (lit) parts.push({ a: [x - 0.5, y + high - 2.5, z - 0.5], b: [x + 2.5, y + high + 0.5, z + 2.5], f: all('redstone_glow'), glow: true, inside: true });
  return parts;
}

const LEVER = (on: boolean): Part[] => [
  { a: [5, 0, 4], b: [11, 3, 12], f: { e: { t: 'cobblestone', uv: [4, 0, 12, 3] }, w: { t: 'cobblestone', uv: [4, 0, 12, 3] }, n: { t: 'cobblestone', uv: [5, 0, 11, 3] }, s: { t: 'cobblestone', uv: [5, 0, 11, 3] }, u: { t: 'cobblestone', uv: [5, 4, 11, 12] }, d: { t: 'cobblestone', uv: [5, 4, 11, 12] } } },
  // Off it leans to the south (up, on a wall), on to the north.
  { a: [7, 1, 7], b: [9, 11, 9], f: { e: { t: 'lever', uv: [7, 6, 9, 16] }, w: { t: 'lever', uv: [7, 6, 9, 16] }, n: { t: 'lever', uv: [7, 6, 9, 16] }, s: { t: 'lever', uv: [7, 6, 9, 16] }, u: { t: 'lever', uv: [7, 6, 9, 8] } }, rot: { at: [8, 1, 8], axis: 'x', by: on ? -45 : 45 } },
];

/** The thin stone plate under repeaters and comparators. */
const PLATE = (top: string): Part => ({ a: [0, 0, 0], b: [16, 2, 16], f: { u: top, d: 'smooth_stone', n: { t: 'smooth_stone', uv: [0, 14, 16, 16] }, s: { t: 'smooth_stone', uv: [0, 14, 16, 16] }, e: { t: 'smooth_stone', uv: [0, 14, 16, 16] }, w: { t: 'smooth_stone', uv: [0, 14, 16, 16] } } });
/** (Drawn as in vanilla with the signal coming from the south and going out to the north.) */
const REPEATER = (delay: number, on: boolean, locked: boolean): Part[] => {
  const z = 4 + delay * 2;
  return [
    PLATE(on ? 'repeater_on' : 'repeater'), ...torchParts(7, 2, 2, on, 5),
    ...(locked ? [{ a: [2, 2, z], b: [14, 4, z + 2], f: { u: { t: 'bedrock', uv: [7, 2, 9, 14], turn: 1 }, n: { t: 'bedrock', uv: [2, 7, 14, 9] }, s: { t: 'bedrock', uv: [2, 7, 14, 9] }, e: { t: 'bedrock', uv: [6, 7, 8, 9] }, w: { t: 'bedrock', uv: [6, 7, 8, 9] } } } as Part] : torchParts(7, 2, z, on, 5)),
  ];
};
const COMPARATOR = (on: boolean, subtract: boolean): Part[] => [
  PLATE(on ? 'comparator_on' : 'comparator'), ...torchParts(4, 2, 11, on, 5), ...torchParts(10, 2, 11, on, 5),
  // The one in front stands up, lit, when it subtracts.
  ...torchParts(7, 2, 2, subtract, subtract ? 3 : 2),
];

const HOOK = (attached: boolean, on: boolean): Part[] => {
  const wood = 'oak_planks', metal = 'tripwire_hook_metal', ring = on ? -1 : 0;
  return [
    { a: [6, 1, 14], b: [10, 9, 16], f: { n: { t: wood, uv: [6, 7, 10, 15] }, u: { t: wood, uv: [6, 14, 10, 16] }, d: { t: wood, uv: [6, 0, 10, 2] }, e: { t: wood, uv: [0, 7, 2, 15] }, w: { t: wood, uv: [0, 7, 2, 15] }, s: { t: wood, uv: [6, 7, 10, 15] } } },
    { a: [7.25, 5.25, 10], b: [8.75, 6.75, 14], f: all(wood), rot: { at: [8, 6, 14], axis: 'x', by: attached ? (on ? 0 : -22.5) : -45 } },
    // The ring the string is tied to.
    ...(([[6.25, 7, 9.75, 7.75], [6.25, 9.5, 9.75, 10.25], [6.25, 7.75, 7, 9.5], [9, 7.75, 9.75, 9.5]] as const).map(([x0, z0, x1, z1]): Part => ({
      a: [x0, (attached ? 3 : 8) + ring, z0 - 1], b: [x1, (attached ? 4 : 9) + ring, z1 - 1], f: all(metal), rot: { at: [8, 6, 5.25], axis: 'x', by: attached ? 0 : 30 },
    }))),
  ];
};

const PISTON_BASE = (): Part[] => [{
  a: [0, 0, 4], b: [16, 16, 16], f: {
    n: 'piston_inner', s: 'piston_bottom', u: { t: 'piston_side', uv: [0, 4, 16, 16] }, d: { t: 'piston_side', uv: [0, 4, 16, 16], turn: 2 },
    e: { t: 'piston_side', uv: [0, 4, 16, 16], turn: 1 }, w: { t: 'piston_side', uv: [0, 4, 16, 16], turn: 3 },
  },
}];
/** The head of a piston, its arm reaching back to the base. (`short`: while the base still hides the end of it.) */
export const PISTON_HEAD = (sticky: boolean, short = false): Part[] => [
  { a: [0, 0, 0], b: [16, 16, 4], f: {
    n: sticky ? 'piston_top_sticky' : 'piston_top', s: 'piston_top', u: { t: 'piston_side', uv: [0, 0, 16, 4] }, d: { t: 'piston_side', uv: [0, 0, 16, 4], turn: 2 },
    e: { t: 'piston_side', uv: [0, 0, 16, 4], turn: 1 }, w: { t: 'piston_side', uv: [0, 0, 16, 4], turn: 3 },
  } },
  { a: [6, 6, 4], b: [10, 10, short ? 16 : 20], f: { u: { t: 'piston_arm', uv: [6, 0, 10, short ? 12 : 16] }, d: { t: 'piston_arm', uv: [6, 0, 10, short ? 12 : 16] }, e: { t: 'piston_arm', uv: [6, 0, 10, short ? 12 : 16], turn: 1 }, w: { t: 'piston_arm', uv: [6, 0, 10, short ? 12 : 16], turn: 1 } } },
];

const HOPPER = (side: boolean): Part[] => {
  const out = 'hopper_outside', inn = 'hopper_inside', rim = 'hopper_top';
  const wall = (a: Vec3, b: Vec3, skip: Side[]): Part => {
    const f: Part['f'] = { e: out, w: out, s: out, n: out, u: rim };
    for (const s of skip) delete f[s];
    return { a, b, f };
  };
  return [
    { a: [0, 10, 0], b: [16, 11, 16], f: { u: inn, d: inn, e: out, w: out, s: out, n: out } },
    wall([0, 11, 0], [2, 16, 16], []), wall([14, 11, 0], [16, 16, 16], []), wall([2, 11, 0], [14, 16, 2], ['e', 'w']), wall([2, 11, 14], [14, 16, 16], ['e', 'w']),
    { a: [4, 4, 4], b: [12, 10, 12], f: { e: out, w: out, s: out, n: out, d: out } },
    side ? { a: [6, 4, 0], b: [10, 8, 4], f: { e: out, w: out, u: out, d: out, n: out } } : { a: [6, 0, 6], b: [10, 4, 10], f: { e: out, w: out, s: out, n: out, d: out } },
  ];
};
const HOPPER_BOXES = (side: boolean): number[][] => [[0, 10, 0, 16, 11, 16], [0, 11, 0, 2, 16, 16], [14, 11, 0, 16, 16, 16], [2, 11, 0, 14, 16, 2], [2, 11, 14, 14, 16, 16], [4, 4, 4, 12, 10, 12], side ? [6, 4, 0, 10, 8, 4] : [6, 0, 6, 10, 4, 10]];

/** A rail lying flat, going up a block, or round a corner. */
function railQuads(tile: string, shape: RailShape): Quad[] {
  const turned = (quarters: number, lift: number): Quad[] => {
    // Drawn from north to south; `lift` lets its north end rise by a block.
    const p: Vec3[] = [[0, 1 + lift, 0], [0, 1, 16], [16, 1, 16], [16, 1 + lift, 0]];
    const k = Math.SQRT1_2, n: Vec3 = lift ? [0, k, k] : [0, 1, 0], flat = p.flatMap((c) => turnPoint(c, 0, quarters)), way = turnPoint([n[0] + 8, n[1] + 8, n[2] + 8], 0, quarters);
    return [{ p: flat, uv: [0, 16, 0, 0, 16, 0, 16, 16], tile, n: [way[0] - 8, way[1] - 8, way[2] - 8], glow: false, both: true, tint: false, cull: -1 }];
  };
  switch (shape) {
    case 'north_south': return turned(0, 0);
    case 'east_west': return turned(1, 0);
    case 'ascending_north': return turned(0, 16);
    case 'ascending_east': return turned(1, 16);
    case 'ascending_south': return turned(2, 16);
    case 'ascending_west': return turned(3, 16);
    // The corner is drawn from the south to the east.
    case 'south_east': return turned(0, 0);
    case 'south_west': return turned(1, 0);
    case 'north_west': return turned(2, 0);
    default: return turned(3, 0);
  }
}

// --- Registration ----------------------------------------------------------------------------

export function registerRedstone({ register, boxed, torch, wallTorchBox, idOf, defOf }: Registrar) {
  const B = (n: string) => `blockbound:${n}`;
  const put = (s: RsState, init: BlockInit, quads?: Quad[]): number => {
    const id = register(init).id;
    RS_STATE[id] = s; byState.set(key(s), id);
    if (quads) MODEL_QUADS[id] = quads;
    return id;
  };
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  /** Something small that is put on other blocks, lets bodies through, and is washed away. */
  const slight = { solid: false, opaque: false, ao: false, collisionBox: null } satisfies Partial<BlockInit>;
  /** A cube whose sides are drawn for north. */
  const cube = (faces: Record<Side, string | [string, number]>, way: Way): Pick<BlockInit, 'textures' | 'faceTurns'> => {
    const { tiles: t, turns } = turnCube(faces, TURNS[way]);
    return { textures: { all: t.s, east: t.e, west: t.w, top: t.u, bottom: t.d, south: t.s, north: t.n }, ...(turns.some((q) => q) ? { faceTurns: turns } : {}) };
  };

  // --- Dust ---------------------------------------------------------------------------------
  const WIRE: number[] = [];
  for (const dot of [false, true]) for (let power = 0; power < 16; power++) {
    const id = put({ kind: 'wire', power, dot }, {
      name: B(`redstone_wire${dot ? '_dot' : ''}${power ? `_${power}` : ''}`), displayName: 'Redstone Dust', renderType: 'wire', ...slight, hardness: 0, survive: 'wire',
      item: B('redstone'), drops: B('redstone'), creative: false, selectionBox: cell([3, 0, 3, 13, 1, 13]), textures: { all: 'redstone_dust_dot' },
    });
    if (!dot) WIRE[power] = id;
  }

  // --- Torches ------------------------------------------------------------------------------
  const REDSTONE_TORCH = { floor: [0, 0], wall: {} } as { floor: [off: number, lit: number]; wall: Record<Horizontal, [off: number, lit: number]> };
  for (const lit of [true, false]) {
    const common = { ...torch, renderType: 'torch' as const, displayName: 'Redstone Torch', lightEmission: lit ? 7 : 0, item: B('redstone_torch'), drops: B('redstone_torch'), textures: { all: lit ? 'redstone_torch' : 'redstone_torch_off' } };
    REDSTONE_TORCH.floor[lit ? 1 : 0] = put({ kind: 'torch', attach: null, lit }, { ...common, name: B(`redstone_torch${lit ? '' : '_off'}`), creative: lit, selectionBox: cell([6, 0, 6, 10, 10, 10]) });
    for (const attach of FACINGS) (REDSTONE_TORCH.wall[attach] ??= [0, 0])[lit ? 1 : 0] = put({ kind: 'torch', attach, lit }, { ...common, name: B(`redstone_wall_torch_${attach}${lit ? '' : '_off'}`), attach, creative: false, selectionBox: wallTorchBox[attach] });
  }

  const REDSTONE_BLOCK = put({ kind: 'power' }, { name: B('redstone_block'), displayName: 'Block of Redstone', hardness: 5, resistance: 6, ...pick });

  // --- Levers, repeaters, comparators ---------------------------------------------------------
  /** On a wall a lever's foot is behind it; under a ceiling it hangs upside down. */
  const stand = (face: 'floor' | 'wall' | 'ceiling', facing: Horizontal): [number, number] => { const [, y] = TURNS[facing]; return face === 'floor' ? [0, y] : face === 'wall' ? [1, y] : [2, (y + 2) & 3]; };
  for (const powered of [false, true]) for (const face of ['floor', 'wall', 'ceiling'] as const) for (const facing of FACINGS) {
    const first = !powered && face === 'floor' && facing === 'north', way = stand(face, facing);
    put({ kind: 'lever', face, facing, powered }, {
      name: B(first ? 'lever' : `lever_${face}_${facing}${powered ? '_on' : ''}`), displayName: 'Lever', renderType: 'model', ...slight, hardness: 0.5, survive: 'attached', facing, creative: first,
      item: B('lever'), drops: B('lever'), textures: { all: 'cobblestone', top: 'lever' },
      // (vanilla LeverBlock shapes)
      selectionBox: face === 'wall' ? turnedBox([5, 4, 10, 11, 12, 16], TURNS[facing]) : turnedBox(face === 'floor' ? [5, 0, 4, 11, 6, 12] : [5, 10, 4, 11, 16, 12], TURNS[facing]),
    }, quadsOf(LEVER(powered), way));
  }
  const flat = { renderType: 'model' as const, solid: true, opaque: false, ao: false, hardness: 0, survive: 'diode' as const, selectionBox: cell([0, 0, 0, 16, 2, 16]), collisionBox: cell([0, 0, 0, 16, 2, 16]) };
  for (const delay of [1, 2, 3, 4]) for (const locked of [false, true]) for (const powered of [false, true]) for (const facing of FACINGS) {
    const first = delay === 1 && !locked && !powered && facing === 'south';
    put({ kind: 'repeater', facing, delay, locked, powered }, {
      ...flat, name: B(first ? 'repeater' : `repeater_${facing}_${delay}${locked ? '_locked' : ''}${powered ? '_on' : ''}`), displayName: 'Redstone Repeater', facing, creative: first, item: B('repeater'), drops: B('repeater'),
      textures: { all: 'smooth_stone', top: powered ? 'repeater_on' : 'repeater' },
    }, quadsOf(REPEATER(delay, powered, locked), [0, (TURNS[facing][1] + 2) & 3]));
  }
  for (const subtract of [false, true]) for (let power = 0; power < 16; power++) for (const facing of FACINGS) {
    const first = !subtract && !power && facing === 'south';
    put({ kind: 'comparator', facing, subtract, power }, {
      ...flat, name: B(first ? 'comparator' : `comparator_${facing}${subtract ? '_subtract' : ''}${power ? `_${power}` : ''}`), displayName: 'Redstone Comparator', facing, creative: first, item: B('comparator'), drops: B('comparator'),
      textures: { all: 'smooth_stone', top: power ? 'comparator_on' : 'comparator' },
    }, quadsOf(COMPARATOR(power > 0, subtract), [0, (TURNS[facing][1] + 2) & 3]));
  }

  // --- Those that watch ------------------------------------------------------------------------
  for (const powered of [false, true]) for (const facing of WAYS) {
    const first = !powered && facing === 'south';
    put({ kind: 'observer', facing, powered }, {
      name: B(first ? 'observer' : `observer_${facing}${powered ? '_on' : ''}`), displayName: 'Observer', hardness: 3, ...pick, creative: first, item: B('observer'), drops: B('observer'),
      ...cube({ n: 'observer_front', s: powered ? 'observer_back_on' : 'observer_back', e: 'observer_side', w: 'observer_side', u: 'observer_top', d: ['observer_top', 2] }, facing),
    });
  }
  for (let power = 0; power < 16; power++) put({ kind: 'target', power }, {
    name: B(`target${power ? `_${power}` : ''}`), displayName: 'Target', hardness: 0.5, tool: 'hoe', igniteOdds: 15, burnOdds: 20, creative: !power, item: B('target'), drops: B('target'), textures: { all: 'target_side', top: 'target_top', bottom: 'target_top' },
  });
  for (const inverted of [false, true]) for (let power = 0; power < 16; power++) {
    const first = !inverted && !power, box: Box6 = [0, 0, 0, 16, 6, 16], side = 'daylight_detector_side', top = `daylight_detector_${inverted ? 'inverted_' : ''}top`;
    const s: RsState = { kind: 'daylight', inverted, power }, id = boxed({
      name: B(first ? 'daylight_detector' : `daylight_detector${inverted ? '_inverted' : ''}${power ? `_${power}` : ''}`), displayName: 'Daylight Detector', hardness: 0.2, tool: 'axe', creative: first, item: B('daylight_detector'), drops: B('daylight_detector'),
      selectionBox: cell(box), collisionBox: cell(box), textures: { all: side, top },
    }, [{ box, tiles: [side, side, top, side, side, side] }]);
    RS_STATE[id] = s; byState.set(key(s), id);
  }
  for (const attached of [false, true]) for (const powered of [false, true]) for (const facing of FACINGS) {
    const first = !attached && !powered && facing === 'north';
    put({ kind: 'hook', facing, attached, powered }, {
      name: B(first ? 'tripwire_hook' : `tripwire_hook_${facing}${attached ? '_attached' : ''}${powered ? '_on' : ''}`), displayName: 'Tripwire Hook', renderType: 'model', ...slight, hardness: 0, survive: 'hook', facing, creative: false,
      item: B('tripwire_hook'), drops: B('tripwire_hook'), textures: { all: 'oak_planks' }, selectionBox: turnedBox([5, 0, 10, 11, 10, 16], TURNS[facing]),
    }, quadsOf(HOOK(attached, powered), TURNS[facing]));
  }
  for (const attached of [false, true]) for (const disarmed of [false, true]) for (const powered of [false, true]) put({ kind: 'string', attached, disarmed, powered }, {
    name: B(`tripwire${attached ? '_attached' : ''}${disarmed ? '_disarmed' : ''}${powered ? '_on' : ''}`), displayName: 'Tripwire', renderType: 'string', ...slight, hardness: 0, creative: false, item: B('string'), drops: B('string'),
    textures: { all: 'tripwire' }, selectionBox: attached ? cell([0, 1, 0, 16, 2.5, 16]) : cell([0, 0, 0, 16, 8, 16]),
  });

  // --- Those that answer ------------------------------------------------------------------------
  for (const lit of [false, true]) put({ kind: 'lamp', lit }, { name: B(`redstone_lamp${lit ? '_lit' : ''}`), displayName: 'Redstone Lamp', hardness: 0.3, lightEmission: lit ? 15 : 0, creative: !lit, item: B('redstone_lamp'), drops: B('redstone_lamp'), textures: { all: lit ? 'redstone_lamp_on' : 'redstone_lamp' } });
  for (const powered of [false, true]) for (let note = 0; note < 25; note++) put({ kind: 'note', note, powered }, {
    name: B(`note_block${note ? `_${note}` : ''}${powered ? '_on' : ''}`), displayName: 'Note Block', hardness: 0.8, tool: 'axe', creative: !note && !powered, item: B('note_block'), drops: B('note_block'), textures: { all: 'note_block' },
  });
  const TNT = put({ kind: 'tnt' }, { name: B('tnt'), displayName: 'TNT', hardness: 0, igniteOdds: 15, burnOdds: 100, textures: { side: 'tnt_side', top: 'tnt_top', bottom: 'tnt_bottom' } });
  /** Redstone ore that was just touched, and glows. */
  const LIT_ORE = {} as Record<number, number>, UNLIT_ORE = {} as Record<number, number>;
  for (const deep of [false, true]) {
    const dark = defOf(idOf(B(deep ? 'deepslate_redstone_ore' : 'redstone_ore')));
    const { id: _, faceTurns: _t, ...same } = dark, id = put({ kind: 'ore', deep }, { ...same, name: B(`lit_${dark.name.slice(11)}`), lightEmission: 9, creative: false, item: dark.name });
    void _; void _t;
    LIT_ORE[dark.id] = id; UNLIT_ORE[id] = dark.id;
  }

  // --- Pistons and what sticks ---------------------------------------------------------------------
  for (const sticky of [false, true]) for (const extended of [false, true]) for (const facing of WAYS) {
    const base = sticky ? 'sticky_piston' : 'piston', first = !extended && facing === 'up', way = TURNS[facing], front = sticky ? 'piston_top_sticky' : 'piston_top';
    const common = { name: B(first ? base : `${base}_${facing}${extended ? '_extended' : ''}`), displayName: sticky ? 'Sticky Piston' : 'Piston', hardness: 1.5, tool: 'pickaxe' as const, creative: first, item: B(base), drops: B(base) };
    const sides = cube({ n: front, s: 'piston_bottom', u: 'piston_side', d: ['piston_side', 2], e: ['piston_side', 1], w: ['piston_side', 3] }, facing);
    if (!extended) put({ kind: 'piston', sticky, facing, extended }, { ...common, ...sides });
    else {
      const box = turnedBox([0, 0, 4, 16, 16, 16], way);
      put({ kind: 'piston', sticky, facing, extended }, { ...common, renderType: 'model', solid: true, opaque: false, ao: false, textures: sides.textures, selectionBox: box, collisionBox: box }, quadsOf(PISTON_BASE(), way));
    }
  }
  for (const sticky of [false, true]) for (const facing of WAYS) {
    const way = TURNS[facing], parts = [[0, 0, 0, 16, 16, 4], [6, 6, 4, 10, 10, 20]].map((b) => turnedBox(b, way));
    const id = put({ kind: 'head', sticky, facing }, {
      name: B(`${sticky ? 'sticky_' : ''}piston_head_${facing}`), displayName: 'Piston Head', renderType: 'model', solid: true, opaque: false, ao: false, hardness: 1.5, tool: 'pickaxe', creative: false, item: B(sticky ? 'sticky_piston' : 'piston'), drops: null,
      textures: { all: 'piston_side', top: 'piston_top' }, selectionBox: parts[0], collisionBox: parts[0],
    }, quadsOf(PISTON_HEAD(sticky), way));
    PART_BOXES[id] = { body: parts, aim: parts };
    SHORT_QUADS[id] = quadsOf(PISTON_HEAD(sticky, true), way);
  }
  /** What is in the cell of a block on its way (vanilla moving_piston): it keeps the place; what moves is kept beside the world (server/redstone/pistons.ts). */
  const MOVING = put({ kind: 'moving' }, { name: B('moving_piston'), displayName: 'Moving Block', renderType: 'none', solid: false, opaque: false, selectable: false, hardness: -1, resistance: 0, creative: false, item: null, drops: null, textures: { all: 'piston_side' } });
  const SLIME_BLOCK = put({ kind: 'slime' }, { name: B('slime_block'), displayName: 'Slime Block', renderType: 'jelly', solid: true, opaque: false, ao: false, hardness: 0, slipperiness: 0.8, cullsSelf: true, lightOpacity: 1, textures: { all: 'slime_block' } });
  const HONEY_BLOCK = put({ kind: 'honey' }, {
    name: B('honey_block'), displayName: 'Honey Block', renderType: 'jelly', solid: true, opaque: false, ao: false, hardness: 0, cullsSelf: true, lightOpacity: 1,
    textures: { all: 'honey_block_side', top: 'honey_block_top', bottom: 'honey_block_bottom' }, collisionBox: cell([1, 0, 1, 15, 15, 15]),
  });

  // --- Machines that hold things -----------------------------------------------------------------------
  for (const kind of ['dispenser', 'dropper'] as const) for (const triggered of [false, true]) for (const facing of WAYS) {
    const first = !triggered && facing === 'south', upright = facing === 'up' || facing === 'down', display = kind === 'dispenser' ? 'Dispenser' : 'Dropper';
    put({ kind, facing, triggered }, {
      name: B(first ? kind : `${kind}_${facing}${triggered ? '_triggered' : ''}`), displayName: display, hardness: 3.5, ...pick, menu: 'dispenser', facing: upright ? null : facing as Horizontal, creative: first, item: B(kind), drops: B(kind),
      textures: upright ? { all: 'furnace_top', [facing === 'up' ? 'top' : 'bottom']: `${kind}_front_vertical`, [facing === 'up' ? 'bottom' : 'top']: 'furnace_top' } : { all: 'furnace_side', top: 'furnace_top', bottom: 'furnace_top', [facing]: `${kind}_front` },
    });
  }
  for (const enabled of [true, false]) for (const facing of ['down', ...FACINGS] as const) {
    const first = enabled && facing === 'down', way: readonly [number, number] = facing === 'down' ? [0, 0] : TURNS[facing], boxes = HOPPER_BOXES(facing !== 'down').map((b) => turnedBox(b, way));
    const id = put({ kind: 'hopper', facing, enabled }, {
      name: B(first ? 'hopper' : `hopper_${facing}${enabled ? '' : '_locked'}`), displayName: 'Hopper', renderType: 'model', solid: true, opaque: false, ao: false, hardness: 3, resistance: 4.8, ...pick, menu: 'hopper', creative: first, item: B('hopper'), drops: B('hopper'),
      textures: { all: 'hopper_outside', top: 'hopper_top' },
    }, quadsOf(HOPPER(facing !== 'down'), way));
    PART_BOXES[id] = { body: boxes, aim: boxes };
  }

  trapdoors({ boxed }, 'iron', 'Iron Trapdoor', { ...pick, hardness: 5, resistance: 5 });

  // --- Rails ----------------------------------------------------------------------------------------------
  const RAIL_NAMES: Record<RailKind, string> = { rail: 'Rail', powered_rail: 'Powered Rail', detector_rail: 'Detector Rail', activator_rail: 'Activator Rail' };
  for (const rail of ['rail', 'powered_rail', 'detector_rail', 'activator_rail'] as const) for (const powered of rail === 'rail' ? [false] : [false, true]) for (const shape of RAIL_SHAPES) {
    const corner = RAIL_SHAPES.indexOf(shape) > 5;
    if (corner && rail !== 'rail') continue;
    const first = shape === 'north_south' && !powered, tile = corner ? 'rail_corner' : `${rail}${powered ? '_on' : ''}`;
    put({ kind: 'rail', rail, shape, powered }, {
      name: B(first ? rail : `${rail}_${shape}${powered ? '_on' : ''}`), displayName: RAIL_NAMES[rail], renderType: 'model', ...slight, hardness: 0.7, tool: 'pickaxe', survive: 'rail', creative: first, item: B(rail), drops: B(rail),
      textures: { all: tile }, selectionBox: cell([0, 0, 0, 16, shape.startsWith('ascending') ? 8 : 2, 16]),
    }, railQuads(tile, shape));
  }

  // --- Command blocks --------------------------------------------------------------------------------------
  for (const mode of ['impulse', 'repeating', 'chain'] as const) for (const conditional of [false, true]) for (const facing of WAYS) {
    const base = mode === 'impulse' ? 'command_block' : `${mode}_command_block`, first = !conditional && facing === 'south', side = `${base}_${conditional ? 'conditional' : 'side'}_0`;
    put({ kind: 'command', mode, facing, conditional }, {
      name: B(first ? base : `${base}_${facing}${conditional ? '_conditional' : ''}`), displayName: `${mode === 'impulse' ? '' : mode === 'chain' ? 'Chain ' : 'Repeating '}Command Block`, hardness: -1, resistance: 3_600_000, ...pick, menu: 'command', creative: first, item: B(base), drops: null,
      ...cube({ n: `${base}_front_0`, s: `${base}_back_0`, u: side, d: [side, 2], e: [side, 1], w: [side, 3] }, facing),
    });
  }

  return { WIRE, REDSTONE_TORCH, REDSTONE_BLOCK, TNT, LIT_ORE, UNLIT_ORE, MOVING, SLIME_BLOCK, HONEY_BLOCK };
}
