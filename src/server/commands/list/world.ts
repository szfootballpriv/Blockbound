import { bare } from '../../../commands/reader';
import { lay, say, type Value } from '../../../commands/rich';
import { SOURCES } from '../../../audio/categories';
import type { SoundName } from '../../../audio/names';
import { DIFFICULTIES, type Difficulty } from '../../../game/protocol';
import { GAME_RULES, RULE_NAMES, type RuleName } from '../../../game/gamerules';
import { MOBS, type MobType } from '../../../mobs/defs';
import { BIOMES } from '../../../world/biomes';
import { AIR, BLOCKS, SPAWNER } from '../../../world/blocks';
import { cleanLine } from '../../../world/blockData';
import { MAX_Y } from '../../../world/constants';
import { blockTitle, defaultBlock } from '../../../world/props';
import type { SavedBlockEntity } from '../../blockEntities';
import type { GameServer } from '../../GameServer';
import * as A from '../args';
import { title, type SpawnedThing } from '../beings';
import { slotsOf, stackOf, summon, type Nbt } from '../spawned';
import type { Source } from '../source';
import { a, command, fail, ok, w, whom, type C, type N } from './common';

// --- Rules, time and weather -------------------------------------------------------
function gamerule(): N {
  const out = command('gamerule');
  for (const n of RULE_NAMES) {
    const d = GAME_RULES[n] as { is: boolean | number; min?: number; max?: number; old?: string }, of = typeof d.is === 'boolean' ? A.bool : A.int(d.min, d.max);
    out.add(w(n).does((c) => { const v = c.source.commands.rules.get(n); ok(c, say(`Gamerule ${n} is currently set to: ${v}`), false); return Number(v); })
      .add(a<boolean | number>('value', of).does((c) => { const v = c.get<boolean | number>('value'); c.source.commands.rules.set(n, v); ok(c, say(`Gamerule ${n} is now set to: ${v}`)); return Number(v); })));
  }
  // The names they had before are understood, but not proposed.
  const old: A.A<RuleName> = { read: (r) => { const at = r.at, n = A.gamerule.read(r, null as unknown as Source); if (r.text.slice(at, r.at) === n) { r.at = at; throw r.error('Incorrect argument for command'); } return n; } };
  const tell = (c: C) => { const n = c.get<RuleName>('rule'), v = c.source.commands.rules.get(n); ok(c, say(`Gamerule ${n} is currently set to: ${v}`), false); return Number(v); };
  out.add(a('rule', old).does(tell).add(a('value', { read: (r) => (r.peek() === 't' || r.peek() === 'f' ? r.bool() : r.int()) }).does((c) => {
    const n = c.get<RuleName>('rule'), v = c.get<boolean | number>('value'), d = GAME_RULES[n] as { is: boolean | number; min?: number; max?: number };
    if (typeof v !== typeof d.is) fail(typeof d.is === 'boolean' ? `Invalid boolean, expected 'true' or 'false' but found '${v}'` : 'Expected integer');
    if (typeof v === 'number' && (v < d.min! || v > d.max!)) fail(v < d.min! ? `Integer must not be less than ${d.min}, found ${v}` : `Integer must not be more than ${d.max}, found ${v}`);
    c.source.commands.rules.set(n, v);
    ok(c, say(`Gamerule ${n} is now set to: ${v}`));
    return Number(v);
  })));
  return out;
}
const clockOf = (c: C) => c.source.commands.main.sim.time;
const setTime = (c: C, t: number): number => { const day = clockOf(c).day; c.source.commands.main.setDayTime(day - (day % 24000) + t + (t < day % 24000 ? 24000 : 0)); ok(c, say(`Set the time to ${t}`)); return t; };
const TIMES: Record<string, number> = { day: 1000, noon: 6000, night: 13000, midnight: 18000 };
const time = (): N => command('time',
  w('set').add(...Object.entries(TIMES).map(([k, t]) => w(k).does((c) => setTime(c, t))), a('time', A.time()).does((c) => { const t = c.get<number>('time'); c.source.commands.main.setDayTime(t); ok(c, say(`Set the time to ${t}`)); return t % 24000; })),
  w('add').add(a('time', A.time()).does((c) => { const t = clockOf(c).day + c.get<number>('time'); c.source.commands.main.setDayTime(t); ok(c, say(`Set the time to ${t % 24000}`)); return t % 24000; })),
  w('query').add(...(['daytime', 'gametime', 'day'] as const).map((k) => w(k).does((c) => { const { day, game } = clockOf(c), v = k === 'daytime' ? day % 24000 : k === 'gametime' ? game : Math.floor(day / 24000); ok(c, say(`The time is ${v}`), false); return v % 2147483647; }))));
