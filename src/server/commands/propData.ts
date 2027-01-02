import { CommandError, bare } from '../../commands/reader';
import { richOf, type Rich, type Value } from '../../commands/rich';
import {
  ALIGNS, BILLBOARDS, ITEM_POSES, PLAIN, STAND_PARTS, STAND_POSE, isFrame, isHung, isPainting, newProp,
  type Display, type Placing, type Prop, type PropType, type Stand, type TextRun, type Touch, type Turns,
} from '../../mobs/props';
import { AIR, SHEEP_WOOL_COLOURS, type SheepColour } from '../../world/blocks';
import { blockLook, blockWith } from '../../world/props';
import type { SavedMob } from '../mobs/Mob';
import { stackNbt, stackOf, type Nbt } from './stackData';

/** What commands say of things that hang, stand or only show something, by the names Java keeps it under: there and back. */

const isMap = (v: Value | undefined): v is Nbt => !!v && typeof v === 'object' && !Array.isArray(v);
const wrong = (k: string, v: Value): CommandError => new CommandError(`Invalid value for ${k}: ${JSON.stringify(v)}`);
const num = (k: string, v: Value, min = -Infinity, max = Infinity): number => { if (typeof v !== 'number' || v < min || v > max) throw wrong(k, v); return v; };
const flag = (v: Value): boolean => v === true || (typeof v === 'number' && v !== 0);
const nums = <T extends number[]>(k: string, v: Value, n: number): T => { if (!Array.isArray(v) || v.length !== n) throw wrong(k, v); return v.map((o) => num(k, o)) as T; };
const among = <T extends string>(k: string, v: Value, all: readonly T[]): T => { const s = bare(String(v)) as T; if (!all.includes(s)) throw wrong(k, v); return s; };

/** Java numbers the ways down, up, north, south, west, east; and those along the ground south, west, north, east. */
const WAYS = [3, 2, 5, 4, 1, 0], ROUND = [4, 1, 5, 0];

// --- Transformations ------------------------------------------------------------------------------

type Three = [number, number, number];
type Quat = [number, number, number, number];
const tidy = (n: number): number => Math.round(n * 1e6) / 1e6 || 0;
function turned(k: string, v: Value): Quat {
  if (isMap(v)) { const [x, y, z] = nums<Three>(`${k}.axis`, v.axis, 3), a = num(`${k}.angle`, v.angle), l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; return [x * s, y * s, z * s, Math.cos(a / 2)]; }
  const q = nums<Quat>(k, v, 4), l = Math.hypot(...q);
  if (!l) throw wrong(k, v);
  return q.map((n) => n / l) as Quat;
}
/** The turn that takes the axes to these three columns (they stand square to one another, and not mirrored). */
function quatOf(m: number[][]): Quat {
  const [a, b, c] = m, t = a[0] + b[1] + c[2];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(c[1] - b[2]) / s, (a[2] - c[0]) / s, (b[0] - a[1]) / s, s / 4]; }
  if (a[0] > b[1] && a[0] > c[2]) { const s = Math.sqrt(1 + a[0] - b[1] - c[2]) * 2; return [s / 4, (a[1] + b[0]) / s, (a[2] + c[0]) / s, (c[1] - b[2]) / s]; }
  if (b[1] > c[2]) { const s = Math.sqrt(1 + b[1] - a[0] - c[2]) * 2; return [(a[1] + b[0]) / s, s / 4, (b[2] + c[1]) / s, (a[2] - c[0]) / s]; }
  const s = Math.sqrt(1 + c[2] - a[0] - b[1]) * 2; return [(a[2] + c[0]) / s, (b[2] + c[1]) / s, s / 4, (b[0] - a[1]) / s];
}
/** Any matrix of 3 by 3 as a turn, a stretch and a turn (vanilla MatrixUtil.svdDecompose): the turns that make it square are found a pair of axes at a time. */
export function takeApart(m: number[][]): Pick<Placing, 'left' | 'size' | 'right'> {
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], a = m.map((r) => [...r]), col = (x: number[][], i: number, j: number) => x[0][i] * x[0][j] + x[1][i] * x[1][j] + x[2][i] * x[2][j];
  for (let round = 0; round < 24; round++) for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    const ij = col(a, i, j);
    if (Math.abs(ij) < 1e-12) continue;
    const z = (col(a, j, j) - col(a, i, i)) / (2 * ij), t = Math.sign(z || 1) / (Math.abs(z) + Math.sqrt(1 + z * z)), c = 1 / Math.sqrt(1 + t * t), s = c * t;
    for (const x of [a, v]) for (const r of x) { const p = r[i], q = r[j]; r[i] = c * p - s * q; r[j] = s * p + c * q; }
  }
  const size = [0, 1, 2].map((i) => Math.sqrt(col(a, i, i))) as Three, u = [0, 1, 2].map((r) => [0, 1, 2].map((i) => (size[i] > 1e-9 ? a[r][i] / size[i] : r === i ? 1 : 0)));
  const det = (x: number[][]) => x[0][0] * (x[1][1] * x[2][2] - x[1][2] * x[2][1]) - x[0][1] * (x[1][0] * x[2][2] - x[1][2] * x[2][0]) + x[0][2] * (x[1][0] * x[2][1] - x[1][1] * x[2][0]);
  // A mirrored one shows as a stretch below nought.
  if (det(u) < 0) { size[2] = -size[2]; for (const r of u) r[2] = -r[2]; }
  const back = [0, 1, 2].map((r) => [0, 1, 2].map((c) => v[c][r]));
  return { left: quatOf(u).map(tidy) as Quat, size: size.map(tidy) as Three, right: quatOf(back).map(tidy) as Quat };
}
function placing(v: Value, was: Placing): Placing {
  if (Array.isArray(v)) {
    const m = nums<number[]>('transformation', v, 16), w = m[15] || 1;
    return { move: [m[3] / w, m[7] / w, m[11] / w], ...takeApart([0, 1, 2].map((r) => [0, 1, 2].map((c) => m[r * 4 + c] / w))) };
  }
  if (!isMap(v)) throw wrong('transformation', v);
  return {
    move: v.translation === undefined ? was.move : nums<Three>('translation', v.translation, 3), left: v.left_rotation === undefined ? was.left : turned('left_rotation', v.left_rotation),
    size: v.scale === undefined ? was.size : nums<Three>('scale', v.scale, 3), right: v.right_rotation === undefined ? was.right : turned('right_rotation', v.right_rotation),
  };
}

