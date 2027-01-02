import { describe, expect, it } from 'vitest';
import { afar as far, type AfarOptions } from './afar';
import { MENU_SLOT_BASE, type ServerMessage } from '../../src/game/protocol';
import { Inventory, type ItemStack } from '../../src/inventory/Inventory';
import { createPhysicsState, moveBox, tickPhysics, type MoveInput } from '../../src/player/physics';
import { SPIN_LIFT } from '../../src/inventory/trident';
import * as B from '../../src/world/blocks';
import type { World } from '../../src/world/World';

/**
 * What the player does with the things in their hands, far from the server:
 * seen and heard at once, once only, and in the end just as the server has it.
 */
const DOWN = -Math.PI / 2 + 0.01;
const afar = (o: AfarOptions = {}) => far({ guard: true, ...o });
type Far = ReturnType<typeof afar>;
const give = (f: Far, ...s: (ItemStack | string | null)[]): void => {
  s.forEach((x, i) => { f.p.inventory.slots[i] = typeof x === 'string' ? { item: `blockbound:${x}`, count: 1 } : x && { ...x, item: `blockbound:${x.item}` }; });
  f.server.markInv(f.p);
  f.settle();
  f.heard.length = f.news.length = 0;
};
const bag = (f: Far) => f.game.inventory.slots.map((s) => (s ? `${s.item.slice(11)}${s.count > 1 ? ` ${s.count}` : ''}` : '')).slice(0, 5);
const fx = (f: Far, kind: string) => f.heard.filter((m: ServerMessage) => (m.t === 'fx' && m.kind === kind) || (m.t === 'sound' && m.name === kind)).length;
/** The page and the server have the same in the bag and in the blocks around. */
const same = (f: Far): void => {
  expect(Inventory.from(f.game.inventory).snapshot()).toEqual(f.p.inventory.snapshot());
  for (let x = -6; x <= 6; x++) for (let z = -9; z <= 6; z++) for (let y = 62; y <= 68; y++) if (f.theirs.getBlock(x, y, z) !== f.world.getBlock(x, y, z)) throw new Error(`${x},${y},${z}: the page has ${B.getBlock(f.theirs.getBlock(x, y, z)).name}, the server ${B.getBlock(f.world.getBlock(x, y, z)).name}`);
  expect(f.link.wrongGuesses).toBe(0);
  // Everything there is, and nothing twice.
  const all = [...f.server.entities.all()].filter((e) => e.kind !== 'xp');
  expect([...f.things.values()].map((e) => `${e.kind} ${e.stack.item} ${e.stack.count}`).sort()).toEqual(all.map((e) => { const s = e.state(); return `${s.kind} ${s.stack.item} ${s.stack.count}`; }).sort());
  for (const e of all) expect(Math.min(...[...f.things.values()].map((o) => Math.hypot(o.x - e.x, o.y - e.y, o.z - e.z)))).toBeLessThan(0.05);
};
const has = (f: Far, item: string) => f.game.inventory.slots.reduce((n, s) => n + (s?.item === `blockbound:${item}` ? s.count : 0), 0);
const at = (f: Far, pitch: number, yaw = 0) => { f.game.pitch = f.p.pitch = pitch; f.game.yaw = f.p.yaw = yaw; };

