import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { BLOCKS, MOVING, rsBlock } from '../../src/world/blocks';
import { encodeChunk, decodeChunk } from '../../src/save/chunkCodec';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { rig, type Rig } from './circuits';

const Y = 64;
const piston = (g: Rig, x: number, y: number, z: number, facing: B.Way, sticky = false) => g.set(x, y, z, rsBlock({ kind: 'piston', sticky, facing, extended: false }));
const row = (g: Rig, x0: number, x1: number, y = Y, z = 0) => Array.from({ length: x1 - x0 + 1 }, (_, i) => g.name(x0 + i, y, z));
const items = (g: Rig) => { const n: Record<string, number> = {}; for (const e of g.server.entities.items.values()) n[e.stack.item.slice(11)] = (n[e.stack.item.slice(11)] ?? 0) + e.stack.count; return n; };
/** A lever on the ground behind the piston at (0, Y, 0). */
const switched = (g: Rig, x = -1, z = 0) => { g.lever(x, Y, z); return () => { g.use(x, Y, z); }; };

describe('pistons', () => {
  it('push a block one cell in three ticks, and an ordinary one leaves it there', () => {
    const g = rig(), flip = switched(g);
    piston(g, 0, Y, 0, 'east'); g.set(1, Y, 0, 'stone');
    flip();
    expect(g.st('piston', 0, Y, 0).extended).toBe(false); // it is only planned
    g.run(1);
    expect(row(g, 0, 2)).toEqual(['piston_east_extended', 'moving_piston', 'moving_piston']);
    g.run(1);
    expect(row(g, 1, 2)).toEqual(['moving_piston', 'moving_piston']);
    g.run(1);
    expect(row(g, 0, 3)).toEqual(['piston_east_extended', 'piston_head_east', 'stone', 'air']);
    flip(); g.run(1);
    expect(row(g, 0, 2)).toEqual(['moving_piston', 'air', 'stone']);
    g.run(2);
    expect(row(g, 0, 2)).toEqual(['piston_east', 'air', 'stone']);
    expect(g.world.moving.size).toBe(0);
  });

  it('push twelve blocks and not thirteen', () => {
    for (const n of [12, 13]) {
      const g = rig(), flip = switched(g);
      piston(g, 0, Y, 0, 'east');
      for (let i = 1; i <= n; i++) g.set(i, Y, 0, i % 2 ? 'stone' : 'dirt');
      flip(); g.run(4);
      expect(g.st('piston', 0, Y, 0).extended).toBe(n === 12);
      expect(g.name(n + 1, Y, 0)).toBe(n === 12 ? 'dirt' : 'air');
    }
  });

  it('pull one block back when sticky, every way', () => {
    for (const [facing, dx, dy, dz] of [['east', 1, 0, 0], ['west', -1, 0, 0], ['up', 0, 1, 0], ['down', 0, -1, 0], ['north', 0, 0, -1], ['south', 0, 0, 1]] as const) {
      const g = rig(), y = 80;
      piston(g, 0, y, 0, facing, true);
      g.set(dx, y + dy, dz, 'stone'); g.set(dx * 2, y + dy * 2, dz * 2, 'dirt');
      const px = facing === 'east' || facing === 'west' ? 0 : 1, pz = px ? 0 : 1;
      g.set(px, y, pz, B.REDSTONE_BLOCK); g.run(4);
      expect([1, 2, 3].map((i) => g.name(dx * i, y + dy * i, dz * i))).toEqual([`sticky_piston_head_${facing}`, 'stone', 'dirt']);
      g.set(px, y, pz, 'air'); g.run(4);
      expect([0, 1, 2, 3].map((i) => g.name(dx * i, y + dy * i, dz * i))).toEqual([facing === 'up' ? 'sticky_piston' : `sticky_piston_${facing}`, 'stone', 'air', 'dirt']);
    }
  });

  it('cannot move what stays: obsidian, bedrock, anything that holds something, another piston at work', () => {
    for (const b of ['obsidian', 'bedrock', 'chest', 'furnace', 'crying_obsidian', 'respawn_anchor', 'anvil', 'grindstone', 'lodestone', 'enchanting_table', 'barrel', 'hopper', 'dispenser', 'dropper', 'jukebox', 'beehive', 'spawner', 'command_block', 'piston_head_up', 'piston_up_extended', 'daylight_detector', 'brewing_stand', 'campfire', 'oak_shelf']) {
      const g = rig(), flip = switched(g);
      if (!BLOCKS.some((x) => x.name === `blockbound:${b}`) && !b.startsWith('piston')) throw new Error(b);
      piston(g, 0, Y, 0, 'east');
      if (b === 'piston_up_extended' || b === 'piston_head_up') { piston(g, 1, Y - (b === 'piston_head_up' ? 1 : 0), 0, 'up'); g.set(1, Y - (b === 'piston_head_up' ? 2 : 1), 0, B.REDSTONE_BLOCK); g.run(5); }
      else g.set(1, Y, 0, b);
      const was = g.name(1, Y, 0);
      flip(); g.run(4);
      expect([b, g.st('piston', 0, Y, 0).extended, g.name(1, Y, 0)]).toEqual([b, false, was]);
    }
  });

  it('break what is weak, and it drops once', () => {
    const cases: [string, Record<string, number>][] = [['melon', {}], ['pumpkin', { pumpkin: 1 }], ['torch', { torch: 1 }], ['dandelion', { dandelion: 1 }], ['cactus', { cactus: 1 }], ['cobweb', { string: 1 }], ['redstone_wire', { redstone: 1 }], ['repeater', { repeater: 1 }], ['jack_o_lantern', { jack_o_lantern: 1 }], ['stone_pressure_plate', { stone_pressure_plate: 1 }]];
    for (const [b, drop] of cases) {
      const g = rig(), flip = switched(g);
      if (b === 'cactus') g.set(2, Y - 1, 0, 'sand');
      piston(g, 0, Y, 0, 'east'); g.set(1, Y, 0, 'stone'); g.set(2, Y, 0, b);
      flip(); g.run(1);
      const got = items(g);
      if (b === 'melon') expect(got.melon_slice).toBeGreaterThan(2); else expect([b, got]).toEqual([b, drop]);
      g.run(3);
      expect(row(g, 1, 2)).toEqual(['piston_head_east', 'stone']);
    }
    // Water is pushed away; a door goes with both halves and is one door.
    const g = rig(), flip = switched(g);
    piston(g, 0, Y, 0, 'east'); g.set(1, Y, 0, 'water');
    flip(); g.run(4);
    expect(g.name(1, Y, 0)).toBe('piston_head_east');
    for (const up of [0, 1]) {
      const h = rig();
      h.set(1, Y, 0, B.doorBlock({ kind: 'oak', half: 'lower', facing: 'east', hinge: 'left', open: false } as B.DoorState)); h.set(1, Y + 1, 0, B.doorBlock({ kind: 'oak', half: 'upper', facing: 'east', hinge: 'left', open: false } as B.DoorState));
      piston(h, 0, Y + up, 0, 'east'); h.set(0, Y + up, 1, B.REDSTONE_BLOCK);
      h.run(4);
      expect([row(h, 1, 1)[0].includes('door'), h.name(1, Y + 1, 0).includes('door'), items(h)]).toEqual([false, false, { oak_door: 1 }]);
    }
  });

  it('hear a signal at the block above them, once something tells them of it', () => {
    const g = rig();
    piston(g, 0, Y, 0, 'east'); g.set(1, Y + 1, 0, B.REDSTONE_BLOCK); // beside the block above
    g.run(4);
    expect(g.st('piston', 0, Y, 0).extended).toBe(false);
    g.set(0, Y, 1, 'stone'); g.run(4); // news of any sort
    expect(g.st('piston', 0, Y, 0).extended).toBe(true);
  });

  it('are deaf on the side they push to', () => {
    const g = rig();
    piston(g, 0, Y, 0, 'up'); g.set(0, Y + 1, 0, B.REDSTONE_BLOCK);
    g.run(4);
    expect(g.st('piston', 0, Y, 0).extended).toBe(false);
  });

  it('a signal shorter than the way leaves the block out there, and the next takes it back', () => {
    const g = rig();
    piston(g, 0, Y, 0, 'east', true); g.set(1, Y, 0, 'stone');
    const pulse = () => { g.set(0, Y, 1, B.REDSTONE_BLOCK); g.run(1); g.set(0, Y, 1, 'air'); g.run(4); };
    pulse();
    expect(row(g, 0, 2)).toEqual(['sticky_piston_east', 'air', 'stone']);
    pulse();
    expect(row(g, 0, 2)).toEqual(['sticky_piston_east', 'stone', 'air']);
  });

  it('losing its head a piston breaks, and without a piston there is no head', () => {
    const g = rig(), flip = switched(g);
    piston(g, 0, Y, 0, 'east'); flip(); g.run(4);
    g.set(1, Y, 0, 'air'); g.run(1);
    expect([row(g, 0, 1), items(g)]).toEqual([['air', 'air'], { piston: 1 }]);
    const h = rig(), flip2 = switched(h);
    piston(h, 0, Y, 0, 'east'); flip2(); h.run(4);
    const { p, send } = h.player(0.5, Y, 2.5);
    p.gameMode = 'creative';
    send({ t: 'breakBlock', x: 1, y: Y, z: 0 }); h.run(1);
    expect([row(h, 0, 1), items(h)]).toEqual([['air', 'air'], {}]);
  });

  it('an observer that is moved gives a pulse', () => {
    const g = rig(), flip = switched(g);
    piston(g, 0, Y, 0, 'east');
    g.set(1, Y, 0, rsBlock({ kind: 'observer', facing: 'up', powered: false }));
    flip(); g.run(3);
    expect(g.name(2, Y, 0)).toMatch(/^observer/);
    let pulses = 0, was = false;
    for (let i = 0; i < 12; i++) { const now = g.st('observer', 2, Y, 0).powered; if (now && !was) pulses++; was = now; g.run(1); }
    expect(pulses).toBe(1);
  });
});