// --- Text ------------------------------------------------------------------------------------------

/** Pieces of text, line by line. */
export function linesOf(t: Rich): TextRun[][] {
  const out: TextRun[][] = [[]];
  for (const r of t) r.s.split('\n').forEach((text, i) => {
    if (i) out.push([]);
    if (text) out[out.length - 1].push({ text, ...(r.c ? { colour: r.c } : {}), ...(r.b ? { bold: true } : {}), ...(r.i ? { italic: true } : {}), ...(r.u ? { underlined: true } : {}), ...(r.x ? { struck: true } : {}) });
  });
  return out;
}
const textNbt = (lines: TextRun[][]): Value => {
  const all = lines.flatMap((l, i) => [...(i ? [{ text: '\n' } as TextRun] : []), ...l]).map((r): Value => (Object.keys(r).length === 1 ? r.text : {
    text: r.text, ...(r.colour ? { color: r.colour } : {}), ...(r.bold ? { bold: true } : {}), ...(r.italic ? { italic: true } : {}), ...(r.underlined ? { underlined: true } : {}), ...(r.struck ? { strikethrough: true } : {}),
  }));
  return all.length === 0 ? '' : all.length === 1 ? all[0] : ['', ...all];
};

// --- There ------------------------------------------------------------------------------------------

export function stateOf(k: string, v: Value): number {
  const name = isMap(v) ? bare(String(v.Name ?? '')) : bare(String(v)), props = isMap(v) && isMap(v.Properties) ? Object.fromEntries(Object.entries(v.Properties).map(([p, o]) => [p, String(o)])) : {}, id = blockWith(name, props);
  if (id === undefined) throw new CommandError(`Unknown block type '${name}' for ${k}`);
  return id;
}
export const stateNbt = (id: number): Nbt => { const { name, props: p } = blockLook(id); return { Name: `minecraft:${name}`, ...(Object.keys(p).length ? { Properties: { ...p } } : {}) }; };

type Put = (p: Prop, v: Value, k: string, s: SavedMob) => void;
const mark = (key: 'unseen' | 'fixed' | 'answers'): Put => (p, v) => { if (flag(v)) p[key] = true; else delete p[key]; };
const on = (key: 'small' | 'arms' | 'noBase' | 'spot'): Put => (p, v) => { if (flag(v)) p.stand![key] = true; else delete p.stand![key]; };
const show = (f: (d: Display, v: Value, k: string) => void): Put => (p, v, k) => f(p.show!, v, k);
const text = (f: (d: NonNullable<Display['text']>, v: Value, k: string) => void): Put => (p, v, k) => f((p.show!.text ??= { lines: [] }), v, k);
const truth = (t: NonNullable<Display['text']>, key: 'plainBack' | 'shadow' | 'through', v: Value) => { if (flag(v)) t[key] = true; else delete t[key]; };
const met = (key: 'struck' | 'used'): Put => (p, v, k) => { if (!isMap(v)) throw wrong(k, v); p[key] = { player: String(v.player ?? ''), time: num(k, v.timestamp ?? 0) }; };

