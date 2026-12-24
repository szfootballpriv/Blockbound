import { bare } from '../../../commands/reader';
import { lay, plain, say, type Rich } from '../../../commands/rich';
import { allUsages } from '../../../commands/tree';
import type { MobType } from '../../../mobs/defs';
import { biomeById } from '../../../world/biomes';
import { AIR, FLUID_KIND, IS_SOLID } from '../../../world/blocks';
import { blockLook } from '../../../world/props';
import { MAX_Y } from '../../../world/constants';
import type { GameServer } from '../../GameServer';
import * as A from '../args';
import { Being, type SpawnedThing } from '../beings';
import { CRITERIA, type Criterion } from '../scoreboard';
import { within, type Span } from '../selectors';
import { change, ourPitch, ourYaw, type Source } from '../source';
import { summon } from '../spawned';
import { a, command, fail, ok, w, type C, type N } from './common';
import { eye, towards } from './players';

// --- Execute ---------------------------------------------------------------------------
type Look = (c: C) => number;
const isAt = (b: Being): Partial<Source> => ({ server: b.server, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch });
const being = (b: Being): Partial<Source> => ({ being: b, name: b.name });
const dimensionOf = (c: C, name: string): GameServer => { const d = c.get<string>(name); for (const s of c.source.commands.servers()) if (bare(s.world.dimension.id) === d) return s; return fail(`There is no ${d} here`); };
const HEIGHTS: Record<string, (id: number, name: string) => boolean> = {
  world_surface: (id) => id !== AIR, motion_blocking: (id) => IS_SOLID[id] === 1 || FLUID_KIND[id] !== 0, motion_blocking_no_leaves: (id, n) => (IS_SOLID[id] === 1 || FLUID_KIND[id] !== 0) && !n.endsWith('_leaves'), ocean_floor: (id) => IS_SOLID[id] === 1,
};
/** Whoever stands in some way to somebody (vanilla ExecuteCommand's relations). */
const RELATIONS: Record<string, (b: Being) => Being[]> = {
  attacker: (b) => { const m = b.mob, s = b.server, by = m?.lastHurtBy ?? null; return one(s, typeof by === 'string' ? s.players.get(by.replace(/^player:/, '')) ?? s.mobs.mobs.get(Number(by.replace(/^mob:/, ''))) : typeof by === 'number' ? s.mobs.mobs.get(by) : null); },
  controller: (b) => { const m = b.mob; return m ? one(b.server, m.riders.length ? b.server.players.get(m.riders[0]) : m.controller) : []; },
  leasher: (b) => { const m = b.mob; return m ? one(b.server, m.leashMob ?? (m.leash && 'holder' in m.leash ? b.server.players.get(String((m.leash as { holder?: string }).holder)) : null)) : []; },
  origin: (b) => { const o = b.thing && 'owner' in b.thing ? b.thing.owner : null; return one(b.server, typeof o === 'string' ? b.server.players.get(o) : typeof o === 'number' ? b.server.mobs.mobs.get(o) : null); },
  owner: (b) => (b.mob?.owner ? one(b.server, b.server.players.get(b.mob.owner)) : []),
  passengers: (b) => { const m = b.mob; return m ? [...m.riders.flatMap((id) => one(b.server, b.server.players.get(id))), ...m.passengers.map((p) => new Being(b.server, p))] : []; },
  target: (b) => { const t = b.mob?.target ?? null; return t === null ? [] : one(b.server, b.server.players.get(String(t)) ?? b.server.mobs.mobs.get(Number(String(t).replace(/^mob:/, '')))); },
  vehicle: (b) => one(b.server, b.player ? b.server.mounted(b.player) : b.mob?.vehicle),
};
const one = (s: GameServer, b: Being['body'] | null | undefined): Being[] => (b ? [new Being(s, b)] : []);

