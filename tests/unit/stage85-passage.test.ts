import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import { HELL, OVER, frame, setup } from './realms';
import * as B from '../../src/world/blocks';
import { carryInBubbles } from '../../src/world/bubbles';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { raycast } from '../../src/interaction/raycast';

const bb = (s: string) => `blockbound:${s}`;

/** A shaft of water, `deep` blocks from its bed up, at (4, 4), walled in. */
function shaft(bed: number, deep = 10) {
  const f = field(), w = f.world;
  for (let y = 63; y < 64 + deep; y++) for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) w.setBlock(x, y, z, x === 4 && z === 4 && y > 63 ? B.WATER : B.STONE);
  w.setBlock(4, 63, 4, bed);
  f.run(30);
  return f;
}
const idle = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };

describe('bubble columns', () => {
  it('rise from soul sand and sink over magma a second after water covers them, up to the surface', () => {
    for (const [bed, col] of [[B.SOUL_SAND, B.BUBBLES_UP], [B.MAGMA_BLOCK, B.BUBBLES_DOWN]]) {
      const { world } = shaft(bed);
      for (let y = 64; y < 74; y++) expect(world.getBlock(4, y, 4), String(y)).toBe(col);
      expect(world.getBlock(4, 74, 4)).toBe(B.AIR);
    }
    expect(shaft(B.STONE).world.getBlock(4, 66, 4)).toBe(B.WATER);
  });
  it('turn round when their bed is changed, end when it goes, and are broken by a block in the way', () => {
    const f = shaft(B.SOUL_SAND);
    f.world.setBlock(4, 63, 4, B.MAGMA_BLOCK); f.run(30);
    expect(f.world.getBlock(4, 73, 4)).toBe(B.BUBBLES_DOWN);
    f.world.setBlock(4, 68, 4, B.STONE); f.run(30);
    expect(f.world.getBlock(4, 67, 4)).toBe(B.BUBBLES_DOWN); expect(f.world.getBlock(4, 70, 4)).toBe(B.WATER);
    f.world.setBlock(4, 68, 4, B.WATER); f.run(30);
    expect(f.world.getBlock(4, 73, 4)).toBe(B.BUBBLES_DOWN);
    f.world.setBlock(4, 63, 4, B.STONE); f.run(10);
    for (let y = 64; y < 74; y++) expect(f.world.getBlock(4, y, 4)).toBe(B.WATER);
  });
  it('carry a player up and throw them out, or hold them under; whoever flies feels nothing', () => {
    const up = shaft(B.SOUL_SAND), p = createPhysicsState(4.5, 64, 4.5);
    let top = 0;
    for (let i = 0; i < 80; i++) { tickPhysics(p, idle, up.world); top = Math.max(top, p.y); }
    expect(top).toBeGreaterThan(74);
    const down = shaft(B.MAGMA_BLOCK), q = createPhysicsState(4.5, 73, 4.5);
    for (let i = 0; i < 120; i++) tickPhysics(q, idle, down.world);
    expect(q.y).toBeCloseTo(64, 1);
    const fly = createPhysicsState(4.5, 68, 4.5); fly.flying = true;
    for (let i = 0; i < 40; i++) tickPhysics(fly, idle, up.world);
    expect(fly.y).toBeCloseTo(68, 3);
  });
  it('give breath to who is in them, and lift items and mobs', () => {
    const f = shaft(B.SOUL_SAND), { p } = f.a;
    p.stats.air = 100; Object.assign(p, { x: 4.5, y: 66, z: 4.5 }); f.run(5);
    expect(p.stats.air).toBeGreaterThan(100);
    p.x = 0.5; p.z = 8.5; p.y = 64;
    const e = f.server.entities.spawnItem(4.5, 64.2, 4.5, S('diamond'), [0, 0, 0], 1e6)!, m = f.server.mobs.spawn('chicken', 4.5, 64, 4.5, 0); m.noAi = false;
    let item = 0, mob = 0;
    for (let i = 0; i < 100; i++) { f.run(1); item = Math.max(item, e.y); mob = Math.max(mob, m.y); }
    expect(item).toBeGreaterThan(73); expect(mob).toBeGreaterThan(73);
  });
  it('can be scooped up with a bucket like any still water', () => {
    const f = shaft(B.SOUL_SAND, 2), { p } = f.a;
    Object.assign(p, { x: 4.5, y: 67, z: 4.5, flying: false }); f.a.hold(S('bucket'));
    expect(raycast(f.world, 4.5, 68.62, 4.5, 0, -1, 0, 5, true)?.block).toBe(B.BUBBLES_UP);
    f.a.send({ t: 'useItem', yaw: 0, pitch: -Math.PI / 2 });
    expect(f.a.held()?.item).toBe(bb('water_bucket'));
  });
  it('the push is that of Java: 0.06 a cell up to 0.7, 0.1 to 1.8 at the top, 0.03 down to 0.3', () => {
    const { world } = shaft(B.SOUL_SAND), b = { x: 4.5, y: 66.1, z: 4.5, vy: 0 };
    carryInBubbles(world, b, 0.1, 0.5); expect(b.vy).toBeCloseTo(0.06, 6);
    b.vy = 0.69; carryInBubbles(world, b, 0.1, 0.5); expect(b.vy).toBeCloseTo(0.7, 6);
    b.y = 73.2; b.vy = 1.75; carryInBubbles(world, b, 0.1, 0.5); expect(b.vy).toBeCloseTo(1.8, 6);
    const down = shaft(B.MAGMA_BLOCK).world; b.y = 66.1; b.vy = 0; carryInBubbles(down, b, 0.1, 0.5); expect(b.vy).toBeCloseTo(-0.03, 6);
  });
});

