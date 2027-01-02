import {
  BANNER_STATE, BAMBOO_STATE, BLOCKS, CAMPFIRE_STATE, CHEST_STATE, DOOR_STATE, EGG_STATE, FIRE_AGE, GHAST_STATE, HIVE_STATE, RS_STATE, SHAPE_STATE, ST_STATE, SIGN_STATE, STEM_STATE, type Horizontal,
} from './blocks';

/**
 * Blocks by the names and block states Java Edition knows them by. Every
 * state here is a block of its own (`oak_stairs_east_top`); commands, like
 * players, say `oak_stairs[facing=east,half=top]`.
 */
export interface BlockLook { name: string; props: Record<string, string> }

const OPPOSITE: Record<Horizontal, Horizontal> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** Which way something looks at a sixteenth of a turn on a wall. */
const TURNED: Record<number, Horizontal> = { 0: 'south', 4: 'west', 8: 'north', 12: 'east' };
const DIR = 'north|south|east|west';
const str = (v: Record<string, unknown>): Record<string, string> => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, String(x)]));

/** Names that say it all: what is left of them is the block, the rest its state. */
const PATTERNS: [RegExp, (m: RegExpMatchArray) => BlockLook][] = [
  [new RegExp(`^(lit_)?(furnace|smoker|blast_furnace)(?:_(${DIR}))?$`), (m) => ({ name: m[2], props: { facing: m[3] ?? 'south', lit: String(!!m[1]) } })],
  [/^persistent_(\w+_leaves)$/, (m) => ({ name: m[1], props: { persistent: 'true' } })],
  [/^(\w+_leaves)$/, (m) => ({ name: m[1], props: { persistent: 'false' } })],
  [/^flowing_(water|lava)_(\d)$/, (m) => ({ name: m[1], props: { level: m[2] } })],
  [/^falling_(water|lava)$/, (m) => ({ name: m[1], props: { level: '8' } })],
  [/^(water|lava)$/, (m) => ({ name: m[1], props: { level: '0' } })],
  [new RegExp(`^(soul_|copper_)?wall_torch_(${DIR})$`), (m) => ({ name: `${m[1] ?? ''}wall_torch`, props: { facing: OPPOSITE[m[2] as Horizontal] } })],
  [new RegExp(`^(\\w+_bed)_(foot|head)_(${DIR})$`), (m) => ({ name: m[1], props: { facing: m[3], part: m[2] } })],
  [/^(?!bamboo)(\w+_sapling)(_stage1)?$/, (m) => ({ name: m[1], props: { stage: m[2] ? '1' : '0' } })],
  [/^farmland(?:_(\d))?$/, (m) => ({ name: 'farmland', props: { moisture: m[1] ?? '0' } })],
  [/^(wheat|carrots|potatoes|beetroots|torchflower_crop|nether_wart|sweet_berry_bush)_(\d)$/, (m) => ({ name: m[1], props: { age: m[2] } })],
  [/^frosted_ice(?:_(\d))?$/, (m) => ({ name: 'frosted_ice', props: { age: m[1] ?? '0' } })],
  [/^composter(?:_(\d))?$/, (m) => ({ name: 'composter', props: { level: m[1] ?? '0' } })],
  [/^water_cauldron_(\d)$/, (m) => ({ name: 'water_cauldron', props: { level: m[1] } })],
  [/^respawn_anchor(?:_(\d))?$/, (m) => ({ name: 'respawn_anchor', props: { charges: m[1] ?? '0' } })],
  [/^brewing_stand(?:_(\d))?$/, (m) => { const b = Number(m[1] ?? 0); return { name: 'brewing_stand', props: { has_bottle_0: String(!!(b & 1)), has_bottle_1: String(!!(b & 2)), has_bottle_2: String(!!(b & 4)) } }; }],
  [new RegExp(`^vine_(${DIR})$`), (m) => ({ name: 'vine', props: Object.fromEntries(DIR.split('|').map((d) => [d, String(d === m[1])])) })],
  [/^(lit_)?(\w*redstone_ore)$/, (m) => ({ name: m[2], props: { lit: String(!!m[1]) } })],
  [/^tall_seagrass(_upper)?$/, (m) => ({ name: 'tall_seagrass', props: { half: m[1] ? 'upper' : 'lower' } })],
  [/^(tall_grass|large_fern|lilac|rose_bush|peony|sunflower|pitcher_plant)(_upper)?$/, (m) => ({ name: m[1], props: { half: m[2] ? 'upper' : 'lower' } })],
  [/^nether_portal(_z)?$/, (m) => ({ name: 'nether_portal', props: { axis: m[1] ? 'z' : 'x' } })],
  [/^bubble_column_(up|down)$/, (m) => ({ name: 'bubble_column', props: { drag: String(m[1] === 'down') } })],
  [new RegExp(`^barrel(?:_(${DIR}))?$`), (m) => ({ name: 'barrel', props: { facing: m[1] ?? 'up', open: 'false' } })],
  [/^(weeping|twisting)_vines(_still)?$/, (m) => ({ name: `${m[1]}_vines`, props: { age: m[2] ? '25' : '0' } })],
  [new RegExp(`^wither_skeleton_skull_wall_(${DIR})$`), (m) => ({ name: 'wither_skeleton_wall_skull', props: { facing: m[1] } })],
  [new RegExp(`^wither_skeleton_skull(?:_floor_(${DIR}|\\d+))?$`), (m) => ({ name: 'wither_skeleton_skull', props: { rotation: !m[1] ? '0' : /\d/.test(m[1]) ? m[1] : Object.keys(TURNED).find((t) => TURNED[Number(t)] === m[1])! } })],
  [/^((?:soul_)?lantern)(_hanging)?$/, (m) => ({ name: m[1], props: { hanging: String(!!m[2]) } })],
];