describe('slime and honey', () => {
  it('take along what they touch, and that is not each other', () => {
    const g = rig();
    const y = 80;
    piston(g, 0, y, 0, 'east', true); g.set(1, y, 0, B.SLIME_BLOCK); g.set(1, y + 1, 0, 'stone'); g.set(1, y - 1, 0, 'dirt'); g.set(1, y, 1, B.HONEY_BLOCK); g.set(1, y, -1, 'obsidian'); g.set(2, y, 0, 'oak_planks');
    g.set(-1, y, 0, B.REDSTONE_BLOCK); g.run(4);
    expect([g.name(2, y, 0), g.name(3, y, 0), g.name(2, y + 1, 0), g.name(2, y - 1, 0), g.name(1, y, 1), g.name(1, y, -1)]).toEqual(['slime_block', 'oak_planks', 'stone', 'dirt', 'honey_block', 'obsidian']);
    g.set(-1, y, 0, 'air'); g.run(4);
    expect([g.name(1, y, 0), g.name(2, y, 0), g.name(1, y + 1, 0), g.name(1, y - 1, 0)]).toEqual(['slime_block', 'oak_planks', 'stone', 'dirt']);
  });

  it('count towards the twelve', () => {
    const y = 80;
    for (const extra of [0, 1]) {
      const g = rig();
      piston(g, 0, y, 0, 'east');
      for (let i = 1; i <= 6; i++) { g.set(i, y, 0, B.SLIME_BLOCK); g.set(i, y + 1, 0, 'stone'); }
      if (extra) g.set(1, y - 1, 0, 'stone');
      g.set(-1, y, 0, B.REDSTONE_BLOCK); g.run(4);
      expect(g.st('piston', 0, y, 0).extended).toBe(!extra);
    }
  });

  it('what lies on them comes along whole', () => {
    const g = rig(), y = 80;
    piston(g, 0, y, 0, 'east', true);
    for (let i = 1; i <= 3; i++) { g.set(i, y, 0, B.SLIME_BLOCK); g.set(i, y + 1, 0, 'red_carpet'); }
    g.set(-1, y, 0, B.REDSTONE_BLOCK); g.run(4);
    expect([row(g, 1, 4, y + 1), items(g)]).toEqual([['air', 'red_carpet', 'red_carpet', 'red_carpet'], {}]);
    g.set(-1, y, 0, 'air'); g.run(4);
    expect([row(g, 1, 4, y + 1), items(g)]).toEqual([['red_carpet', 'red_carpet', 'red_carpet', 'air'], {}]);
  });

  it('slime throws back who lands on it, and honey holds on to who slides down it', () => {
    const g = rig();
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) g.set(x, Y, z, B.SLIME_BLOCK);
    const p = createPhysicsState(0.5, Y + 9, 0.5), keys = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
    let top = 0, low = false;
    for (let i = 0; i < 120; i++) { tickPhysics(p, keys, g.world); if (p.vy > 0) low = true; if (low) top = Math.max(top, p.y); if (low && p.vy < 0 && p.y < Y + 2) break; }
    expect(top).toBeGreaterThan(Y + 5); expect(top).toBeLessThan(Y + 9);
    const s = createPhysicsState(0.5, Y + 9, 0.5);
    for (let i = 0; i < 60; i++) tickPhysics(s, { ...keys, sneak: true }, g.world);
    expect([s.y, s.onGround]).toEqual([Y + 1, true]);
    for (let i = 0; i < 8; i++) g.set(6, Y + i, 0, B.HONEY_BLOCK);
    const h = createPhysicsState(6 + 15 / 16 + 0.3, Y + 7, 0.5);
    let fastest = 0;
    for (let i = 0; i < 40; i++) { h.vx = -0.1; tickPhysics(h, keys, g.world); if (i > 8) fastest = Math.min(fastest, h.vy); }
    expect(h.sliding).toBe(true);
    expect(fastest).toBeGreaterThan(-0.14);
    // Honey underfoot: slow, and only a low jump.
    for (let x = -6; x <= -3; x++) for (let z = -6; z <= 6; z++) g.set(x, Y, z, B.HONEY_BLOCK);
    const w = createPhysicsState(-4.5, Y + 15 / 16, 5.5);
    let high = 0;
    for (let i = 0; i < 12; i++) { tickPhysics(w, { ...keys, jump: i === 2 }, g.world); high = Math.max(high, w.y); }
    expect(high - Y - 15 / 16).toBeGreaterThan(0.2); expect(high - Y - 15 / 16).toBeLessThan(0.4);
  });
});

