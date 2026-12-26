import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { MoveGuard } from '../../src/server/moveGuard';
import { pushing } from '../../src/server/fireworks';
import type { ServerMessage } from '../../src/game/protocol';
import { boost, burnTime, carries, crashDamage, glide } from '../../src/player/glide';
import { createPhysicsState, eyeHeight, poseHeight, tickPhysics, type MoveInput, type PhysicsState } from '../../src/player/physics';
import { Random } from '../../src/world/gen/random';
import * as B from '../../src/world/blocks';
import type { World } from '../../src/world/World';
import type { ItemStack } from '../../src/inventory/Inventory';
import { Thrown } from '../../src/server/thrown';
import { anvilWork } from '../../src/inventory/stations';
import { flatWorld } from './helpers';
import { rig } from './circuits';

export const STONE = B.blockIdByName("blockbound:stone");
const ELYTRA = 'blockbound:elytra', ROCKET = 'blockbound:firework_rocket';
const idle: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
const DEG = Math.PI / 180;

/** Somebody far away on elytra: their own page's sums, and a server that checks each move. */
export class Flyer {
  body: PhysicsState;
  p!: ServerPlayer;
  got: ServerMessage[] = [];
  now = 0; tp = 0; back = 0; least = 20;
  boosts: { left: number; guess: number }[] = [];
  private down: { at: number; msg: ServerMessage }[] = [];
  private up: { at: number; msg: Parameters<GameServer['handle']>[1] }[] = [];
  server: GameServer; guard: MoveGuard;
  constructor(world: World, x: number, y: number, z: number, readonly lag = 3, wear: ItemStack | null = { item: ELYTRA, count: 1 }, mode: 'survival' | 'creative' = 'survival') {
    this.server = new GameServer(world, { seed: 5, difficulty: 'peaceful' });
    this.server.mobs.spawning = false;
    this.guard = new MoveGuard(world, () => this.server.tickCount, () => 0, () => this.now * 50);
    this.guard.rockets = (p, late) => pushing(this.server, p, late);
    world.onBlockChanged((c) => this.guard.blockChanged(c.x, c.y, c.z));
    this.body = createPhysicsState(x, y, z);
    this.p = createServerPlayer({ id: 'a', x, y, z, gameMode: mode, send: (msg) => { this.guard.told(this.p, msg as never); this.got.push(structuredClone(msg)); this.down.push({ at: this.now + lag, msg }); } });
    this.server.addPlayer(this.p);
    this.server.guard = this.guard;
    this.p.inventory.armor[1] = wear;
    this.p.lag = lag;
    this.down.length = 0;
  }
  light(flight = 1): void {
    this.p.inventory.setSlot(0, { item: ROCKET, count: 64, ...(flight > 1 ? { rocket: { flight } } : {}) });
    this.p.inventory.select(0);
    this.boosts.push({ left: 10 * (1 + flight) + 1, guess: 10 * (1 + flight) + 1 });
    this.up.push({ at: this.now + this.lag, msg: { t: 'useItem', yaw: 0, pitch: 0 } });
  }
  tick(input: Partial<MoveInput> = {}, cheat?: (b: PhysicsState) => void): void {
    while (this.down.length && this.down[0].at <= this.now) {
      const { msg } = this.down.shift()!;
      if (msg.t === 'teleport') { Object.assign(this.body, { x: msg.x, y: msg.y, z: msg.z, vx: 0, vy: 0, vz: 0, onGround: false }); this.tp = msg.tp; this.back++; }
      else if (msg.t === 'knockback') Object.assign(this.body, msg.add ? { vx: this.body.vx + msg.vx, vy: this.body.vy + msg.vy, vz: this.body.vz + msg.vz } : { vx: msg.vx, vy: msg.vy, vz: msg.vz });
      else if (msg.t === 'boost') { const b = this.boosts.find((o) => o.guess); if (b) { b.left += msg.ticks - b.guess; b.guess = 0; } else this.boosts.push({ left: msg.ticks, guess: 0 }); }
    }
    this.boosts = this.boosts.filter((b) => b.left > 0);
    tickPhysics(this.body, { ...idle, wings: carries(this.p.inventory.armor[1]), rockets: this.boosts.length, lift: this.p.stats.effects.has('levitation') ? this.p.stats.effects.get('levitation')!.amplifier + 1 : 0, ...input }, this.server.world);
    for (const b of this.boosts) b.left--;
    cheat?.(this.body);
    const b = this.body;
    this.up.push({ at: this.now + this.lag, msg: { t: 'move', x: b.x, y: b.y, z: b.z, yaw: Math.fround(input.yaw ?? 0), pitch: Math.fround(input.pitch ?? 0), onGround: b.onGround, flying: false, ...(b.glided ? { gliding: true } : {}), sprinting: b.sprinting, sneaking: b.crouching, jumped: b.jumped, tp: this.tp } });
    while (this.up.length && this.up[0].at <= this.now) this.server.handle('a', this.up.shift()!.msg);
    this.least = Math.min(this.least, this.p.stats.health);
    this.server.tick();
    this.least = Math.min(this.least, this.p.stats.health);
    this.now++;
  }
  /** Fall a little, then open the wings. */
  open(input: Partial<MoveInput> = {}): void { for (let i = 0; i < 6; i++) this.tick(input); this.tick({ ...input, pressed: true }); }
}

