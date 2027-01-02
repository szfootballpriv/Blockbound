import type { ItemStack } from '../inventory/Inventory';
import { SHEEP_WOOL_COLOURS, type SheepColour } from '../world/blocks';

/**
 * What hangs on walls, stands about or only shows something (vanilla
 * HangingEntity, ArmorStand, Cushion, Display, Interaction, Marker). They are
 * kept and sent like mobs, but none of them lives. The server's side is
 * server/mobs/props.ts; engine/mobs/PropRenderer.ts draws them, all but the
 * armor stand, which wears things like a mob does.
 */
export const PROP_TYPES = ['painting', 'item_frame', 'glow_item_frame', 'armor_stand', 'cushion', 'block_display', 'item_display', 'text_display', 'interaction', 'marker'] as const;
export type PropType = (typeof PROP_TYPES)[number];
export const isProp = (t: string): t is PropType => (PROP_TYPES as readonly string[]).includes(t);
export const isFrame = (t: string): boolean => t === 'item_frame' || t === 'glow_item_frame';
export const isHung = (t: string): boolean => t === 'painting' || isFrame(t);
export const isDisplay = (t: string): boolean => t.endsWith('_display');

// --- Paintings -------------------------------------------------------------------------------------

/** Vanilla's paintings by name, with their sizes in blocks; what they show and what they are called is this game's own. */
export const PAINTINGS = {
  kebab: [1, 1, 'Skewers at Noon'], aztec: [1, 1, 'Stone Face'], alban: [1, 1, 'Hill Town'], aztec2: [1, 1, 'Another Stone Face'], bomb: [1, 1, 'Short Fuse'], plant: [1, 1, 'Two Pots'], wasteland: [1, 1, 'Dry Country'],
  pool: [2, 1, 'The Deep End'], courbet: [2, 1, 'Two Travellers'], sea: [2, 1, 'White Sail'], sunset: [2, 1, 'Last Light'], creebet: [2, 1, 'Somebody at the Harbour'],
  wanderer: [1, 2, 'Above the Clouds'], graham: [1, 2, 'The Striped Coat'], match: [2, 2, 'Strike'], bust: [2, 2, 'Marble and Flame'], stage: [2, 2, 'Curtain Up'], void: [2, 2, 'Door to Nowhere'],
  skull_and_roses: [2, 2, 'Bone and Bloom'], wither: [2, 2, 'Three Heads'], fighters: [4, 2, 'Round Two'], pointer: [4, 4, 'The Reaching Hand'], pigscene: [4, 4, 'Pig at Rest'], burning_skull: [4, 4, 'Ember Skull'],
  skeleton: [4, 3, 'Archer by Moonlight'], donkey_kong: [4, 3, 'Mind the Barrels'], baroque: [2, 2, 'The Feast'], humble: [2, 2, 'Bread and Jug'], meditative: [1, 1, 'One Stone'], prairie_ride: [1, 2, 'The Long Ride'],
  unpacked: [4, 4, 'Moving Day'], backyard: [3, 4, 'Garden Gate'], bouquet: [3, 3, 'From the Meadow'], cavebird: [3, 3, 'Bird Below'], changing: [4, 2, 'Four Seasons'], cotan: [3, 3, 'Market Fruit'], endboss: [3, 3, 'She Sleeps'],
  fern: [3, 3, 'Fern'], finding: [4, 2, 'Lantern in the Fog'], lowmist: [4, 2, 'Valley at Dawn'], orb: [4, 4, 'Small World'], owlemons: [3, 3, 'Owl with Lemons'], passage: [4, 2, 'Through the Arch'], pond: [3, 4, 'Lilies'],
  sunflowers: [3, 3, 'Sunflowers'], tides: [3, 3, 'High Tide'], dennis: [3, 3, 'Good Dog'],
  earth: [2, 2, 'Earth'], fire: [2, 2, 'Fire'], water: [2, 2, 'Water'], wind: [2, 2, 'Wind'],
} as const satisfies Record<string, readonly [number, number, string]>;
export type PaintingId = keyof typeof PAINTINGS;
export const PAINTING_IDS = Object.keys(PAINTINGS) as PaintingId[];
/** Those one gets by hanging up a plain painting (vanilla #placeable): the four elements come by command only. */
export const PLACEABLE: readonly PaintingId[] = PAINTING_IDS.filter((p) => !['earth', 'fire', 'water', 'wind'].includes(p));
export const isPainting = (v: unknown): v is PaintingId => typeof v === 'string' && Object.hasOwn(PAINTINGS, v);