const COMPARE: Record<string, (p: number, q: number) => boolean> = { '<': (p, q) => p < q, '<=': (p, q) => p <= q, '=': (p, q) => p === q, '>=': (p, q) => p >= q, '>': (p, q) => p > q };
const objectiveCalled = (c: C, name: string) => { const n = c.get<string>(name); return c.source.commands.scores.objective(n) ?? fail(`Unknown scoreboard objective '${n}'`); };
const MOST_COMPARED = 32768;
function sameBlocks(c: C, masked: boolean): number {
  const p = c.get<A.CellAt>('start').at(c.source), q = c.get<A.CellAt>('end').at(c.source), d = c.get<A.CellAt>('destination').at(c.source), s = c.source.server, x0 = Math.min(p.x, q.x), y0 = Math.min(p.y, q.y), z0 = Math.min(p.z, q.z), nx = Math.abs(p.x - q.x) + 1, ny = Math.abs(p.y - q.y) + 1, nz = Math.abs(p.z - q.z) + 1;
  if (nx * ny * nz > MOST_COMPARED) fail(`Too many blocks in the specified area (maximum ${MOST_COMPARED}, specified ${nx * ny * nz})`);
  let n = 0;
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const id = s.world.getBlock(x0 + x, y0 + y, z0 + z);
    if (masked && id === AIR) continue;
    if (s.world.getBlock(d.x + x, d.y + y, d.z + z) !== id || JSON.stringify(bareKept(s, x0 + x, y0 + y, z0 + z)) !== JSON.stringify(bareKept(s, d.x + x, d.y + y, d.z + z))) return -1;
    n++;
  }
  return n;
}
const bareKept = (s: GameServer, x: number, y: number, z: number): unknown => { const k = s.blockEntities.savedAt(x, y, z) as Record<string, unknown> | null; if (!k) return null; const { x: _x, y: _y, z: _z, ...rest } = k; return rest; };