function lookOf(id: number): BlockLook {
  const b = BLOCKS[id], n = b.name.slice(b.name.indexOf(':') + 1), item = typeof b.item === 'string' ? b.item.slice(b.item.indexOf(':') + 1) : n;
  const rs = RS_STATE[id];
  if (rs) switch (rs.kind) {
    case 'wire': return { name: 'redstone_wire', props: { power: String(rs.power) } };
    case 'torch': return rs.attach ? { name: 'redstone_wall_torch', props: { facing: OPPOSITE[rs.attach], lit: String(rs.lit) } } : { name: 'redstone_torch', props: { lit: String(rs.lit) } };
    case 'repeater': return { name: 'repeater', props: str({ facing: rs.facing, delay: rs.delay, locked: rs.locked, powered: rs.powered }) };
    case 'comparator': return { name: 'comparator', props: str({ facing: rs.facing, mode: rs.subtract ? 'subtract' : 'compare', powered: rs.power > 0 }) };
    case 'hook': return { name: 'tripwire_hook', props: str({ facing: rs.facing, attached: rs.attached, powered: rs.powered }) };
    case 'string': return { name: 'tripwire', props: str({ attached: rs.attached, disarmed: rs.disarmed, powered: rs.powered }) };
    case 'ore': break;
    case 'piston': return { name: rs.sticky ? 'sticky_piston' : 'piston', props: str({ facing: rs.facing, extended: rs.extended }) };
    case 'head': return { name: 'piston_head', props: str({ facing: rs.facing, type: rs.sticky ? 'sticky' : 'normal' }) };
    case 'rail': return { name: rs.rail, props: str({ shape: rs.shape, ...(rs.rail === 'rail' ? {} : { powered: rs.powered }) }) };
    case 'command': return { name: `${rs.mode === 'impulse' ? '' : `${rs.mode}_`}command_block`, props: str({ facing: rs.facing, conditional: rs.conditional }) };
    default: { const { kind, ...props } = rs as { kind: string }; void kind; return { name: item, props: str(props) }; }
  }
  const st = ST_STATE[id];
  if (st) switch (st.kind) {
    case 'bell': return { name: 'bell', props: { attachment: st.on === 'wall' ? 'single_wall' : st.on, facing: st.facing } };
    case 'pot': return { name: n, props: {} };
    case 'frame': return { name: item, props: str({ facing: st.facing, eye: st.eye }) };
    case 'suspicious': return { name: item, props: str({ dusted: st.dusted }) };
    case 'trial_spawner': return { name: item, props: str({ ominous: st.ominous, trial_spawner_state: ({ inactive: 'inactive', waiting: 'waiting_for_players', active: 'active', ejecting: 'ejecting_reward', cooldown: 'cooldown' } as const)[st.mode] }) };
    case 'vault': return { name: item, props: str({ ominous: st.ominous, facing: st.facing, vault_state: st.mode }) };
    case 'sensor': return { name: item, props: str({ power: Math.max(0, st.power), sculk_sensor_phase: st.power > 0 ? 'active' : st.power < 0 ? 'cooldown' : 'inactive' }) };
    case 'shrieker': return { name: item, props: str({ shrieking: st.shrieking, can_summon: st.summons }) };
    case 'candle': return { name: item, props: str({ candles: st.count, lit: st.lit }) };
    case 'bulb': return { name: item, props: str({ lit: st.lit, powered: st.powered }) };
    case 'shulker_box': return { name: item, props: { facing: st.facing } };
    case 'crystal': return { name: st.of, props: str({ facing: st.facing, waterlogged: st.wet }) };
    case 'petals': return { name: st.of, props: { facing: st.facing, [st.of === 'leaf_litter' ? 'segment_amount' : 'flower_amount']: String(st.amount) } };
    case 'roots': return { name: 'mangrove_roots', props: str({ waterlogged: st.wet }) };
    case 'propagule': return { name: 'mangrove_propagule', props: str({ age: st.hanging ? st.age : 0, hanging: st.hanging, stage: st.hanging ? 0 : st.age, waterlogged: st.wet }) };
    case 'kelp': return st.part === 'plant' ? { name: 'kelp_plant', props: {} } : { name: 'kelp', props: { age: st.part === 'still' ? '25' : '0' } };
    case 'pickle': return { name: 'sea_pickle', props: str({ pickles: st.count, waterlogged: st.wet }) };
    case 'coral': return { name: item, props: str({ waterlogged: st.wet }) };
    case 'wall_coral': return { name: `${item.replace(/_fan$/, '')}_wall_fan`, props: str({ facing: st.facing, waterlogged: st.wet }) };
    case 'pale_carpet': return { name: 'pale_moss_carpet', props: str({ bottom: st.base, ...Object.fromEntries(['east', 'west', 'south', 'north'].map((d, i) => [d, ['none', 'low', 'tall'][Math.floor(st.sides / 3 ** i) % 3]])) }) };
    case 'hanging_moss': return { name: 'pale_hanging_moss', props: str({ tip: st.tip }) };
    case 'heart': return { name: 'creaking_heart', props: str({ axis: st.axis, creaking_heart_state: st.state, natural: st.grown }) };
    case 'shelf_mushroom': return { name: 'shelf_mushroom', props: str({ age: st.age, facing: st.facing }) };
    case 'spike': return { name: st.of, props: str({ thickness: st.part, vertical_direction: st.way, waterlogged: st.wet }) };
    case 'growth': return { name: st.of, props: str({ ...Object.fromEntries(['east', 'west', 'up', 'down', 'south', 'north'].map((d, i) => [d, !!(st.faces >> i & 1)])), waterlogged: st.wet }) };
    case 'cave_vines': return { name: st.part === 'plant' ? 'cave_vines_plant' : 'cave_vines', props: str({ ...(st.part === 'plant' ? {} : { age: st.part === 'still' ? 25 : 0 }), berries: st.berries }) };
    case 'dripleaf': return { name: 'big_dripleaf', props: str({ facing: st.facing, tilt: st.tilt, waterlogged: st.wet }) };
    case 'dripleaf_stem': return { name: 'big_dripleaf_stem', props: str({ facing: st.facing, waterlogged: st.wet }) };
    case 'small_dripleaf': return { name: 'small_dripleaf', props: str({ facing: st.facing, half: st.upper ? 'upper' : 'lower', waterlogged: st.wet }) };
    case 'hanging_roots': return { name: 'hanging_roots', props: str({ waterlogged: st.wet }) };
    case 'potent': return { name: item, props: { potent_sulfur_state: st.state } };
    case 'brittle': return { name: item, props: { age: String(st.age) } };
    case 'calibrated': return { name: item, props: str({ facing: st.facing, power: Math.max(0, st.power), sculk_sensor_phase: st.power > 0 ? 'active' : st.power < 0 ? 'cooldown' : 'inactive' }) };
    case 'skull': return st.on === 'wall' ? { name: `${st.skull}_wall_${/_head$/.test(item) ? 'head' : 'skull'}`, props: { facing: TURNED[st.turn] } } : { name: item, props: { rotation: String(st.turn) } };
    case 'pitcher': return { name: 'pitcher_crop', props: { age: String(st.age), half: st.upper ? 'upper' : 'lower' } };
    case 'full_cauldron': return { name: `${st.of}_cauldron`, props: st.of === 'lava' ? {} : { level: String(st.level) } };
    case 'candle_cake': return { name: `${st.colour ? `${st.colour}_` : ''}candle_cake`, props: str({ lit: st.lit }) };
    case 'glazed': return { name: item, props: { facing: st.facing } };
    case 'copper_lantern': return { name: item, props: str({ hanging: st.hanging }) };
    case 'rod': return { name: item, props: str({ facing: st.facing, powered: st.powered }) };
    case 'crafter': return { name: 'crafter', props: str({ crafting: st.crafting, orientation: st.front, triggered: st.triggered }) };
    case 'jigsaw': return { name: 'jigsaw', props: { orientation: st.front } };
    case 'lectern': return { name: item, props: str({ facing: st.facing, has_book: st.book, powered: st.powered }) };
    case 'books': return { name: item, props: str({ facing: st.facing, ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`slot_${i}_occupied`, !!(st.books >> i & 1)])) }) };
    case 'cocoa': return { name: 'cocoa', props: str({ age: st.age, facing: st.facing }) };
    case 'sculk_vein': return { name: 'sculk_vein', props: str({ ...Object.fromEntries(['down', 'east', 'north', 'south', 'up', 'west'].map((d) => [d, d === st.side])) }) };
    case 'statue': return { name: item, props: str({ copper_golem_pose: st.pose, facing: st.facing, waterlogged: st.wet }) };
    case 'coral_block': return { name: item, props: {} };
    default: { const { kind, ...props } = st as { kind: string }; void kind; return { name: item, props: str(props) }; }
  }
  const sh = SHAPE_STATE[id];
  if (sh) switch (sh.kind) {
    case 'slab': return { name: n.replace(/_(top|double)$/, ''), props: { type: sh.half } };
    case 'stairs': return { name: item, props: { facing: sh.facing, half: sh.half } };
    case 'gate': return { name: item, props: str({ facing: sh.facing, open: sh.open, powered: !!sh.powered }) };
    case 'trapdoor': return { name: item, props: str({ facing: sh.facing, half: sh.half, open: sh.open, powered: !!sh.powered }) };
    case 'button': return { name: item, props: str({ face: sh.face, facing: sh.facing, powered: sh.pressed }) };
    case 'plate': return { name: item, props: item.includes('weighted') ? { power: String(sh.power ?? (sh.pressed ? 1 : 0)) } : { powered: String(sh.pressed) } };
    default: return { name: n, props: {} };
  }
  const door = DOOR_STATE[id], chest = CHEST_STATE[id], bamboo = BAMBOO_STATE[id], egg = EGG_STATE[id], hive = HIVE_STATE[id], sign = SIGN_STATE[id], banner = BANNER_STATE[id], fire = CAMPFIRE_STATE[id], ghast = GHAST_STATE[id], stem = STEM_STATE[id];
  if (door) return { name: item, props: str({ facing: door.facing, half: door.half, hinge: door.hinge, open: door.open, powered: !!door.powered }) };
  if (chest) return { name: item, props: { facing: chest.facing, type: chest.type } };
  if (bamboo) return { name: 'bamboo', props: { age: bamboo.thick ? '1' : '0', leaves: bamboo.leaves, stage: bamboo.done ? '1' : '0' } };
  if (egg) return { name: 'turtle_egg', props: str({ eggs: egg.eggs, hatch: egg.hatch }) };
  if (hive) return { name: hive.kind, props: str({ facing: hive.facing, honey_level: hive.honey }) };
  if (sign) {
    const base = `${sign.wood}_${sign.on === 'wall' ? 'wall_' : ''}${sign.hanging ? 'hanging_' : ''}sign`;
    return { name: base, props: sign.on === 'wall' ? { facing: TURNED[sign.turn] } : { rotation: String(sign.turn), ...(sign.hanging ? { attached: String(!!sign.attached) } : {}) } };
  }
  if (banner) return banner.on === 'wall' ? { name: `${banner.colour}_wall_banner`, props: { facing: TURNED[banner.turn] } } : { name: `${banner.colour}_banner`, props: { rotation: String(banner.turn) } };
  if (fire) return { name: fire.soul ? 'soul_campfire' : 'campfire', props: str({ facing: fire.facing, lit: fire.lit }) };
  if (ghast) return { name: 'dried_ghast', props: str({ facing: ghast.facing, hydration: ghast.hydration, waterlogged: ghast.wet }) };
  if (stem) return stem.to ? { name: `attached_${stem.plant}_stem`, props: { facing: stem.to } } : { name: `${stem.plant}_stem`, props: { age: String(stem.age) } };
  if (FIRE_AGE[id] >= 0 && n.startsWith('fire')) return { name: 'fire', props: { age: String(FIRE_AGE[id]) } };
  for (const [re, f] of PATTERNS) { const m = n.match(re); if (m) return f(m); }
  const axis = n.match(/^(\w+)_([xz])$/);
  if (axis && AXIAL.has(axis[1])) return { name: axis[1], props: { axis: axis[2] } };
  if (AXIAL.has(n)) return { name: n, props: { axis: 'y' } };
  const turned = n.match(new RegExp(`^(\\w+)_(${DIR})$`));
  if (turned && TURNING.has(turned[1])) return { name: turned[1], props: { facing: turned[2] } };
  if (TURNING.has(n)) return { name: n, props: { facing: 'south' } };
  return { name: n, props: {} };
}
const plain = new Set(BLOCKS.map((b) => b.name.slice(b.name.indexOf(':') + 1)));
const AXIAL = new Set([...plain].filter((n) => plain.has(`${n}_x`) && plain.has(`${n}_z`)));
const TURNING = new Set([...plain].filter((n) => plain.has(`${n}_north`) && plain.has(`${n}_east`)));

