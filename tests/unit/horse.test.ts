import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE, type ClientMessage, type ServerMessage } from '../../src/game/protocol';
import type { ItemStack } from '../../src/inventory/Inventory';
import type { Mob } from '../../src/server/mobs/Mob';
import { foalAttribute } from '../../src/server/mobs/horse';
import { MOB_STANDING, MOB_TAME, type MobType } from '../../src/mobs/defs';
import { flatWorld } from './helpers';

const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });

const dropped = (server: GameServer) => [...server.entities.all()].flatMap((e) => ('stack' in e ? [(e.stack as ItemStack).item] : []));

function setup(gameMode: 'survival' | 'creative' = 'survival', chunks = 3) {
  const world = flatWorld(chunks, 64);
  const server = new GameServer(world, { seed: 11 });
  server.mobs.spawning = false;
  const join = (id: string, x = 0.5, z = 0.5) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, x, y: 64, z, gameMode, send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    server.addPlayer(p);
    return { p, messages, send: (m: ClientMessage) => server.handle(id, structuredClone(m)) };
  };
  const steed = (type: MobType = 'horse', x = 2.5, z = 0.5, tame = true): Mob => {
    const m = server.mobs.spawn(type, x, 64, z, 0);
    m.persistent = true;
    m.onGround = true;
    if (tame) { m.owner = 'p'; m.steed!.temper = 100; }
    return m;
  };
  const a = join('p');
  const hold = (s: ItemStack | null) => { a.p.inventory.setSlot(a.p.inventory.selected, s); };
  const ride = (forward: number, o: Partial<{ strafe: number; sneak: boolean; yaw: number; pitch: number; leap: number }> = {}) =>
    a.send({ t: 'ride', forward, strafe: 0, sneak: false, yaw: 0, pitch: 0, ...o });
  return { world, server, join, steed, hold, ride, ...a };
}

