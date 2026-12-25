import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { OFFHAND_SLOT, type ItemStack } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import { breakTicks, canHarvest, lootFor } from '../../src/interaction/breaking';
import { createPhysicsState, tickPhysics, type MoveInput } from '../../src/player/physics';
import { craftingResult } from '../../src/inventory/recipes';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

/** Players hitting players: strength, sprint resets, crits, knockback, immunity, shields, axes, walls, hands and cobwebs. */

const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });
const ARMOR = ['helmet', 'chestplate', 'leggings', 'boots'];

function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' });
  server.mobs.spawning = false;
  const make = (id: string, z: number, yaw: number) => {
    const msgs: ServerMessage[] = [];
    const p = createServerPlayer({ id, x: 0.5, y: 64, z, yaw, gameMode: 'survival', send: (m) => { msgs.push(structuredClone(m)); } });
    p.onGround = true;
    p.attackTicker = 100;
    p.name = id;
    server.addPlayer(p);
    const send = (m: ClientMessage) => server.handle(id, structuredClone(m));
    const move = (over: Partial<Extract<ClientMessage, { t: 'move' }>> = {}) => send({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, flying: false, onGround: true, sprinting: false, sneaking: false, jumped: false, tp: undefined, ...over } as ClientMessage);
    const of = <T extends ServerMessage['t']>(t: T) => msgs.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
    return { p, msgs, send, move, of, hold: (s: ItemStack | null) => { p.inventory.slots[p.inventory.selected] = s; p.lastHeld = s?.item ?? null; } }; // (for a while already: see GameServer.blow)
  };
  // Two blocks apart, facing each other: yaw 0 looks towards -z.
  const a = make('a', 2.5, 0), b = make('b', 0.5, Math.PI);
  const run = (n: number) => { for (let i = 0; i < n; i++) server.tick(); };
  run(2);
  const hit = (from = a, to = b) => server.attackEntity(from.p, to.p.entityId);
  /** Wait out attack strength and hurt immunity. */
  const rest = (n = 25) => run(n);
  const wear = (p: ServerPlayer, material: string) => ARMOR.forEach((k, i) => { p.inventory.armor[i] = S(`${material}_${k}`); });
  return { world, server, a, b, run, rest, hit, wear };
}

describe('hitting another player', () => {
  it('takes the weapon\'s damage at full strength and names the attacker', () => {
    const { a, b, hit } = setup();
    a.hold(S('diamond_sword'));
    expect(hit()).toBe(true);
    expect(b.p.stats.health).toBeCloseTo(13);
    expect(a.p.inventory.selectedStack()!.damage).toBe(1);
    b.p.stats.health = 1;
    b.p.stats.invulnerable = 0;
    a.p.attackTicker = 100;
    hit();
    expect(b.of('death').at(-1)?.message).toBe('b was slain by a');
  });

  it('is weaker while the weapon recovers (vanilla 0.2 + 0.8 f^2)', () => {
    const { a, b, hit } = setup();
    a.hold(S('diamond_sword'));
    a.p.attackTicker = 0;
    hit();
    const f = 0.5 / 12.5;
    expect(20 - b.p.stats.health).toBeCloseTo(7 * (0.2 + f * f * 0.8), 5);
  });

  it('counts armor and wears it', () => {
    const { a, b, hit, wear } = setup();
    a.hold(S('diamond_sword'));
    wear(b.p, 'iron');
    hit();
    // vanilla: 7 x (1 - clamp(15 - 7 / 2, 3, 20) / 25).
    expect(20 - b.p.stats.health).toBeCloseTo(7 * (1 - 11.5 / 25), 4);
    expect(b.p.inventory.armor.every((s) => s!.damage === 1)).toBe(true);
  });

  it('only deals the excess of a stronger hit during immunity, and does not push again', () => {
    const { a, b, hit, run } = setup();
    a.hold(S('wooden_sword'));
    hit();
    expect(b.p.stats.health).toBeCloseTo(16);
    expect(b.of('knockback')).toHaveLength(1);
    run(5);
    a.hold(S('diamond_sword'));
    a.p.attackTicker = 100;
    expect(hit()).toBe(true);
    expect(b.p.stats.health).toBeCloseTo(13);
    expect(b.of('knockback')).toHaveLength(1);
    // The same hit again does nothing at all.
    a.p.attackTicker = 100;
    expect(hit()).toBe(false);
    run(11);
    a.p.attackTicker = 100;
    expect(hit()).toBe(true);
    expect(b.of('knockback')).toHaveLength(2);
  });

  it('refuses targets out of reach, behind walls, or while the hands are busy', () => {
    const { a, b, hit, world, run } = setup();
    a.p.z = 6;
    expect(hit()).toBe(false);
    a.p.z = 2.5;
    for (let y = 64; y < 68; y++) for (let x = -2; x <= 3; x++) world.setBlock(x, y, 1, B.STONE);
    expect(hit()).toBe(false);
    expect(b.p.stats.health).toBe(20);
    // A window at head height: the head shows, so it can be hit.
    world.setBlock(0, 65, 1, B.AIR);
    expect(hit()).toBe(true);
    run(25);
    world.setBlock(0, 65, 1, B.GLASS);
    expect(hit()).toBe(false);
    world.setBlock(0, 65, 1, B.AIR);
    a.p.inventory.offhand = S('shield');
    a.send({ t: 'startUse', hand: 'off' });
    expect(hit()).toBe(false);
    a.send({ t: 'stopUse' });
    expect(hit()).toBe(true);
    expect(hit(a, a)).toBe(false);
  });
});