describe('blocks and what one does to them', () => {
  it('pours a bucket out and fills it again', () => {
    const f = afar();
    give(f, 'water_bucket');
    at(f, -0.9);
    f.act({ t: 'useItem', yaw: 0, pitch: -0.9 });
    expect(bag(f)[0]).toBe('bucket');
    const z = [0, -1, -2, -3].find((z) => f.theirs.getBlock(0, 64, z) === B.WATER);
    expect(z).toBeDefined();
    expect(fx(f, 'emptyWater')).toBe(1);
    f.run(3);
    f.act({ t: 'useItem', yaw: 0, pitch: -0.9 });
    expect(bag(f)[0]).toBe('water_bucket');
    expect(f.theirs.getBlock(0, 64, z!)).toBe(B.AIR);
    f.run(60);
    expect([fx(f, 'emptyWater'), fx(f, 'fillWater')]).toEqual([1, 1]);
    same(f);
  });

  const on = (build: (w: World) => void, held: (ItemStack | string)[], face: number, sees: (w: World, f: Far) => void, sounds: string, y = 63) => {
    const f = afar({ build });
    give(f, ...held);
    f.act({ t: 'placeBlock', x: 0, y, z: -2, face });
    sees(f.theirs, f);
    expect(fx(f, sounds)).toBe(1);
    f.run(40);
    expect(fx(f, sounds)).toBe(1);
    same(f);
    return f;
  };
  it('tills the ground', () => { on(() => undefined, ['iron_hoe'], 2, (w) => expect(B.FARMLAND_MOISTURE[w.getBlock(0, 63, -2)]).toBeGreaterThanOrEqual(0), 'till'); });
  it('strips a log', () => { on((w) => w.setBlock(0, 64, -2, B.blockByName('blockbound:oak_log')!.id), ['iron_axe'], 4, (w) => expect(B.getBlock(w.getBlock(0, 64, -2)).name).toBe('blockbound:stripped_oak_log'), 'strip', 64); });
  it('lights a fire', () => { on(() => undefined, ['flint_and_steel'], 2, (w) => expect(B.FIRE_AGE[w.getBlock(0, 64, -2)]).toBeGreaterThanOrEqual(0), 'ignite'); });
  it('sets a door', () => { on(() => undefined, [{ item: 'oak_door', count: 3 }], 2, (w, f) => { expect(B.DOOR_STATE[w.getBlock(0, 64, -2)]?.half).toBe('lower'); expect(B.DOOR_STATE[w.getBlock(0, 65, -2)]?.half).toBe('upper'); expect(bag(f)[0]).toBe('oak_door 2'); }, 'place'); });
  it('fills a bottle at a cauldron', () => { on((w) => w.setBlock(0, 64, -2, B.CAULDRONS[3]), [{ item: 'glass_bottle', count: 2 }], 2, (w, f) => { expect(w.getBlock(0, 64, -2)).toBe(B.CAULDRONS[2]); expect(bag(f).slice(0, 2)).toEqual(['glass_bottle', 'water_potion']); }, 'fillBottle', 64); });
  it('puts bread on a shelf, and it is there for all to see', () => {
    const f = on((w) => w.setBlock(0, 64, -2, B.BLOCKS.find((b) => B.IS_SHELF[b.id] && b.facing === 'south')!.id), ['bread'], 4, (_, f) => { expect(bag(f)[0]).toBe(''); const d = f.heard.filter((m) => m.t === 'blockData').at(-1); expect(d && 'data' in d && JSON.stringify(d.data)).toContain('bread'); }, 'shelfPut', 64);
    expect(f.heard.filter((m) => m.t === 'blockData').length).toBeLessThanOrEqual(2);
  });
  it('picks berries: the bush is bare at once, how many fall is for the server to say', () => {
    const f = on((w) => { w.setBlock(0, 63, -2, B.GRASS_BLOCK); w.setBlock(0, 64, -2, B.SWEET_BERRY_BUSH[3]); }, [], 2, (w) => expect(w.getBlock(0, 64, -2)).toBe(B.SWEET_BERRY_BUSH[1]), 'pickBerries', 64);
    expect(f.news.length).toBe(1);
  });
  it('uses bone meal at once, and waits to see what grows', () => {
    const f = afar({ build: (w) => { w.setBlock(0, 63, -2, B.FARMLAND[7]); w.setBlock(0, 64, -2, B.WHEAT[0]); } });
    give(f, { item: 'bone_meal', count: 5 });
    f.act({ t: 'placeBlock', x: 0, y: 64, z: -2, face: 2 });
    expect(bag(f)[0]).toBe('bone_meal 4');
    expect(fx(f, 'bonemeal')).toBe(1);
    expect(f.theirs.getBlock(0, 64, -2)).toBe(B.WHEAT[0]);
    f.run(20);
    expect(fx(f, 'bonemeal')).toBe(1);
    expect(B.CROP_AGE[f.theirs.getBlock(0, 64, -2)]).toBeGreaterThan(1);
    same(f);
  });
  it('puts armor on from the hand', () => {
    const f = afar();
    give(f, 'iron_chestplate');
    f.act({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(bag(f)[0]).toBe('');
    expect(f.game.inventory.armor?.[1]?.item).toBe('blockbound:iron_chestplate');
    f.run(20);
    expect(fx(f, 'equip')).toBe(1);
    same(f);
  });
  it('takes back what the server will not have', () => {
    const f = afar();
    give(f, 'water_bucket', { item: 'snowball', count: 4 });
    at(f, -0.9);
    // Somebody took it out of their hands a moment ago.
    f.p.inventory.slots[0] = null;
    f.p.inventory.slots[1] = null;
    f.server.markInv(f.p);
    f.act({ t: 'useItem', yaw: 0, pitch: -0.9 }, { t: 'selectSlot', slot: 1 }, { t: 'useItem', yaw: 0, pitch: 0.2 });
    expect(f.things.size).toBe(1);
    f.run(60);
    expect(f.things.size).toBe(0);
    expect(bag(f).join('')).toBe('');
    for (let z = -5; z < 3; z++) expect(f.theirs.getBlock(0, 64, z)).toBe(B.AIR);
  });
});

describe('what is in a chest', () => {
  const chest = (w: World) => { w.setBlock(0, 64, -2, B.chestBlock('south', 'single')); };
  it('is known by the time it is opened, if one looked at it first', () => {
    const f = afar({ build: chest });
    f.server.blockEntities.chestAt(0, 64, -2)!.items[5] = { item: 'blockbound:diamond', count: 7 };
    f.game.facing = { x: 0, y: 64, z: -2 };
    f.run(16);
    expect(f.game.menu).toBeNull();
    f.act({ t: 'placeBlock', x: 0, y: 64, z: -2, face: 4 });
    expect(f.game.menu?.slots[5]).toEqual({ item: 'blockbound:diamond', count: 7 });
    f.act({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 5, button: 0, shift: true });
    expect(has(f, 'diamond')).toBe(7);
    f.run(40);
    expect(f.p.inventory.count('blockbound:diamond')).toBe(7);
    expect(f.server.blockEntities.chestAt(0, 64, -2)!.items[5]).toBeNull();
    same(f);
  });
  it('is nobody\'s business from far off, or with something on the lid', () => {
    const f = afar({ build: (w) => { chest(w); w.setBlock(0, 65, -2, B.STONE); w.setBlock(12, 64, -2, B.chestBlock('south', 'single')); } });
    const sent: string[] = [], send = f.p.send;
    f.p.send = (m) => { sent.push(m.t); send(m); };
    for (const x of [0, 12]) { f.game.facing = { x, y: 64, z: -2 }; f.run(20); }
    f.server.handle('a', { t: 'peek', x: 0, y: 64, z: -2 }); f.server.handle('a', { t: 'peek', x: 12, y: 64, z: -2 });
    expect(sent).not.toContain('peeked');
  });
});

describe('what flies', () => {
  for (const seed of [1, 2, 3]) {
    it(`throws snowballs: one leaves the hand, one breaks (${seed})`, () => {
      const f = afar({ seed, uneven: 2 });
      give(f, { item: 'snowball', count: 16 });
      at(f, 0.1);
      for (let i = 0; i < 3; i++) {
        f.act({ t: 'useItem', yaw: 0, pitch: 0.1 });
        expect(f.things.size).toBe(1);
        expect(bag(f)[0]).toBe(`snowball ${15 - i}`);
        f.run(50);
        expect(f.things.size).toBe(0);
      }
      expect([f.news.length, fx(f, 'eggThrow'), fx(f, 'thrownBreak')]).toEqual([3, 3, 3]);
      same(f);
    });
    it(`shoots a bow as far as it was drawn (${seed})`, () => {
      const f = afar({ seed, uneven: 2, build: (w) => { for (let y = 64; y < 68; y++) for (let x = -3; x <= 3; x++) w.setBlock(x, y, -9, B.STONE); } });
      give(f, 'bow', { item: 'arrow', count: 9 });
      at(f, 0.05);
      f.act({ t: 'startUse' });
      f.run(24);
      f.act({ t: 'stopUse' });
      expect(f.things.size).toBe(1);
      expect(bag(f)[1]).toBe('arrow 8');
      f.run(6);
      const [e] = f.things.values();
      expect(e.inGround).toBe(true); // it struck before the server had even let go of the string
      f.run(60);
      expect([f.news.length, fx(f, 'bowShoot'), fx(f, 'arrowHit')]).toEqual([1, 1, 1]);
      same(f);
    });
    it(`loads a crossbow and shoots it (${seed})`, () => {
      const f = afar({ seed, build: (w) => { for (let y = 64; y < 68; y++) for (let x = -3; x <= 3; x++) w.setBlock(x, y, -9, B.STONE); } });
      give(f, 'crossbow', { item: 'arrow', count: 9 });
      at(f, 0.05);
      f.act({ t: 'startUse' });
      f.run(26);
      f.act({ t: 'stopUse' });
      expect(f.game.inventory.slots[0]?.loaded).toBe('arrow');
      f.run(2);
      f.act({ t: 'useItem', yaw: 0, pitch: 0.05 });
      expect(f.things.size).toBe(1);
      expect(f.game.inventory.slots[0]?.loaded).toBeUndefined();
      f.run(60);
      expect([f.news.length, fx(f, 'crossbowShoot'), fx(f, 'crossbowLoad')]).toEqual([1, 1, 3]);
      same(f);
    });
    it(`throws a trident, and has it back with Loyalty (${seed})`, () => {
      const wall = (w: World) => { for (let y = 64; y < 68; y++) for (let x = -3; x <= 3; x++) w.setBlock(x, y, -9, B.STONE); };
      for (const loyal of [0, 2]) {
        const f = afar({ seed, uneven: 2, build: wall });
        give(f, { item: 'trident', count: 1, ...(loyal ? { ench: { loyalty: loyal } } : {}) });
        at(f, 0.05);
        f.act({ t: 'startUse' });
        f.run(14);
        f.act({ t: 'stopUse' });
        expect([f.things.size, bag(f)[0]]).toEqual([1, '']);
        let back = false;
        const last = new Map<number, number[]>(), jumps: number[] = [];
        f.run(loyal ? 120 : 60, () => { for (const [id, e] of f.things) { back ||= !!e.back; const o = last.get(id); if (o) jumps.push(Math.hypot(e.x - o[0], e.y - o[1], e.z - o[2])); last.set(id, [e.x, e.y, e.z]); } });
        expect([f.news.length, fx(f, 'item.trident.throw'), fx(f, 'item.trident.hit_ground'), fx(f, 'item.trident.return')]).toEqual([1, 1, 1, loyal ? 1 : 0]);
        expect([back, f.things.size, bag(f)[0]]).toEqual(loyal ? [true, 0, 'trident'] : [false, 1, '']);
        expect(Math.max(...jumps)).toBeLessThan(3);
        same(f);
      }
    });
    it(`is off behind a trident with Riptide before the server has heard of it, and is not put back (${seed})`, () => {
      const f = afar({ seed, uneven: 2, build: (w) => { w.setBlock(0, 64, 0, B.WATER); } });
      give(f, { item: 'trident', count: 1, ench: { riptide: 3 } });
      const body = createPhysicsState(0.5, 64, 0.5), still: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw: 0 };
      body.onGround = true;
      let n = 0, high = 64, puts = 0;
      const step = () => {
        for (const m of f.heard.splice(0)) {
          if (m.t === 'knockback') { n++; expect(m.spin).toBe(true); body.spin = 20; if (body.onGround) moveBox(body, 0.3, 1.8, f.theirs, 0, SPIN_LIFT, 0, false); body.vx += m.vx; body.vy += m.vy; body.vz += m.vz; }
          if (m.t === 'teleport') puts++;
        }
        tickPhysics(body, still, f.theirs);
        high = Math.max(high, body.y);
        Object.assign(f.game, { x: body.x, y: body.y, z: body.z });
        f.link.send({ t: 'move', x: body.x, y: body.y, z: body.z, yaw: f.game.yaw, pitch: f.game.pitch, onGround: body.onGround, flying: false, ...(body.spin ? { spinning: true } : {}), tp: 0 });
      };
      f.run(5, step);
      at(f, 1.2);
      f.act({ t: 'startUse' });
      f.run(12, step);
      f.act({ t: 'stopUse' });
      f.run(1, step);
      expect([n, !!body.spin]).toEqual([1, true]);
      f.run(70, step);
      expect([n, puts]).toEqual([1, 0]);
      expect(high).toBeGreaterThan(72);
      expect(Math.hypot(f.p.x - body.x, f.p.y - body.y, f.p.z - body.z)).toBeLessThan(0.1);
      expect(f.p.spin).toBeNull();
    });
    it(`drops what is in the hand (${seed})`, () => {
      const f = afar({ seed, uneven: 2 });
      give(f, { item: 'dirt', count: 5 });
      at(f, 0.3);
      f.act({ t: 'drop', all: false });
      f.run(2);
      f.act({ t: 'drop', all: true });
      expect(f.things.size).toBe(2);
      const last = new Map<number, number[]>(), jumps: number[] = [];
      f.run(30, () => { for (const [id, e] of f.things) { const o = last.get(id); if (o) jumps.push(Math.hypot(e.x - o[0], e.y - o[1], e.z - o[2])); last.set(id, [e.x, e.y, e.z]); } });
      expect(Math.max(...jumps)).toBeLessThan(0.8); // on their way, never put somewhere else
      f.run(90);
      expect(f.game.inventory.slots[0] === null).toBe(f.p.inventory.slots[0] === null);
      same(f);
    });
  }
  it('gives what is in a block the moment it breaks', () => {
    const f = afar();
    f.act({ t: 'startBreak', x: 0, y: 63, z: -3 });
    f.run(20);
    f.act({ t: 'breakBlock', x: 0, y: 63, z: -3 });
    expect(f.things.size).toBe(1);
    f.run(40);
    expect(f.news.length).toBe(1);
    same(f);
  });
  it('throws a pearl, and is where it lands when it lands', () => {
    const f = afar({ way: 3 });
    give(f, { item: 'ender_pearl', count: 4 });
    at(f, 0.3);
    f.act({ t: 'useItem', yaw: 0, pitch: 0.3 });
    expect(f.heard.filter((m) => m.t === 'cooldown').length).toBe(1);
    let gone = -1, there = -1, n = 0;
    f.run(80, () => { n++; if (gone < 0 && !f.things.size) gone = n; if (there < 0 && f.heard.some((m) => m.t === 'teleport')) there = n; });
    expect(there).toBeGreaterThan(0);
    expect(Math.abs(gone - there)).toBeLessThanOrEqual(2);
    expect([f.news.length, f.heard.filter((m) => m.t === 'cooldown').length]).toEqual([1, 1]);
  });
  for (const [way, uneven] of [[0, 0], [3, 0], [6, 4]]) it(`is lifted off its feet by a charge of wind the moment it bursts, once, and is not put back (${way} + ${uneven} ticks)`, () => {
    const f = afar({ way, uneven }), b = { ...createPhysicsState(0.5, 64, 0.5), onGround: true };
    give(f, { item: 'wind_charge', count: 3 });
    const still = { forward: 0, strafe: 0, jump: false, sneak: false } as unknown as MoveInput;
    let heard = f.heard.length, top = 64, first = -1, pushes = 0, n = 0;
    const live = () => {
      n++;
      for (; heard < f.heard.length; heard++) {
        const m = f.heard[heard];
        if (m.t === 'teleport') throw new Error(`put back after ${n} ticks: ${(f.server.guard as unknown as { why: string }).why}`);
        if (m.t === 'knockback') { pushes++; if (first < 0) first = n; b.vx += m.vx; b.vy += m.vy; b.vz += m.vz; }
      }
      tickPhysics(b, still, f.theirs);
      top = Math.max(top, b.y);
      Object.assign(f.game, { x: b.x, y: b.y, z: b.z });
      f.link.send({ t: 'move', x: b.x, y: b.y, z: b.z, yaw: 0, pitch: f.game.pitch, onGround: b.onGround, sprinting: false, sneaking: false, flying: false } as never);
    };
    f.run(5, live);
    for (let i = 1; i <= 3; i++) {
      at(f, DOWN); top = 64; first = -1; n = 0;
      f.act({ t: 'useItem', yaw: 0, pitch: DOWN });
      f.run(70, live);
      expect(first, 'felt').toBeLessThanOrEqual(3);
      expect(top).toBeGreaterThan(66);
      expect(pushes).toBe(i);
      expect(Math.hypot(f.p.x - b.x, f.p.y - b.y, f.p.z - b.z)).toBeLessThan(0.01);
    }
    expect([fx(f, 'gust'), fx(f, 'entity.wind_charge.wind_burst'), fx(f, 'entity.wind_charge.throw')]).toEqual([3, 3, 3]);
    expect(f.p.stats.health).toBe(20);
    same(f);
  });
  it('lays maps on a cartography table at once; what comes of it the server says', () => {
    const f = afar({ way: 5, build: (w) => w.setBlock(0, 64, -2, B.blockByName('blockbound:cartography_table')!.id) });
    give(f, { item: 'paper', count: 5 });
    at(f, -0.4);
    f.act({ t: 'placeBlock', x: 0, y: 64, z: -2, face: 4, id: 0 } as never);
    expect(f.game.menu?.kind).toBe('cartography');
    f.settle();
    expect(f.game.menu?.kind).toBe('cartography');
    f.act({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false } as never);
    f.settle();
    same(f);
  });
  it('casts a rod and reels it in', () => {
    const f = afar();
    give(f, 'fishing_rod');
    at(f, -0.2);
    f.act({ t: 'useItem', yaw: 0, pitch: -0.2 });
    expect(f.things.size).toBe(1);
    f.run(40);
    expect(f.things.size).toBe(1);
    same(f);
    f.act({ t: 'useItem', yaw: 0, pitch: -0.2 });
    expect(f.things.size).toBe(0);
    f.run(40);
    expect([f.news.length, fx(f, 'cast'), fx(f, 'reel')]).toEqual([1, 1, 1]);
    same(f);
  });
  it('puts a boat down, and steps into it', () => {
    const f = afar();
    give(f, 'motor_boat');
    at(f, DOWN / 2);
    f.act({ t: 'useItem', yaw: 0, pitch: DOWN / 2 });
    const adds = () => f.heard.flatMap((m) => (m.t === 'mobAdd' ? [m.mob] : []));
    expect(adds().length).toBe(1);
    expect(bag(f)[0]).toBe('');
    // Asked for by the only name it has yet.
    f.act({ t: 'interact', id: adds()[0].id });
    f.run(30);
    expect(adds().length).toBe(2);
    expect(f.heard.filter((m) => m.t === 'entityRemove').length).toBe(1);
    expect(f.p.riding).toBe(adds()[1].id);
  });
});

describe('meals', () => {
  it('eats a loaf in its time, however far away the server is', () => {
    const f = afar({ way: 5, uneven: 3 });
    f.p.stats.food = 10;
    give(f, { item: 'bread', count: 3 });
    f.act({ t: 'startUse' });
    let n = 0;
    while (!f.heard.some((m) => m.t === 'useFinished') && n < 100) { f.run(1); n++; }
    expect(n).toBeGreaterThanOrEqual(31);
    expect(n).toBeLessThanOrEqual(33);
    expect(bag(f)[0]).toBe('bread 2');
    expect(f.game.stats!.food).toBe(15);
    // The next at once.
    f.act({ t: 'startUse' });
    f.run(70);
    expect(f.heard.filter((m) => m.t === 'useFinished').length).toBe(2);
    expect(bag(f)[0]).toBe('bread');
    expect(f.p.stats.food).toBe(20);
    expect(f.game.stats!.food).toBe(20);
    same(f);
  });
  it('is not done when it is broken off', () => {
    const f = afar();
    f.p.stats.food = 10;
    give(f, { item: 'bread', count: 3 });
    f.act({ t: 'startUse' });
    f.run(20);
    f.act({ t: 'stopUse' });
    f.run(40);
    expect(f.p.stats.food).toBe(10);
    same(f);
  });
});

describe('picking up', () => {
  /** On foot, as the game walks. */
  const walk = (f: Far, to: [number, number], each?: () => void) => {
    const b = createPhysicsState(f.game.x, f.game.y, f.game.z), left = () => Math.hypot(to[0] - b.x, to[1] - b.z);
    for (let i = 0; i < 200 && (left() > 0.3 || Math.hypot(b.vx, b.vz) > 0.01); i++) {
      const yaw = Math.atan2(b.x - to[0], b.z - to[1]);
      tickPhysics(b, { forward: left() > 0.3 ? 1 : 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw, speed: 1 } as MoveInput, f.theirs);
      Object.assign(f.game, { x: b.x, y: b.y, z: b.z });
      f.act({ t: 'move', x: b.x, y: b.y, z: b.z, yaw, pitch: 0, onGround: b.onGround, flying: false });
      f.run(1, each);
    }
  };
  const put = (f: Far) => f.heard.filter((m) => m.t === 'teleport').length;
  const mine = (f: Far) => f.heard.filter((m) => m.t === 'itemPickup').length;
  for (const seed of [1, 2, 3, 4]) {
    it(`what one digs is in the bag as soon as one may have it (${seed})`, () => {
      const f = afar({ seed, uneven: 2, way: 3 + seed, build: (w) => w.setBlock(0, 64, -1, B.DIRT) });
      f.act({ t: 'startBreak', x: 0, y: 64, z: -1 });
      f.run(20);
      f.act({ t: 'breakBlock', x: 0, y: 64, z: -1 });
      f.run(12);
      expect(has(f, 'dirt')).toBe(0);
      f.run(5);
      expect(has(f, 'dirt')).toBe(1);
      // It goes straight on: one uses it, digs more, moves it about.
      let seen = 0;
      f.run(40, () => { if (has(f, 'dirt') !== 1) seen++; });
      expect(seen).toBe(0); // never away again
      expect(mine(f)).toBe(1);
      same(f);
    });
    it(`what lies about, walking over it (${seed})`, () => {
      const f = afar({ seed, uneven: 2, way: 3 + seed });
      for (let i = 0; i < 6; i++) f.server.entities.spawnItem(3.5, 64.2, 0.5 - i * 1.5, { item: i % 2 ? 'blockbound:stick' : 'blockbound:coal', count: 1 + i }, [0, 0, 0]);
      f.run(40);
      f.heard.length = 0;
      walk(f, [2.5, 0.5]);
      const got: number[] = [];
      walk(f, [2.5, -8], () => got.push(has(f, 'coal') + has(f, 'stick')));
      for (let i = 1; i < got.length; i++) expect(got[i]).toBeGreaterThanOrEqual(got[i - 1]);
      expect(put(f)).toBe(0);
      expect(got.at(-1)).toBe(21);
      f.run(60);
      expect(f.p.inventory.slots.reduce((n, s) => n + (s?.count ?? 0), 0)).toBe(21);
      expect(mine(f)).toBe(6);
      same(f);
    });
  }
  it('digs and places what it has just dug, faster than the server can answer', () => {
    const f = afar({ way: 6, build: (w) => w.setBlock(0, 64, -1, B.DIRT) });
    for (let i = 0; i < 5; i++) {
      f.act({ t: 'startBreak', x: 0, y: 64, z: -1 });
      f.run(20);
      f.act({ t: 'breakBlock', x: 0, y: 64, z: -1 });
      f.run(15);
      expect(has(f, 'dirt')).toBe(1);
      f.act({ t: 'placeBlock', x: 0, y: 63, z: -1, face: 2 });
      expect(has(f, 'dirt')).toBe(0);
      expect(f.theirs.getBlock(0, 64, -1)).not.toBe(B.AIR);
      f.run(3);
    }
    f.run(60);
    expect(mine(f)).toBe(5);
    same(f);
  });
  it('gives back what somebody else was quicker to take', () => {
    const f = afar({ way: 5 });
    const e = f.server.entities.spawnItem(3.5, 64.2, 0.5, { item: 'blockbound:coal', count: 3 }, [0, 0, 0])!;
    f.run(40);
    let had = false;
    walk(f, [2.6, 0.5], () => { if (has(f, 'coal') === 3 && !had) { had = true; f.server.entities.remove(e); } });
    expect(had).toBe(true);
    f.run(60);
    expect(has(f, 'coal')).toBe(0);
    expect(f.things.size).toBe(0);
    same(f);
  });
  it('shows it again when the server would not have it picked up', () => {
    const f = afar({ way: 5 });
    const e = f.server.entities.spawnItem(3.5, 64.2, 0.5, { item: 'blockbound:coal', count: 3 }, [0, 0, 0])!;
    f.run(40);
    e.pickupDelay = 32767;
    let had = false;
    walk(f, [2.6, 0.5], () => { had ||= has(f, 'coal') === 3; });
    expect(had).toBe(true);
    f.run(30);
    expect(has(f, 'coal')).toBe(0);
    expect(f.things.size).toBe(1);
  });
  it('leaves what does not fit', () => {
    const f = afar();
    f.p.inventory.slots.forEach((_, i) => { f.p.inventory.slots[i] = { item: 'blockbound:dirt', count: i ? 64 : 62 }; });
    f.server.markInv(f.p);
    f.server.entities.spawnItem(1.5, 64.2, 0.5, { item: 'blockbound:dirt', count: 5 }, [0, 0, 0]);
    f.run(60);
    expect(f.p.inventory.slots[0]!.count).toBe(64);
    same(f);
  });
  it('two that became one there are two here, and both in the bag', () => {
    const f = afar({ way: 6 });
    f.server.entities.spawnItem(3.4, 64.2, 0.5, { item: 'blockbound:coal', count: 1 }, [0, 0, 0]);
    f.server.entities.spawnItem(3.6, 64.2, 0.5, { item: 'blockbound:coal', count: 1 }, [0, 0, 0]);
    f.run(80);
    walk(f, [2.6, 0.5]);
    f.run(60);
    expect(has(f, 'coal')).toBe(2);
    same(f);
  });
});

describe('aiming at what one sees', () => {
  /** Arrows at somebody who runs to and fro, 7 blocks off: hits seen on the page, and those the server counts. */
  const shots = (lag: boolean) => {
    const f = afar({ way: 3 });
    f.p.lag = lag ? 3 * 2 + 4 : 0; // (as server/room.ts has it)
    const m = f.server.mobs.spawn('husk', 0.5, 64, -7, 0)!;
    m.noAi = true; m.persistent = true;
    give(f, 'bow', { item: 'arrow', count: 64 });
    let t = 0;
    const step = () => { t++; m.health = 20; m.hurtTime = m.invulnerable = 0; m.x = 0.5 + Math.sin(t / 9) * 2.5; m.z = -7; m.vx = m.vz = 0; };
    const page = () => f.heard.filter((e) => e.t === 'mobEvent' && e.event === 'hurt').length;
    let here = 0, there = 0, both = 0;
    const hurt = f.server.mobs.hurt.bind(f.server.mobs);
    let struck = 0;
    f.server.mobs.hurt = (...a) => { if (a[2]?.cause === 'arrow') struck++; return hurt(...a); };
    for (let i = 0; i < 30; i++) {
      f.act({ t: 'startUse' });
      f.run(22, step);
      f.heard.length = struck = 0;
      const o = f.mobs.get(m.id)!, yaw = Math.atan2(f.game.x - o.x, f.game.z - o.z);
      at(f, 0.02, yaw);
      f.act({ t: 'move', x: 0.5, y: 64, z: 0.5, yaw, pitch: 0.02, onGround: true, flying: false }, { t: 'stopUse' });
      f.run(25 + (i % 4), step);
      const h = page() > 0, s = struck > 0;
      here += +h; there += +s; both += +(h && s);
    }
    return { here, there, both };
  };
  it('an arrow that strikes here strikes there', () => {
    const now = shots(true), before = shots(false);
    expect(now.here).toBeGreaterThan(8);
    expect(now.both / now.here).toBeGreaterThan(0.85);
    expect(now.both).toBeGreaterThan(before.both);
  });
});
