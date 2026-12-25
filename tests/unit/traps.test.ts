import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { Chunk, settle } from '../../src/world/Chunk';
import { OVERWORLD } from '../../src/world/dimensions';
import { computeChunkLight } from '../../src/world/light';
import { World } from '../../src/world/World';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import type { Placed } from '../../src/world/gen/structures';

/** The traps and riddles of old buildings, as they stand in the land itself: walked into, pulled and opened. */
const land = new OverworldGenerator(1234, 5);
const find = (name: string, variant?: string): Placed => {
  const f = land.structures!.fields(name)!;
  for (let r = 0; r < 40; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x += Math.abs(z) === r ? 1 : Math.max(1, 2 * r)) { const p = f.find(x, z); if (p && (!variant || p.variant === variant)) return p; }
  throw new Error(`no ${name}`);
};
/** The building with the land about it, and somebody in it. */
function visit(p: Placed) {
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
  const pull = ([x, y, z]: readonly number[]) => { const s = rs(world.getBlock(x, y, z)); stand(x, y - 1, z); server.useOnBlock(who, x, y, z, 2); run(20); return s; };
  return { pull, world, server, who, run, all, stand, arrows, msgs };
}
const rs = (id: number) => B.RS_STATE[id];

describe('traps', () => {
  it('desert pyramid: a step on the plate sets off the TNT under the floor', () => {
    const v = visit(find('desert_pyramid')), [plate] = v.all((id) => B.BLOCKS[id].name === 'blockbound:stone_pressure_plate'), tnt = () => v.all((id) => rs(id)?.kind === 'tnt').length;
    expect(tnt()).toBe(9);
    v.run(40);
    expect(tnt()).toBe(9); // nobody trod on it
    v.stand(...plate);
    v.run(100);
    expect(tnt()).toBe(0);
    expect(v.world.getBlock(...plate)).toBe(B.AIR);
  });

  it('jungle temple: string across the passage makes the wall shoot at whoever walks into it', () => {
    const v = visit(find('jungle_temple')), strings = v.all((id) => rs(id)?.kind === 'string');
    expect(strings).toHaveLength(2);
    v.run(30);
    expect(v.arrows()).toBe(0);
    for (const at of strings) {
      const before = v.arrows();
      v.stand(...at); v.run(12);
      expect(v.arrows(), `string at ${at}`).toBeGreaterThan(before);
      v.stand(at[0], 200, at[2]); v.run(20);
    }
  });

  it('jungle temple: one lever opens the wall, the others shoot; what is behind it cannot be reached before', () => {
    const v = visit(find('jungle_temple')), levers = v.all((id) => rs(id)?.kind === 'lever'), plugs = () => v.all((id) => rs(id)?.kind === 'head').length;
    expect(levers).toHaveLength(3);
    expect(plugs()).toBe(2);
    const did = levers.map((at) => { const p = plugs(), n = v.arrows(); v.pull(at); return plugs() < p ? 'opens' : v.arrows() > n ? 'shoots' : 'nothing'; });
    expect([...did].sort()).toEqual(['opens', 'shoots', 'shoots']);
    expect(plugs()).toBe(0);
    // Pulled back, the wall is whole again.
    v.pull(levers[did.indexOf('opens')]);
    expect(plugs()).toBe(2);
  });

  it('old vault with darts: every string shoots', () => {
    const v = visit(find('old_vault', 'darts')), strings = v.all((id) => rs(id)?.kind === 'string'), rows = new Map<string, [number, number, number]>();
    const along = strings.filter((s) => s[0] === strings[0][0]).length > strings.filter((s) => s[2] === strings[0][2]).length ? 0 : 2;
    for (const s of strings) rows.set(String(s[along]), s);
    expect(rows.size).toBe(2);
    v.run(30);
    expect(v.arrows()).toBe(0);
    for (const at of rows.values()) { const n = v.arrows(); v.stand(...at); v.run(12); expect(v.arrows()).toBeGreaterThan(n); v.stand(at[0], 200, at[2]); v.run(20); }
  });

  it('old vault with levers: one of the three opens the iron door, and the one inside lets out whoever is shut in', () => {
    const v = visit(find('old_vault', 'levers')), levers = v.all((id) => rs(id)?.kind === 'lever'), open = () => v.all((id) => /iron_door/.test(B.BLOCKS[id].name) && B.DOOR_STATE[id]!.open).length > 0;
    expect(levers).toHaveLength(4);
    expect(open()).toBe(false);
    const did = levers.map((at) => { const n = v.arrows(); v.pull(at); const o = open(); if (o) { v.pull(at); expect(open()).toBe(false); } return o ? 'opens' : v.arrows() > n ? 'shoots' : 'nothing'; });
    expect([...did].sort()).toEqual(['opens', 'opens', 'shoots', 'shoots']);
  });

  it('old vault with a false floor: whoever steps on it falls through, and a ladder leads out', () => {
    const v = visit(find('old_vault', 'drop')), webs = v.all((id) => id === B.COBWEB), rungs = v.all((id) => /ladder/.test(B.BLOCKS[id].name));
    expect(webs.length).toBeGreaterThan(5);
    expect(rungs.length).toBeGreaterThanOrEqual(5);
    const [x, y, z] = webs[2];
    expect(B.BLOCKS[v.world.getBlock(x, y - 1, z)].name).toBe('blockbound:air');
  });
});