describe('sprint hits', () => {
  it('push much further, once per sprint: stopping and starting again resets it', () => {
    const { a, b, hit, rest } = setup();
    const push = () => { const k = b.of('knockback').at(-1)!; return Math.hypot(k.vx, k.vz); };
    a.move({ sprinting: true });
    hit();
    expect(push()).toBeCloseTo(0.2 + 0.5, 5);
    expect(b.of('knockback').at(-1)!.vy).toBeCloseTo(0.4, 5);
    // Still holding forward: the sprint is spent.
    a.move({ sprinting: true });
    expect(a.p.sprinting).toBe(false);
    rest();
    hit();
    expect(push()).toBeCloseTo(0.4, 5);
    expect(b.of('knockback').at(-1)!.vy).toBeCloseTo(-0.0784 / 2 + 0.4, 5);
    // W-tap: one step without sprinting and off again.
    a.move({ sprinting: false });
    a.move({ sprinting: true });
    rest();
    hit();
    expect(push()).toBeCloseTo(0.7, 5);
  });

  it('are never critical, and a spent sprint can be', () => {
    const { a, b, hit, rest } = setup();
    a.hold(S('iron_axe')); // 9 damage
    const fall = () => { a.p.onGround = false; a.p.stats.fallDistance = 0.5; };
    a.move({ sprinting: true });
    fall();
    hit();
    expect(20 - b.p.stats.health).toBeCloseTo(9);
    b.p.stats.health = 20;
    a.move({ sprinting: true });
    rest(45);
    b.p.stats.health = 20;
    fall();
    hit();
    expect(20 - b.p.stats.health).toBeCloseTo(13.5);
  });

  it('do not push up someone in the air, whose fall goes on', () => {
    const { b, hit } = setup();
    b.move({ y: 64.4, onGround: false });
    b.move({ y: 64.7, onGround: false });
    hit();
    expect(b.of('knockback').at(-1)!.vy).toBeCloseTo((0.3 - 0.08) * 0.98, 5);
  });
});