const HUNG: Record<string, Put> = { block_pos: (p, v, k) => { p.at = nums<Three>(k, v, 3).map(Math.floor) as Three; } };
const FRAME: Record<string, Put> = {
  ...HUNG,
  Facing: (p, v, k) => { p.face = WAYS[num(k, v, 0, 5)] ?? 4; },
  Item: (p, v, k) => { if (isMap(v) && !Object.keys(v).length) { p.item = null; return; } const s = stackOf(v); if (!s) throw wrong(k, v); p.item = { ...s, count: 1 }; },
  ItemRotation: (p, v, k) => { const n = num(k, v) % 8; p.turn = n < 0 ? n + 8 : n; },
  ItemDropChance: (p, v, k) => { p.chance = num(k, v, 0, 1); },
  Fixed: mark('fixed'), Invisible: mark('unseen'),
};
const SHOWS: Record<string, Put> = {
  transformation: show((d, v) => { d.placing = placing(v, d.placing); }),
  billboard: show((d, v, k) => { const b = among(k, v, BILLBOARDS); if (b === 'fixed') delete d.billboard; else d.billboard = b; }),
  brightness: show((d, v, k) => { if (!isMap(v)) throw wrong(k, v); d.light = [num(k, v.sky ?? 0, 0, 15), num(k, v.block ?? 0, 0, 15)]; }),
  view_range: show((d, v, k) => { d.reach = num(k, v, 0); }),
  shadow_radius: show((d, v, k) => { d.shadow = [num(k, v, 0), d.shadow?.[1] ?? 1]; }), shadow_strength: show((d, v, k) => { d.shadow = [d.shadow?.[0] ?? 0, num(k, v, 0)]; }),
  width: show((d, v, k) => { d.size = [num(k, v, 0), d.size?.[1] ?? 0]; }), height: show((d, v, k) => { d.size = [d.size?.[0] ?? 0, num(k, v, 0)]; }),
  interpolation_duration: show((d, v, k) => { d.over = num(k, v, 0); }), start_interpolation: show((d, v, k) => { d.after = num(k, v); }), teleport_duration: show((d, v, k) => { d.glide = num(k, v, 0, 59); }),
  glow_color_override: show((d, v, k) => { const n = num(k, v); if (n === -1) delete d.outline; else d.outline = n & 0xffffff; }),
};
const DATA: Record<PropType, Record<string, Put>> = {
  painting: { ...HUNG, facing: (p, v, k) => { p.face = ROUND[num(k, v, 0, 3)] ?? 4; }, variant: (p, v, k) => { const art = bare(String(v)); if (!isPainting(art)) throw wrong(k, v); p.art = art; } },
  item_frame: FRAME, glow_item_frame: FRAME,
  armor_stand: {
    Small: on('small'), ShowArms: on('arms'), NoBasePlate: on('noBase'), Marker: on('spot'), Invisible: mark('unseen'),
    DisabledSlots: (p, v, k) => { p.stand!.barred = num(k, v); },
    Pose: (p, v, k) => { if (!isMap(v)) throw wrong(k, v); const pose: Stand['pose'] = {}; for (const [part, t] of Object.entries(v)) { if (!(STAND_PARTS as readonly string[]).includes(part)) throw new CommandError(`Unknown part '${part}' of an armor stand`); pose[part as 'Head'] = nums<Turns>(`${k}.${part}`, t, 3); } p.stand!.pose = pose; },
  },
  cushion: { color: (p, v, k) => { p.colour = among<SheepColour>(k, v, SHEEP_WOOL_COLOURS); } },
  block_display: { ...SHOWS, block_state: show((d, v, k) => { const id = stateOf(k, v); if (id === AIR) delete d.block; else d.block = id; }) },
  item_display: { ...SHOWS, item: (p, v, k) => { if (isMap(v) && !Object.keys(v).length) { p.item = null; return; } const s = stackOf(v); if (!s) throw wrong(k, v); p.item = s; }, item_display: show((d, v, k) => { const o = among(k, v, ITEM_POSES); if (o === 'none') delete d.pose; else d.pose = o; }) },
  text_display: {
    ...SHOWS,
    text: text((t, v, k) => { try { t.lines = linesOf(richOf(v, { selector: (s) => s, score: () => '0' })); } catch { throw wrong(k, v); } }),
    line_width: text((t, v, k) => { t.width = num(k, v, 1); }), text_opacity: text((t, v, k) => { t.see = num(k, v, -128, 255) & 255; }), background: text((t, v, k) => { t.back = num(k, v) >>> 0; }),
    default_background: text((t, v) => truth(t, 'plainBack', v)), shadow: text((t, v) => truth(t, 'shadow', v)), see_through: text((t, v) => truth(t, 'through', v)),
    alignment: text((t, v, k) => { const a = among(k, v, ALIGNS); if (a === 'center') delete t.align; else t.align = a; }),
  },
  interaction: {
    width: (p, v, k) => { p.size = [num(k, v, 0, 64), p.size![1]]; }, height: (p, v, k) => { p.size = [p.size![0], num(k, v, 0, 64)]; }, response: mark('answers'), attack: met('struck'), interaction: met('used'),
  },
  marker: { data: (p, v, k) => { if (!isMap(v)) throw wrong(k, v); p.keeps = v; } },
};

