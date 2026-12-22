import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { Inventory, copyStack, sameItem } from '../../src/inventory/Inventory';
import { CROSSBOW_LOAD_TICKS, creativeItems, getItem } from '../../src/inventory/items';
import { craftingResult, repairResult } from '../../src/inventory/recipes';
import { InteractionController } from '../../src/interaction/InteractionController';
import { InputState } from '../../src/input/InputState';
import { drawnLook } from '../../src/engine/HeldItem';
import { TRADES } from '../../src/mobs/trades';
import type { ClientMessage, GameMode } from '../../src/game/protocol';
import { flatWorld } from './helpers';
import { S, field } from './fighters';

/** Crossbows: made from a tripwire hook, loaded in 25 ticks, kept loaded, shot at once at full strength. */

const grid = (rows: string[], key: Record<string, string>) => rows.join('').split('').map((c) => (c === ' ' ? null : S(key[c])));
const KEY = { '#': 'stick', I: 'iron_ingot', '~': 'string', H: 'tripwire_hook', P: 'oak_planks' };

function archer(mode: GameMode = 'survival', arrows = 10) {
  const f = field();
  f.a.p.gameMode = mode;
  f.a.hold(S('crossbow'));
  if (arrows) f.a.inv.slots[9] = S('arrow', arrows);
  const load = (ticks = CROSSBOW_LOAD_TICKS) => { f.a.send({ t: 'startUse' }); f.run(ticks); f.a.send({ t: 'stopUse' }); };
  const fire = (pitch = 0) => { f.a.send({ t: 'useItem', yaw: 0, pitch }); return [...f.server.entities.arrows.values()]; };
  return { ...f, load, fire };
}

describe('making one', () => {
  it('takes two sticks round an iron ingot, string, a tripwire hook and a stick (vanilla crossbow recipe)', () => {
    expect(craftingResult(grid(['#I#', '~H~', ' # '], KEY), 3)).toMatchObject({ item: 'blockbound:crossbow', count: 1 });
    expect(craftingResult(grid(['#I#', '~#~', ' # '], KEY), 3)).toBeNull();
    // Two hooks from an ingot, a stick and planks.
    expect(craftingResult(grid(['I  ', '#  ', 'P  '], KEY), 3)).toMatchObject({ item: 'blockbound:tripwire_hook', count: 2 });
  });

  it('is one to a slot, lasts 465 shots, is in the creative inventory and sold by journeyman fletchers', () => {
    expect(getItem('blockbound:crossbow')).toMatchObject({ maxStack: 1, maxDamage: 465 });
    const all = creativeItems().map((i) => i.id);
    expect(all).toContain('blockbound:crossbow');
    expect(all).toContain('blockbound:tripwire_hook');
    expect(JSON.stringify(TRADES.fletcher[2])).toContain('crossbow');
  });
});

describe('loading', () => {
  it('takes 25 ticks and one arrow, and only when let go after that', () => {
    const { a, load, run } = archer();
    load(24);
    expect(a.held()!.loaded).toBeUndefined();
    expect(a.arrows()).toBe(10);
    a.send({ t: 'startUse' });
    run(60);
    expect(a.held()!.loaded).toBeUndefined(); // still held back
    expect(a.arrows()).toBe(10);
    a.send({ t: 'stopUse' });
    expect(a.held()!.loaded).toBe('arrow');
    expect(a.arrows()).toBe(9);
  });

  it('can be heard at the start, half-way and as the arrow goes in', () => {
    const { a, load } = archer();
    load();
    expect(a.of('fx').filter((m) => m.kind === 'crossbowLoad').map((m) => m.count)).toEqual([0, 1, 2]);
  });

  it('needs an arrow, but not in creative', () => {
    const none = archer('survival', 0);
    none.a.send({ t: 'startUse' });
    expect(none.a.p.using).toBeNull();
    const c = archer('creative', 0);
    c.load();
    expect(c.a.held()!.loaded).toBe('free');
    const spare = archer('creative', 10);
    spare.load();
    expect(spare.a.arrows()).toBe(10);
  });

  it('takes the arrow from the other hand first', () => {
    const { a, load } = archer();
    a.off(S('arrow', 5));
    load();
    expect(a.inv.offhand!.count).toBe(4);
    expect(a.inv.slots[9]!.count).toBe(10);
  });

  it('stops with nothing lost when another slot is chosen', () => {
    const { a, run } = archer();
    a.send({ t: 'startUse' });
    run(30);
    a.send({ t: 'selectSlot', slot: 3 });
    run(1);
    a.send({ t: 'stopUse' });
    expect(a.inv.slots[0]!.loaded).toBeUndefined();
    expect(a.arrows()).toBe(10);
  });

  it('works from the other hand', () => {
    const { a, run, server } = archer();
    a.hold(null);
    a.off(S('crossbow'));
    a.send({ t: 'startUse', hand: 'off' });
    run(25);
    a.send({ t: 'stopUse' });
    expect(a.inv.offhand!.loaded).toBe('arrow');
    a.send({ t: 'useItem', yaw: 0, pitch: 0, hand: 'off' });
    expect(server.entities.arrows.size).toBe(1);
    expect(a.inv.offhand).toMatchObject({ item: 'blockbound:crossbow', damage: 1 });
    expect(a.inv.offhand!.loaded).toBeUndefined();
    expect(a.held()).toBeNull();
  });
});

