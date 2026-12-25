import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { rsBlock } from '../../src/world/blocks';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { MoveGuard } from '../../src/server/moveGuard';
import type { ServerMessage } from '../../src/game/protocol';
import { PLAYER_WIDTH, createPhysicsState, poseHeight, tickPhysics, type MoveInput } from '../../src/player/physics';
import { CutPushes, shoveBody, type Shoved } from '../../src/player/shove';
import { heading, shoveOf, unpackMoving, type Moving } from '../../src/world/moving';
import { Random } from '../../src/world/gen/random';
import { flatWorld } from './helpers';

const Y = 64, idle: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };

/** A server with its guard, and someone far from it with a world of their own that hears of everything `lag` ticks later, and only every `clump` ticks, all of it at once. */
function afar(lag: number, x: number, y: number, z: number, uneven = 0, stands: [number, number, number, number][] = [], clump = 1) {
  const world = flatWorld(2, 64), theirs = flatWorld(2, 64), rng = new Random(lag * 31 + 7);
  for (const w of [world, theirs]) for (const [bx, by, bz, id] of stands) w.setBlock(bx, by, bz, id);
  const server = new GameServer(world, { seed: 5, difficulty: 'peaceful' });
  server.mobs.spawning = false;
  let now = 0, back = 0, tp = 0;
  const guard = new MoveGuard(world, () => server.tickCount, () => 0, () => now * 50);
  const down: { at: number; f: () => void }[] = [], up: { at: number; f: () => void }[] = [];
  // (What comes late comes in its order, and now and then several ticks of it at once.)
  const late = (q: typeof down, f: () => void) => { q.push({ at: Math.max(now + lag + (uneven ? rng.nextInt(uneven + 1) : 0), q[q.length - 1]?.at ?? 0), f }); };
  // A tick's worth goes out together: the blocks first, then all else.
  let blocks: (() => void)[] = [], words: (() => void)[] = [];
  world.onBlockChanged((c) => { guard.blockChanged(c.x, c.y, c.z); blocks.push(() => theirs.setBlock(c.x, c.y, c.z, c.id)); });
  const body = createPhysicsState(x, y, z);
  let shoved: Shoved = { tick: -1, by: [0, 0, 0] };
  const cuts = new CutPushes();
  const push = (m: Moving, from: number, step: number, so: Shoved) => {
    const h = PLAYER_WIDTH / 2, ht = poseHeight(body.crouching), all = shoveOf(m, from, step, { minX: body.x - h, minY: body.y, minZ: body.z - h, maxX: body.x + h, maxY: body.y + ht, maxZ: body.z + h }, body.onGround);
    if (!all) return;
    theirs.moving.skip = heading(m);
    try { for (const s of all) shoveBody(theirs, body, h, ht, s, so); } finally { theirs.moving.skip = -1; }
  };
  theirs.moving.left = (m) => cuts.rest(m, now, push);
  const take = (m: ServerMessage) => {
    if (m.t === 'teleport') { Object.assign(body, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, onGround: false }); tp = m.tp; back++; }
    if (m.t === 'moving') { const g = theirs.moving.newGroup(); for (let i = 0; i < m.d.length; i += 5) { const e = unpackMoving(m.d, i, g); if (e && theirs.getBlock(e.x, e.y, e.z) === B.MOVING) theirs.moving.add(e); } }
  };
  const p: ServerPlayer = createServerPlayer({ id: 'a', x, y, z, gameMode: 'survival', send: (m) => { guard.told(p, m as never); const c = structuredClone(m); words.push(() => take(c)); } });
  server.addPlayer(p);
  blocks = []; words = [];
  server.guard = guard;
  const run = (n: number, input: (i: number) => Partial<MoveInput> = () => ({}), each?: () => void) => {
    for (let i = 0; i < n; i++) {
      while (now % clump === 0 && down.length && down[0].at <= now) down.shift()!.f();
      theirs.moving.step();
      if (shoved.tick !== now) shoved = { tick: now, by: [0, 0, 0] };
      for (const m of theirs.moving) if (m.now > m.was) push(m, m.was, m.now - m.was, shoved);
      const inp = { ...idle, ...input(i) };
      tickPhysics(body, inp, theirs);
      const msg = { t: 'move' as const, x: body.x, y: body.y, z: body.z, yaw: inp.yaw, pitch: 0, onGround: body.onGround, flying: false, sprinting: body.sprinting, sneaking: body.crouching, jumped: body.jumped, tp };
      late(up, () => server.handle('a', msg));
      while (up.length && up[0].at <= now) up.shift()!.f();
      server.tick();
      const all = [...blocks, ...words];
      blocks = []; words = [];
      late(down, () => { for (const f of all) f(); });
      now++;
      each?.();
    }
  };
  return { guard, world, theirs, server, p, body, run, back: () => back };
}
const piston = (facing: B.Way, sticky = true) => rsBlock({ kind: 'piston', sticky, facing, extended: false });