describe('what stands in the way', () => {
  it('is pushed one block along, and slime throws it', () => {
    const g = rig(), flip = switched(g);
    piston(g, 0, Y, 0, 'east');
    const e = g.server.entities.spawnItem(1.5, Y, 0.5, { item: 'blockbound:stone', count: 1 })!;
    e.vx = e.vy = e.vz = 0;
    const pig = g.server.mobs.spawn('pig', 1.5, Y, 0.5)!; pig.noAi = true;
    flip(); g.run(4);
    expect(e.x).toBeGreaterThan(2.1); expect(e.x).toBeLessThan(2.6);
    expect(pig.x - pig.width / 2).toBeGreaterThan(1.99); expect(pig.x - pig.width / 2).toBeLessThan(2.2);
    const h = rig();
    piston(h, 0, Y, 0, 'up'); h.set(0, Y + 1, 0, B.SLIME_BLOCK);
    const cow = h.server.mobs.spawn('cow', 0.5, Y + 2, 0.5)!; cow.noAi = true;
    h.set(1, Y, 0, B.REDSTONE_BLOCK);
    let top = 0;
    for (let i = 0; i < 30; i++) { h.run(1); top = Math.max(top, cow.y); }
    expect(top).toBeGreaterThan(Y + 6);
  });

  it('rides along on honey, and on a lift', () => {
    const g = rig(), y = 80;
    piston(g, 0, y, 0, 'east', true); g.set(1, y, 0, B.HONEY_BLOCK);
    const pig = g.server.mobs.spawn('pig', 1.5, y + 15 / 16, 0.5)!; pig.noAi = true;
    g.run(3);
    g.set(-1, y, 0, B.REDSTONE_BLOCK); g.run(4);
    expect(pig.x).toBeCloseTo(2.5, 1);
    g.set(-1, y, 0, 'air'); g.run(4);
    expect(pig.x).toBeCloseTo(1.5, 1); expect(pig.y).toBeCloseTo(y + 15 / 16, 3);
    const h = rig();
    piston(h, 0, Y, 0, 'up', true); h.set(0, Y + 1, 0, 'stone');
    const cow = h.server.mobs.spawn('cow', 0.5, Y + 2, 0.5)!; cow.noAi = true;
    h.run(2); h.set(1, Y, 0, B.REDSTONE_BLOCK); h.run(6);
    expect(cow.y).toBeCloseTo(Y + 3, 3);
    h.set(1, Y, 0, 'air'); h.run(12);
    expect(cow.y).toBeCloseTo(Y + 2, 3);
  });

  it('is not pushed into a wall', () => {
    const g = rig(), flip = switched(g);
    piston(g, 0, Y, 0, 'east'); g.set(2, Y, 0, 'stone'); g.set(2, Y + 1, 0, 'stone');
    const pig = g.server.mobs.spawn('pig', 1.5, Y, 0.5)!; pig.noAi = true;
    flip(); g.run(4);
    expect(pig.x + pig.width / 2).toBeLessThanOrEqual(2 + 1e-6);
  });
});