describe('shooting', () => {
  it('sends one critical arrow at 3.15 blocks a tick, wears by one and has to be loaded again', () => {
    const { a, load, fire } = archer();
    load();
    const [w, ...more] = fire();
    expect(more).toHaveLength(0);
    expect(Math.hypot(w.vx, w.vy, w.vz)).toBeCloseTo(3.15);
    expect(w).toMatchObject({ crit: true, pickup: 'allowed', owner: 'a' });
    expect(a.held()).toMatchObject({ damage: 1 });
    expect(a.held()!.loaded).toBeUndefined();
    expect(fire()).toHaveLength(1);
    expect(a.fx('crossbowShoot')).toBe(1);
  });

  it('does 7 to 11 damage (vanilla: ceil(3.15 x 2) and up to 4 more)', () => {
    const seen = new Set<number>();
    const { a, b, load, fire, run } = archer('survival', 64);
    b.p.z = 5.5;
    for (let i = 0; i < 60; i++) {
      b.p.stats.health = 20;
      b.p.stats.invulnerable = 0;
      b.p.stats.effects.clear();
      load();
      fire(-0.05);
      run(3);
      seen.add(20 - b.p.stats.health);
    }
    expect(Math.min(...seen)).toBe(7);
    expect(Math.max(...seen)).toBe(11);
    expect(a.held()!.damage).toBe(60);
  });

  it('pushes whom it hits, is slowed by armor and names the shooter', () => {
    const { b, load, fire, run } = archer();
    b.p.z = 5.5;
    ['helmet', 'chestplate', 'leggings', 'boots'].forEach((k, i) => { b.inv.armor[i] = S(`diamond_${k}`); });
    load();
    fire(-0.05);
    run(3);
    const lost = 20 - b.p.stats.health;
    expect(lost).toBeGreaterThan(0.5);
    expect(lost).toBeLessThan(6);
    expect(b.inv.armor[1]!.damage).toBeGreaterThan(0);
    expect(b.of('knockback')[0].vz).toBeLessThan(-0.3);
    load();
    b.p.stats.health = 0.5; // (now: a fed player mends while the other loads)
    b.p.stats.invulnerable = 0;
    fire(-0.05); run(3);
    expect(b.of('death').at(-1)?.message).toBe('b was shot by a');
  });

  it('breaks after its last shot, which still flies', () => {
    const { a, load, fire } = archer();
    a.held()!.damage = 464;
    load();
    expect(fire()).toHaveLength(1);
    expect(a.held()).toBeNull();
    expect(a.of('toolBroke').at(-1)?.item).toBe('blockbound:crossbow');
  });

  it('costs nothing in creative, and nobody in survival can pick that arrow up', () => {
    const { a, load, fire } = archer('creative', 0);
    load();
    expect(fire()[0].pickup).toBe('creativeOnly');
    expect(a.held()).toEqual(S('crossbow'));
  });

  it('does nothing for the dead or for spectators', () => {
    const { a, load, fire } = archer();
    load();
    a.p.gameMode = 'spectator';
    expect(fire()).toHaveLength(0);
    a.p.gameMode = 'survival';
    a.p.stats.dead = true;
    expect(fire()).toHaveLength(0);
    expect(a.held()!.loaded).toBe('arrow');
  });
});

describe('staying loaded', () => {
  it('through copies, saves, chests of odd data and the ground', () => {
    const s = { ...S('crossbow'), damage: 3, loaded: 'arrow' as const };
    expect(copyStack(s)).toEqual(s);
    expect(sameItem(s, { ...S('crossbow'), damage: 3 })).toBe(false);
    const inv = new Inventory(), back = new Inventory();
    inv.slots[4] = s;
    inv.offhand = { ...S('crossbow'), loaded: 'free' };
    back.load(JSON.parse(JSON.stringify(inv.snapshot())));
    expect(back.slots[4]).toEqual(s);
    expect(back.offhand!.loaded).toBe('free');
    // Only crossbows can be, and only with what they take.
    back.load({ slots: [{ ...S('bow'), loaded: 'arrow' }, { ...S('crossbow'), loaded: 'tnt' as never }] } as never);
    expect(back.slots[0]!.loaded).toBeUndefined();
    expect(back.slots[1]!.loaded).toBeUndefined();
  });

  it('when dropped, picked up by someone else and shot', () => {
    const { a, b, load, run, server } = archer();
    load();
    a.send({ t: 'drop', all: false });
    expect(a.held()).toBeNull();
    a.p.z = 40;
    run(10);
    b.p.z = [...server.entities.items.values()][0].z;
    run(40);
    const got = b.inv.slots.find((s) => s?.item === 'blockbound:crossbow');
    expect(got?.loaded).toBe('arrow');
    b.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(server.entities.arrows.size).toBe(1);
  });

  it('when its owner dies: it falls with everything else, still loaded', () => {
    const { a, load, server } = archer();
    load();
    server.damage(a.p, 1000, 'generic');
    const drops = [...server.entities.items.values()].map((e) => e.stack);
    expect(drops.find((s) => s.item === 'blockbound:crossbow')?.loaded).toBe('arrow');
    expect(drops.find((s) => s.item === 'blockbound:arrow')?.count).toBe(9);
  });

  it('but not through a repair (vanilla keeps only the kind)', () => {
    const r = repairResult([{ ...S('crossbow'), damage: 300, loaded: 'arrow' }, { ...S('crossbow'), damage: 300 }]);
    expect(r).toEqual({ item: 'blockbound:crossbow', count: 1, damage: 465 - (165 + 165 + 23) });
  });

  it('a player saved while loading comes back with the crossbow and the arrow', () => {
    const { a, run, server } = archer();
    a.send({ t: 'startUse' });
    run(20);
    const saved = JSON.parse(JSON.stringify(a.inv.snapshot()));
    server.removePlayer('a');
    const p = createServerPlayer({ id: 'a2', x: 0.5, y: 64, z: 8.5, gameMode: 'survival', send: () => undefined });
    p.inventory.load(saved);
    expect(p.inventory.selectedStack()).toEqual(S('crossbow'));
    expect(p.inventory.count('blockbound:arrow')).toBe(10);
  });
});