/** Without a time given it goes on for as long as such weather does (vanilla WeatherCommand). */
const WEATHER: Record<'clear' | 'rain' | 'thunder', { least: number; most: number; said: string }> = {
  clear: { least: 12000, most: 180000, said: 'Set the weather to clear' }, rain: { least: 12000, most: 24000, said: 'Set the weather to rain' }, thunder: { least: 3600, most: 15600, said: 'Set the weather to rain & thunder' },
};
const weather = (): N => command('weather', ...(['clear', 'rain', 'thunder'] as const).map((k) => {
  const set = (c: C) => { const { least, most, said } = WEATHER[k], { main } = c.source.commands, t = c.has('duration') ? c.get<number>('duration') : least + Math.floor(main.rand() * (most - least)); main.sim.setWeather(k, Math.max(1, t)); ok(c, say(said)); return t; };
  return w(k).does(set).add(a('duration', A.time(1)).does(set));
}));
const difficulty = (): N => command('difficulty').does((c) => { const d = c.source.server.difficulty; ok(c, say(`The difficulty is ${title(d)}`), false); return DIFFICULTIES.indexOf(d); }).add(...DIFFICULTIES.map((d: Difficulty) => w(d).does((c) => {
  const s = c.source.commands.main;
  if (s.difficulty === d) fail(`The difficulty did not change; it is already set to ${d}`);
  if (!s.setDifficulty(d)) fail('The difficulty of this world is locked');
  ok(c, say(`The difficulty has been set to ${title(d)}`));
  return 0;
})));

// --- Blocks --------------------------------------------------------------------------
/** What a new block is to hold (vanilla block entity data); what nothing here knows is said, not passed over. */
export function fillIn(s: GameServer, { x, y, z }: A.Cell, nbt: Nbt): void {
  const e = s.blockEntities, kept = e.keptAt(x, y, z), id = s.world.getBlock(x, y, z), cmd = e.commandAt(x, y, z);
  for (const [k, v] of Object.entries(nbt)) {
    const bad = (): never => fail(`Nothing is known of '${k}' for ${blockTitle(id)}`);
    if (['id', 'x', 'y', 'z', 'keepPacked'].includes(k)) continue;
    if (cmd && cmd.tell(k, v)) continue;
    if (k === 'Items') {
      const box = s.containerNear(x, y, z);
      if (kept && (kept.data.kind === 'shelf' || kept.data.kind === 'campfire')) kept.data.items = slotsOf(v, kept.data.items.length);
      else if (box) { slotsOf(v, e.chests.get(`${x},${y},${z}`)?.items.length ?? box.size).forEach((o, i) => { const c = e.chests.get(`${x},${y},${z}`); if (c) c.items[i] = o; else box.set(i, o); }); box.changed(); } else bad();
    } else if (k === 'front_text' || k === 'back_text') {
      if (kept?.data.kind !== 'sign' || !v || typeof v !== 'object') return bad();
      const t = v as { [k: string]: Value }, side = kept.data[k === 'front_text' ? 'front' : 'back'], m = Array.isArray(t.messages) ? t.messages : [];
      side.lines = [0, 1, 2, 3].map((i) => cleanLine(m[i] === undefined ? '' : A.plainText(m[i], s.commands.fill(blockSource(s, x, y, z)))));
      if (typeof t.color === 'string') side.colour = t.color;
      if (t.has_glowing_text) side.glow = true;
    } else if (k === 'is_waxed' && kept?.data.kind === 'sign') { if (v) kept.data.waxed = true; } else if (k === 'RecordItem' && kept?.data.kind === 'jukebox') kept.data.disc = stackOf(v);
    else if (k === 'patterns' && kept?.data.kind === 'banner' && Array.isArray(v)) kept.data.patterns = v.map((p) => { const q = p as { [k: string]: Value }; return [bare(String(q.pattern)), String(q.color)] as [string, string]; });
    else if (k === 'SpawnData' && id === SPAWNER) {
      const mob = bare(String((((v as { entity?: Value })?.entity ?? {}) as { id?: Value }).id ?? '')), sp = e.spawners.get(`${x},${y},${z}`);
      if (!sp || !Object.hasOwn(MOBS, mob)) return bad();
      sp.set(mob as MobType);
    } else if (k === 'Delay' && id === SPAWNER && typeof v === 'number') { const sp = e.spawners.get(`${x},${y},${z}`); if (sp) sp.delay = Math.max(0, v); } else bad();
  }
  if (kept) e.changed(kept);
  if (cmd) s.commandBlocks.woken(x, y, z);
  e.markDirty({ x, z });
}
const blockSource = (s: GameServer, x: number, y: number, z: number): Source => s.commands.at(s, null, '@', x + 0.5, y + 0.5, z + 0.5);