describe('through a portal', () => {
  const open = (saved = {}) => { const s = setup(saved); frame(s.over, 0, 64, 0); expect(s.main.portals.light(0, 64, 0)).toBe(true); return s; };
  it.each([0.6, 1.6, 3, 4.5])('arrows at %s blocks a tick, from far or near, with whose they are and what they do', (speed) => {
    for (let back = 0.5; back < (speed < 1 ? 4 : 6); back += 0.7) {
      const s = open(), a = s.main.entities.spawnArrow(1, 65.4, 0.5 + back);
      a.shoot(0, 0.02, -1, speed, 0, () => 0.5); a.owner = 'someone'; a.ownerName = 'Someone'; a.pickup = 'allowed'; a.punch = 2; a.spectral = true;
      for (let i = 0; i < 20 && !s.other.entities.arrows.size; i++) s.run(1);
      expect(s.main.entities.arrows.size, `${speed} from ${back}`).toBe(0);
      const [b] = [...s.other.entities.arrows.values()];
      expect(b).toMatchObject({ owner: 'someone', ownerName: 'Someone', pickup: 'allowed', punch: 2, spectral: true, inGround: false });
      expect(Math.hypot(b.vx, b.vz)).toBeGreaterThan(speed * 0.8);
      // And on out of the other side.
      s.run(30);
      expect(s.main.entities.arrows.size + s.other.entities.arrows.size).toBe(1); expect(s.other.entities.arrows.size).toBe(1);
    }
  }, 20_000); // eight worlds each
  it('a fast arrow that has not reached it, or hits something before it, stays on this side', () => {
    const s = open();
    s.over.setBlock(1, 65, 2, B.STONE);
    const a = s.main.entities.spawnArrow(1.5, 65.4, 5); a.shoot(0, 0, -1, 4, 0, () => 0.5);
    s.run(5);
    expect(a.inGround).toBe(true); expect(s.main.entities.arrows.size).toBe(1); expect(s.other.entities.arrows.size).toBe(0);
  });
  it('waits in the sheet while the other side loads, and is let go when that takes too long or the portal goes', () => {
    const s = open(); s.open[HELL] = false;
    const a = s.main.entities.spawnArrow(1, 65.4, 4); a.shoot(0, 0, -1, 3, 0, () => 0.5);
    s.run(60);
    expect(s.main.entities.arrows.size).toBe(1); expect(Math.abs(a.z - 0.5)).toBeLessThan(0.4); expect(Math.hypot(a.vx, a.vz)).toBeGreaterThan(2.5);
    s.open[HELL] = true; s.run(1);
    expect(s.main.entities.arrows.size).toBe(0); expect(s.other.entities.arrows.size).toBe(1);
    const t = open(); t.open[HELL] = false;
    const b = t.main.entities.spawnArrow(1, 65.4, 4); b.shoot(0, 0, -1, 1, 0, () => 0.5);
    t.run(10); t.over.setBlock(-1, 65, 0, B.AIR); t.run(20);
    expect(b.z).toBeLessThan(-1);
    const u = open(); u.open[HELL] = false;
    const pig = u.main.mobs.spawn('pig', 1, 64, 0.5, 0); pig.persistent = true; u.run(260);
    expect(pig.gripped).toBe(0); expect(u.main.mobs.mobs.size).toBe(1);
  });
  it('sand and anvils that fall into one come down on the other side, as far as they have fallen', () => {
    for (const id of [B.SAND, B.ANVILS[0].north]) {
      const s = open(), e = s.main.entities.spawnFalling(id, 1, 65.5, 0.5); e.fallen = 7;
      s.run(1);
      expect(s.main.entities.falling.size).toBe(0);
      const [n] = [...s.other.entities.falling.values()];
      expect(n.block).toBe(id); expect(n.fallen).toBeGreaterThanOrEqual(7);
      s.run(60);
      expect(s.other.entities.falling.size).toBe(0);
      // (In the sheet itself there is no room for a block: it lies there as an item, or stands where it fell.)
      let left = [...s.other.entities.items.values()].filter((i) => i.stack.item === B.BLOCKS[id].item).length + [...s.main.entities.items.values()].length;
      for (const c of s.hell.allChunks()) for (const sec of c.sections) if (sec) for (const v of sec) if (v === id) left++;
      expect(left).toBe(1);
    }
  });
  it('the cloud of a potion goes over with its age, its size and its maker', () => {
    const s = open(), c = s.main.entities.spawnCloud(bb('lingering_poison_potion'), 1, 64.2, 0.5, 'witch'); c.age = 200; c.radius = 1.7;
    s.run(1);
    expect(s.main.entities.clouds.size).toBe(0);
    const [n] = [...s.other.entities.clouds.values()];
    expect(n.owner).toBe('witch'); expect(n.age).toBeGreaterThanOrEqual(200); expect(n.radius).toBeCloseTo(1.7, 1);
    s.run(400); expect(s.main.entities.clouds.size + s.other.entities.clouds.size).toBe(0);
  });
  it('an ender pearl fetches whoever threw it into the other world', () => {
    const s = open(), { p } = s.join('p', 1, 64, 6);
    const t = s.main.entities.spawnThrown(bb('ender_pearl'), 1, 65.4, 4); t.shoot(0, 0, -1, 1.5, 0, () => 0.5); t.owner = 'p';
    for (let i = 0; i < 100 && s.dims.of('p')!.server !== s.other; i++) s.run(1);
    expect(s.dims.of('p')!.server === s.other).toBe(true); expect(s.main.players.size).toBe(0);
    s.settle(p); s.run(3);
    expect(p.stats.health).toBe(15); expect(s.other.entities.thrown.size).toBe(0);
  });
  it('a stack of riders goes over whole, with every one of them once', () => {
    const s = open();
    const chicken = s.main.mobs.spawn('chicken', 1, 64, 0.5, 0), z = s.main.mobs.spawn('zombie', 1, 64, 0.5, 0); z.baby = true; z.mount(chicken); z.persistent = chicken.persistent = true; z.customName = 'Jock';
    s.run(2);
    expect(s.main.mobs.mobs.size).toBe(0); expect(s.other.mobs.mobs.size).toBe(2);
    const there = [...s.other.mobs.mobs.values()], r = there.find((m) => m.type === 'zombie')!;
    expect(r.customName).toBe('Jock'); expect(r.vehicle?.type).toBe('chicken');
  });
  it('a horse stands and waits for a rider whose screen still loads', () => {
    const s = setup();
    frame(s.over, 0, 64, 0, 'x', 4, 5); s.main.portals.light(0, 64, 0);
    const { p } = s.join('p', 2, 64, 3.5), h = s.main.mobs.spawn('horse', 2, 64, 3.5, 0); h.owner = 'p'; h.steed!.temper = 100; h.steed!.saddle = S('saddle'); h.persistent = true;
    s.main.getOn(p, h); h.z = 0.5; s.run(3);
    const [there] = [...s.other.mobs.mobs.values()], at = [there.x, there.z];
    s.run(400);
    expect([there.x, there.z]).toEqual(at); expect(p.riding).toBeNull();
    s.settle(p); s.run(2);
    expect(p.riding).toBe(there.id); expect(there.riders).toEqual(['p']);
    s.dims.leave('p'); s.run(3); // and when they are gone it is a horse like any other
    expect(there.awaits).toBeNull();
  });
});