describe('what the others see', () => {
  it('whether it is loaded, and in which hand', () => {
    const { b, load, run } = archer();
    load();
    run(1);
    expect(b.of('playerData').at(-1)?.look).toMatchObject({ main: 'blockbound:crossbow', loaded: 'main' });
  });

  it('three pictures on the way back (at 0, 58 and 100 percent) and one with the arrow', () => {
    const at = (t: number | null, l = false) => drawnLook('blockbound:crossbow', t, l);
    expect([at(null), at(1), at(14), at(15), at(24), at(25), at(null, true)]).toEqual([
      null, 'crossbow_pulling_0', 'crossbow_pulling_0', 'crossbow_pulling_1', 'crossbow_pulling_1', 'crossbow_pulling_2', 'crossbow_arrow']);
    expect(drawnLook('blockbound:bow', 18, false)).toBe('bow_pulling_2');
    expect(drawnLook('blockbound:diamond_sword', 5, false)).toBeNull();
  });
});

describe('with the button', () => {
  function client(touch = false) {
    const world = flatWorld(2, 64), server = new GameServer(world, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 } }), sent: ClientMessage[] = [], input = new InputState();
    server.mobs.spawning = false;
    let swings = 0;
    const it = new InteractionController({
      world, mode: () => p.gameMode, onGround: () => true, eyesInWater: () => false, inventory: () => p.inventory.snapshot(), stats: () => p.stats.snapshot(), swing: () => { swings++; },
      send: (m) => { sent.push(m); server.handle('p', m); }, pickEntity: () => (touch ? { id: 99, distance: 2 } : null),
    });
    const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { if (m.t === 'useFinished') it.useFinished(); } });
    server.addPlayer(p);
    p.inventory.slots[0] = S('crossbow');
    p.inventory.slots[9] = S('arrow', 10);
    const step = (n: number) => { for (let i = 0; i < n; i++) { server.tick(); it.updateTarget(p.x, p.y + 1.62, p.z, 0, 0, -1); it.frame(input); it.tick(input); } };
    return { p, server, input, step, it, sent, swings: () => swings };
  }

  it('hold to load, let go, press to shoot; holding on loads the next', () => {
    const { p, server, input, step, it, swings } = client();
    input.use = true; input.press('use');
    step(27);
    expect(it.useKind).toBe('crossbow');
    input.use = false;
    step(1);
    expect(p.inventory.slots[0]!.loaded).toBe('arrow');
    input.use = true; input.press('use');
    step(1);
    expect(server.entities.arrows.size).toBe(1);
    expect(swings()).toBe(0); // shooting is no swing of the arm
    step(32);
    input.use = false;
    step(1);
    expect(p.inventory.slots[0]!.loaded).toBe('arrow');
    expect(p.inventory.count('blockbound:arrow')).toBe(8);
  });

  it('on a touch screen a hold loads and a tap shoots, even at someone in reach', () => {
    const { p, server, input, step, it } = client(true);
    expect(it.holdAction()).toBe('use');
    input.use = true;
    step(30);
    input.use = false;
    step(1);
    expect(p.inventory.slots[0]!.loaded).toBe('arrow');
    expect(it.holdingHand()).toBe('main');
    input.press('tap');
    step(1);
    expect(server.entities.arrows.size).toBe(1);
  });

  it('a loaded crossbow comes before the shield in the other hand; an empty one without arrows does not', () => {
    const { p, server, input, step, it } = client();
    p.inventory.offhand = S('shield');
    p.inventory.slots[0]!.loaded = 'arrow';
    input.press('use');
    step(1);
    expect(server.entities.arrows.size).toBe(1);
    p.inventory.slots[9] = null;
    input.use = true; input.press('use');
    step(3);
    expect(it.useKind).toBe('block');
  });
});