/** One block, whatever was there; `loud`: what was there is broken and leaves what it leaves. True when anything is different. */
export function put(s: GameServer, c: A.Cell, b: A.BlockIs, loud = false): boolean {
  const { x, y, z } = c, was = s.world.getBlock(x, y, z);
  if (was === b.id && !b.data) return false;
  if (loud && was !== AIR) s.wreck(x, y, z); else s.blockEntities.forget(x, y, z);
  s.blockEntities.boxes = 'none';
  if (s.world.getBlock(x, y, z) !== b.id) s.setQuietly(x, y, z, b.id);
  s.blockEntities.boxes = 'keep';
  if (b.data) fillIn(s, c, b.data);
  return true;
}
function setblock(mode: 'replace' | 'destroy' | 'keep') {
  return (c: C): number => {
    const p = c.get<A.CellAt>('pos').at(c.source), b = c.get<A.BlockIs>('block'), s = c.source.server;
    if (mode === 'keep' && s.world.getBlock(p.x, p.y, p.z) !== AIR) fail('Could not set the block');
    if (!put(s, p, b, mode === 'destroy')) fail('Could not set the block');
    ok(c, say(`Changed the block at ${p.x}, ${p.y}, ${p.z}`));
    return 1;
  };
}
interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
const boxOf = (p: A.Cell, q: A.Cell): Box => ({ x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), z0: Math.min(p.z, q.z), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y), z1: Math.max(p.z, q.z) });
function sized(c: C, b: Box): number {
  const n = (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) * (b.z1 - b.z0 + 1), most = c.source.commands.rules.get('max_block_modifications');
  if (n > most) fail(`Too many blocks in the specified area (maximum ${most}, specified ${n})`);
  return n;
}
function loaded(s: GameServer, b: Box): void { for (let x = b.x0 >> 4; x <= b.x1 >> 4; x++) for (let z = b.z0 >> 4; z <= b.z1 >> 4; z++) if (!s.world.getChunk(x, z)) fail('That position is not loaded'); }
function fill(mode: 'replace' | 'destroy' | 'keep' | 'hollow' | 'outline') {
  return (c: C): number => {
    const box = boxOf(c.get<A.CellAt>('from').at(c.source), c.get<A.CellAt>('to').at(c.source)), b = c.get<A.BlockIs>('block'), test = c.has('filter') ? c.get<A.BlockTest>('filter') : null, s = c.source.server;
    sized(c, box); loaded(s, box);
    let n = 0;
    s.together(() => { for (let y = box.y0; y <= box.y1; y++) for (let z = box.z0; z <= box.z1; z++) for (let x = box.x0; x <= box.x1; x++) {
      const edge = x === box.x0 || x === box.x1 || y === box.y0 || y === box.y1 || z === box.z0 || z === box.z1, was = s.world.getBlock(x, y, z);
      if (mode === 'keep' ? was !== AIR : mode === 'outline' && !edge) continue;
      if (test && !test.fits(was)) continue;
      if (put(s, { x, y, z }, mode === 'hollow' && !edge ? { id: AIR } : b, mode === 'destroy')) n++;
    } });
    if (!n) fail('No blocks were filled');
    ok(c, say(`Successfully filled ${n} block(s)`));
    return n;
  };
}
function clone(how: 'replace' | 'masked' | 'filtered', way: 'normal' | 'force' | 'move') {
  return (c: C): number => {
    const src = boxOf(c.get<A.CellAt>('begin').at(c.source), c.get<A.CellAt>('end').at(c.source)), d = c.get<A.CellAt>('destination').at(c.source), s = c.source.server, test = how === 'filtered' ? c.get<A.BlockTest>('filter') : null;
    const dx = d.x - src.x0, dy = d.y - src.y0, dz = d.z - src.z0, dst: Box = { x0: d.x, y0: d.y, z0: d.z, x1: src.x1 + dx, y1: src.y1 + dy, z1: src.z1 + dz };
    if (way === 'normal' && dst.x0 <= src.x1 && dst.x1 >= src.x0 && dst.y0 <= src.y1 && dst.y1 >= src.y0 && dst.z0 <= src.z1 && dst.z1 >= src.z0) fail('The source and destination areas cannot overlap');
    sized(c, src); loaded(s, src); loaded(s, dst);
    if (dst.y0 < s.world.minY || dst.y1 >= MAX_Y) fail('That position is out of this world!');
    const cells: { x: number; y: number; z: number; id: number; kept: SavedBlockEntity | null }[] = [];
    for (let y = src.y0; y <= src.y1; y++) for (let z = src.z0; z <= src.z1; z++) for (let x = src.x0; x <= src.x1; x++) {
      const id = s.world.getBlock(x, y, z);
      if (how === 'masked' ? id === AIR : test && !test.fits(id)) continue;
      cells.push({ x, y, z, id, kept: s.blockEntities.savedAt(x, y, z) });
    }
    let n = 0;
    s.together(() => {
      if (way === 'move') for (const o of cells) put(s, o, { id: AIR });
      for (const o of cells) {
        const x = o.x + dx, y = o.y + dy, z = o.z + dz;
        if (s.world.getBlock(x, y, z) === o.id && !o.kept) continue;
        put(s, { x, y, z }, { id: o.id });
        if (o.kept) s.blockEntities.putAt(x, y, z, o.kept);
        n++;
      }
    });
    if (!n) fail('No blocks were cloned');
    ok(c, say(`Successfully cloned ${n} block(s)`));
    return n;
  };
}
const cloneWays = (at: N, how: 'replace' | 'masked' | 'filtered'): N => at.does(clone(how, 'normal')).add(w('force').does(clone(how, 'force')), w('move').does(clone(how, 'move')), w('normal').does(clone(how, 'normal')));

