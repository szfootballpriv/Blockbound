import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { Chunk, settle } from '../../src/world/Chunk';
import { OVERWORLD } from '../../src/world/dimensions';
import { computeChunkLight } from '../../src/world/light';
import { World } from '../../src/world/World';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import type { Placed } from '../../src/world/gen/structures';

/** Structures as they stand in the land itself, brought to life with somebody in them. */
export const land = new OverworldGenerator(1234, 5);
export const find = (name: string, variant?: string): Placed => {
  const f = land.structures!.fields(name)!;
  for (let r = 0; r < 40; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x += Math.abs(z) === r ? 1 : Math.max(1, 2 * r)) { const p = f.find(x, z); if (p && (!variant || p.variant === variant)) return p; }
  throw new Error(`no ${name}`);
};
/** The building with the land about it, and somebody in it. */
export function visit(p: Placed) {
  const world = new World(OVERWORLD), b = p.box;
  const server = new GameServer(world, { seed: 1234, spawn: { x: p.heart[0], y: 200, z: p.heart[2] }, difficulty: 'normal' });
  for (let cz = (b.z0 >> 4) - 1; cz <= (b.z1 >> 4) + 1; cz++) for (let cx = (b.x0 >> 4) - 1; cx <= (b.x1 >> 4) + 1; cx++) {
    const g = land.generate(cx, cz), c = new Chunk(cx, cz, g.sections, g.biomes, computeChunkLight(g.sections, true), true);
    settle(c, g.fluidTicks, g.left);
    world.addChunk(c);
  }
  server.mobs.spawning = false;
  const msgs: { t: string }[] = [], who = createServerPlayer({ id: 'a', x: p.heart[0] + 0.5, y: 200, z: p.heart[2] + 0.5, yaw: 0, gameMode: 'creative', send: (m) => { msgs.push(structuredClone(m)); } });
  server.addPlayer(who);
  const run = (n: number) => { for (let i = 0; i < n; i++) server.tick(); };
  const all = (ok: (id: number) => boolean): [number, number, number][] => { const out: [number, number, number][] = []; for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) if (ok(world.getBlock(x, y, z))) out.push([x, y, z]); return out; };
  const stand = (x: number, y: number, z: number) => { who.x = x + 0.5; who.y = y; who.z = z + 0.5; who.onGround = true; };
  const arrows = () => [...server.entities.arrows.values()].length;
  run(5);
  /** Uses a lever or a button at a place, and says what it was. */
  const pull = ([x, y, z]: readonly number[]) => { const s = B.RS_STATE[world.getBlock(x, y, z)]; stand(x, y - 1, z); server.useOnBlock(who, x, y, z, 2); run(20); return s; };
  return { pull, world, server, who, run, all, stand, arrows, msgs };
}
