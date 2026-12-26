import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { Dimensions, type Realm } from '../../src/server/Dimensions';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import type { DragonFight } from '../../src/server/dragonFight';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';
import { END, OVERWORLD } from '../../src/world/dimensions';
import { EndGenerator } from '../../src/world/gen/EndGenerator';
import { World } from '../../src/world/World';
import { flatWorld } from './helpers';

export const OVER = OVERWORLD.id, AWAY = END.id;
const lands = new Map<string, ReturnType<EndGenerator['generate']>>();

/** The End as it is made, `r` chunks about the middle, and more wherever a test asks for it. */
export function endWorld(seed: number, r: number): { world: World; load: (cx: number, cz: number, r: number) => void } {
  const world = new World(END), g = new EndGenerator(seed);
  const load = (cx: number, cz: number, n: number) => {
    for (let z = cz - n; z <= cz + n; z++) for (let x = cx - n; x <= cx + n; x++) if (!world.getChunk(x, z)) {
      const k = `${seed},${x},${z}`, c = lands.get(k) ?? g.generate(x, z);
      lands.set(k, c);
      world.addChunk(new Chunk(x, z, c.sections.map((s) => s && s.slice()), c.biomes));
    }
  };
  load(0, 0, r);
  return { world, load };
}

/** A flat Overworld and the End. */
export function endSetup(o: { mode?: 'survival' | 'creative'; seed?: number; radius?: number; saved?: ReturnType<Dimensions['state']>; worlds?: [World, World] } = {}) {
  const seed = o.seed ?? 5, made = endWorld(seed, o.worlds ? -1 : o.radius ?? 7), over = o.worlds?.[0] ?? flatWorld(4, 64), away = o.worlds?.[1] ?? made.world;
  const main = new GameServer(over, { seed, terrain: seed, portals: o.saved?.[OVER]?.portals } as never), other = new GameServer(away, { main, seed: 6, terrain: seed, end: o.saved?.[AWAY]?.end } as never);
  main.mobs.spawning = other.mobs.spawning = false;
  main.mobs.plenty = other.mobs.plenty = 0;
  const held: string[] = [];
  const realm = (server: GameServer): Realm => ({ server, chunks: { hold: (n) => { held.push(n); }, letGo: (n) => { const i = held.lastIndexOf(n); if (i >= 0) held.splice(i, 1); }, around: (x, z, r) => { for (let cz = (Math.floor(z) >> 4) - r; cz <= (Math.floor(z) >> 4) + r; cz++) for (let cx = (Math.floor(x) >> 4) - r; cx <= (Math.floor(x) >> 4) + r; cx++) if (!server.world.getChunk(cx, cz)) return false; return true; } } });
  const dims = new Dimensions(realm(main), [realm(other)]);
  const join = (id = 'p', x = 0.5, y = 64, z = 0.5, dimension = OVER) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, x, y, z, gameMode: o.mode ?? 'survival', dimension, send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    dims.join(p);
    return { p, messages, send: (m: ClientMessage) => dims.handle(id, structuredClone(m)) };
  };
  const settle = (p: ServerPlayer) => dims.handle(p.id, { t: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
  const run = (n: number) => { for (let i = 0; i < n; i++) dims.tick(); };
  const fight: DragonFight = other.end!.fight;
  /** Nobody minds the dragon: for watching what else goes on. */
  const calm = () => { const m = fight.dragon; if (m) m.noAi = true; };
  return { over, away, load: made.load, main, other, dims, join, settle, run, fight, held, calm, seed };
}

/** Twelve frames about (cx, y, cz), all looking in, all with an eye but for `without`. */
export function frames(w: World, cx: number, y: number, cz: number, without = 1): { x: number; z: number } {
  let left = without, last = { x: 0, z: 0 };
  for (const [dx, dz, facing] of [[-1, -2, 'south'], [0, -2, 'south'], [1, -2, 'south'], [-1, 2, 'north'], [0, 2, 'north'], [1, 2, 'north'], [-2, -1, 'east'], [-2, 0, 'east'], [-2, 1, 'east'], [2, -1, 'west'], [2, 0, 'west'], [2, 1, 'west']] as const) {
    const eye = left <= 0;
    if (!eye) { left--; last = { x: cx + dx, z: cz + dz }; }
    w.setBlock(cx + dx, y, cz + dz, B.stBlock({ kind: 'frame', facing, eye }));
  }
  return last;
}