// --- Creatures, sounds and sparks -----------------------------------------------------
function call(c: C): number {
  const type = c.get<MobType | SpawnedThing>('entity'), s = c.source, p = c.has('pos') ? c.get<A.Place>('pos').at(s) : s;
  if (Math.abs(p.x) > 3e7 || Math.abs(p.z) > 3e7 || Math.abs(p.y) > 2e7) fail('Invalid position for summon');
  const b = summon(s.server, type, p.x, p.y, p.z, c.has('nbt') ? c.get<Nbt>('nbt') : {}, s.server.rand() * Math.PI * 2);
  ok(c, lay`Summoned new ${b?.rich ?? 'Lightning Bolt'}`);
  return 1;
}
const SOURCE_NAMES = Object.keys(SOURCES), sourceArg = A.one(SOURCE_NAMES, (s) => `Unknown sound source '${s}'`);
function playsound(c: C): number {
  const name = c.get<SoundName>('sound'), s = c.source, t = c.has('targets') ? c.get<A.Who>('targets').all(s) : s.being?.player ? [s.being] : fail('A player is required to run this command here'), p = c.has('pos') ? c.get<A.Place>('pos').at(s) : s;
  const volume = c.has('volume') ? c.get<number>('volume') : 1, pitch = c.has('pitch') ? c.get<number>('pitch') : 1, least = c.has('minVolume') ? c.get<number>('minVolume') : 0, reach = Math.max(1, volume) * 16, category = c.has('source') ? SOURCES[c.get<string>('source')] : undefined;
  if (!s.commands.sounds().includes(name)) fail(`There is no sound '${name}'`);
  let n = 0;
  for (const b of t) {
    const q = b.player!, far = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z);
    let at = { x: p.x, y: p.y, z: p.z }, loud = volume;
    // Who is too far off hears it from nearby, as loud as it is to be at least.
    if (far > reach) { if (least <= 0) continue; const k = 2 / far; at = { x: b.x + (p.x - b.x) * k, y: b.y + (p.y - b.y) * k, z: b.z + (p.z - b.z) * k }; loud = least; }
    q.send({ t: 'sound', name, ...at, volume: Math.min(loud, 16), pitch, ...(category ? { category } : {}) });
    n++;
  }
  if (!n) fail('The sound is too far away to be heard');
  ok(c, lay`Played sound ${name} to ${whom(t)}`);
  return n;
}
function stopsound(c: C): number {
  const t = c.get<A.Who>('targets').all(c.source), source = c.has('source') ? c.get<string>('source') : c.has('any') ? '*' : undefined, name = c.has('sound') ? c.get<SoundName>('sound') : undefined, one = source && source !== '*' ? source : undefined;
  for (const b of t) b.player!.send({ t: 'stopSound', ...(one ? { source: one } : {}), ...(name ? { name } : {}) });
  ok(c, say(one ? name ? `Stopped sound '${name}' on source '${one}'` : `Stopped all '${one}' sounds` : name ? `Stopped sound '${name}'` : 'Stopped all sounds'));
  return t.length;
}
export const PARTICLES = ['ash', 'angry_villager', 'block', 'bubble', 'cloud', 'crimson_spore', 'crit', 'damage_indicator', 'dripping_honey', 'dust', 'effect', 'enchant', 'enchanted_hit', 'explosion', 'explosion_emitter', 'flame', 'happy_villager', 'heart', 'large_smoke', 'lava', 'note', 'poof', 'portal', 'smoke', 'soul', 'soul_fire_flame', 'splash', 'sweep_attack', 'warped_spore', 'white_ash'] as const;
export interface Spark { kind: string; block?: string; colour?: string; scale?: number }
/** `flame`, `block{block_state:"stone"}` or `dust{color:[1,0,0],scale:1}`. */
const particleArg: A.A<Spark> = {
  read: (r) => {
    const at = r.at, kind = r.id(), more = r.peek() === '{' ? A.compound.read(r, null as unknown as Source) : {};
    if (!(PARTICLES as readonly string[]).includes(kind)) { r.at = at; throw r.error(`Unknown particle: ${kind}`); }
    if (kind === 'block') { const v = more.block_state, name = v && typeof v === 'object' && !Array.isArray(v) ? v.Name : v; if (name === undefined) { r.at = at; throw r.error('Which block? block{block_state:"stone"}'); } const b = defaultBlock(bare(String(name))); if (b === undefined) { r.at = at; throw r.error(`Unknown block type '${String(name)}'`); } return { kind, block: BLOCKS[b].name }; }
    if (kind === 'dust') { const v = more.color, rgb = Array.isArray(v) ? v.map((o) => Math.max(0, Math.min(255, Math.round(Number(o) * 255)))) : typeof v === 'number' ? [v >> 16 & 255, v >> 8 & 255, v & 255] : [255, 0, 0]; return { kind, colour: `#${rgb.map((o) => o.toString(16).padStart(2, '0')).join('')}`, scale: typeof more.scale === 'number' ? Math.max(0.01, Math.min(4, more.scale)) : 1 }; }
    return { kind };
  },
  suggest: () => PARTICLES,
};
function particle(c: C): number {
  const p = c.get<Spark>('name'), s = c.source, at = c.has('pos') ? c.get<A.Place>('pos').at(s) : s, d = c.has('delta') ? c.get<A.Place>('delta').at({ ...s, x: 0, y: 0, z: 0 }) : { x: 0, y: 0, z: 0 }, speed = c.has('speed') ? c.get<number>('speed') : 0, count = c.has('count') ? c.get<number>('count') : c.has('delta') ? 0 : 1, force = c.has('force');
  const t = c.has('viewers') ? c.get<A.Who>('viewers').all(s) : [...s.server.players.values()].map((q) => ({ player: q, x: q.x, y: q.y, z: q.z }));
  let n = 0;
  for (const b of t) {
    if (Math.hypot(b.x - at.x, b.y - at.y, b.z - at.z) > (force ? 512 : 32)) continue;
    b.player!.send({ t: 'particle', kind: p.kind, x: at.x, y: at.y, z: at.z, dx: d.x, dy: d.y, dz: d.z, speed, count: Math.min(16384, count), ...(p.block ? { block: p.block } : {}), ...(p.colour ? { colour: p.colour, scale: p.scale } : {}) });
    n++;
  }
  if (!n) fail('The particle was not visible for anybody');
  ok(c, say(`Displaying particle ${p.kind}`));
  return n;
}

