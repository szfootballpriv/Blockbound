import { describe, expect, it } from 'vitest';
import { createPhysicsState, tickPhysics, type MoveInput, PLAYER_HEIGHT, groundSlipperiness, isInWater, isInLava, poseHeight, eyeHeight, fitsPose, moveBox } from '../../src/player/physics';
import { fluidBlock, FLUID_WATER } from '../../src/world/blocks';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

const idle: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
const run = (s: ReturnType<typeof createPhysicsState>, w: ReturnType<typeof flatWorld>, input: Partial<MoveInput>, ticks: number) => {
  for (let i = 0; i < ticks; i++) tickPhysics(s, { ...idle, ...input }, w);
};

describe('player physics', () => {
  it('falls with gravity and lands exactly on the ground', () => {
    const w = flatWorld();
    const s = createPhysicsState(0.5, 80, 0.5);
    run(s, w, {}, 100);
    expect(s.y).toBe(64);
    expect(s.onGround).toBe(true);
    // Vanilla applies gravity after moving, so a grounded player rests at vy = -0.0784.
    expect(s.vy).toBeCloseTo(-0.0784, 6);
  });

  it('does not tunnel through the floor at terminal velocity', () => {
    const w = flatWorld();
    const s = createPhysicsState(0.5, 250, 0.5);
    run(s, w, {}, 400);
    expect(s.y).toBe(64);
  });

  it('jumps about 1.25 blocks high (vanilla jump)', () => {
    const w = flatWorld();
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, {}, 2);
    let maxY = s.y;
    tickPhysics(s, { ...idle, jump: true }, w);
    for (let i = 0; i < 30; i++) { tickPhysics(s, idle, w); maxY = Math.max(maxY, s.y); }
    expect(maxY - 64).toBeGreaterThan(1.2);
    expect(maxY - 64).toBeLessThan(1.3);
    expect(s.y).toBe(64);
    expect(s.onGround).toBe(true);
  });

  it('eating on the run: the sprint goes on at a fifth of the push, but none starts (vanilla since 25w04a)', () => {
    const w = flatWorld(4), slow = { forward: 0.2, sprint: false, sprintOn: true }, far = (input: Partial<MoveInput>, before: Partial<MoveInput>) => {
      const s = createPhysicsState(0.5, 64, 40.5);
      run(s, w, before, 20); const z = s.z;
      run(s, w, input, 32);
      return { d: z - s.z, sprinting: s.sprinting };
    };
    const sprint = { forward: 1, sprint: true, sprintOn: true };
    // Jumping along, each jump still gives the push of a sprint: most of the pace stays.
    const eaten = far({ ...slow, jump: true }, sprint), walked = far({ ...slow, jump: true }, { forward: 1, sprintOn: true }), full = far({ ...sprint, jump: true }, sprint);
    expect(eaten.sprinting).toBe(true); expect(walked.sprinting).toBe(false);
    expect(eaten.d).toBeGreaterThan(walked.d * 1.8); expect(eaten.d).toBeLessThan(full.d * 0.75);
    // On the ground it is a fifth of a sprint.
    const s = createPhysicsState(0.5, 64, 40.5); run(s, w, sprint, 20); run(s, w, slow, 20); const z = s.z; run(s, w, slow, 20);
    expect(z - s.z).toBeCloseTo(5.612 * 0.2, 2);
    // Sneaking goes on with it too, and standing still ends it.
    run(s, w, { ...slow, sneak: true }, 5); expect(s.sprinting).toBe(true);
    run(s, w, { ...slow, forward: 0 }, 1); expect(s.sprinting).toBe(false); run(s, w, slow, 1); expect(s.sprinting).toBe(false);
  });

  it('walks at ~4.3 m/s and sprints at ~5.6 m/s', () => {
    const w = flatWorld(4);
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, {}, 2);
    run(s, w, { forward: 1 }, 20);
    let z0 = s.z;
    run(s, w, { forward: 1 }, 20);
    expect(z0 - s.z).toBeCloseTo(4.317, 1); // moved toward -Z over one second
    run(s, w, { forward: 1, sprint: true }, 20);
    z0 = s.z;
    run(s, w, { forward: 1, sprint: true }, 20);
    expect(z0 - s.z).toBeCloseTo(5.612, 1);
    expect(s.sprinting).toBe(true);
  });

  it('does not sink into the floor when a step up begins past an edge', () => {
    // Just off a block, still counting as on the ground, moving at a corner of the next one of the same height.
    const w = flatWorld();
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) w.setBlock(x, 63, z, B.AIR);
    w.setBlock(0, 63, 0, B.STONE);
    const s = createPhysicsState(-0.31, 64, 0.5);
    Object.assign(s, { onGround: true, vx: 0.1, vy: -0.0784 });
    tickPhysics(s, idle, w);
    expect(s.y).toBe(64);
    run(s, w, {}, 20);
    expect(s.y).toBe(64);
  });

  it('steps from a path up to the floor of a house, under a lintel that leaves no room for a whole step', () => {
    for (const tall of [PLAYER_HEIGHT, 1.95]) {
      const w = flatWorld();
      for (let x = -3; x <= 3; x++) { w.setBlock(x, 63, 0, B.DIRT_PATH); for (let y = 64; y < 67; y++) if (x !== 0 || y === 66) w.setBlock(x, y, -1, B.STONE); }
      const s = createPhysicsState(0.5, 63.9375, 0.5);
      s.onGround = true;
      for (let i = 0; i < 12; i++) moveBox(s, 0.3, tall, w, 0, -0.0784, -0.1, true);
      expect(s.z).toBeLessThan(-0.6);
      expect(s.y).toBe(64);
    }
  });

  it('cannot walk through a wall', () => {
    const w = flatWorld();
    for (let y = 64; y < 67; y++) for (let x = -3; x <= 3; x++) w.setBlock(x, y, -3, B.STONE);
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, { forward: 1, sprint: true }, 60);
    expect(s.z).toBeCloseTo(-2 + 0.3, 6); // player half width 0.3 against the wall face at z=-2
    expect(s.horizontalCollision).toBe(true);
  });

  it('cannot climb a full block without jumping, but can with a jump', () => {
    const w = flatWorld();
    for (let z = -2; z >= -12; z--) for (let x = -2; x <= 2; x++) w.setBlock(x, 64, z, B.STONE);
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, { forward: 1 }, 30);
    expect(s.y).toBe(64);
    expect(s.z).toBeCloseTo(-1 + 0.3, 6);
    run(s, w, { forward: 1, jump: true }, 12);
    run(s, w, { forward: 1 }, 20);
    expect(s.y).toBe(65);
    expect(s.z).toBeLessThan(-1);
  });

  it('bumps its head on a ceiling', () => {
    const w = flatWorld();
    w.setBlock(0, 66, 0, B.STONE); // 2 blocks of headroom: jump is capped
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, {}, 2);
    let maxY = s.y;
    tickPhysics(s, { ...idle, jump: true }, w);
    for (let i = 0; i < 20; i++) { tickPhysics(s, idle, w); maxY = Math.max(maxY, s.y); }
    expect(maxY + PLAYER_HEIGHT).toBeLessThanOrEqual(66 + 1e-9);
  });

  it('stops at corners and slides along walls', () => {
    const w = flatWorld(3);
    for (let y = 64; y < 67; y++) for (let x = -30; x <= 5; x++) w.setBlock(x, y, -3, B.STONE);
    const s = createPhysicsState(0.5, 64, 0.5);
    // Walk diagonally into the wall: should slide sideways along it.
    run(s, w, { forward: 1, strafe: 1 }, 40);
    expect(s.z).toBeCloseTo(-1.7, 6);
    expect(s.x).toBeLessThan(-2);
  });

  it('treats unloaded chunks as solid so the player never falls into the void', () => {
    const w = flatWorld(0);
    const s = createPhysicsState(15.5, 64, 0.5);
    run(s, w, {}, 2);
    run(s, w, { strafe: -1 }, 40); // walk +X into the unloaded chunk at cx=1
    expect(s.x).toBeLessThanOrEqual(16 - 0.3 + 1e-9);
    expect(s.y).toBe(64);
  });

  it('floats and swims in water', () => {
    const w = flatWorld();
    for (let y = 64; y < 70; y++) for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.setBlock(x, y, z, B.WATER);
    const s = createPhysicsState(0.5, 68, 0.5);
    run(s, w, {}, 5);
    expect(s.inWater).toBe(true);
    const sinkY = s.y;
    expect(sinkY).toBeGreaterThan(64);
    run(s, w, { jump: true }, 30);
    expect(s.y).toBeGreaterThan(sinkY);
  });

  it('flies in creative: rises, descends and lands', () => {
    const w = flatWorld();
    const s = createPhysicsState(0.5, 64, 0.5);
    s.flying = true;
    run(s, w, { jump: true }, 20);
    expect(s.y).toBeGreaterThan(67);
    const y = s.y;
    run(s, w, {}, 20);
    expect(Math.abs(s.y - y)).toBeLessThan(1); // hovers after a short drift
    run(s, w, { descend: true }, 100);
    expect(s.y).toBe(64);
    expect(s.flying).toBe(false);
  });

  it('stands on partial collision boxes: lily pads, snow layers and cacti', () => {
    const w = flatWorld();
    w.setBlock(0, 64, 0, B.LILY_PAD);
    const s = createPhysicsState(0.5, 66, 0.5);
    run(s, w, {}, 60);
    expect(s.y).toBeCloseTo(64.09375, 6);
    w.setBlock(3, 64, 0, B.SNOW); // a single layer has no collision (vanilla: 1 layer = 0 height)
    const t = createPhysicsState(3.5, 66, 0.5);
    run(t, w, {}, 60);
    expect(t.y).toBe(64);
    w.setBlock(6, 64, 0, B.CACTUS);
    const c = createPhysicsState(6.5, 67, 0.5);
    run(c, w, {}, 60);
    expect(c.y).toBeCloseTo(64.9375, 6); // cactus is 15/16 tall
  });

  it('plants have no collision', () => {
    const w = flatWorld();
    w.setBlock(1, 64, 0, B.TALL_GRASS);
    w.setBlock(1, 65, 0, B.TALL_GRASS_UPPER);
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, { forward: 1, yaw: -Math.PI / 2 }, 20);
    expect(s.x).toBeGreaterThan(2);
  });

  it('slides further on ice', () => {
    const slide = (ground: number) => {
      const w = flatWorld();
      for (let x = -2; x < 40; x++) for (let z = -2; z <= 2; z++) w.setBlock(x, 63, z, ground);
      const s = createPhysicsState(0.5, 64, 0.5);
      run(s, w, { forward: 1, yaw: -Math.PI / 2 }, 20);
      const x0 = s.x;
      run(s, w, {}, 60);
      return s.x - x0;
    };
    const w = flatWorld();
    w.setBlock(0, 63, 0, B.ICE);
    expect(groundSlipperiness(w, { x: 0.5, y: 64, z: 0.5 })).toBeCloseTo(0.98, 6);
    expect(groundSlipperiness(w, { x: 2.5, y: 64, z: 0.5 })).toBeCloseTo(0.6, 6);
    const ice = slide(B.ICE), grass = slide(B.GRASS_BLOCK);
    expect(grass).toBeLessThan(0.5);
    expect(ice).toBeGreaterThan(grass * 5);
  });

  it('detects shallow flowing water only below its surface, and lava separately', () => {
    const w = flatWorld();
    w.setBlock(0, 64, 0, fluidBlock(FLUID_WATER, 7)); // surface at 1/9 of the block
    expect(isInWater(w, { x: 0.5, y: 64, z: 0.5 })).toBe(true);
    expect(isInWater(w, { x: 0.5, y: 64.2, z: 0.5 })).toBe(false);
    w.setBlock(3, 64, 0, B.LAVA);
    expect(isInLava(w, { x: 3.5, y: 64, z: 0.5 })).toBe(true);
    expect(isInWater(w, { x: 3.5, y: 64, z: 0.5 })).toBe(false);
  });

  it('moves slowly and sinks slowly in lava', () => {
    const w = flatWorld();
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) for (let y = 61; y <= 63; y++) w.setBlock(x, y, z, B.LAVA);
    const s = createPhysicsState(0.5, 70, 0.5);
    run(s, w, {}, 200);
    expect(s.inLava).toBe(true);
    expect(s.y).toBeLessThan(63);
    const fallen = s.y;
    expect(s.vy).toBeGreaterThan(-0.2); // heavily damped
    expect(fallen).toBeGreaterThanOrEqual(61);
  });
});