describe('riding', () => {
  it('a bare hand mounts a horse; the rider sits on it, sees its way and gets off beside it', () => {
    const { server, p, steed, hold, send, messages, ride } = setup();
    const h = steed();
    h.yaw = h.headYaw = 1;
    hold(null);
    send({ t: 'interact', id: h.id });
    expect(p.riding).toBe(h.id);
    expect(h.riders).toEqual(['p']);
    const on = messages.find((m) => m.t === 'mount');
    expect(on).toMatchObject({ id: h.id, seat: 0, yaw: 1 });
    server.tick();
    expect(p.y).toBeCloseTo(h.y + 1.44375 - 0.6, 5);
    expect(p.x).toBeCloseTo(h.x, 5);
    // A 'move' cannot carry a rider off.
    send({ t: 'move', x: 9, y: 64, z: 9, yaw: 0, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
    expect(p.x).toBeCloseTo(h.x, 5);
    ride(0, { sneak: true });
    expect(p.riding).toBeNull();
    expect(h.riders).toEqual([]);
    expect(p.y).toBe(64);
    expect(Math.max(Math.abs(p.x - h.x), Math.abs(p.z - h.z))).toBeGreaterThan(0.99);
    expect(messages.filter((m) => m.t === 'mount').at(-1)).toMatchObject({ id: null });
  });

  it('only a saddled one obeys: it goes where its rider looks, at its own speed, and slower backwards', () => {
    const { server, p, steed, hold, send, ride } = setup();
    const h = steed();
    h.steed!.speed = 0.3;
    hold(null);
    send({ t: 'interact', id: h.id });
    ride(1, { yaw: 0 });
    expect(h.ridden).toBe(false);
    hold(S('saddle'));
    ride(0, { sneak: true });
    send({ t: 'interact', id: h.id });
    expect(h.steed!.saddle).toEqual(S('saddle'));
    expect(p.inventory.slots[p.inventory.selected]).toBeNull();
    send({ t: 'interact', id: h.id });
    expect(p.riding).toBe(h.id);
    const run = (n: number, f: number, yaw = 0) => { const x = h.x, z = h.z; for (let i = 0; i < n; i++) { ride(f, { yaw }); server.tick(); } return { x: h.x - x, z: h.z - z }; };
    run(20, 1);
    const fast = run(20, 1);
    // vanilla: about 43.17 x speed blocks a second: 0.3 -> 12.9 (yaw 0 looks north).
    expect(-fast.z).toBeGreaterThan(12.2); expect(-fast.z).toBeLessThan(13.4);
    expect(Math.abs(fast.x)).toBeLessThan(0.01);
    run(20, 0);
    const back = run(20, -1);
    expect(back.z).toBeGreaterThan(2); expect(back.z).toBeLessThan(3.6);
    const west = run(20, 1, Math.PI / 2);
    expect(west.x).toBeLessThan(-8);
    expect(h.yaw).toBeCloseTo(Math.PI / 2, 5);
  });

  it('walks up whole blocks, and leaps as high as its jump strength allows', () => {
    const { world, server, steed, hold, send, ride } = setup();
    const h = steed();
    h.steed!.saddle = S('saddle'); h.steed!.jump = 0.7; h.steed!.speed = 0.2;
    for (let x = 0; x <= 5; x++) for (let z = -8; z <= -4; z++) world.setBlock(x, 64, z, B.STONE);
    hold(null);
    send({ t: 'interact', id: h.id });
    for (let i = 0; i < 20; i++) { ride(1); server.tick(); }
    expect(h.y).toBeGreaterThanOrEqual(65 - 1e-6);
    for (let i = 0; i < 20; i++) { ride(0); server.tick(); }
    const y0 = h.y, leap = (power: number) => {
      ride(0, { leap: power });
      expect(h.standing).toBe(true); // it rears into the leap
      let top = h.y;
      for (let i = 0; i < 40; i++) { server.tick(); ride(0); top = Math.max(top, h.y); }
      return top - y0;
    };
    const full = leap(100), tap = leap(0);
    expect(full).toBeCloseTo(3.124, 2); // 0.7 up, less gravity and drag each tick
    expect(tap).toBeGreaterThan(0.4); expect(tap).toBeLessThan(0.8);
  });

  it('floats with its rider in deep water; a skeleton horse sinks and keeps its rider', () => {
    for (const type of ['horse', 'skeleton_horse'] as const) {
      const { world, server, p, steed, hold, send, ride } = setup();
      for (let x = -4; x < 10; x++) for (let z = -6; z < 7; z++) for (let y = 58; y < 64; y++) world.setBlock(x, y, z, B.WATER);
      const h = steed(type);
      h.steed!.saddle = S('saddle');
      hold(null);
      send({ t: 'interact', id: h.id });
      for (let i = 0; i < 240; i++) { ride(0); server.tick(); }
      expect(p.riding).toBe(h.id);
      if (type === 'horse') expect(h.y).toBeGreaterThan(62.4); else expect(h.y).toBeLessThan(59);
    }
  });

  it('gets its rider off when it dies, when they die, and when they are teleported', () => {
    const { server, p, steed, hold, send } = setup();
    hold(null);
    const mount = () => { const h = steed('horse', p.x + 1.5, p.z); send({ t: 'interact', id: h.id }); expect(p.riding).toBe(h.id); return h; };
    server.mobs.hurt(mount(), 1000, { cause: 'generic' });
    expect(p.riding).toBeNull();
    let h = mount();
    server.mobs.remove(h);
    expect(p.riding).toBeNull();
    h = mount();
    server.teleport(p, 10.5, 64, 10.5);
    expect(p.riding).toBeNull(); expect(h.riders).toEqual([]);
    expect([p.x, p.z]).toEqual([10.5, 10.5]);
    h = mount();
    server.damage(p, 1000, 'generic');
    expect(p.stats.dead).toBe(true); expect(p.riding).toBeNull(); expect(h.riders).toEqual([]);
    h.persistent = true;
  });

  it('a long fall hurts both, half as much as it would and past six blocks', () => {
    const { server, p, steed, hold, send, ride } = setup();
    const h = steed();
    h.steed!.health = h.health = 30;
    hold(null);
    h.y = 64; send({ t: 'interact', id: h.id });
    h.y = 74; h.onGround = false;
    let low = 20;
    for (let i = 0; i < 60; i++) { ride(0); server.tick(); low = Math.min(low, p.stats.health); }
    expect(h.health).toBe(28); // (10 - 6) / 2
    expect(low).toBe(18);
    expect(p.riding).toBe(h.id);
  });

  it('one rider at a time, no babies, and nobody rides what they cannot see to tame', () => {
    const { steed, hold, send, p, join } = setup();
    const h = steed();
    hold(null);
    send({ t: 'interact', id: h.id });
    const q = join('q');
    q.send({ t: 'interact', id: h.id });
    expect(q.p.riding).toBeNull();
    send({ t: 'ride', forward: 0, strafe: 0, sneak: true, yaw: 0, pitch: 0 });
    const foal = steed('horse', 1.5, 1.5); foal.setGrowAge(-24000);
    send({ t: 'interact', id: foal.id });
    expect(p.riding).toBeNull();
    const wild = steed('skeleton_horse', 1.5, -1, false);
    send({ t: 'interact', id: wild.id });
    expect(p.riding).toBeNull();
  });
});

describe('taming', () => {
  it('a wild horse bolts and throws its rider until it gives in', () => {
    const { server, p, steed, hold, send, messages, ride } = setup('survival', 5);
    const h = steed('horse', 2.5, 0.5, false);
    hold(null);
    let thrown = 0, moved = 0;
    for (let i = 0; i < 12000 && !h.tame; i++) {
      if (p.riding === null) { p.x = h.x + 1; p.y = h.y; p.z = h.z; if (i) thrown++; h.standing = false; send({ t: 'interact', id: h.id }); }
      const x = h.x;
      ride(0); server.tick();
      moved = Math.max(moved, Math.abs(h.x - x));
    }
    expect(h.tame).toBe(true);
    expect(h.owner).toBe('p');
    expect(thrown).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0.05); // it ran about under us
    expect(p.riding).toBe(h.id);
    expect(messages.some((m) => m.t === 'mobEvent' && m.event === 'tamed')).toBe(true);
  });

  it('food raises its temper; any other item only makes it rear', () => {
    const { p, steed, hold, send } = setup();
    const h = steed('horse', 2.5, 0.5, false);
    hold(S('apple', 5));
    send({ t: 'interact', id: h.id });
    expect(h.steed!.temper).toBe(3);
    expect(p.inventory.slots[p.inventory.selected]).toEqual(S('apple', 4));
    hold(S('golden_carrot', 5));
    send({ t: 'interact', id: h.id });
    expect(h.steed!.temper).toBe(8);
    expect(h.inLove).toBe(0); // wild ones do not fall in love
    hold(S('saddle'));
    send({ t: 'interact', id: h.id });
    expect(p.riding).toBeNull();
    expect(h.standing).toBe(true);
    expect(h.flags & MOB_STANDING).toBeTruthy();
    expect(p.inventory.slots[p.inventory.selected]).toEqual(S('saddle'));
  });
});

describe('gear and load', () => {
  it('armor protects a horse; shears take gear off again; donkeys wear none', () => {
    const { server, p, steed, hold, send } = setup();
    const h = steed();
    hold(S('diamond_horse_armor'));
    send({ t: 'interact', id: h.id });
    expect(h.steed!.body).toEqual(S('diamond_horse_armor'));
    expect(h.armor).toBe(11);
    hold(S('saddle')); send({ t: 'interact', id: h.id });
    hold(S('shears'));
    send({ t: 'interact', id: h.id });
    expect(h.steed!.saddle).toBeNull(); expect(h.steed!.body).not.toBeNull();
    send({ t: 'interact', id: h.id });
    expect(h.steed!.body).toBeNull(); expect(h.armor).toBe(0);
    expect(dropped(server).sort()).toEqual(['blockbound:diamond_horse_armor', 'blockbound:saddle']);
    const d = steed('donkey', 1.5, 1.5);
    hold(S('iron_horse_armor'));
    send({ t: 'interact', id: d.id });
    expect(d.steed!.body).toBeNull();
    expect(p.riding).toBe(d.id); // used like a bare hand
  });

  it('a chested donkey opens for a sneaking player or its rider, takes what fits, and spills it all when it dies', () => {
    const { server, p, steed, hold, send, messages } = setup();
    const d = steed('donkey');
    hold(S('chest', 2));
    send({ t: 'interact', id: d.id });
    expect(d.steed!.chest!.length).toBe(15);
    expect(p.inventory.slots[p.inventory.selected]).toEqual(S('chest'));
    p.sneaking = true;
    hold(null);
    send({ t: 'interact', id: d.id });
    expect(p.menu?.kind).toBe('mount');
    expect(p.menu!.slots.length).toBe(17);
    p.inventory.setSlot(1, S('saddle')); p.inventory.setSlot(2, S('dirt', 30)); p.inventory.setSlot(3, S('iron_horse_armor'));
    for (const slot of [1, 2, 3]) send({ t: 'inventoryClick', slot, button: 0, shift: true });
    expect(d.steed!.saddle).toEqual(S('saddle'));
    expect(d.steed!.body).toBeNull(); // donkeys wear no armor: it went in the chest
    expect(d.steed!.chest!.filter(Boolean)).toEqual([S('dirt', 30), S('iron_horse_armor')]);
    // Dirt cannot go where the saddle goes.
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false });
    expect(d.steed!.saddle).toEqual(S('saddle'));
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    const shown = messages.filter((m) => m.t === 'menu').at(-1);
    expect(shown).toMatchObject({ menu: { kind: 'mount', mob: d.id } });
    send({ t: 'closeInventory' });
    p.sneaking = false;
    send({ t: 'interact', id: d.id });
    send({ t: 'openInventory' });
    expect(p.menu?.kind).toBe('mount');
    server.mobs.hurt(d, 1000, { cause: 'generic' });
    server.tick();
    expect(p.menu?.kind).not.toBe('mount');
    const drops = dropped(server);
    for (const i of ['chest', 'saddle', 'dirt', 'iron_horse_armor']) expect(drops.filter((s) => s === `blockbound:${i}`).length).toBe(1);
  });

  it('saves its strength, gear, load and rider, and seats the rider again', () => {
    const { server, p, steed, hold, send } = setup();
    const h = steed('horse');
    h.variant = 'black:white_dots';
    Object.assign(h.steed!, { saddle: S('saddle'), body: S('golden_horse_armor'), speed: 0.31, jump: 0.83, health: 27 });
    h.health = 20;
    hold(null);
    send({ t: 'interact', id: h.id });
    const saved = JSON.parse(JSON.stringify(h.save()));
    server.mobs.remove(h);
    expect(p.riding).toBeNull();
    const back = server.mobs.load(saved)!;
    expect(back.steed).toMatchObject({ saddle: S('saddle'), body: S('golden_horse_armor'), speed: 0.31, jump: 0.83, health: 27 });
    expect([back.variant, back.health, back.tame]).toEqual(['black:white_dots', 20, true]);
    expect(back.flags & MOB_TAME).toBeTruthy();
    expect(p.riding).toBe(back.id);
    // Nonsense in a save is dropped, not trusted.
    const odd = server.mobs.load({ ...saved, riders: undefined, variant: 'plaid', mount: { ...saved.mount, saddle: { item: 'nope', count: 1 }, speed: 99, jump: 'x', chest: null } })!;
    expect(odd.steed!.saddle).toBeNull();
    expect(odd.steed!.speed).toBe(0.5);
    expect(odd.variant).toBe('chestnut:none');
  });
});