/** How many of each block there are, those on their way counted as what they are. */
function census(g: Rig, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Record<string, number> {
  const n: Record<string, number> = {};
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    let id = g.get(x, y, z);
    if (id === MOVING) { const m = g.world.moving.at(x, y, z); if (!m) throw new Error(`nothing at ${x} ${y} ${z}`); if (m.source && m.extending) continue; id = m.id; }
    const s = B.RS_STATE[id];
    if (id === B.AIR || s?.kind === 'head') continue;
    const k = s?.kind === 'piston' ? `piston${s.sticky}` : s?.kind === 'observer' ? 'observer' : BLOCKS[id].name.slice(11);
    n[k] = (n[k] ?? 0) + 1;
  }
  return n;
}

describe('nothing is lost and nothing doubled', () => {
  it('a flying machine crosses from chunk to chunk', () => {
    const g = rig(3), y = 90, before = {};
    // Two halves: one pushes the other on, and is pulled after it. Each sets the other off by having moved.
    piston(g, 1, y, 0, 'east'); g.set(1, y, 1, B.SLIME_BLOCK); g.set(1, y - 1, 1, B.SLIME_BLOCK);
    g.set(1, y - 1, 0, rsBlock({ kind: 'observer', facing: 'down', powered: false }));
    g.set(2, y, 0, B.SLIME_BLOCK); g.set(2, y + 1, 0, B.SLIME_BLOCK); piston(g, 2, y, 1, 'west', true);
    g.set(2, y + 1, 1, rsBlock({ kind: 'observer', facing: 'up', powered: false }));
    g.run(4);
    Object.assign(before, census(g, -4, y - 1, -3, 50, y + 2, 4));
    g.set(1, y - 2, 0, 'stone');
    g.run(300);
    const now = census(g, -4, y - 1, -3, 50, y + 2, 4);
    expect(now).toEqual(before);
    let west = 99;
    for (let x = -4; x < 50; x++) for (let yy = y - 1; yy < y + 2; yy++) for (let z = 0; z < 2; z++) if (g.get(x, yy, z) !== B.AIR) west = Math.min(west, x);
    expect(west).toBeGreaterThan(17);
    expect(items(g)).toEqual({});
  });

  it('blocks on their way are stored with their chunk and go on', () => {
    for (const ticks of [1, 2, 3]) {
      const g = rig();
      piston(g, 14, Y, 0, 'east', true); g.set(15, Y, 0, 'stone'); g.set(16, Y, 0, 'dirt'); g.set(17, Y, 0, 'gold_block'); // over the edge of a chunk
      g.set(13, Y, 0, B.REDSTONE_BLOCK);
      const before = census(g, 10, Y, -2, 24, Y + 2, 2);
      g.run(ticks);
      for (const cx of [0, 1]) {
        const c = g.world.removeChunk(cx, 0)!;
        g.run(3);
        g.world.addChunk(decodeChunk(encodeChunk(c)));
        g.run(30);
      }
      g.run(30);
      expect(row(g, 13, 19)).toEqual(['redstone_block', 'sticky_piston_east_extended', 'sticky_piston_head_east', 'stone', 'dirt', 'gold_block', 'air']);
      expect(census(g, 10, Y, -2, 24, Y + 2, 2)).toEqual(before);
      expect(g.world.moving.size).toBe(0);
    }
  });

  it('whatever pistons do to each other', () => {
    let seed = 12345;
    const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor(seed / 4294967296 * n); };
    const ways: B.Way[] = ['up', 'down', 'north', 'south', 'east', 'west'];
    for (let round = 0; round < Number(process.env.ROUNDS ?? 8); round++) {
      const g = rig(1), y = 90, spots: [number, number, number][] = [];
      for (let i = 0; i < 70; i++) {
        const x = rnd(7) - 3, yy = y + rnd(5), z = rnd(7) - 3, k = rnd(10);
        g.world.setBlock(x, yy, z, k < 4 ? rsBlock({ kind: 'piston', sticky: k % 2 === 0, facing: ways[rnd(6)], extended: false }) : k < 6 ? B.SLIME_BLOCK : k === 6 ? B.HONEY_BLOCK : k === 7 ? rsBlock({ kind: 'observer', facing: ways[rnd(6)], powered: false }) : g.id(['stone', 'oak_planks', 'glass'][rnd(3)]));
      }
      for (let i = 0; i < 12; i++) spots.push([rnd(7) - 3, y + rnd(5), rnd(7) - 3]);
      // (Laid down piece by piece, some have gone off already: from here on nothing may come or go.)
      const box = [-9, y - 8, -9, 9, y + 12, 9] as const, power = B.REDSTONE_BLOCK;
      const put: string[] = [];
      let before: Record<string, number>;
      for (let t = 0; t < 40; t++) {
        const [x, yy, z] = spots[rnd(spots.length)], k = `${x},${yy},${z}`;
        if (g.get(x, yy, z) === B.AIR) { g.world.setBlock(x, yy, z, power); put.push(k); }
        else if (g.get(x, yy, z) === power) g.world.setBlock(x, yy, z, B.AIR);
        before = census(g, ...box); // (with the block just set or taken)
        g.run(1 + rnd(4));
        const now = census(g, ...box);
        expect([round, t, now]).toEqual([round, t, before]);
      }
      expect(items(g)).toEqual({});
    }
  }, 60000);
});