describe('sneaking', () => {
  it('lowers the pose and slows walking to 30%', () => {
    const w = flatWorld(4);
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, {}, 2);
    run(s, w, { forward: 1, sneak: true }, 20);
    expect(s.crouching).toBe(true);
    const z0 = s.z;
    run(s, w, { forward: 1, sneak: true }, 20);
    expect(z0 - s.z).toBeCloseTo(4.317 * 0.3, 1);
    expect(poseHeight(true)).toBe(1.5);
    expect(eyeHeight(true)).toBeCloseTo(1.27, 5);
    // Cannot sprint while sneaking.
    run(s, w, { forward: 1, sneak: true, sprint: true }, 5);
    expect(s.sprinting).toBe(false);
  });

  it('does not walk off a ledge while sneaking', () => {
    const w = flatWorld(4);
    // A pit on the -Z side: the ground ends at z = 0.
    for (let x = -4; x <= 4; x++) for (let z = -8; z <= -1; z++) for (let y = 60; y < 64; y++) w.setBlock(x, y, z, B.AIR);
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, {}, 2);
    run(s, w, { forward: 1, sneak: true }, 60); // walk toward -Z, over the pit edge at z=0
    expect(s.y).toBe(64);
    expect(s.onGround).toBe(true);
    // The player's box may hang over the edge but its centre stays within 0.3 of the edge.
    expect(s.z).toBeGreaterThan(-0.31);
    // Without sneaking the player falls in.
    run(s, w, { forward: 1 }, 40);
    expect(s.y).toBeLessThan(64);
  });

  it('only stands up where the standing box fits', () => {
    const w = flatWorld(4);
    w.setBlock(0, 63, -2, B.AIR); // a pit, so a fractional floor height can be probed
    w.setBlock(0, 65, -2, B.STONE);
    // Standing (1.8) at y=63.5 reaches 65.3 and hits the ceiling; crouched (1.5) reaches 65.0 and fits.
    expect(fitsPose(w, { x: 0.5, y: 63.5, z: -1.5 }, false)).toBe(false);
    expect(fitsPose(w, { x: 0.5, y: 63.5, z: -1.5 }, true)).toBe(true);
    // A crouching player who releases sneak under a ceiling stays crouched, then stands once it is gone.
    const s = createPhysicsState(0.5, 64, 0.5);
    run(s, w, { sneak: true }, 3);
    w.setBlock(0, 65, 0, B.blockIdByName('blockbound:stone_slab_top'));
    run(s, w, {}, 3);
    expect(s.crouching).toBe(true);
    expect(s.prone).toBe(false);
    // Only a block high, it crawls (vanilla Player.updatePlayerPose), also out of standing upright.
    w.setBlock(0, 65, 0, B.STONE);
    run(s, w, {}, 3);
    expect([s.crouching, s.prone]).toEqual([false, true]);
    w.setBlock(0, 65, 0, B.AIR);
    run(s, w, {}, 3);
    expect([s.crouching, s.prone]).toEqual([false, false]);
    w.setBlock(0, 65, 0, B.STONE);
    run(s, w, {}, 3);
    expect(s.prone).toBe(true);
  });
});

describe('spectator flying speed', () => {
  it('a faster flying speed covers more ground', () => {
    const w = flatWorld(1, 64);
    const dist = (speed?: number) => {
      const s = createPhysicsState(0.5, 70, 0.5);
      s.noClip = true; s.flySpeed = speed;
      run(s, w, { forward: 1 }, 40);
      return Math.hypot(s.x - 0.5, s.z - 0.5);
    };
    const normal = dist(), fast = dist(0.2), still = dist(0);
    expect(fast).toBeGreaterThan(normal * 3.5);
    expect(still).toBeCloseTo(0);
  });
});