describe('gliding by itself (vanilla updateFallFlyingMovement)', () => {
  /** A long flight with the nose at one angle: blocks ahead for each block down, once it is steady. */
  const ratio = (deg: number): number => {
    const v = { vx: 0, vy: 0, vz: 0 };
    let x = 0, y = 0;
    for (let i = 0; i < 6000; i++) { glide(v, 0, deg * DEG, 0.08); if (i >= 3000) { x += Math.hypot(v.vx, v.vz); y -= v.vy; } }
    return x / y;
  };
  it('carries about ten blocks for each it sinks when the nose is right, and far fewer when it is not', () => {
    const best = Math.max(...[-10, -5, 0, 5, 10].map(ratio));
    expect(best).toBeGreaterThan(9); expect(best).toBeLessThan(11);
    expect(ratio(-60)).toBeLessThan(3);
  });
  it('turns a dive into speed, and speed into height, but never into more than there was', () => {
    const v = { vx: 0, vy: 0, vz: 0 };
    let y = 0;
    for (let i = 0; i < 60; i++) { glide(v, 0, -50 * DEG, 0.08); y += v.vy; }
    const speed = Math.hypot(v.vx, v.vz);
    expect(speed).toBeGreaterThan(1);
    let low = y, top = -Infinity;
    for (let i = 0; i < 100; i++) { glide(v, 0, 30 * DEG, 0.08); y += v.vy; low = Math.min(low, y); if (v.vy > 0) top = Math.max(top, y); }
    expect(top).toBeGreaterThan(low + 5);
    expect(top).toBeLessThan(0);
  });
  it('a rocket brings anybody to about 1.7 blocks a tick, the way they look, up too', () => {
    for (const deg of [0, 45, 90, -90]) {
      const v = { vx: 0, vy: 0, vz: 0 };
      for (let i = 0; i < 30; i++) { boost(v, Math.PI / 2, deg * DEG); glide(v, Math.PI / 2, deg * DEG, 0.08); }
      const along = -v.vx * Math.cos(deg * DEG) + v.vy * Math.sin(deg * DEG);
      expect(along, `${deg}`).toBeGreaterThan(1.45); expect(along, `${deg}`).toBeLessThan(1.85);
    }
  });
  it('rockets burn ten ticks for each measure of powder and ten more, and up to eleven by chance', () => {
    const r = new Random(4), rand = () => r.next();
    for (const f of [1, 2, 3]) { const all = Array.from({ length: 400 }, () => burnTime(f, rand)); expect(Math.min(...all)).toBe(10 * (f + 1)); expect(Math.max(...all)).toBe(10 * (f + 1) + 11); }
  });
  it('a crash costs ten for each block a tick lost, but three', () => { expect(crashDamage(1.5, 0)).toBeCloseTo(12); expect(crashDamage(0.3, 0)).toBe(0); });
});