/** Say something of one; false when nothing of that name is known. */
export function putProp(s: SavedMob, k: string, v: Value): boolean {
  const put = DATA[s.mob as PropType]?.[k];
  if (!put) return false;
  // (On a copy: what it says may yet turn out wrong, and the other may be shared.)
  const p = structuredClone(s.prop ?? newProp(s.mob as PropType)) as Prop;
  if (isHung(s.mob) && !s.prop) p.at = [Math.floor(s.x), Math.floor(s.y), Math.floor(s.z)];
  put(p, v, k, s);
  s.prop = p;
  return true;
}
/** One brought into the world by a command with nothing said of where it hangs is at home in the cell it was called to. */
export function propAt(t: PropType, x: number, y: number, z: number): Prop { const p = newProp(t); if (isHung(t)) p.at = [Math.floor(x), Math.floor(y), Math.floor(z)]; return p; }

// --- And back ----------------------------------------------------------------------------------------

const touchNbt = (t: Touch): Nbt => ({ player: t.player, timestamp: t.time });
function showNbt(d: Display): Nbt {
  const g = d.placing ?? PLAIN;
  return {
    transformation: { translation: [...g.move], left_rotation: [...g.left], scale: [...g.size], right_rotation: [...g.right] }, billboard: d.billboard ?? 'fixed', view_range: d.reach ?? 1, shadow_radius: d.shadow?.[0] ?? 0, shadow_strength: d.shadow?.[1] ?? 1,
    width: d.size?.[0] ?? 0, height: d.size?.[1] ?? 0, interpolation_duration: d.over ?? 0, start_interpolation: d.after ?? 0, teleport_duration: d.glide ?? 0, glow_color_override: d.outline ?? -1, ...(d.light ? { brightness: { sky: d.light[0], block: d.light[1] } } : {}),
  };
}
/** All that is kept of one. */
export function propNbt(t: PropType, p: Prop): Nbt {
  if (t === 'painting') return { block_pos: [...p.at!], facing: ROUND.indexOf(p.face!), variant: `minecraft:${p.art}` };
  if (isFrame(t)) return { block_pos: [...p.at!], Facing: WAYS.indexOf(p.face!), Fixed: p.fixed === true, Invisible: p.unseen === true, ItemDropChance: p.chance ?? 1, ...(p.item ? { Item: stackNbt(p.item), ItemRotation: p.turn ?? 0 } : {}) };
  if (t === 'armor_stand') {
    const s = p.stand!;
    return { Small: !!s.small, ShowArms: !!s.arms, NoBasePlate: !!s.noBase, Marker: !!s.spot, Invisible: p.unseen === true, DisabledSlots: s.barred ?? 0, Pose: Object.fromEntries(STAND_PARTS.filter((k) => s.pose?.[k]).map((k) => [k, [...(s.pose?.[k] ?? STAND_POSE[k])]])) };
  }
  if (t === 'cushion') return { color: p.colour! };
  if (t === 'interaction') return { width: p.size![0], height: p.size![1], response: !!p.answers, ...(p.struck ? { attack: touchNbt(p.struck) } : {}), ...(p.used ? { interaction: touchNbt(p.used) } : {}) };
  if (t === 'marker') return p.keeps === undefined ? {} : { data: p.keeps as Value };
  const d = p.show!, x = d.text;
  return {
    ...showNbt(d),
    ...(t === 'block_display' ? { block_state: stateNbt(d.block ?? AIR) } : t === 'item_display' ? { ...(p.item ? { item: stackNbt(p.item) } : {}), item_display: d.pose ?? 'none' } : {
      text: textNbt(x?.lines ?? []), line_width: x?.width ?? 200, text_opacity: ((x?.see ?? 255) << 24) >> 24, background: (x?.back ?? 0x40000000) | 0, default_background: !!x?.plainBack, shadow: !!x?.shadow, see_through: !!x?.through, alignment: x?.align ?? 'center',
    }),
  };
}