/** What can be asked: the words of it, ending in the node that asks. `count`: how many there are, not only whether. */
function questions(end: (n: N, look: Look, count: boolean) => N): N[] {
  const yes = (look: (c: C) => boolean): Look => (c) => (look(c) ? 1 : 0), score = (n: string) => (c: C) => { const o = objectiveCalled(c, `${n}Objective`), k = c.get<A.Holders>(n).all(c.source)[0].key; return c.source.commands.scores.get(k, o.name); };
  return [
    w('block').add(a('pos', A.blockPos).add(end(a('block', A.blockTest), yes((c) => { const p = c.get<A.CellAt>('pos').at(c.source), t = c.get<A.BlockTest>('block'), s = c.source.server; return t.fits(s.world.getBlock(p.x, p.y, p.z)) && (!t.data || holds(s, p, t.data)); }), false))),
    w('blocks').add(a('start', A.blockPos).add(a('end', A.blockPos).add(a('destination', A.blockPos).add(...(['all', 'masked'] as const).map((k) => end(w(k), (c) => Math.max(0, sameBlocks(c, k === 'masked')), true)))))),
    w('entity').add(end(a('entities', A.entities()), (c) => c.get<A.Who>('entities').any(c.source).length, true)),
    w('score').add(a('target', A.holders(false)).add(a('targetObjective', A.objective).add(
      ...Object.keys(COMPARE).map((k) => w(k).add(a('source', A.holders(false)).add(end(a('sourceObjective', A.objective), yes((c) => { const p = score('target')(c), q = score('source')(c); return p !== undefined && q !== undefined && COMPARE[k](p, q); }), false)))),
      w('matches').add(end(a('range', A.span(true)), yes((c) => { const p = score('target')(c); return p !== undefined && within(c.get<Span>('range'), p); }), false))))),
    w('biome').add(a('pos', A.blockPos).add(end(a('biome', A.biome), yes((c) => { const p = c.get<A.CellAt>('pos').at(c.source), k = c.source.server.world.getChunk(p.x >> 4, p.z >> 4)!; return bare(biomeById(k.getBiome(p.x & 15, p.z & 15)).name) === c.get('biome'); }), false))),
    w('dimension').add(end(a('dimension', A.dimension), yes((c) => dimensionOf(c, 'dimension') === c.source.server), false)),
    w('loaded').add(end(a('pos', A.blockPos), yes((c) => { const p = c.get<A.CellAt>('pos').loose(c.source); return c.source.server.world.isLoadedAt(p.x, p.z); }), false)),
    w('items').add(w('entity').add(a('entities', A.entities()).add(a('slots', A.one(['*', 'hotbar.*', 'inventory.*', 'armor.*', 'weapon', 'weapon.*', 'weapon.mainhand', 'weapon.offhand'], (s) => `Unknown slot '${s}'`)).add(end(a('item', A.itemTest), (c) => {
      const t = c.get<A.ItemTest>('item'), k = c.get<string>('slots');
      return c.get<A.Who>('entities').any(c.source).reduce((n, b) => n + heldBy(b, k).reduce((m, s) => m + (s && t.fits(s) ? s.count : 0), 0), 0);
    }, true)))), w('block').add(a('pos', A.blockPos).add(a('slots', A.one(['container.*'], (s) => `Unknown slot '${s}'`)).add(end(a('item', A.itemTest), (c) => {
      const p = c.get<A.CellAt>('pos').at(c.source), box = c.source.server.containerNear(p.x, p.y, p.z), t = c.get<A.ItemTest>('item');
      let n = 0;
      for (let i = 0; box && i < box.size; i++) { const s = box.get(i); if (s && t.fits(s)) n += s.count; }
      return n;
    }, true))))),
  ];
}
function heldBy(b: Being, slots: string) {
  const { player: p, mob: m } = b;
  if (m) return m.hold ? m.hold.items : slots === 'weapon' || slots === 'weapon.mainhand' ? [m.equipment.mainhand ?? null] : Object.values(m.equipment);
  if (!p) return b.thing?.kind === 'item' ? [b.thing.stack] : [];
  const i = p.inventory;
  switch (slots) {
    case 'hotbar.*': return i.slots.slice(0, 9);
    case 'inventory.*': return i.slots.slice(9);
    case 'armor.*': return i.armor;
    case 'weapon': case 'weapon.mainhand': return [i.selectedStack()];
    case 'weapon.offhand': return [i.offhand];
    case 'weapon.*': return [i.selectedStack(), i.offhand];
    default: return [...i.slots, ...i.armor, i.offhand];
  }
}
/** Does a block keep all that is asked for? */
function holds(s: GameServer, p: A.Cell, want: { [k: string]: unknown }): boolean {
  const cmd = s.blockEntities.commandAt(p.x, p.y, p.z), box = s.containerNear(p.x, p.y, p.z);
  return Object.entries(want).every(([k, v]) => {
    if (cmd) return cmd.is(k, v);
    if (k === 'Items' && box && Array.isArray(v)) return v.every((o) => { const { Slot: i, id, count } = o as { Slot?: number; id?: string; count?: number }, at = i === undefined ? null : box.get(i); return i !== undefined && !!at && (!id || at.item === `blockbound:${bare(id)}`) && (count === undefined || at.count === count); });
    return false;
  });
}

