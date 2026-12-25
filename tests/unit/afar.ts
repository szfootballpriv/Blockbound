import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import type { ClientMessage, EntityState, GameMode, MobState, MenuSnapshot, ServerMessage, StatsSnapshot } from '../../src/game/protocol';
import { Inventory, type InventorySnapshot } from '../../src/inventory/Inventory';
import type { Connection } from '../../src/net/connection';
import { MOVE_KINDS, MoveEncoder } from '../../src/net/moves';
import { RemoteLink } from '../../src/net/RemoteLink';
import { readMessage } from '../../src/net/validate';
import { COUNTED, FRAME_MOVES, MOVE_TICKS, type NetMessage, type ServerFrame } from '../../src/net/wire';
import type { World } from '../../src/world/World';
import { Random } from '../../src/world/gen/random';
import { MoveGuard } from '../../src/server/moveGuard';
import { MOBS } from '../../src/mobs/defs';
import { flatWorld } from './helpers';

export interface AfarOptions {
  /** Ticks to the server, and as many back. */
  way?: number;
  /** So many more, now and then. */
  uneven?: number;
  seed?: number;
  mode?: GameMode;
  /** What stands in the world, on both sides. */
  build?(w: World): void;
  /** Does the server look twice at what it is told, as the real one does? */
  guard?: boolean;
  /** An arena server: only what is put there comes away. */
  arena?: boolean;
}

/**
 * A page far from its server: the real link and the real game server, with a
 * line between them on which everything takes its time. What the page has is
 * what `RemoteLink` tells it; every message goes through the server's own
 * reading of it (server/gateway.ts, server/room.ts).
 */