describe('logging in inside a portal', () => {
  it('takes whoever logs in there after four seconds, without a step', () => {
    const s = setup(); frame(s.over, 0, 64, 0); s.main.portals.light(0, 64, 0);
    const { p, messages } = s.join('p', 1, 64, 0.5); // (as saved: nothing left to wait for)
    expect(messages.some((m) => m.t === 'portalRest')).toBe(false);
    s.run(79); expect(s.dims.of('p')!.server === s.main).toBe(true);
    s.run(4); expect(s.dims.of('p')!.server === s.other).toBe(true);
    expect(p.portal.wait).toBe(10);
    expect(messages.some((m) => m.t === 'portalRest')).toBe(true);
  });
  it('but not someone who had only just come out of it when they left', async () => {
    const { createServerPlayer } = await import('../../src/server/GameServer');
    const s = setup(); frame(s.over, 0, 64, 0); s.main.portals.light(0, 64, 0);
    const p = createServerPlayer({ id: 'p', x: 1, y: 64, z: 0.5, gameMode: 'survival', portalWait: 10, send: () => undefined });
    s.dims.join(p); s.run(300);
    expect(s.dims.of('p')!.server === s.main).toBe(true);
    p.z = 4; s.run(15); p.z = 0.5; s.run(90);
    expect(s.dims.of('p')!.server === s.other).toBe(true);
  });
  it('whoever leaves on the way is back where they set out, and goes again', () => {
    const s = setup(); frame(s.over, 0, 64, 0); s.main.portals.light(0, 64, 0);
    s.open[HELL] = false;
    const { p } = s.join('p', 1, 64, 0.5); p.inventory.slots[0] = S('diamond', 5);
    s.run(90); expect(s.dims.travelling('p')).toBe(true);
    expect([p.dimension, p.x, p.z]).toEqual([OVER, 1, 0.5]);
    s.dims.leave('p'); s.open[HELL] = true; s.run(20);
    expect(s.other.players.size + s.main.players.size).toBe(0);
    s.dims.join(p); s.run(90);
    expect(s.dims.of('p')!.server === s.other).toBe(true); expect(p.inventory.slots[0]).toEqual(S('diamond', 5));
  });
});