// --- What is kept of each --------------------------------------------------------------------------

/** How parts of an armor stand are turned, in degrees about x, y and z. */
export type Turns = [number, number, number];
export const STAND_PARTS = ['Head', 'Body', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg'] as const;
export type StandPart = (typeof STAND_PARTS)[number];
export const STAND_POSE: Record<StandPart, Turns> = { Head: [0, 0, 0], Body: [0, 0, 0], LeftArm: [-10, 0, -10], RightArm: [-15, 0, 10], LeftLeg: [-1, 0, -1], RightLeg: [1, 0, 1] };
export interface Stand {
  small?: true; arms?: true; noBase?: true;
  /** Only a spot: nothing to walk into, strike or click. */
  spot?: true;
  /** Slots that are barred (vanilla DisabledSlots). */
  barred?: number;
  pose?: Partial<Record<StandPart, Turns>>;
}
/** Where a display puts what it shows: turned, sized, turned and moved (vanilla Transformation; turns are quaternions x, y, z, w). */
export interface Placing { move: [number, number, number]; left: [number, number, number, number]; size: [number, number, number]; right: [number, number, number, number] }
export const PLAIN: Placing = { move: [0, 0, 0], left: [0, 0, 0, 1], size: [1, 1, 1], right: [0, 0, 0, 1] };
export const BILLBOARDS = ['fixed', 'vertical', 'horizontal', 'center'] as const;
export const ITEM_POSES = ['none', 'thirdperson_lefthand', 'thirdperson_righthand', 'firstperson_lefthand', 'firstperson_righthand', 'head', 'gui', 'ground', 'fixed', 'on_shelf'] as const;
export const ALIGNS = ['center', 'left', 'right'] as const;
export interface Display {
  placing: Placing;
  billboard?: (typeof BILLBOARDS)[number];
  /** Light of its own, 0 to 15: of the sky and of blocks. */
  light?: [number, number];
  shadow?: [radius: number, strength: number];
  reach?: number;
  /** Ticks a change takes to show, and how soon after it was told; and ticks a move takes. */
  over?: number; after?: number; glide?: number;
  outline?: number;
  size?: [number, number];
  block?: number;
  pose?: (typeof ITEM_POSES)[number];
  text?: TextShown;
}
export interface TextShown { lines: TextRun[][]; width?: number; see?: number; back?: number; plainBack?: true; shadow?: true; through?: true; align?: (typeof ALIGNS)[number] }
export interface TextRun { text: string; colour?: string; bold?: true; italic?: true; underlined?: true; struck?: true }
/** Who did something to an interaction, and when. */
export interface Touch { player: string; time: number }

export interface Prop {
  /** What hangs: which way it looks (a face index), and the cell before what it hangs on. */
  face?: number;
  at?: [number, number, number];
  art?: PaintingId;
  /** What is in a frame or shown by a display; how far it is turned (eighths), that nothing moves it, the chance that it drops, and that the frame itself is not seen. */
  item?: ItemStack | null;
  turn?: number;
  fixed?: true;
  chance?: number;
  unseen?: true;
  colour?: SheepColour;
  stand?: Stand;
  show?: Display;
  /** Interactions: how wide and high, and whether a hand that meets it swings. */
  size?: [number, number];
  answers?: true;
  struck?: Touch;
  used?: Touch;
  /** What a marker was given to keep. */
  keeps?: unknown;
}

/** One as it is when nothing is said of it. */
export function newProp(t: PropType): Prop {
  switch (t) {
    case 'painting': return { face: 4, at: [0, 0, 0], art: 'kebab' };
    case 'item_frame': case 'glow_item_frame': return { face: 4, at: [0, 0, 0], item: null };
    case 'armor_stand': return { stand: {} };
    case 'cushion': return { colour: SHEEP_WOOL_COLOURS[0] };
    case 'interaction': return { size: [1, 1] };
    case 'marker': return {};
    default: return { show: { placing: PLAIN }, ...(t === 'item_display' ? { item: null } : {}) };
  }
}

// --- Boxes -----------------------------------------------------------------------------------------

/** Where something is, by the middle of its floor: half as far to the east and west, to the south and north, and how high. */
export interface PropBox { hx: number; hz: number; height: number }
const THICK = 1 / 16;
export const STAND_SIZE = [0.5, 1.975] as const;
export const CUSHION_SIZE = [1, 0.25] as const;

export function propBox(t: PropType, p: Prop): PropBox {
  if (isHung(t)) {
    const f = p.face ?? 4, [w, h] = t === 'painting' ? PAINTINGS[p.art ?? 'kebab'] : [0.75, 0.75];
    if (f === 2 || f === 3) return { hx: w / 2, hz: w / 2, height: THICK };
    return f < 2 ? { hx: THICK / 2, hz: w / 2, height: h } : { hx: w / 2, hz: THICK / 2, height: h };
  }
  if (t === 'armor_stand') { const k = p.stand?.small ? 0.5 : p.stand?.spot ? 0 : 1; return p.stand?.spot ? { hx: 0, hz: 0, height: 0 } : { hx: STAND_SIZE[0] / 2 * k, hz: STAND_SIZE[0] / 2 * k, height: STAND_SIZE[1] * k }; }
  if (t === 'cushion') return { hx: CUSHION_SIZE[0] / 2 - 5e-4, hz: CUSHION_SIZE[0] / 2 - 5e-4, height: CUSHION_SIZE[1] };
  if (t === 'interaction') return { hx: p.size![0] / 2, hz: p.size![0] / 2, height: p.size![1] };
  return { hx: 0, hz: 0, height: 0 };
}
/** Steps of a face: east, west, up, down, south, north. */
export const STEP: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** To the left of what hangs, seen from behind it (vanilla getCounterClockWise), for the walls. */
const LEFT: readonly (readonly [number, number])[] = [[0, -1], [0, 1], [0, 0], [0, 0], [1, 0], [-1, 0]];

/** Where the floor of the box of something hung before a cell's wall is (vanilla calculateBoundingBox). */
export function hungAt(t: PropType, p: Prop): { x: number; y: number; z: number } {
  const [cx, cy, cz] = p.at!, f = p.face!, [dx, dy, dz] = STEP[f], b = propBox(t, p), off = (n: number) => (n % 2 === 0 ? 0.5 : 0);
  const [w, h] = t === 'painting' ? PAINTINGS[p.art!] : [1, 1], [lx, lz] = LEFT[f];
  return { x: cx + 0.5 - dx * 0.46875 + lx * off(w), y: cy + 0.5 - dy * 0.46875 + off(h) - b.height / 2, z: cz + 0.5 - dz * 0.46875 + lz * off(w) };
}
/** The cells of the wall something hangs on. */
export function* behind(t: PropType, p: Prop): Generator<[number, number, number]> {
  const [cx, cy, cz] = p.at!, [dx, dy, dz] = STEP[p.face!], [lx, lz] = LEFT[p.face!], [w, h] = t === 'painting' ? PAINTINGS[p.art!] : [1, 1];
  const i0 = -Math.floor((w - 1) / 2), j0 = -Math.floor((h - 1) / 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) yield [cx - dx + lx * (i0 + i), cy - dy + j0 + j, cz - dz + lz * (i0 + i)];
}

/** What a comparator reads from a frame (vanilla ItemFrame.getAnalogOutput). */
export const frameSignal = (p: Prop): number => (p.item ? (p.turn ?? 0) % 8 + 1 : 0);

/** Which slot of an armor stand a hand without anything in it reaches for, by how high it touches (vanilla getClickedSlot). */
export function touchedSlot(y: number, small: boolean, has: (slot: 'feet' | 'chest' | 'legs' | 'head' | 'mainhand' | 'offhand') => boolean): 'feet' | 'chest' | 'legs' | 'head' | 'mainhand' | 'offhand' {
  const d = small ? y * 2 : y;
  if (d >= 0.1 && d < 0.1 + (small ? 0.8 : 0.45) && has('feet')) return 'feet';
  if (d >= 0.9 + (small ? 0.3 : 0) && d < 0.9 + (small ? 1 : 0.7) && has('chest')) return 'chest';
  if (d >= 0.4 && d < 0.4 + (small ? 1 : 0.8) && has('legs')) return 'legs';
  if (d >= 1.6 && has('head')) return 'head';
  return !has('mainhand') && has('offhand') ? 'offhand' : 'mainhand';
}