function execute(root: N): N {
  const ex = command('execute');
  const next = (n: N, turn: (c: C) => Source[], forks = false): N => n.goes(ex, turn, forks);
  const each = (name: string, more: (b: Being, c: C) => Partial<Source>): N => next(a(name, A.entities()), (c) => c.get<A.Who>(name).any(c.source).map((b) => change(c.source, more(b, c))), true);
  const test = (want: boolean) => questions((n, look, count) => n.does((c) => {
    const v = look(c);
    if (want ? v > 0 : v <= 0) { ok(c, say(count && want ? `Test passed, count: ${v}` : 'Test passed'), false); return want && count ? v : 1; }
    return fail(count && !want ? `Test failed, count: ${v}` : 'Test failed');
  }).goes(ex, (c) => ((look(c) > 0) === want ? [c.source] : []), true));
  const store = (kind: 'result' | 'success') => w(kind).add(w('score').add(a('targets', A.holders(true)).add(next(a('objective', A.objective), (c) => {
    const o = objectiveCalled(c, 'objective'), { scores } = c.source.commands, all = c.get<A.Holders>('targets').all(c.source, () => scores.names());
    if (scores.readOnly(o.name)) fail(`Scoreboard objective '${o.name}' is read-only`);
    return [change(c.source, { back: [...c.source.back, (won, v) => { for (const k of all) scores.set(k.key, o.name, kind === 'success' ? Number(won) : v); }] })];
  }))));
  return ex.add(
    w('run').goes(root),
    w('as').add(each('targets', being)),
    w('at').add(each('targets', isAt)),
    w('positioned').add(
      next(a('pos', A.vec3()), (c) => [change(c.source, { ...c.get<A.Place>('pos').at(c.source), eyes: false })]),
      w('as').add(each('targets', ({ x, y, z }) => ({ x, y, z }))),
      w('over').add(next(a('heightmap', A.one(Object.keys(HEIGHTS), (s) => `Unknown heightmap '${s}'`)), (c) => {
        const { x, z, server: { world } } = c.source, f = HEIGHTS[c.get<string>('heightmap')], X = Math.floor(x), Z = Math.floor(z);
        if (!world.isLoadedAt(X, Z)) fail('That position is not loaded');
        let y = MAX_Y - 1;
        while (y >= world.minY && !f(world.getBlock(X, y, Z), blockName(world.getBlock(X, y, Z)))) y--;
        return [change(c.source, { y: y + 1 })];
      }))),
    w('rotated').add(
      next(a('rot', A.rotation), (c) => { const r = c.get<A.Turn>('rot').at(c.source); return [change(c.source, { yaw: ourYaw(r.yaw), pitch: ourPitch(r.pitch) })]; }),
      w('as').add(each('targets', ({ yaw, pitch }) => ({ yaw, pitch })))),
    w('facing').add(
      w('entity').add(a('targets', A.entities()).add(next(a('anchor', A.anchor), (c) => c.get<A.Who>('targets').any(c.source).map((b) => change(c.source, towards(c.source.x, from(c.source), c.source.z, eye(b, c.get<string>('anchor') === 'eyes')))), true))),
      next(a('pos', A.vec3()), (c) => [change(c.source, towards(c.source.x, from(c.source), c.source.z, c.get<A.Place>('pos').at(c.source)))])),
    w('align').add(next(a('axes', A.swizzle), (c) => { const s = c.get<string>('axes'), f = (k: 'x' | 'y' | 'z') => (s.includes(k) ? Math.floor(c.source[k]) : c.source[k]); return [change(c.source, { x: f('x'), y: f('y'), z: f('z') })]; })),
    w('anchored').add(next(a('anchor', A.anchor), (c) => [change(c.source, { eyes: c.get<string>('anchor') === 'eyes' })])),
    w('in').add(next(a('dimension', A.dimension), (c) => {
      const to = dimensionOf(c, 'dimension'), k = scale(c.source.server) / scale(to);
      return [change(c.source, { server: to, x: c.source.x * k, z: c.source.z * k })];
    })),
    w('on').add(...Object.entries(RELATIONS).map(([k, f]) => next(w(k), (c) => (c.source.being ? f(c.source.being).map((b) => change(c.source, being(b))) : []), true))),
    w('summon').add(next(a('entity', A.mobType), (c) => { const s = c.source, b = summon(s.server, c.get<MobType | SpawnedThing>('entity'), s.x, s.y, s.z, {}, s.yaw); return b ? [change(s, being(b))] : [s]; })),
    w('if').add(...test(true)), w('unless').add(...test(false)),
    w('store').add(store('result'), store('success')));
}
const from = (s: Source): number => s.y + (s.eyes ? s.being?.eyes ?? 0 : 0);
/** One block of the Nether is eight of the overworld. */
const scale = (s: GameServer): number => (s.world.dimension.natural ? 1 : 8);
const blockName = (id: number): string => blockLook(id).name;