// --- Where things are -----------------------------------------------------------------
export const STRUCTURES: Record<string, { in: string; name: string }> = { fortress: { in: 'the_nether', name: 'fortress' }, bastion_remnant: { in: 'the_nether', name: 'bastion' }, ruined_portal: { in: 'overworld', name: 'ruin' },
  village: { in: 'overworld', name: 'village' },
  village_plains: { in: 'overworld', name: 'village:plains' },
  village_desert: { in: 'overworld', name: 'village:desert' },
  village_savanna: { in: 'overworld', name: 'village:savanna' },
  village_snowy: { in: 'overworld', name: 'village:snowy' },
  village_taiga: { in: 'overworld', name: 'village:taiga' },
  pillager_outpost: { in: 'overworld', name: 'pillager_outpost' },
  mansion: { in: 'overworld', name: 'mansion' },
  monument: { in: 'overworld', name: 'ocean_monument' },
  desert_pyramid: { in: 'overworld', name: 'desert_pyramid' },
  jungle_pyramid: { in: 'overworld', name: 'jungle_temple' },
  swamp_hut: { in: 'overworld', name: 'witch_hut' },
  igloo: { in: 'overworld', name: 'igloo' },
  ocean_ruin_cold: { in: 'overworld', name: 'ocean_ruin:cold' },
  ocean_ruin_warm: { in: 'overworld', name: 'ocean_ruin:warm' },
  shipwreck: { in: 'overworld', name: 'shipwreck' },
  shipwreck_beached: { in: 'overworld', name: 'shipwreck:beached' },
  buried_treasure: { in: 'overworld', name: 'buried_treasure' },
  mineshaft: { in: 'overworld', name: 'mineshaft' },
  mineshaft_mesa: { in: 'overworld', name: 'mineshaft:mesa' },
  dungeon: { in: 'overworld', name: 'dungeon' },
  old_vault: { in: 'overworld', name: 'old_vault' },
  fossil: { in: 'overworld', name: 'fossil' },
  trail_ruins: { in: 'overworld', name: 'trail_ruins' },
  stronghold: { in: 'overworld', name: 'stronghold' },
  ancient_city: { in: 'overworld', name: 'ancient_city' },
  trial_chambers: { in: 'overworld', name: 'trial_chambers' },
  end_city: { in: 'the_end', name: 'end_city' },
};
const structure = A.one(Object.keys(STRUCTURES), (s) => `There is no structure with type "${s}"`), REACH = 6400, STEP = 32;
/** Look for it bit by bit, so that nobody else has to wait; the answer comes when it is found. */
function locate(c: C, what: string, isBiome: boolean): number {
  const s = c.source, { server } = s, dim = server.world.dimension.id, x0 = Math.floor(s.x), z0 = Math.floor(s.z), { seed, version, explored } = server.land;
  const missing = () => `Could not find a ${isBiome ? 'biome' : 'structure'} of type "${what}"${isBiome ? '' : ' nearby'}${isBiome ? ' within reasonable distance' : ''}`;
  if (version === undefined || (!isBiome && STRUCTURES[what].in !== bare(dim))) return fail(missing());
  const found = (x: number, y: number | null, z: number) => {
    const far = Math.floor(Math.hypot(x - x0, z - z0));
    ok(c, [{ s: `The nearest ${what} is at ` }, { s: `[${x}, ${y ?? '~'}, ${z}]`, c: '#55FF55', fill: `/tp @s ${x} ${y ?? '~'} ${z}`, tip: 'Click to teleport' }, { s: ` (${far} blocks away)` }]);
  };
  const lost = () => s.out?.([{ s: missing(), c: '#FF5555' }], 'bad');
  void import('../locating').then(({ searchBiome, searchStructure }) => {
    const search = isBiome ? searchBiome(dim, { seed, version, explored }, BIOMES.find((b) => bare(b.name) === what)!.id, x0, z0, REACH, STEP) : searchStructure(dim, { seed, version, explored }, STRUCTURES[what].name, x0, z0);
    s.commands.later((function* () { for (;;) { const r = search.next(); if (r.done) { if (r.value) found(...r.value); else lost(); return; } yield; } })());
  }).catch((e) => { console.error(e); lost(); });
  return 1;
}