describe('wings in the world', () => {
  it('open on a press in the air only: not on the ground, held down, in water, lifted by Levitation, or without wings', () => {
    const w = flatWorld(2, 64), fly = (y: number, over: Partial<MoveInput> = {}) => { const s = createPhysicsState(8, y, 8); for (let i = 0; i < 4; i++) tickPhysics(s, { ...idle, wings: true, ...over, pressed: false, jump: true }, w); const held = !!s.gliding; tickPhysics(s, { ...idle, wings: true, pressed: true, ...over }, w); return { held, now: !!s.gliding, s }; };
    expect(fly(120).held).toBe(false);
    expect(fly(120).now).toBe(true);
    expect(fly(120, { wings: false }).now).toBe(false);
    expect(fly(120, { lift: 1 }).now).toBe(false);
    const g = createPhysicsState(8, 64, 8); g.onGround = true;
    tickPhysics(g, { ...idle, wings: true, pressed: true, jump: true }, w);
    expect(g.gliding).toBeFalsy();
    const s = createPhysicsState(8, 64, 8);
    for (let y = 64; y < 70; y++) w.setBlock(8, y, 8, B.WATER);
    for (let i = 0; i < 3; i++) tickPhysics(s, { ...idle, wings: true, pressed: true }, w);
    expect(s.gliding).toBeFalsy();
  });
  it('lay one flat: through a gap one block high, and on in it until there is room to stand', () => {
    const w = flatWorld(2, 64);
    for (let x = 6; x <= 10; x++) for (let z = 0; z <= 8; z++) for (let y = 65; y < 70; y++) if (y > 65 || x < 8 || x > 8) w.setBlock(x, y, z, STONE);
    for (let x = 6; x <= 10; x++) for (let z = 0; z <= 8; z++) w.setBlock(x, 64, z, STONE);
    const s = createPhysicsState(8.5, 65.3, 12);
    s.gliding = s.prone = true; s.vz = -0.8;
    for (let i = 0; i < 8; i++) tickPhysics(s, { ...idle, wings: true, pitch: 0 }, w);
    expect(s.z).toBeLessThan(9);
    for (let i = 0; i < 40; i++) tickPhysics(s, { ...idle, wings: true, forward: 1 }, w);
    expect(s.gliding).toBeFalsy(); expect(s.prone).toBe(true);
    expect(s.y).toBeCloseTo(65); expect(s.z).toBeGreaterThan(0);
    for (let i = 0; i < 200; i++) tickPhysics(s, { ...idle, wings: true, forward: 1 }, w);
    expect(s.z).toBeLessThan(0); expect(s.prone).toBe(false);
    expect([poseHeight(false, true), eyeHeight(false, true)]).toEqual([0.6, 0.4]);
  });
  it('lifted by Levitation, one rises nine tenths of a block a second for each level, and falls no way', () => {
    const w = flatWorld(1, 64);
    for (const lift of [1, 2, 5]) {
      const s = createPhysicsState(8, 70, 8);
      for (let i = 0; i < 60; i++) tickPhysics(s, { ...idle, lift }, w);
      const y = s.y;
      for (let i = 0; i < 20; i++) tickPhysics(s, { ...idle, lift }, w);
      expect(s.y - y, `level ${lift}`).toBeCloseTo(0.9 * lift, 0);
      expect(s.y - y).toBeGreaterThan(0.85 * lift);
    }
  });
});

