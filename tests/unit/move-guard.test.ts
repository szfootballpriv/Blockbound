import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { MoveGuard } from '../../src/server/moveGuard';
import type { ServerMessage } from '../../src/game/protocol';
import { createPhysicsState, tickPhysics, type MoveInput, type PhysicsState } from '../../src/player/physics';
import { Random } from '../../src/world/gen/random';
import * as B from '../../src/world/blocks';
import type { World } from '../../src/world/World';
import { flatWorld, generatedWorld } from './helpers';

const idle: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };

/** A client a few ticks away from a guarded server: its own physics, its own idea of what is going on. */
class Remote {
  body: PhysicsState;
  p: ServerPlayer;
  tp = 0;
  back = 0;
  flying = false;
  private down: { at: number; msg: ServerMessage }[] = [];
  private up: { at: number; msg: Parameters<GameServer['handle']>[1] }[] = [];
  now = 0;
  constructor(readonly server: GameServer, readonly guard: MoveGuard, x: number, y: number, z: number, readonly lag = 3, mode: 'survival' | 'creative' = 'survival') {
    this.body = createPhysicsState(x, y, z);
    this.p = createServerPlayer({ id: 'a', x, y, z, gameMode: mode, send: (msg) => { guard.told(this.p, msg as never); this.down.push({ at: this.now + this.lag, msg }); } });
    server.addPlayer(this.p);
    this.down.length = 0;
  }
  speed = 1; effects = new Set<string>(); leap = 0;
  tick(input: Partial<MoveInput>, cheat?: (b: PhysicsState) => void): void {
    while (this.down.length && this.down[0].at <= this.now) {
      const { msg } = this.down.shift()!;
      if (msg.t === 'teleport') { Object.assign(this.body, { x: msg.x, y: msg.y, z: msg.z, vx: 0, vy: 0, vz: 0, onGround: false }); this.tp = msg.tp; this.back++; }
      else if (msg.t === 'knockback') Object.assign(this.body, msg.add ? { vx: this.body.vx + msg.vx, vy: this.body.vy + msg.vy, vz: this.body.vz + msg.vz } : { vx: msg.vx, vy: msg.vy, vz: msg.vz });
      else if (msg.t === 'stats') { this.speed = msg.stats.speed ?? 1; this.effects = new Set(msg.stats.effects); this.leap = (msg.stats.active?.find((e) => e.id === 'jump_boost')?.amplifier ?? -1) + 1; }
    }
    this.body.flying = this.flying;
    tickPhysics(this.body, { ...idle, speed: this.speed, leap: this.leap, slowFalling: this.effects.has('slow_falling'), grace: this.effects.has('dolphins_grace'), ...input }, this.server.world);
    cheat?.(this.body);
    this.flying = this.body.flying;
    const b = this.body;
    this.up.push({ at: this.now + this.lag, msg: { t: 'move', x: b.x, y: b.y, z: b.z, yaw: input.yaw ?? 0, pitch: 0, onGround: b.onGround, flying: b.flying, sprinting: b.sprinting, sneaking: b.crouching, jumped: b.jumped, tp: this.tp } });
    while (this.up.length && this.up[0].at <= this.now) this.server.handle('a', this.up.shift()!.msg);
    this.server.tick();
    this.now++;
  }
}

function online(world: World, x: number, y: number, z: number, lag = 3, mode: 'survival' | 'creative' = 'survival'): Remote {
  const server = new GameServer(world, { seed: 5, difficulty: 'peaceful' });
  server.mobs.spawning = false;
  let r!: Remote;
  const guard = new MoveGuard(world, () => server.tickCount, () => 0, () => r.now * 50);
  world.onBlockChanged((c) => guard.blockChanged(c.x, c.y, c.z));
  r = new Remote(server, guard, x, y, z, lag, mode);
  server.guard = guard;
  return r;
}

