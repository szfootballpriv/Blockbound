/**
 * Everything that floats: Java's boats and rafts, which are rowed, and three
 * with engines, this game's own: a motor boat, an iron expedition boat and a
 * submarine. Measures in blocks, speeds in blocks a tick; the server moves
 * them (server/mobs/craft.ts), the client draws them (engine/mobs/craft).
 */
export const CRAFT_TYPES = ['motor_boat', 'expedition_boat', 'submarine'] as const;
export type EngineType = (typeof CRAFT_TYPES)[number];
/** The woods boats are made of; of bamboo it is a raft. */
export const BOAT_WOODS = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry', 'pale_oak', 'poplar', 'bamboo'] as const;
export type BoatWood = (typeof BOAT_WOODS)[number];
export type BoatType = `${BoatWood}_boat` | `${BoatWood}_chest_boat` | 'bamboo_raft' | 'bamboo_chest_raft';
export type CraftType = EngineType | BoatType;
export const boatType = (wood: BoatWood, chest: boolean): BoatType => `${wood}${chest ? '_chest' : ''}_${wood === 'bamboo' ? 'raft' : 'boat'}` as BoatType;
export const BOAT_TYPES: readonly BoatType[] = BOAT_WOODS.flatMap((w) => [boatType(w, false), boatType(w, true)]);
/** What a boat is made of, and whether it carries a chest; null for what has an engine. */
export function boatOf(type: string): { wood: BoatWood; chest: boolean; raft: boolean } | null {
  const m = type.match(/^(\w+?)(_chest)?_(boat|raft)$/), wood = m?.[1] as BoatWood;
  return m && BOAT_WOODS.includes(wood) ? { wood, chest: !!m[2], raft: m[3] === 'raft' } : null;
}

export interface CraftDef {
  length: number;
  beam: number;
  height: number;
  /** How deep the keel lies when it floats. */
  draft: number;
  /** What one can stand on, above the keel. */
  deck: number;
  /** Where people sit: to the right of the middle, above the keel, behind the middle. The first one steers. */
  seats: readonly (readonly [side: number, up: number, back: number])[];
  /** Fastest ahead and astern; the share of its speed it keeps each tick when the engine rests. */
  top: number;
  astern: number;
  glide: number;
  /** Radians a tick at full helm, and how much of that it has standing still. */
  turn: number;
  pivot: number;
  /** Goes under, and how fast up and down. */
  dives: number;
  /** Blows it takes before it falls apart (vanilla boats: 40, ten for each point of damage). */
  hull: number;
  /** Things its hold has room for. */
  hold: number;
  /** Breaks through thin ice. */
  ice: boolean;
  /** Rowed, as Java's boats are (see `row` in server/mobs/craft.ts); how far forward the first one moves for a second (vanilla 0.2). */
  rows?: boolean;
}

const DEG = Math.PI / 180;
/** A boat of Java's (vanilla AbstractBoat, Boat, Raft and ChestBoat): 1.375 wide either way. It floats with 65% of its height under. */
const boat = (raft: boolean, chest: boolean): CraftDef => ({
  length: 1.375, beam: 1.375, height: 0.5625, draft: 0.5625 * 0.65, deck: 0.5625, seats: chest ? [[0, raft ? 0.5 : 0.1875, -0.15]] : [[0, raft ? 0.5 : 0.1875, 0], [0, raft ? 0.5 : 0.1875, 0.6]],
  top: 0.4, astern: 0.05, glide: 0.9, turn: 10 * DEG, pivot: 1, dives: 0, hull: 40, hold: chest ? 27 : 0, ice: false, rows: true,
});
export const CRAFTS: Record<CraftType, CraftDef> = {
  ...(Object.fromEntries(BOAT_TYPES.map((t) => [t, boat(boatOf(t)!.raft, boatOf(t)!.chest)])) as Record<BoatType, CraftDef>),
  motor_boat: {
    length: 3.1, beam: 1.5, height: 0.8, draft: 0.3, deck: 0.62, seats: [[0, 0.6, 0], [0, 0.6, 0.85]],
    top: 0.7, astern: 0.2, glide: 0.95, turn: 3.4 * DEG, pivot: 0.3, dives: 0, hull: 60, hold: 0, ice: false,
  },
  expedition_boat: {
    length: 5.2, beam: 2.25, height: 1.3, draft: 0.45, deck: 1.05, seats: [[0, 1, 0.2], [0.55, 0.9, 1.4], [-0.55, 0.9, 1.4], [0, 0.9, -1.2]],
    top: 0.5, astern: 0.18, glide: 0.97, turn: 2 * DEG, pivot: 0.25, dives: 0, hull: 120, hold: 54, ice: true,
  },
  submarine: {
    length: 3.7, beam: 1.75, height: 2.1, draft: 0.75, deck: 2.1, seats: [[0, 0.62, -0.6], [0, 0.62, 0.55]],
    top: 0.36, astern: 0.18, glide: 0.93, turn: 2.6 * DEG, pivot: 0.8, dives: 0.22, hull: 120, hold: 0, ice: false,
  },
};

export const craftOf = (type: string): CraftDef | null => (CRAFTS as Record<string, CraftDef>)[type] ?? null;
/** The item a craft is made as, put down from and picked up as. */
export const craftItem = (type: string): string => `blockbound:${type}`;

/** How far ahead of its middle each of the boxes lies that make up its hull, bow to stern: as wide as it is, so they turn with it. */
export function hullSpots(d: CraftDef): number[] {
  const reach = (d.length - d.beam) / 2;
  if (reach <= 0) return [0];
  const n = Math.max(2, Math.ceil(d.length / d.beam) + 1);
  return Array.from({ length: n }, (_, i) => reach - i * 2 * reach / (n - 1));
}