describe('explosions', () => {
  it('throw arrows, pearls, falling blocks and bobbers about; what stuck in a block flies only if that breaks', () => {
    const f = field();
    const a = f.server.entities.spawnArrow(3, 66, 0.5), t = f.server.entities.spawnThrown(bb('ender_pearl'), -2, 66, 0.5), s = f.server.entities.spawnFalling(B.SAND, 0.5, 68, 0.5), stuck = f.shoot(0.5, -4, 0, -1);
    f.world.setBlock(0, 65, -5, B.OBSIDIAN); f.run(4);
    expect(stuck.inGround).toBe(true);
    Object.assign(a, { x: 3, y: 66, z: 0.5, vx: 0, vy: 0, vz: 0 }); Object.assign(t, { x: -2, y: 66, z: 0.5, vx: 0, vy: 0, vz: 0 }); Object.assign(s, { x: 0.5, y: 68, z: 0.5, vx: 0, vy: 0, vz: 0 });
    f.server.explode({ x: 0.5, y: 66, z: 0.5, power: 3, breaks: false, cause: 'explosion' });
    expect(a.vx).toBeGreaterThan(0.2); expect(t.vx).toBeLessThan(-0.2); expect(s.vy).toBeGreaterThan(0.2);
    const at = [stuck.x, stuck.z]; f.run(3); expect([stuck.x, stuck.z]).toEqual(at);
  });
});