export function afar(o: AfarOptions = {}) {
  const { way = 4, uneven = 0, seed = 1, mode = 'survival' } = o, rng = new Random(seed * 7919 + 13);
  const world = flatWorld(2, 64), theirs = flatWorld(2, 64);
  o.build?.(world);
  o.build?.(theirs);
  const server = new GameServer(world, { seed, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' });
  server.mobs.spawning = false;
  let now = 0;
  if (o.guard) { const g = server.guard = new MoveGuard(world, () => server.tickCount, () => 0, () => now * 50); g.charge = (q) => server.chargeNear(q); }
  // --- The line ---
  type Late = { at: number; f(): void };
  const down: Late[] = [], up: Late[] = [];
  const late = (q: Late[], f: () => void) => { q.push({ at: Math.max(now + way + (uneven ? rng.nextInt(uneven + 1) : 0), q.at(-1)?.at ?? 0), f }); };
  const come = (q: Late[]) => { while (q.length && q[0].at <= now) q.shift()!.f(); };
  // --- The server's end (server/room.ts) ---
  let out: (ServerMessage | NetMessage)[] = [], blocks: number[] = [], acted = 0, told = 0;
  const moves = new MoveEncoder();
  const say = (m: ServerMessage) => {
    m = structuredClone(m);
    if (o.guard) server.guard?.told(p, m as never);
    switch (m.t) {
      case 'entityMoves': moves.add('entity', m.data); return;
      case 'mobMoves': moves.add('mob', m.data); return;
      case 'playerMoves': moves.add('player', m.data); return;
      case 'entityRemove': for (const id of m.ids) moves.forget(id); break;
      case 'playerRemove': moves.forget(m.id); break;
      case 'inventory': case 'menu': case 'stats': case 'useFinished': out.push({ ...m, n: acted }); return;
    }
    out.push(m);
  };
  const p: ServerPlayer = createServerPlayer({ id: 'a', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: say });
  p.onGround = true;
  world.onBlockChanged((c) => { blocks.push(c.x, c.y, c.z, c.id); });
  /** What the server had after each counted message, as it told of it. */
  const after: { inv: InventorySnapshot; menu: MenuSnapshot | null }[] = [];
  const flush = () => {
    const done = Math.max(told, Math.min(acted, ...p.late.map((l) => (l.n ?? Infinity) - 1)));
    if (!out.length && !blocks.length && told === done) return;
    const m: (ServerMessage | NetMessage)[] = [];
    if (blocks.length) m.push({ t: 'blocks', d: blocks });
    m.push(...out);
    if (told !== done) m.push({ t: 'ack', n: told = done });
    out = []; blocks = [];
    const f = JSON.stringify({ k: server.tickCount, m });
    late(down, () => link.frame(JSON.parse(f) as ServerFrame));
  };
  const handle = (text: string) => {
    for (const x of JSON.parse(text) as unknown[]) {
      const m = readMessage(x);
      if (!m) throw new Error(`the server cannot read ${JSON.stringify(x)}`);
      const counts = COUNTED.has(m.t);
      if (counts) acted++;
      server.handle('a', m, counts ? acted : undefined);
      if (m.t === 'breakBlock') { const l = p.late.at(-1); if (l && l.n === undefined) l.n = acted; }
      if (counts) after[acted] = { inv: p.inventory.snapshot(), menu: p.menu?.snapshot() ?? null };
    }
    flush();
  };
  // --- The page's end ---
  const game = {
    world: theirs, mode, inventory: new Inventory().snapshot() as InventorySnapshot, menu: null as MenuSnapshot | null, stats: null as StatsSnapshot | null,
    x: 0.5, y: 64, z: 0.5, yaw: 0, pitch: 0, sneaking: false, facing: null as { x: number; y: number; z: number } | null,
  };
  /** All that the page was told, but for the bag and the screen; `bags` and `menus` count those. */
  const heard: ServerMessage[] = [];
  const told2 = { bags: 0, menus: 0 };
  /** What lies and flies about for the page, and all there ever was of it, as it first came. */
  const mobs = new Map<number, MobState>();
  const things = new Map<number, EntityState>(), news: EntityState[] = [];
  const link = new RemoteLink({ ping: way * 2 * 50, play: (ms: ClientMessage[]) => { const t = JSON.stringify(ms); late(up, () => handle(t)); } } as unknown as Connection, () => now);
  link.info = { playerId: 'a', server: { rules: { mode: o.arena ? 'arena' : mode } } } as never;
  link.start({
    get world() { return game.world; },
    pool: null as never, inventory: () => game.inventory, levels: () => game.stats?.level ?? 0, mode: () => game.mode, others: () => [], player: () => ({ x: game.x, y: game.y, z: game.z, yaw: game.yaw, pitch: game.pitch, sneaking: game.sneaking }),
    stats: () => game.stats, facing: () => game.facing,
    targets: () => [...mobs.values()].map((m) => ({ kind: 'mob' as const, id: m.id, x: m.x, y: m.y, z: m.z, halfWidth: MOBS[m.mob].width / 2, height: MOBS[m.mob].height })),
    blow: (id) => (mobs.has(id) ? { mob: true, crit: false, fx: [], path: [], who: { size: [0.3, 1.8], air: false } } : null),
    receive: (m) => {
      if (m.t === 'inventory') { game.inventory = m.inventory; told2.bags++; return; }
      if (m.t === 'menu') { game.menu = m.menu; told2.menus++; return; }
      if (m.t === 'stats') game.stats = m.stats;
      if (m.t === 'gameMode') game.mode = m.mode;
      if (m.t === 'entityMoves') { for (let i = 0; i < m.data.length; i += 4) { const e = things.get(m.data[i]); if (e) [e.x, e.y, e.z] = m.data.slice(i + 1, i + 4); } return; }
      if (m.t === 'mobMoves') { for (let i = 0; i < m.data.length; i += 7) { const o = mobs.get(m.data[i]); if (o) [o.x, o.y, o.z, o.yaw] = m.data.slice(i + 1, i + 5); } return; }
      if (m.t === 'playerMoves') return;
      if (m.t === 'mobAdd') mobs.set(m.mob.id, { ...m.mob });
      if (m.t === 'entityRemove') for (const id of m.ids) mobs.delete(id);
      if (m.t === 'entityAdd') { if (!things.has(m.entity.id)) news.push(m.entity); things.set(m.entity.id, structuredClone(m.entity)); }
      if (m.t === 'itemPickup' && things.get(m.id)?.stack.count === m.count) things.delete(m.id);
      if (m.t === 'entityRemove') for (const id of m.ids) things.delete(id);
      heard.push(m);
    },
  });
  server.addPlayer(p);
  flush();
  /** Do these on the page, at this moment. */
  const act = (...ms: ClientMessage[]) => { for (const m of ms) link.send(structuredClone(m)); link.flush(); };
  const run = (n = 1, each?: () => void) => {
    for (let i = 0; i < n; i++) {
      now++;
      come(down);
      link.tick();
      each?.();
      link.flush();
      come(up);
      server.tick();
      flush();
      if (server.tickCount % MOVE_TICKS === 0) { const b = moves.pack(MOVE_KINDS, FRAME_MOVES, server.tickCount / MOVE_TICKS); if (b) late(down, () => link.bytes(b)); }
    }
  };
  /** Long enough for everything to have come and gone. */
  const settle = () => run((way + uneven) * 2 + 4);
  settle();
  return { server, world, p, link, game, theirs, things, news, mobs, act, run, settle, heard, told: told2, after, get counted() { return (link as unknown as { counted: number }).counted; }, get now() { return now; } };
}