describe('the movement guard and honest players', () => {
  it('lets somebody who steps off a boat into the water sink beside it, however far off the deck they saw it is', () => {
    const w = flatWorld(3);
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 60; y < 64; y++) w.setBlock(x, y, z, B.WATER);
    for (const gap of [0.31, 0.45, 0.59]) for (const off of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const deck = { x: 0.5, z: 0.5, top: 63.7 + off, halfWidth: 0.8 }, r = online(w, 0.5 + deck.halfWidth + gap, 64.4, 0.5, 6);
      r.guard.backs = () => [deck];
      for (let i = 0; i < 60; i++) r.tick(i < 30 ? {} : { forward: 1, yaw: -Math.PI / 2 });
      expect(r.back, `${gap} beside, ${off} higher: ${r.guard.why}`).toBe(0);
      expect(r.p.y).toBeLessThan(63);
    }
  });
  it('lets a bison hit and throw somebody in one, standing, running or in a jump, and puts nobody back', () => {
    for (const lag of [1, 3, 8]) for (const input of [{}, { forward: 1, sprint: true }, { forward: 1, jump: true }] as Partial<MoveInput>[]) for (const [h, v] of [[0.42, 0.84], [0.7, 0.35], [0.9, 0.5]]) {
      const r = online(flatWorld(), 0.5, 64, 0.5, lag);
      for (let i = 0; i < 20; i++) r.tick(input);
      for (let blow = 0; blow < 3; blow++) {
        // (GameServer.hurtByMob: the blow itself, then what this animal does besides, in the same tick.)
        r.server.knock(r.p, { strength: 0.4, x: -1, z: 0.3 });
        r.server.fling(r.p, h, v, -0.1);
        let top = 0;
        for (let i = 0; i < 45; i++) { r.tick(input); top = Math.max(top, r.body.y); }
        expect(r.back, `lag ${lag} ${JSON.stringify(input)} ${h} ${v}: ${r.guard.why}`).toBe(0);
        expect(top).toBeGreaterThan(65);
      }
      expect(Math.hypot(r.p.x - r.body.x, r.p.y - r.body.y, r.p.z - r.body.z)).toBeLessThan(lag * 1.5 + 0.1);
    }
  });

  for (const seed of [11, 22, 33, 44, 55, 66, 77, 88]) it(`never holds back random play on real terrain (seed ${seed})`, () => {
    const w = generatedWorld(seed, 2), rng = new Random(seed);
    // Things that make moving odd, strewn about.
    const odd = [B.COBWEB, B.ICE, B.SOUL_SAND, B.WATER, B.ICE, B.VINE_NORTH, B.LAVA, B.BLOCKS.find((b) => B.IS_FENCE[b.id])!.id];
    for (let i = 0; i < 900; i++) {
      const x = rng.nextInt(64) - 24, z = rng.nextInt(64) - 24, y = w.getHeight(x, z) + rng.nextInt(3) - 1;
      if (y > 1) w.setBlock(x, y, z, odd[rng.nextInt(odd.length)]);
    }
    const y = w.getHeight(8, 8) + 1;
    const r = online(w, 8.5, y + 0.5, 8.5);
    let input: Partial<MoveInput> = {};
    const boots = { item: 'blockbound:diamond_boots', count: 1, ench: { depth_strider: 3 } };
    const bad: string[] = [];
    for (let i = 0; i < 3000; i++) {
      if (i % 7 === 0) input = { forward: rng.nextInt(4) ? 1 : -1, strafe: rng.nextInt(3) - 1, jump: rng.nextInt(2) === 0, sprint: rng.nextInt(3) > 0, sneak: rng.nextInt(6) === 0, yaw: rng.next() * 6.28 };
      if (Math.abs(r.body.x - 8) > 26 || Math.abs(r.body.z - 8) > 26) input.yaw = Math.atan2(r.body.x - 8, r.body.z - 8);
      if (i % 400 === 0) { r.p.stats.effects.clear(); r.p.stats.effectsVersion++; }
      if (i % 400 === 100) r.p.stats.addEffect(['speed', 'jump_boost', 'slow_falling', 'dolphins_grace', 'slowness'][rng.nextInt(5)] as never, 200, rng.nextInt(3));
      if (i % 90 === 45) r.server.knock(r.p, { strength: 0.4 + rng.next(), x: rng.next() - 0.5, z: rng.next() - 0.5 });
      if (i === 1500) r.p.inventory.armor[3] = boots;
      r.p.stats.health = 20; r.p.stats.food = 20; r.p.stats.air = 300;
      const before = r.guard.total, from = { ...r.body };
      r.tick({ ...input, strider: i > 1500 + r.lag ? 3 : 0 });
      if (r.guard.total !== before) bad.push(`tick ${i} ${r.guard.why}: `+`${JSON.stringify({ from: [from.x, from.y, from.z, from.vx, from.vy, from.vz, from.onGround, from.inWater, from.stuck], server: [r.p.x, r.p.y, r.p.z] })}`);
    }
    expect(bad.slice(0, 3)).toEqual([]);
    expect(r.back).toBe(0);
  }, 30_000);

  it('lets a stalled connection catch up, and creative players fly', () => {
    const r = online(flatWorld(4), 0.5, 64, 0.5, 3, 'creative');
    r.flying = true;
    for (let i = 0; i < 100; i++) r.tick({ forward: 1, sprint: true, jump: i < 30, yaw: i * 0.1 });
    expect(r.guard.total).toBe(0);
    expect(r.p.flying).toBe(true);
  });

  it('lets creative players fly through cobwebs, and come to a stop in one', () => {
    const w = flatWorld(4);
    for (let x = -20; x <= 20; x += 2) for (let z = -20; z <= 20; z++) for (let y = 64; y < 72; y++) w.setBlock(x, y, z, B.COBWEB);
    const r = online(w, 1.5, 66, 0.5, 3, 'creative');
    for (let i = 0; i < 240; i++) {
      if (i % 30 === 0) r.flying = i % 60 === 0;
      r.tick({ forward: 1, sprint: true, jump: i % 60 < 8, yaw: i * 0.05 });
    }
    expect(r.guard.total).toBe(0);
    expect(r.back).toBe(0);
  });
});