describe('the server and wings', () => {
  const wide = flatWorld(8, 64);
  for (const lag of [1, 3, 8]) it(`lets honest flights be, ${lag} ticks away: dives, climbs, turns, rockets and landings`, () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = wide, f = new Flyer(w, 8, 230, 8, lag), rng = new Random(seed);
      let yaw = rng.next() * 6, pitch = 0, dy = 0, dp = 0;
      f.open({ yaw });
      let aloft = 0;
      for (let i = 0; i < 500; i++) {
        if (i % 12 === 0) { dy = (rng.next() - 0.5) * 0.5; dp = (rng.next() - 0.5) * 0.4; }
        // (Turned back at the edge of the land there is.)
        if (Math.hypot(f.body.x - 8, f.body.z - 8) > 55) yaw = Math.atan2(f.body.x - 8, f.body.z - 8); else yaw += dy;
        pitch = Math.max(-1.5, Math.min(1.5, pitch + dp));
        if (i % 60 === 30) f.light(1 + rng.nextInt(3));
        f.tick({ yaw, pitch, pressed: !f.body.gliding });
        if (f.p.gliding) aloft++;
      }
      expect(f.back, `lag ${lag}, seed ${seed}: ${f.guard.why}`).toBe(0);
      expect(aloft).toBeGreaterThan(100);
    }
  });
  it('puts back who goes faster than wings go, climbs without speed, or glides without wings', () => {
    const w = flatWorld(10, 64);
    const fast = new Flyer(w, 8, 200, 8); fast.open();
    for (let i = 0; i < 20; i++) fast.tick({}, (b) => { b.z -= 0.5; b.vz = -1; });
    expect(fast.back).toBeGreaterThan(0);
    const high = new Flyer(w, 8, 200, 8); high.open({ pitch: 1 });
    for (let i = 0; i < 40; i++) high.tick({ pitch: 1 }, (b) => { b.y += 0.3; });
    expect(high.back).toBeGreaterThan(0);
    const none = new Flyer(w, 8, 200, 8, 3, null);
    for (let i = 0; i < 60; i++) none.tick({ wings: true, pressed: i === 5 });
    expect(none.back).toBeGreaterThan(0);
    expect(none.p.gliding).toBe(false);
    const rocket = new Flyer(w, 8, 200, 8); rocket.open();
    for (let i = 0; i < 60; i++) rocket.tick({ rockets: 1 });
    expect(rocket.back).toBeGreaterThan(0);
  });
  it('wears wings by one a second in the air, spares them their last point, and folds them then', () => {
    const w = flatWorld(10, 64), f = new Flyer(w, 8, 250, 8, 0);
    f.open();
    for (let i = 0; i < 100; i++) f.tick({ yaw: i * 0.1 });
    expect(f.p.inventory.armor[1]!.damage).toBe(5);
    const old = new Flyer(flatWorld(10, 64), 8, 250, 8, 0, { item: ELYTRA, count: 1, damage: 429 });
    old.open();
    for (let i = 0; i < 80; i++) old.tick({ yaw: i * 0.1 });
    expect(old.p.inventory.armor[1]).toMatchObject({ item: ELYTRA, damage: 431 });
    expect(old.p.gliding).toBe(false);
    expect(old.body.gliding).toBe(false);
  });
  it('a gentle landing hurts nobody, however high it began; a steep one does', () => {
    const soft = new Flyer(flatWorld(12, 64), 8, 130, 8, 2);
    soft.open();
    for (let i = 0; i < 1500 && !soft.p.onGround; i++) soft.tick({ yaw: i * 0.02 });
    expect(soft.p.onGround).toBe(true);
    expect(soft.p.stats.health).toBe(20);
    const steep = new Flyer(flatWorld(12, 64), 8, 130, 8, 2);
    steep.open({ pitch: -1.5 });
    for (let i = 0; i < 300 && !steep.p.onGround; i++) steep.tick({ pitch: -1.5 });
    expect(steep.p.stats.dead).toBe(true);
  });
  it('a flight into a wall costs what vanilla takes for it, once, and says so of whoever dies of it', () => {
    const w = flatWorld(10, 64);
    for (let x = -10; x < 26; x++) for (let y = 60; y < 140; y++) w.setBlock(x, y, -60, STONE);
    const f = new Flyer(w, 8, 120, 8, 1);
    f.open(); f.light(2);
    let speed = 0, hits = 0;
    for (let i = 0; i < 120; i++) { const h = f.p.stats.health; f.tick({ pitch: 0.05 }); if (f.p.stats.health < h) hits++; else if (!hits) speed = Math.max(speed, Math.hypot(f.body.vx, f.body.vz)); }
    expect(hits).toBe(1);
    expect(speed).toBeGreaterThan(1.2);
    expect(f.p.stats.lastCause).toBe('flyIntoWall');
    expect(20 - f.least).toBeGreaterThan(8); expect(20 - f.least).toBeLessThan(15);
    const weak = new Flyer(w, 8, 120, 8, 1);
    weak.p.stats.health = 4;
    weak.open(); weak.light(2);
    for (let i = 0; i < 120; i++) weak.tick({ pitch: 0.05 });
    expect(weak.p.stats.dead).toBe(true);
    expect(weak.got.some((m) => 'text' in m && /experienced kinetic energy/.test(String(m.text))) || JSON.stringify(weak.got).includes('experienced kinetic energy')).toBe(true);
  });
  it('lets whoever Levitation lifts rise, and nobody without it; a fall it catches does not hurt', () => {
    for (const lag of [1, 8]) {
      const f = new Flyer(wide, 8, 90, 8, lag, null);
      for (let i = 0; i < 12; i++) f.tick();
      f.p.stats.addEffect('levitation', 60, 1);
      let low = Infinity;
      for (let i = 0; i < 60; i++) { f.tick({ forward: 1 }); low = Math.min(low, f.p.y); }
      expect(f.p.y).toBeGreaterThan(low + 2.5); expect(f.p.y).toBeLessThan(low + 6);
      expect(f.p.stats.fallDistance).toBeLessThan(3);
      for (let i = 0; i < 60; i++) f.tick();
      expect(f.back, `lag ${lag}: ${f.guard.why}`).toBe(0);
      const cheat = new Flyer(wide, 8, 90, 8, lag, null);
      for (let i = 0; i < 40; i++) cheat.tick({ lift: 2 });
      expect(cheat.back).toBeGreaterThan(0);
    }
  });
  it('two phantom membranes on an anvil give half of what is worn back', () => {
    const r = anvilWork({ item: ELYTRA, count: 1, damage: 400 }, { item: 'blockbound:phantom_membrane', count: 2 }, '');
    expect(r.result).toMatchObject({ item: ELYTRA, damage: 400 - 216 });
  });
});