describe('piglins', () => {
  const hunt = (f = field()) => {
    f.a.p.gameMode = f.b.p.gameMode = 'creative';
    const pigs = [0, 1, 2].map((i) => { const m = f.server.mobs.spawn('piglin', i * 2 - 2, 64, -8, 0); m.persistent = true; m.setEquip('mainhand', S('golden_sword')); return m; });
    const h = f.server.mobs.spawn('hoglin', 0, 64, -12, 0); h.persistent = true; h.noAi = true;
    for (const m of pigs) m.target = `mob:${h.id}`;
    return { ...f, pigs, h };
  };
  it('gather where the hoglin fell for fifteen seconds; one time in ten they dance, all together', () => {
    let danced = 0, parties = 0;
    const world = field();
    for (let k = 0; k < 60; k++) {
      for (const m of [...world.server.mobs.mobs.values()]) world.server.mobs.remove(m);
      const f = hunt(world); f.run(1 + k % 4);
      if (!f.pigs.every((m) => m.target === `mob:${f.h.id}`) || f.h.dead) continue;
      f.server.mobs.hurt(f.h, 1000, { cause: 'mob', mob: f.pigs[0] }); f.run(2);
      expect(f.pigs.map((m) => [m.merry > 280, !!m.feast, m.target, m.foe?.id, m.type]), String(k)).toEqual(f.pigs.map(() => [true, true, null, undefined, 'piglin']));
      const n = f.pigs.filter((m) => m.dancing).length;
      expect([0, 3]).toContain(n);
      parties++; if (n) danced++;
      if (n) { expect(f.pigs[0].flags & 33554432).toBeTruthy(); for (const m of f.pigs) m.homesick = -1000; f.run(310); expect(f.pigs.some((m) => m.dancing || m.feast)).toBe(false); }
    }
    expect(parties).toBeGreaterThan(20); expect(danced).toBeGreaterThan(0); expect(danced).toBeLessThan(parties / 2);
  });
  it('hold on to a golden spear as they do to a crossbow', async () => {
    const { piglinSlot } = await import('../../src/server/mobs/piglin');
    const f = field(), m = f.server.mobs.spawn('piglin', 4, 64, 4, 0);
    m.setEquip('mainhand', S('golden_spear')); expect(piglinSlot(m, S('golden_sword'))).toBeNull();
    m.setEquip('mainhand', S('golden_sword')); expect(piglinSlot(m, S('golden_spear'))).toMatchObject({ slot: 'mainhand' });
  });
});

it('Soul Speed lets souls out of the ground under running feet, and only there', () => {
  const f = field(), { p } = f.a;
  for (let z = -4; z < 14; z++) f.world.setBlock(0, 63, z, B.SOUL_SAND);
  p.inventory.armor[3] = { ...S('diamond_boots'), ench: { soul_speed: 2 } };
  const walk = (n: number) => { for (let i = 0; i < n; i++) { p.z -= 0.1; f.run(1); } };
  walk(20); expect(f.a.fx('soulStep')).toBe(4); expect(f.b.fx('soulStep')).toBe(4);
  const n = f.a.fx('soulStep'); f.run(20); expect(f.a.fx('soulStep')).toBe(n); // standing still
  for (let z = -4; z < 14; z++) f.world.setBlock(0, 63, z, B.STONE);
  walk(20); expect(f.a.fx('soulStep')).toBe(n);
});


it('everything that falls or flies is told to those who watch, every tick that it moves, until it lies still', () => {
  const f = field(), e = f.server.entities;
  const all = [e.spawnItem(2, 70, 2, S('dirt'), [0, 0, 0])!, e.spawnFalling(B.SAND, 4.5, 72, 2.5), f.shoot(6, 2, 0, -1, 1), e.spawnThrown(bb('snowball'), -4, 80, 2)];
  e.dropXp(-2, 70, 2, 3); const orb = [...e.orbs.values()][0];
  const y0 = [...all, orb].map((w) => w.y);
  f.a.msgs.length = 0; f.run(6);
  for (const [i0, w] of [...all, orb].entries()) {
    const at: number[][] = [];
    for (const m of f.a.of('entityMoves')) for (let i = 0; i < m.data.length; i += 4) if (m.data[i] === w.id) at.push(m.data.slice(i + 1, i + 4));
    expect(at.length, String(w.id)).toBeGreaterThan(4);
    expect(at.at(-1)).toEqual([w.x, w.y, w.z]);
    if (w !== orb) expect(w.y, String(i0)).toBeLessThan(y0[i0]);
  }
  f.run(200); f.a.msgs.length = 0; f.run(20);
  expect(f.a.of('entityMoves').length).toBeLessThan(21);
});