const LOOKS: BlockLook[] = BLOCKS.map((b) => lookOf(b.id));
const KINDS = new Map<string, number[]>();
// (What only exists while something moves is nothing one can ask for.)
for (const b of BLOCKS) { const l = LOOKS[b.id]; if (l.name === 'moving_piston') continue; const a = KINDS.get(l.name); if (a) a.push(b.id); else KINDS.set(l.name, [b.id]); }
// (There is one kind of air.)
for (const n of ['cave_air', 'void_air']) KINDS.set(n, [0]);
/** What a block is in when nothing is said about it (vanilla defaultBlockState), where that is not the first one with its plain name. */
const USUAL: Record<string, string> = { facing: 'north', half: 'bottom', lit: 'false', powered: 'false', face: 'wall', enabled: 'true', persistent: 'false', shape: 'north_south', type: 'bottom' };
const DEFAULTS = new Map<string, number>();
for (const [name, ids] of KINDS) {
  // As close as possible to vanilla's default; torches burn, and hoppers and barrels keep their own way to face.
  const want = { ...USUAL, ...(/torch|campfire/.test(name) ? { lit: 'true' } : {}), ...(name === 'hopper' ? { facing: 'down' } : name === 'barrel' ? { facing: 'north' } : /shulker_box$|^end_rod$/.test(name) ? { facing: 'up' } : {}), ...(/door$|^tall_|fern|lilac|bush|peony|^(sunflower|pitcher_plant)$/.test(name) && !/trapdoor/.test(name) ? { half: 'lower' } : {}), ...(/chest$/.test(name) ? { type: 'single' } : name === 'piston_head' ? { type: 'normal' } : {}) } as Record<string, string>;
  let best = ids[0], most = -Infinity;
  for (const id of ids) {
    let n = 0;
    for (const [k, v] of Object.entries(LOOKS[id].props)) n += k in want ? (want[k] === v ? 1 : 0) : v === 'false' || v === '0' || v === 'none' || v === 'y' || (k === 'level' && v === '1') || (k === 'eggs' && v === '1') || (k === 'delay' && v === '1') || (k === 'part' && v === 'foot') || (k === 'hinge' && v === 'left') || v === 'compare' ? 1 : 0;
    if (n > most) { most = n; best = id; }
  }
  DEFAULTS.set(name, best);
}