describe('firework rockets', () => {
  it('set off on a block go up and off by themselves; in the hand they do nothing but on open wings', () => {
    const r = rig(), { p, send, got, hold } = r.player(4.5, 64, 4.5);
    hold('firework_rocket', 5);
    send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(r.server.entities.thrown.size).toBe(0);
    send({ t: 'placeBlock', x: 6, y: 63, z: 4, face: 2 });
    expect(p.inventory.slots[0]!.count).toBe(4);
    const [t] = [...r.server.entities.thrown.values()] as Thrown[], from = t.y;
    r.run(1);
    expect(got.some((m) => m.t === 'sound' && m.name === 'entity.firework_rocket.launch')).toBe(true);
    let top = 0, n = 0;
    while (r.server.entities.thrown.size && n < 60) { r.run(1); top = Math.max(top, t.y); n++; }
    expect(n).toBeGreaterThanOrEqual(20); expect(n).toBeLessThanOrEqual(33);
    expect(top - from).toBeGreaterThan(8);
    expect(got.filter((m) => m.t === 'firework')).toHaveLength(1);
    expect(p.stats.health).toBe(20);
  });
  it('with stars in them hurt whoever is near, by how many and how near; a wall keeps it off', () => {
    const r = rig(), a = r.player(4.5, 64, 4.5), b = r.player(4.5, 64, 9.5, 'survival', 'b');
    for (let y = 64; y < 67; y++) for (let x = 2; x < 8; x++) r.set(x, y, 7, STONE);
    const t = r.server.entities.spawnThrown(ROCKET, 4.5, 64.5, 6);
    t.rocket = { life: 5, until: 5, of: { flight: 1, stars: [{ shape: 'small_ball', colours: [0xff0000] }, { shape: 'star', colours: [255] }] } };
    r.run(1);
    expect(a.p.stats.lastCause).toBe('fireworks');
    expect(20 - a.p.stats.health).toBeGreaterThan(6); expect(20 - a.p.stats.health).toBeLessThanOrEqual(9);
    expect(b.p.stats.health).toBe(20);
  });
  it('one carried by somebody gliding is spent, tells them how long it burns, and goes off with them', () => {
    const f = new Flyer(flatWorld(10, 64), 8, 200, 8, 0);
    f.open();
    f.light(1);
    f.p.inventory.setSlot(0, { item: ROCKET, count: 3, rocket: { flight: 1, stars: [{ shape: 'burst', colours: [255] }] } });
    f.tick();
    expect(f.p.inventory.slots[0]!.count).toBe(2);
    const told = f.got.find((m) => m.t === 'boost');
    expect(told).toBeTruthy();
    for (let i = 0; i < 40; i++) f.tick({ yaw: i * 0.05 });
    expect(f.back).toBe(0);
    expect(f.least).toBe(13);
    expect(f.got.filter((m) => m.t === 'firework')).toHaveLength(1);
  });
  it('are kept in a world with what is in them, and never bring their rider along', () => {
    const t = new Thrown(1, ROCKET, 1, 2, 3);
    t.rocket = { life: 4, until: 22, rider: 'a', of: { flight: 2, stars: [{ shape: 'star', colours: [255], trail: true }] } };
    const back = Thrown.load(2, structuredClone(t.save()))!;
    expect(back.rocket).toEqual({ life: 4, until: 22, of: { flight: 2, stars: [{ shape: 'star', colours: [255], trail: true }] } });
  });
  it('out of a dispenser they fly the way it faces', () => {
    const r = rig();
    r.set(4, 64, 4, B.rsBlock({ kind: 'dispenser', facing: 'east', triggered: false }));
    r.server.blockEntities.chestAt(4, 64, 4)!.items[0] = { item: ROCKET, count: 2 };
    r.set(4, 64, 5, 'redstone_block');
    r.run(8);
    const [t] = [...r.server.entities.thrown.values()];
    expect(t.rocket?.straight).toBe(true);
    expect(t.x).toBeGreaterThan(5.5); expect(Math.abs(t.z - 4.5)).toBeLessThan(0.6);
  });
  it('go into a crossbow from the other hand only, before any arrow, and out of it straight on', () => {
    const r = rig(), { p, send } = r.player(4.5, 64, 4.5);
    p.inventory.setSlot(0, { item: 'blockbound:crossbow', count: 1 }); p.inventory.setSlot(3, { item: 'blockbound:arrow', count: 8 });
    p.inventory.offhand = { item: ROCKET, count: 2, rocket: { flight: 3, stars: [{ shape: 'star', colours: [255] }] } };
    p.inventory.select(0);
    send({ t: 'startUse' }); r.run(30); send({ t: 'stopUse' });
    expect(p.inventory.slots[0]).toMatchObject({ loaded: 'rocket', rocket: { flight: 3 } });
    expect(p.inventory.offhand!.count).toBe(1); expect(p.inventory.slots[3]!.count).toBe(8);
    send({ t: 'useItem', yaw: Math.PI, pitch: 0.2 });
    const [t] = [...r.server.entities.thrown.values()];
    expect(t.rocket).toMatchObject({ straight: true, of: { flight: 3 } });
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:crossbow', count: 1, damage: 3 });
    r.run(3);
    expect(t.z).toBeGreaterThan(8);
  });
});