export const WORLD_COMMANDS = (): N[] => [
  gamerule(), time(), weather(), difficulty(),
  command('seed').does((c) => { const s = String(c.source.commands.main.land.seed); ok(c, [{ s: 'Seed: [' }, { s, c: '#55FF55', fill: s, tip: 'Click to copy to the chat' }, { s: ']' }], false); return Number(s) | 0; }),
  command('setworldspawn').does(worldspawn).add(a('pos', A.blockPos).does(worldspawn)),
  command('setblock', a('pos', A.blockPos).add(a('block', A.block).does(setblock('replace')).add(w('destroy').does(setblock('destroy')), w('keep').does(setblock('keep')), w('replace').does(setblock('replace'))))),
  command('fill', a('from', A.blockPos).add(a('to', A.blockPos).add(a('block', A.block).does(fill('replace')).add(
    w('destroy').does(fill('destroy')), w('hollow').does(fill('hollow')), w('keep').does(fill('keep')), w('outline').does(fill('outline')),
    w('replace').does(fill('replace')).add(a('filter', A.blockTest).does(fill('replace')).add(w('destroy').does(fill('destroy')), w('hollow').does(fill('hollow')), w('outline').does(fill('outline')))))))),
  command('clone', a('begin', A.blockPos).add(a('end', A.blockPos).add(cloneWays(a('destination', A.blockPos), 'replace').add(
    cloneWays(w('replace'), 'replace'), cloneWays(w('masked'), 'masked'), w('filtered').add(cloneWays(a('filter', A.blockTest), 'filtered')))))),
  command('summon', a('entity', A.mobType).does(call).add(a('pos', A.vec3()).does(call).add(a('nbt', A.compound).does(call)))),
  command('playsound', a('sound', A.sound).does(playsound).add(a('source', sourceArg).does(playsound).add(a('targets', A.entities({ players: true })).does(playsound).add(a('pos', A.vec3()).does(playsound).add(a('volume', A.float(0)).does(playsound).add(a('pitch', A.float(0, 2)).does(playsound).add(a('minVolume', A.float(0, 1)).does(playsound)))))))),
  command('stopsound', a('targets', A.entities({ players: true })).does(stopsound).add(
    a('any', A.one(['*'] as const, (s) => `Unknown sound source '${s}'`)).does(stopsound).add(a('sound', A.sound).does(stopsound)),
    a('source', sourceArg).does(stopsound).add(a('sound', A.sound).does(stopsound)))),
  command('particle', a('name', particleArg).does(particle).add(a('pos', A.vec3()).does(particle).add(a('delta', A.vec3(false)).add(a('speed', A.float(0)).add(a('count', A.int(0)).does(particle).add(...(['force', 'normal'] as const).map((k) => a(k, A.one([k], (s) => `Incorrect argument '${s}'`)).does(particle).add(a('viewers', A.entities({ players: true })).does(particle))))))))),
  command('locate',
    w('structure').add(a('structure', structure).does((c) => locate(c, c.get('structure'), false))),
    w('biome').add(a('biome', A.biome).does((c) => locate(c, c.get('biome'), true)))),
];
function worldspawn(c: C): number {
  const s = c.source, { main } = s.commands, p = c.has('pos') ? c.get<A.CellAt>('pos').loose(s) : { x: Math.floor(s.x), y: Math.floor(s.y), z: Math.floor(s.z) };
  if (s.server !== main) fail('Can only set the world spawn for overworld');
  main.setSpawn(p.x + 0.5, p.y, p.z + 0.5);
  ok(c, say(`Set the world spawn point to ${p.x}, ${p.y}, ${p.z}`));
  return 1;
}