describe('shields', () => {
  const guard = (ready = 5) => {
    const s = setup();
    s.b.p.inventory.offhand = S('shield');
    s.b.send({ t: 'startUse', hand: 'off' });
    s.run(ready);
    s.a.hold(S('diamond_sword'));
    return s;
  };

  it('need a quarter of a second before they stop anything', () => {
    const early = guard(4);
    early.hit();
    expect(early.b.p.stats.health).toBeLessThan(20);
    const up = guard(5);
    expect(up.hit()).toBe(false);
    expect(up.b.p.stats.health).toBe(20);
    expect(up.b.of('knockback')).toHaveLength(0);
  });

  it('wear by 1 + the damage from 3 points up, and break', () => {
    const { a, b, hit, run } = guard();
    hit();
    expect(b.p.inventory.offhand!.damage).toBe(8);
    expect(a.p.inventory.selectedStack()!.damage ?? 0).toBe(0); // a blocked hit costs the weapon nothing
    run(25);
    a.hold(null);
    hit(); // a fist: 1 damage
    expect(b.p.inventory.offhand!.damage).toBe(8);
    b.p.inventory.offhand!.damage = 335;
    a.hold(S('diamond_sword'));
    run(25);
    hit();
    expect(b.p.inventory.offhand).toBeNull();
    expect(b.p.using).toBeNull();
  });

  it('cover the front half only', () => {
    const { b, hit } = guard();
    b.move({ yaw: 0 }); // turns its back
    expect(hit()).toBe(true);
    const side = guard();
    side.b.move({ yaw: Math.PI / 2 + 0.05 }); // just inside the quarter turn
    expect(side.hit()).toBe(false);
  });

  it('are knocked aside for five seconds by an axe, but still stop that hit', () => {
    const { a, b, hit, run } = guard();
    a.hold(S('wooden_axe'));
    hit();
    expect(b.p.stats.health).toBe(20);
    expect(b.p.using).toBeNull();
    expect(b.of('cooldown').at(-1)).toEqual({ t: 'cooldown', item: 'blockbound:shield', ticks: 100 });
    b.send({ t: 'startUse', hand: 'off' });
    expect(b.p.using).toBeNull();
    run(98);
    b.send({ t: 'startUse', hand: 'off' });
    expect(b.p.using).toBeNull();
    run(3);
    b.send({ t: 'startUse', hand: 'off' });
    expect(b.p.using?.item).toBe('blockbound:shield');
  });

  it('do not cost the attacker their sprint, and open the way for a hit without a push of its own', () => {
    const { a, b, hit, run } = guard();
    a.move({ sprinting: true });
    hit();
    expect(a.p.sprinting).toBe(true);
    // Lowered within the immunity: all of the next hit counts, but the hit itself does not push; the sprint does
    // (vanilla Player.attack calls causeExtraKnockback whatever hurtServer made of the immunity).
    b.send({ t: 'stopUse' });
    run(5);
    a.p.attackTicker = 100;
    expect(hit()).toBe(true);
    expect(b.p.stats.health).toBeCloseTo(13);
    expect(b.of('knockback')).toHaveLength(1);
    expect(Math.hypot(b.of('knockback')[0].vx, b.of('knockback')[0].vz)).toBeCloseTo(0.5, 1);
    const still = guard();
    still.hit();
    still.b.send({ t: 'stopUse' });
    still.run(5);
    still.a.p.attackTicker = 100;
    expect(still.hit()).toBe(true);
    expect(still.b.of('knockback')).toHaveLength(0);
  });

  it('stop arrows and mobs, not falls, fire or magic', () => {
    const { b, server } = guard();
    const front = { x: b.p.x, z: b.p.z + 3 };
    expect(server.damage(b.p, 5, 'mob', front)).toBe(0);
    b.p.stats.invulnerable = 0;
    expect(server.damage(b.p, 5, 'arrow', front)).toBe(0);
    for (const cause of ['fall', 'inFire', 'magic', 'lava'] as const) {
      b.p.stats.invulnerable = 0;
      b.p.stats.health = 20;
      expect(server.damage(b.p, 2, cause)).toBeGreaterThan(0);
    }
  });

  it('are made of six planks and an iron ingot', () => {
    const w = S('oak_planks'), grid = [w, S('iron_ingot'), w, w, w, w, null, w, null];
    expect(craftingResult(grid, 3)).toEqual(S('shield'));
    expect(getItem('blockbound:shield')!.maxDamage).toBe(336);
  });
});