/** What Java calls this block, and the state it is in. */
export const blockLook = (id: number): BlockLook => LOOKS[id];
export const blockTitle = (id: number): string => BLOCKS[id].displayName;
export const blockNames = (): Iterable<string> => KINDS.keys();
/** Every state of a kind of block. */
export const blocksCalled = (name: string): readonly number[] => KINDS.get(name) ?? [];
/** `minecraft:stone` and `stone[..]` as `stone`. */
export function defaultBlock(name: string): number | undefined { return DEFAULTS.get(name); }
/** The values each property of a kind of block can have. */
export function propertiesOf(name: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const id of blocksCalled(name)) for (const [k, v] of Object.entries(LOOKS[id].props)) { const a = out.get(k); if (!a) out.set(k, [v]); else if (!a.includes(v)) a.push(v); }
  return out;
}
/** The block of this kind with these properties, and otherwise in its usual state. */
export function blockWith(name: string, props: Record<string, string>): number | undefined {
  const start = DEFAULTS.get(name);
  if (start === undefined || !Object.keys(props).length) return start;
  const want = { ...LOOKS[start].props, ...props };
  let best: number | undefined, most = -1;
  for (const id of blocksCalled(name)) {
    const has = LOOKS[id].props;
    if (Object.entries(props).some(([k, v]) => has[k] !== v)) continue;
    let n = 0;
    for (const k in want) if (has[k] === want[k]) n++;
    if (n > most) { most = n; best = id; }
  }
  return best;
}
/** `oak_stairs[facing=east,half=top]` */
export function blockText(id: number): string {
  const { name, props } = LOOKS[id], list = Object.entries(props).map(([k, v]) => `${k}=${v}`);
  return list.length ? `${name}[${list.join(',')}]` : name;
}
