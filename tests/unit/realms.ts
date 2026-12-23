import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { Dimensions, type Realm } from '../../src/server/Dimensions';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import type { Axis } from '../../src/world/portalShape';
import type { World } from '../../src/world/World';
import { flatWorld } from './helpers';

export const OVER = OVERWORLD.id, HELL = NETHER.id;

/** Two flat worlds that belong together: all of them is loaded unless `open` says no. */
export function setup(o: { mode?: 'survival' | 'creative'; radius?: number; saved?: ReturnType<Dimensions['state']>; worlds?: [World, World] } = {}) {
  const [over, hell] = o.worlds ?? [flatWorld(o.radius ?? 5, 64), flatWorld(4, 64, NETHER)];
  const main = new GameServer(over, { seed: 5, portals: o.saved?.[OVER]?.portals }), other = new GameServer(hell, { main, seed: 6, portals: o.saved?.[HELL]?.portals });
  main.mobs.spawning = other.mobs.spawning = false;
  const open = { [OVER]: true, [HELL]: true } as Record<string, boolean>, held: string[] = [];
  const realm = (server: GameServer): Realm => ({ server, chunks: { hold: (n) => { held.push(n); }, letGo: () => undefined, around: () => open[server.world.dimension.id] } });
  const dims = new Dimensions(realm(main), [realm(other)]);
  /** Someone who walked there (whoever joins in a portal is left alone by it). */
  const join = (id = 'p', x = 0.5, y = 64, z = 0.5) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, x, y, z, gameMode: o.mode ?? 'survival', send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    dims.join(p);
    p.portal.wait = 0;
    return { p, messages, send: (m: ClientMessage) => dims.handle(id, structuredClone(m)) };
  };
  /** The client says that it is there. */
  const settle = (p: ServerPlayer) => dims.handle(p.id, { t: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
  const run = (n: number) => { for (let i = 0; i < n; i++) dims.tick(); };
  return { over, hell, main, other, dims, open, join, settle, run };
}

/** An obsidian frame around an opening whose lowest corner is given; corners only if asked for. */
export function frame(w: World, x: number, y: number, z: number, axis: Axis = 'x', width = 2, height = 3, corners = false): void {
  for (let i = -1; i <= width; i++) for (let j = -1; j <= height; j++) {
    const side = i < 0 || i === width, end = j < 0 || j === height;
    if ((!side && !end) || (side && end && !corners)) continue;
    w.setBlock(axis === 'x' ? x + i : x, y + j, axis === 'x' ? z : z + i, B.OBSIDIAN);
  }
}