// --- Scores ------------------------------------------------------------------------------
const OPS: Record<string, (p: number, q: number) => number> = {
  '=': (_, q) => q, '+=': (p, q) => p + q, '-=': (p, q) => p - q, '*=': (p, q) => Math.imul(p, q), '/=': (p, q) => (q ? Math.floor(p / q) : p), '%=': (p, q) => (q ? ((p % q) + q) % q : p), '<': Math.min, '>': Math.max,
};
const operation: A.A<string> = { read: (r) => { const at = r.at, s = r.word(); if (!OPS[s] && s !== '><') { r.at = at; throw r.error('Invalid operation'); } return s; }, suggest: () => [...Object.keys(OPS), '><'] };
const named = (o: { name: string; title: Rich }): Rich => [{ s: '[' }, ...o.title.map((r) => ({ ...r, tip: o.name })), { s: ']' }];
function scoreboard(): N {
  const sc = (c: C) => c.source.commands.scores, holders = (c: C) => c.get<A.Holders>('targets').all(c.source, () => sc(c).names());
  const writable = (c: C, name = 'objective') => { const o = objectiveCalled(c, name); if (sc(c).readOnly(o.name)) fail(`Scoreboard objective '${o.name}' is read-only`); return o; };
  const who = (all: { rich: Rich }[]): Rich => (all.length === 1 ? all[0].rich : say(`${all.length} entities`));
  const change_ = (word: 'set' | 'add' | 'remove') => (c: C) => {
    const o = writable(c), all = holders(c), n = c.get<number>('score');
    let sum = 0;
    for (const { key } of all) { const v = word === 'set' ? n : (sc(c).get(key, o.name) ?? 0) + (word === 'add' ? n : -n); sc(c).set(key, o.name, v); sum += sc(c).get(key, o.name)!; }
    const one = all.length === 1 ? lay` (now ${sum})` : [];
    ok(c, word === 'set' ? lay`Set ${named(o)} for ${who(all)} to ${n}` : word === 'add' ? lay`Added ${n} to ${named(o)} for ${who(all)}${one}` : lay`Removed ${n} from ${named(o)} for ${who(all)}${one}`);
    return sum;
  };
  return command('scoreboard',
    w('objectives').add(
      w('list').does((c) => { const l = sc(c).list(); ok(c, l.length ? lay`There are ${l.length} objective(s): ${A.listed(l.map(named))}` : say('There are no objectives'), false); return l.length; }),
      w('add').add(a('objective', A.word()).add(a('criteria', A.one(CRITERIA, (s) => `Unknown criterion '${s}'`)).does(addObjective).add(a('displayName', A.component_).does(addObjective)))),
      w('modify').add(a('objective', A.objective).add(w('displayname').add(a('displayName', A.component_).does((c) => { const o = objectiveCalled(c, 'objective'); sc(c).retitle(o.name, c.get<(s: Source) => Rich>('displayName')(c.source)); ok(c, lay`Changed the display name of ${o.name} to ${named(o)}`); return 0; })))),
      w('remove').add(a('objective', A.objective).does((c) => { const o = objectiveCalled(c, 'objective'); sc(c).remove(o.name); ok(c, lay`Removed objective ${named(o)}`); return sc(c).list().length; })),
      w('setdisplay').add(w('sidebar').does((c) => { if (!sc(c).sidebar) fail('Nothing changed. That display slot is already empty'); sc(c).show(null); ok(c, say('Cleared any objectives in display slot sidebar')); return 0; })
        .add(a('objective', A.objective).does((c) => { const o = objectiveCalled(c, 'objective'); if (sc(c).sidebar === o.name) fail('Nothing changed. That display slot is already showing that objective'); sc(c).show(o.name); ok(c, lay`Set display slot sidebar to show objective ${named(o)}`); return 0; })))),
    w('players').add(
      w('list').does((c) => { const l = sc(c).names(); ok(c, say(l.length ? `There are ${l.length} tracked entity/entities: ${l.join(', ')}` : 'There are no tracked entities'), false); return l.length; })
        .add(a('target', A.holders(false)).does((c) => { const t = c.get<A.Holders>('target').all(c.source)[0], l = sc(c).of(t.key); ok(c, l.length ? lay`${t.rich} has ${l.length} score(s):` : lay`${t.rich} has no scores to show`, false); for (const [o, v] of l) ok(c, lay`${named(o)}: ${v}`, false); return l.length; })),
      w('get').add(a('target', A.holders(false)).add(a('objective', A.objective).does((c) => { const o = objectiveCalled(c, 'objective'), t = c.get<A.Holders>('target').all(c.source)[0], v = sc(c).get(t.key, o.name); if (v === undefined) return fail(`Can't get value of ${o.name} for ${plain(t.rich)}; none is set`); ok(c, lay`${t.rich} has ${v} ${named(o)}`, false); return v; }))),
      ...(['set', 'add', 'remove'] as const).map((k) => w(k).add(a('targets', A.holders(true)).add(a('objective', A.objective).add(a('score', k === 'set' ? A.int(-2147483648) : A.int(0)).does(change_(k)))))),
      w('reset').add(a('targets', A.holders(true)).does((c) => { const all = holders(c); for (const h of all) sc(c).reset(h.key); ok(c, lay`Reset all scores for ${who(all)}`); return all.length; })
        .add(a('objective', A.objective).does((c) => { const o = objectiveCalled(c, 'objective'), all = holders(c); for (const h of all) sc(c).reset(h.key, o.name); ok(c, lay`Reset ${named(o)} for ${who(all)}`); return all.length; }))),
      w('enable').add(a('targets', A.holders(true)).add(a('objective', A.objective).does((c) => {
        const o = objectiveCalled(c, 'objective'), all = holders(c);
        if (o.criterion !== 'trigger') fail('Enable only works on trigger-objectives');
        const n = all.filter((h) => sc(c).enable(h.key, o.name)).length;
        if (!n) fail('Nothing changed. That trigger is already enabled');
        ok(c, lay`Enabled trigger ${named(o)} for ${who(all)}`);
        return n;
      }))),
      w('operation').add(a('targets', A.holders(true)).add(a('targetObjective', A.objective).add(a('operation', operation).add(a('source', A.holders(true)).add(a('sourceObjective', A.objective).does((c) => {
        const o = writable(c, 'targetObjective'), so = objectiveCalled(c, 'sourceObjective'), op = c.get<string>('operation'), all = holders(c), src = c.get<A.Holders>('source').all(c.source, () => sc(c).names());
        let sum = 0;
        for (const t of all) {
          for (const s of src) {
            const p = sc(c).get(t.key, o.name) ?? 0, q = sc(c).get(s.key, so.name) ?? 0;
            if (op === '><') { sc(c).set(t.key, o.name, q); sc(c).set(s.key, so.name, p); } else sc(c).set(t.key, o.name, OPS[op](p, q));
          }
          sum += sc(c).get(t.key, o.name) ?? 0;
        }
        ok(c, all.length === 1 ? lay`Set ${named(o)} for ${all[0].rich} to ${sum}` : lay`Updated ${named(o)} for ${all.length} entities`);
        return sum;
      }))))))));
}
function addObjective(c: C): number {
  const name = c.get<string>('objective'), { scores } = c.source.commands, o = scores.add(name, c.get<Criterion>('criteria'), c.has('displayName') ? c.get<(s: Source) => Rich>('displayName')(c.source) : say(name));
  if (!o) return fail('An objective already exists by that name');
  ok(c, lay`Created new objective ${named(o)}`);
  return scores.list().length;
}
const trigger = (): N => {
  const go = (how: 'one' | 'add' | 'set') => (c: C): number => {
    const o = objectiveCalled(c, 'objective'), { scores } = c.source.commands, me = c.source.being ?? fail('An entity is required to run this command here');
    if (o.criterion !== 'trigger') fail("You can only trigger objectives that are 'trigger' type");
    if (!scores.enabled(me.key, o.name)) fail('You cannot trigger this objective yet');
    const v = (how === 'set' ? 0 : scores.get(me.key, o.name) ?? 0) + (how === 'one' ? 1 : c.get<number>('value'));
    scores.use(me.key, o.name);
    scores.set(me.key, o.name, v);
    ok(c, how === 'one' ? lay`Triggered ${named(o)}` : how === 'add' ? lay`Triggered ${named(o)} (added ${c.get<number>('value')} to value)` : lay`Triggered ${named(o)} (set value to ${v})`);
    return v;
  };
  const mine: A.A<string> = { ...A.objective, suggest: (h) => { const k = h.source.being?.key ?? '', { scores } = h.source.commands; return scores.list().filter((o) => o.criterion === 'trigger' && scores.enabled(k, o.name)).map((o) => o.name); } };
  return command('trigger', a('objective', mine).does(go('one')).add(w('add').add(a('value', A.int()).does(go('add'))), w('set').add(a('value', A.int(-2147483648)).does(go('set')))));
};