describe('the offhand', () => {
  it('swaps, saves, loads and drops with the rest', () => {
    const { b, server } = setup();
    b.hold(S('bread', 3));
    b.p.inventory.offhand = S('shield');
    b.send({ t: 'swapHands' });
    expect(b.p.inventory.offhand).toEqual(S('bread', 3));
    expect(b.p.inventory.selectedStack()).toEqual(S('shield'));
    const saved = b.p.inventory.snapshot();
    b.p.inventory.load(saved);
    expect(b.p.inventory.offhand).toEqual(S('bread', 3));
    server.damage(b.p, 100, 'outOfWorld');
    expect(b.p.inventory.offhand).toBeNull();
    expect([...server.entities.all()].some((e) => 'stack' in e && e.stack.item === 'blockbound:bread')).toBe(true);
  });

  it('eats, feeds the bow and is filled first by its own kind', () => {
    const { b, run } = setup();
    b.p.stats.food = 10;
    b.p.inventory.offhand = S('bread', 3);
    b.send({ t: 'startUse', hand: 'off' });
    // Changing the hotbar slot does not stop the other hand.
    b.send({ t: 'selectSlot', slot: 4 } as ClientMessage);
    run(34);
    expect(b.p.inventory.offhand).toEqual(S('bread', 2));
    expect(b.p.stats.food).toBe(15);
    b.p.inventory.add('blockbound:bread', 5);
    expect(b.p.inventory.offhand).toEqual(S('bread', 7));
    b.p.inventory.offhand = S('arrow', 2);
    b.p.inventory.slots[7] = S('arrow', 5);
    expect(b.p.inventory.ammoSlot()).toBe(OFFHAND_SLOT);
  });

  it('places blocks and empties buckets', () => {
    const { b, world } = setup();
    b.p.inventory.offhand = S('water_bucket');
    b.send({ t: 'useItem', yaw: Math.PI, pitch: -1.2, hand: 'off' });
    expect(b.p.inventory.offhand).toEqual(S('bucket'));
    b.p.inventory.offhand = S('stone', 2);
    b.send({ t: 'placeBlock', x: 3, y: 63, z: 0, face: 2, hand: 'off' });
    expect(world.getBlock(3, 64, 0)).toBe(B.STONE);
    expect(b.p.inventory.offhand).toEqual(S('stone', 1));
  });

  it('has a slot in the inventory that takes shields by shift-click', () => {
    const { b } = setup();
    b.p.inventory.slots[3] = S('shield');
    b.send({ t: 'openInventory' });
    b.send({ t: 'inventoryClick', slot: 3, button: 0, shift: true });
    expect(b.p.inventory.offhand).toEqual(S('shield'));
    expect(b.p.inventory.slots[3]).toBeNull();
    b.send({ t: 'inventoryClick', slot: OFFHAND_SLOT, button: 0, shift: false });
    expect(b.p.inventory.cursor).toEqual(S('shield'));
    expect(b.p.inventory.offhand).toBeNull();
  });
});