describe('breeding', () => {
  const pair = (a: MobType, b: MobType) => {
    const s = setup();
    const x = s.steed(a, 2.5, 0.5), y = s.steed(b, 2.5, 2);
    for (const m of [x, y]) { m.health = m.maxHealth; s.hold(S('golden_apple', 3)); s.send({ t: 'interact', id: m.id }); expect(m.inLove).toBeGreaterThan(0); }
    for (let i = 0; i < 400 && s.server.mobs.mobs.size < 3; i++) s.server.tick();
    return { ...s, x, y, foal: [...s.server.mobs.mobs.values()].find((m) => m !== x && m !== y) };
  };
  it('two horses have a foal between them; a horse and a donkey have a mule', () => {
    const a = pair('horse', 'horse');
    expect(a.foal).toMatchObject({ type: 'horse', baby: true, tame: false });
    const m = a.foal!.steed!;
    expect(m.health).toBeGreaterThanOrEqual(15); expect(m.health).toBeLessThanOrEqual(30);
    expect(m.jump).toBeGreaterThanOrEqual(0.4); expect(m.jump).toBeLessThanOrEqual(1);
    expect(pair('donkey', 'horse').foal).toMatchObject({ type: 'mule', baby: true });
  });
  it('a mule never falls in love', () => {
    const { steed, hold, send } = setup();
    const m = steed('mule');
    m.health = m.maxHealth;
    hold(S('golden_apple', 2));
    send({ t: 'interact', id: m.id });
    expect(m.inLove).toBe(0);
  });
  it('attributes average the parents, can beat both, and stay in range', () => {
    let best = 0;
    for (let i = 0; i < 3000; i++) {
      const v = foalAttribute(0.3, 0.32, [0.1125, 0.3375], Math.random);
      expect(v).toBeGreaterThanOrEqual(0.1125); expect(v).toBeLessThanOrEqual(0.3375);
      best = Math.max(best, v);
    }
    expect(best).toBeGreaterThan(0.325);
    expect(foalAttribute(0.2, 0.2, [0.1125, 0.3375], () => 0.5)).toBeCloseTo(0.2);
  });
});