describe('a player far from the server', () => {
  for (const [lag, uneven] of [[0, 0], [3, 0], [4, 3], [8, 4]]) {
    it(`is lifted, launched and pushed without being pulled back (${lag} ticks away${uneven ? ', unevenly' : ''})`, () => {
      const g = afar(lag, 0.5, Y + 2, 0.5, uneven, [[0, Y, 0, piston('up')], [0, Y + 1, 0, B.STONE]]), at = (x: number, y: number, z: number, id: number) => g.world.setBlock(x, y, z, id);
      const pulse = (x: number, y: number, z: number, on: number, off: number) => { at(x, y, z, B.REDSTONE_BLOCK); g.run(on); at(x, y, z, B.AIR); g.run(off); };
      g.run(20);
      for (let i = 0; i < 3; i++) { pulse(1, Y, 0, 12, 14); }
      g.run(20);
      expect([g.back(), Math.round(g.body.y * 100) / 100]).toEqual([0, Y + 2]);
      // Slime throws them high.
      at(0, Y + 1, 0, B.SLIME_BLOCK);
      g.run(20 + lag * 2);
      let top = 0;
      for (let i = 0; i < 3; i++) { at(1, Y, 0, B.REDSTONE_BLOCK); g.run(8, undefined, () => { top = Math.max(top, g.body.y); }); at(1, Y, 0, B.AIR); g.run(70, undefined, () => { top = Math.max(top, g.body.y); }); }
      expect(top).toBeGreaterThan(Y + 6);
      expect(g.back()).toBe(0);
    });
    it(`is pushed and carried sideways, and thrown (${lag} ticks away${uneven ? ', unevenly' : ''})`, () => {
      for (const what of [B.STONE, B.SLIME_BLOCK, B.HONEY_BLOCK]) {
        const g = afar(lag, 0.5, Y, 0.5, uneven), at = (x: number, y: number, z: number, id: number) => g.world.setBlock(x, y, z, id);
        at(-2, Y + 1, 0, piston('east')); at(-1, Y + 1, 0, what);
        g.run(20);
        for (let i = 0; i < 2; i++) { at(-3, Y + 1, 0, B.REDSTONE_BLOCK); g.run(14); at(-3, Y + 1, 0, B.AIR); g.run(14); }
        expect(g.body.x).toBeGreaterThan(1.2);
        expect([what, g.back()]).toEqual([what, 0]);
        // Standing on honey they come along, there and back.
        const h = afar(lag, 0.5, Y + 2, 0.5, uneven, [[-1, Y + 1, 0, piston('east')], [0, Y + 1, 0, B.HONEY_BLOCK]]);
        h.run(20 + lag * 2);
        h.world.setBlock(-2, Y + 1, 0, B.REDSTONE_BLOCK); h.run(14 + lag * 2); expect(h.body.x).toBeCloseTo(1.5, 1);
        h.world.setBlock(-2, Y + 1, 0, B.AIR); h.run(14 + lag * 2); expect(h.body.x).toBeCloseTo(0.5, 1);
        expect(h.back()).toBe(0);
      }
    });
  }
  // (A slow page, or a bad line: the push and its end come in one go.)
  for (const clump of [4, 10]) {
    it(`ends up where it should when it all comes ${clump} ticks at a time`, () => {
      for (const what of [B.STONE, B.SLIME_BLOCK, B.HONEY_BLOCK]) for (let off = 0; off < clump; off += clump > 4 ? 3 : 1) {
        const g = afar(2, 0.5, Y, 0.5, 0, [], clump), at = (x: number, y: number, z: number, id: number) => g.world.setBlock(x, y, z, id);
        at(-2, Y + 1, 0, piston('east')); at(-1, Y + 1, 0, what); g.run(20 + off);
        at(-3, Y + 1, 0, B.REDSTONE_BLOCK); g.run(16 + clump);
        // Clear of the block that stands at 0 to 1 now, and there for the server too.
        expect([clump, what, off, g.back(), g.body.x >= 1.24, Math.abs(g.p.x - g.body.x) < 0.02]).toEqual([clump, what, off, 0, true, true]);
        if (what === B.SLIME_BLOCK) continue;
        // Up on a lift, and back down.
        const l = afar(2, 0.5, Y + 2, 0.5, 0, [[0, Y, 0, piston('up')], [0, Y + 1, 0, what]], clump);
        l.run(20 + off); l.world.setBlock(1, Y, 0, B.REDSTONE_BLOCK); l.run(16 + clump);
        expect([clump, what, off, l.back(), Math.round(l.body.y * 100) / 100]).toEqual([clump, what, off, 0, Y + (what === B.STONE ? 3 : 2.94)]);
        l.world.setBlock(1, Y, 0, B.AIR); l.run(24 + clump);
        expect([clump, what, off, l.back(), Math.round(l.body.y * 100) / 100]).toEqual([clump, what, off, 0, Y + (what === B.STONE ? 2 : 1.94)]);
      }
    });
  }
  it('gets a whole block at once from a piston only once for each time it goes', () => {
    const g = afar(0, 0.5, Y, 1.7), move = (x: number) => { g.server.handle('a', { t: 'move', x, y: Y, z: 1.7, yaw: 0, pitch: 0, onGround: true, flying: false, sprinting: false, sneaking: false, jumped: false, tp: g.back() } as never); return g.p.x; };
    g.world.setBlock(-2, Y + 1, 0, piston('east')); g.run(20);
    expect(move(1.5)).toBeCloseTo(0.5, 1); // nothing went yet
    g.run(5); const x = g.p.x;
    g.world.setBlock(-3, Y + 1, 0, B.REDSTONE_BLOCK); g.run(1);
    expect(move(x + 1)).toBeCloseTo(x + 1, 3);
    expect(move(x + 2)).toBeCloseTo(x + 1, 1);
  });
  it('jumps about on slime and honey as they like', () => {
    for (const seed of (process.env.SEEDS ?? '1,2,3,4').split(',').map(Number)) {
      const g = afar(3, 0.5, Y + 3, 0.5, 2), rng = new Random(seed);
      for (let x = -14; x < 14; x++) for (let z = -14; z < 14; z++) { const k = rng.nextInt(6); if (k < 3) g.world.setBlock(x, Y + rng.nextInt(2), z, [B.SLIME_BLOCK, B.HONEY_BLOCK, B.SLIME_BLOCK][k]); }
      let inp: Partial<MoveInput> = {};
      g.run(1500, (i) => { if (i % 9 === 0) inp = { forward: rng.nextInt(4) ? 1 : 0, strafe: rng.nextInt(3) - 1, jump: rng.nextInt(2) === 0, sprint: rng.nextInt(2) === 0, sneak: rng.nextInt(8) === 0, yaw: rng.next() * 6.28 }; if (Math.abs(g.body.x) > 11 || Math.abs(g.body.z) > 11) inp = { ...inp, yaw: Math.atan2(g.body.x, g.body.z), forward: 1, strafe: 0 }; return inp; });
      expect([seed, g.back()]).toEqual([seed, 0]);
    }
  });
});