describe('cobwebs', () => {
  it('hold whoever is in them almost still', () => {
    const { world } = setup();
    const walk = (web: boolean) => {
      for (let z = -12; z <= 0; z++) for (const y of [64, 65]) world.setBlock(0, y, z, web ? B.COBWEB : B.AIR);
      const s = createPhysicsState(0.5, 64, 0.5);
      const input = { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0 } as MoveInput;
      for (let i = 0; i < 40; i++) tickPhysics(s, input, world);
      return 0.5 - s.z;
    };
    expect(walk(true)).toBeLessThan(walk(false) * 0.3);
    // Falling through one takes ages.
    world.setBlock(0, 90, 0, B.COBWEB);
    const s = createPhysicsState(0.5, 90.5, 0.5);
    for (let i = 0; i < 20; i++) tickPhysics(s, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0 } as MoveInput, world);
    expect(s.y).toBeGreaterThan(90);
  });

  it('are cut by swords in 0.4 s for string, by shears whole, and take the bare hand 20 s', () => {
    const sword = 'blockbound:iron_sword', shears = 'blockbound:shears';
    expect(breakTicks(B.COBWEB, 'survival', true, false, sword)).toBeLessThanOrEqual(9);
    expect(breakTicks(B.COBWEB, 'survival', true, false, shears)).toBeLessThanOrEqual(9);
    expect(breakTicks(B.COBWEB, 'survival', true, false)).toBe(400);
    expect(canHarvest(B.COBWEB, getItem(sword))).toBe(true);
    const r = () => 0.5;
    expect(lootFor(B.COBWEB, sword, r)).toEqual([{ item: 'blockbound:string', count: 1 }]);
    expect(lootFor(B.COBWEB, shears, r)).toEqual([{ item: 'blockbound:cobweb', count: 1 }]);
    expect(lootFor(B.COBWEB, null, r)).toEqual([]);
  });

  it('are washed away by water, leaving their string', () => {
    const { world, server, run } = setup();
    world.setBlock(5, 64, 5, B.COBWEB);
    world.setBlock(6, 64, 5, B.WATER);
    run(12);
    expect(world.getBlock(5, 64, 5)).not.toBe(B.COBWEB);
    expect([...server.entities.all()].some((e) => 'stack' in e && e.stack.item === 'blockbound:string')).toBe(true);
  });
});

describe('a water bucket in a fight', () => {
  it.each([-1.5, -0.4])('frees whoever is caught in webs, poured looking down or ahead (%s)', (pitch) => {
    const { a, world, run } = setup();
    const [x, z] = [Math.floor(a.p.x), Math.floor(a.p.z)];
    for (const y of [64, 65]) world.setBlock(x, y, z, B.COBWEB);
    a.p.inventory.slots[0] = S('water_bucket');
    a.send({ t: 'selectSlot', slot: 0 });
    a.send({ t: 'useItem', yaw: 0, pitch });
    expect(a.p.inventory.slots[0]!.item).toBe('blockbound:bucket');
    run(40);
    for (const y of [64, 65]) expect(world.getBlock(x, y, z), `the web at ${y}`).not.toBe(B.COBWEB);
  });

  it('spreads from a source in mid-air to all four sides, and falls from there', () => {
    const { world, run } = setup();
    world.setBlock(5, 70, 5, B.WATER);
    run(60);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) expect(B.isWater(world.getBlock(5 + dx, 67, 5 + dz)), `${dx},${dz}`).toBe(true);
    expect(B.isWater(world.getBlock(6, 67, 6))).toBe(false);
    world.setBlock(5, 70, 5, B.AIR);
    run(200);
    expect(world.getBlock(5, 70, 5)).toBe(B.AIR);
    for (const y of [65, 67, 69]) expect(B.isWater(world.getBlock(6, y, 5))).toBe(false);
  });
});

describe('what others see', () => {
  it('tells players of each other, and of leaving', () => {
    const { a, b, server, run, hit } = setup();
    expect(a.of('playerAdd').map((m) => m.player.playerId)).toEqual(['b']);
    b.p.inventory.offhand = S('shield');
    b.send({ t: 'startUse', hand: 'off' });
    run(1);
    expect(a.of('playerData').at(-1)!.look!.off).toBe('blockbound:shield');
    b.send({ t: 'stopUse' });
    hit();
    expect(a.of('playerEvent').some((m) => m.event === 'hurt')).toBe(true);
    expect(b.of('playerEvent').some((m) => m.event === 'swing')).toBe(true);
    server.removePlayer('b');
    expect(a.of('playerRemove').map((m) => m.id)).toEqual([b.p.entityId]);
  });
});