// --- The rest ---------------------------------------------------------------------------
const random = (): N => {
  const roll = (loud: boolean) => (c: C): number => {
    const { min = -2147483648, max = 2147483647 } = c.get<Span>('range'), n = max - min + 1;
    if (n < 2) fail('The range of the random value must be at least 2');
    if (n > 2147483646) fail('The range of the random value must be at most 2147483646');
    const v = min + Math.floor(c.source.server.rand() * n);
    if (loud) c.source.commands.say(lay`${c.source.being?.rich ?? c.source.name} rolled ${v} (from ${min} to ${max})`); else ok(c, say(`Randomized value: ${v}`), false);
    return v;
  };
  return command('random', w('value').add(a('range', A.span(true)).does(roll(false))), w('roll').add(a('range', A.span(true)).only((s) => s.commands.scores !== null).does(roll(true))));
};
const PAGE = 9;
const help = (root: N): N => {
  const list = (c: C, page: number): number => {
    const all = allUsages(root, c.source).map((s) => `/${s}`).sort(), pages = Math.ceil(all.length / PAGE);
    if (page > pages) fail(`There are only ${pages} pages`);
    const out = c.source.out;
    out?.([{ s: `--- Commands, page ${page} of ${pages} (/help <page>, or /help <command>) ---`, c: '#55FF55' }], 'ok');
    for (const s of all.slice((page - 1) * PAGE, page * PAGE)) out?.([{ s, fill: `${s.split(' ', 1)[0]} ` }], 'ok');
    return all.length;
  };
  return command('help').does((c) => list(c, 1)).add(a('page', A.int(1)).does((c) => list(c, c.get('page'))), a('command', A.text((h) => root.kids.filter((k) => k.needs?.(h.source)).map((k) => k.name))).does((c) => {
    const words = c.get<string>('command').replace(/^\//, '').trim().split(/\s+/);
    let n: N = root;
    for (const word of words) { const k = n.kids.find((o) => o.name === word && !o.arg && (!o.needs || o.needs(c.source))); if (!k) return fail('Unknown command or insufficient permissions'); n = k; }
    const ways = allUsages(n, c.source);
    if (n.run || !ways.length) c.source.out?.(say(`/${words.join(' ')}`), 'ok');
    for (const s of ways) c.source.out?.(say(`/${words.join(' ')} ${s}`), 'ok');
    return ways.length;
  }));
};
const list = (): N => command('list').does((c) => {
  const all = [...c.source.commands.everyone()], most = c.source.commands.house?.capacity ?? Math.max(1, all.length);
  ok(c, lay`There are ${all.length} of a max of ${most} players online: ${A.listed(all.map((p) => say(p.name)))}`, false);
  return all.length;
});

export const LOGIC_COMMANDS = (root: N): N[] => [execute(root), scoreboard(), trigger(), random(), help(root), list()];