describe('the movement guard and cheats', () => {
  const run = (cheat: (b: PhysicsState, i: number) => void, input: Partial<MoveInput> = {}, world = flatWorld(4), y = 64, ticks = 60) => {
    const r = online(world, 0.5, y, 0.5, 1);
    for (let i = 0; i < 5; i++) r.tick({});
    for (let i = 0; i < ticks; i++) r.tick(input, (b) => cheat(b, i));
    return r;
  };
  it('speed: nobody gets further than running and jumping would', () => {
    const honest = run(() => undefined, { forward: 1, sprint: true, jump: true });
    const quick = run((b) => { b.z -= 0.3; }, { forward: 1, sprint: true });
    expect(honest.guard.total).toBe(0);
    expect(quick.guard.total).toBeGreaterThan(10);
    expect(0.5 - quick.p.z).toBeLessThan(0.5 - honest.p.z);
  });
  it('flying and hovering in survival', () => {
    expect(run((b) => { b.y = 70; }).p.y).toBeLessThan(65.5);
    let top = 0;
    const r = run((b, i) => { if (i < 5) return; b.y = Math.max(b.y, top); b.vy = 0; top = b.y; }, { jump: true });
    expect(r.guard.total).toBeGreaterThan(3);
    expect(r.p.y).toBeLessThan(65.3);
  });
  it('blinking far away', () => {
    const r = run((b, i) => { if (i === 10) b.x += 20; });
    expect(r.p.x).toBeCloseTo(0.5, 1);
    expect(r.back).toBeGreaterThan(0);
  });
  it('walking through walls', () => {
    const w = flatWorld(4);
    for (let x = -30; x <= 30; x++) for (let y = 64; y < 68; y++) w.setBlock(x, y, -3, B.STONE);
    const r = run((b) => { b.z -= 0.2; }, {}, w);
    expect(r.p.z).toBeGreaterThan(-1.8);
  });
  it('climbing steps too high to climb', () => {
    const w = flatWorld(4);
    for (let x = -30; x <= 30; x++) for (let z = -30; z < -2; z++) w.setBlock(x, 64, z, B.STONE);
    const r = run((b) => { if (b.z < -0.9 && b.z > -2) { b.y = 65; b.z -= 0.2; b.onGround = true; } }, { forward: 1 }, w);
    expect(r.p.y).toBeLessThan(65);
  });
  it('falling without the hurt', () => {
    const w = flatWorld(4);
    const honest = run(() => undefined, {}, w, 84), liar = run((b) => { b.onGround = true; }, {}, w, 84);
    expect(honest.p.stats.health).toBeLessThan(10);
    expect(liar.p.stats.health).toBe(honest.p.stats.health);
  });
  it('more moves than there is time for', () => {
    const r = online(flatWorld(4), 0.5, 64, 0.5, 0);
    for (let i = 0; i < 5; i++) r.tick({});
    // Three moves a tick, each fine by itself.
    for (let i = 0; i < 120; i++) for (let k = 0; k < 3; k++) { r.tick({ forward: 1 }); if (k) r.now--; }
    expect(r.guard.total).toBeGreaterThan(5);
    expect(0.5 - r.p.z).toBeLessThan((120 + 45) * 0.22);
  });
});
