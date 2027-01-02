import { DEFAULT_OUTFIT, HAIRS, SHIRTS, SKINS, type Outfit } from '../net/wire';

/**
 * A mannequin (vanilla Mannequin): the body of a player that nobody is in.
 * It stands as it is told to, in somebody's clothes, and can be struck,
 * pushed about and dressed like one. By command only, as in Java Edition.
 */
export const MANNEQUIN_POSES = ['standing', 'crouching', 'swimming', 'fall_flying', 'sleeping'] as const;
export type MannequinPose = (typeof MANNEQUIN_POSES)[number];
/** What of a skin's outer layer can be left off: by the bits of PlayerLook.bare. (Nobody here has a cape.) */
export const LAYERS = ['hat', 'jacket', 'right_sleeve', 'left_sleeve', 'right_pants_leg', 'left_pants_leg', 'cape'] as const;
export interface Mannequin {
  /** Standing when it does not say. */
  pose?: MannequinPose;
  /** Nothing moves it: no push, no blow, and it does not fall either. */
  still?: true;
  /** The line under its name: "NPC" when it does not say, none when null. */
  says?: string | null;
  /** Bits of LAYERS. */
  bare?: number;
  /** Whose clothes it has on, and which. */
  of?: string;
  outfit?: Outfit;
}
export const NPC = 'NPC';
/** Its box in each pose (vanilla Avatar.POSES), and how high its eyes are. */
const BOX: Record<MannequinPose, readonly [width: number, height: number, eyes: number]> = { standing: [0.6, 1.8, 1.62], crouching: [0.6, 1.5, 1.27], swimming: [0.6, 0.6, 0.4], fall_flying: [0.6, 0.6, 0.4], sleeping: [0.2, 0.2, 0.2] };
export const mannequinBox = (m: Mannequin | null | undefined): readonly [number, number, number] => BOX[m?.pose ?? 'standing'];

/** The clothes that go by the names of Java's nine faces; they are this game's own. */
export const FACES: Record<string, Outfit> = {
  steve: DEFAULT_OUTFIT, alex: { shirt: 'green', hair: 'red', skin: 'light' }, ari: { shirt: 'orange', hair: 'black', skin: 'tan' }, efe: { shirt: 'blue', hair: 'blond', skin: 'fair' }, kai: { shirt: 'pink', hair: 'blond', skin: 'light' },
  makena: { shirt: 'purple', hair: 'black', skin: 'dark' }, noor: { shirt: 'yellow', hair: 'brown', skin: 'brown' }, sunny: { shirt: 'white', hair: 'brown', skin: 'tan' }, zuri: { shirt: 'red', hair: 'black', skin: 'dark' },
};
/** One of them by chance of a name, the same every time (vanilla DefaultPlayerSkin). */
export function faceFor(name: string): Outfit { let h = 0; for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; const all = Object.values(FACES); return all[h % all.length]; }

const among = <T extends string>(v: unknown, all: readonly T[]): v is T => (all as readonly unknown[]).includes(v);
const clothes = (v: unknown): Outfit | undefined => {
  const o = v as Outfit | undefined;
  if (!o || typeof o !== 'object' || !among(o.shirt, SHIRTS) || !among(o.hair, HAIRS) || !among(o.skin, SKINS)) return undefined;
  const own = o.own && typeof o.own === 'object' && (o.own.id === null || typeof o.own.id === 'string') && Number.isFinite(o.own.at) ? { id: o.own.id, at: o.own.at } : undefined;
  return { shirt: o.shirt, hair: o.hair, skin: o.skin, ...(own ? { own } : {}) };
};
/** What was kept of one, made safe. */
export function loadMannequin(v: unknown): Mannequin {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Mannequin>, m: Mannequin = {}, outfit = clothes(s.outfit);
  if (among(s.pose, MANNEQUIN_POSES) && s.pose !== 'standing') m.pose = s.pose;
  if (s.still === true) m.still = true;
  if (s.says === null) m.says = null; else if (typeof s.says === 'string') m.says = s.says.slice(0, 256);
  if (Number.isInteger(s.bare) && s.bare! > 0 && s.bare! < 128) m.bare = s.bare;
  if (typeof s.of === 'string' && s.of) m.of = s.of.slice(0, 16);
  if (outfit) m.outfit = outfit;
  return m;
}
