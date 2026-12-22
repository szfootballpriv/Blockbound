import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE, type ClientMessage, type ServerMessage } from '../../src/game/protocol';
import type { ItemStack } from '../../src/inventory/Inventory';
import type { Mob } from '../../src/server/mobs/Mob';
import { MOB_SITTING, type MobType } from '../../src/mobs/defs';
import { inheritHorse } from '../../src/server/mobs/horse';
import { kneelTo } from '../../src/server/mobs/camel';
import { canSurvive } from '../../src/world/rules';
import { craftingResult } from '../../src/inventory/recipes';
import { flatWorld } from './helpers';

const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });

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
  const ride = (forward: number, o: Partial<{ strafe: number; sneak: boolean; sprint: boolean; yaw: number; pitch: number; leap: number }> = {}) =>
    a.send({ t: 'ride', forward, strafe: 0, sneak: false, yaw: 0, pitch: 0, ...o });
  return { world, server, join, steed, hold, ride, ...a };
}

const run = (server: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); server.tick(); } };

describe('carpets', () => {
  it('lie on anything, pop off when the floor goes, and are made of wool and dyed', () => {
    const { world, server } = setup();
    const red = B.blockIdByName('blockbound:red_carpet');
    expect(B.COLLISION[red * 6 + 4]).toBeCloseTo(1 / 16);
    world.setBlock(3, 64, 3, B.blockIdByName('blockbound:stone'));
    world.setBlock(3, 65, 3, red);
    run(server, 2);
    expect(world.getBlock(3, 65, 3)).toBe(red);
    expect(canSurvive(world, 3, 65, 3, red)).toBe(true);
    expect(canSurvive(world, 6, 70, 6, red)).toBe(false);
    const grid = (...cells: (string | null)[]) => craftingResult(cells.map((c) => (c ? S(c) : null)), 2);
    expect(grid('red_wool', 'red_wool', null, null)).toMatchObject({ item: 'blockbound:red_carpet', count: 3 });
    expect(grid('blue_dye', 'red_carpet', null, null)).toMatchObject({ item: 'blockbound:blue_carpet', count: 1 });
  });
});

describe('llamas', () => {
  it('are ridden but not steered, take one carpet, and carry three slots per strength', () => {
    const { p, server, steed, hold, send, messages, ride } = setup();
    const m = steed('llama');
    m.steed!.strength = 4;
    hold(null);
    send({ t: 'interact', id: m.id });
    expect(p.riding).toBe(m.id);
    ride(1);
    expect(m.ridden).toBe(false);
    ride(0, { sneak: true });
    hold(S('chest'));
    send({ t: 'interact', id: m.id });
    expect(m.steed!.chest).toHaveLength(12);
    p.sneaking = true;
    hold(null);
    send({ t: 'interact', id: m.id });
    const menu = messages.filter((x) => x.t === 'menu').at(-1);
    expect(menu).toBeTruthy();
    // A stack of carpets: one goes on, the rest stay on the cursor.
    p.inventory.cursor = S('blue_carpet', 5);
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    expect(m.steed!.body).toMatchObject({ item: 'blockbound:blue_carpet', count: 1 });
    expect(p.inventory.cursor).toMatchObject({ count: 4 });
    // Putting the stack on top of it neither swaps nor grows it.
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    p.inventory.cursor = S('red_carpet', 4);
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    expect(m.steed!.body).toMatchObject({ item: 'blockbound:blue_carpet', count: 1 });
    expect(p.inventory.cursor).toMatchObject({ item: 'blockbound:red_carpet', count: 4 });
    // No saddle fits.
    p.inventory.cursor = S('saddle');
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false });
    expect(m.steed!.saddle).toBeNull();
    void server;
  });

  it('spit once at whoever hurts them', () => {
    const { p, server, steed } = setup();
    p.x = 5.5; p.z = 6.5;
    const m = steed('llama', 0.5, 0.5, false);
    server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
    let spat = 0;
    const seen = new Set<number>();
    run(server, 200, () => { for (const e of server.entities.all()) if ('item' in e && e.item === 'blockbound:llama_spit' && !seen.has(e.id)) { seen.add(e.id); spat++; } });
    expect(spat).toBe(1);
    expect(m.target).toBeNull();
  });

  it('a spit takes one point of health and leaves nothing behind', () => {
    const { p, server, steed } = setup();
    const m = steed('llama', 0.5, 0.5, false);
    p.x = 0.5; p.z = -3.5;
    const t = server.entities.spawnThrown('blockbound:llama_spit', 0.5, 65, -1);
    t.owner = m.id;
    t.shoot(0, 0, -1, 1.5, 0, () => 0.5);
    let low = p.stats.health;
    run(server, 10, () => { low = Math.min(low, p.stats.health); });
    expect(low).toBe(19);
    expect(p.stats.lastAttacker).toBe('Llama');
    expect([...server.entities.all()].length).toBe(0);
  });

  it('spit at wild wolves, which keep away from strong ones', () => {
    const { server, steed } = setup();
    const m = steed('llama', 0.5, 0.5, false), w = server.mobs.spawn('wolf', 4.5, 64, 4.5, 0);
    m.steed!.strength = 5;
    w.noAi = true;
    run(server, 120);
    expect(w.health).toBeLessThan(w.maxHealth);
    w.noAi = false;
    run(server, 120);
    expect(Math.hypot(w.x - m.x, w.z - m.z)).toBeGreaterThan(7);
  });

  it('young ones take a coat and up to the strength of their parents', () => {
    const { server, steed } = setup();
    const a = steed('llama', 0.5, 0.5), b = steed('llama', 1.5, 0.5);
    a.variant = b.variant = 'gray';
    a.steed!.strength = 1; b.steed!.strength = 3;
    for (let i = 0; i < 40; i++) {
      const c = server.mobs.spawn('llama', 0.5, 64, 0.5, 0);
      inheritHorse(c, a, b, Math.random);
      expect(c.variant).toBe('gray');
      expect(c.steed!.strength).toBeGreaterThanOrEqual(1);
      expect(c.steed!.strength).toBeLessThanOrEqual(4);
    }
  });

  it('a tame llama falls in love over hay, not wheat', () => {
    const { steed, hold, send } = setup();
    const m = steed('llama');
    m.health = m.maxHealth;
    hold(S('wheat'));
    send({ t: 'interact', id: m.id });
    expect(m.inLove).toBe(0);
    hold(S('hay_block'));
    send({ t: 'interact', id: m.id });
    expect(m.inLove).toBeGreaterThan(0);
  });
});

describe('camels', () => {
  it('carry two, the first of whom steers', () => {
    const { p, server, join, steed, hold, send, ride } = setup();
    const m = steed('camel', 2.5, 0.5, false), q = join('q', 3.5, 2.5);
    m.steed!.saddle = S('saddle');
    hold(null);
    send({ t: 'interact', id: m.id });
    q.send({ t: 'interact', id: m.id });
    expect(m.riders).toEqual(['p', 'q']);
    server.tick();
    expect(p.y).toBeCloseTo(q.p.y);
    expect(q.p.z - p.z).toBeCloseTo(1.2); // yaw 0 faces north: the second sits behind
    const z = m.z;
    run(server, 20, () => { q.send({ t: 'ride', forward: -1, strafe: 0, sneak: false, yaw: 2, pitch: 0 }); ride(1); });
    expect(m.z).toBeLessThan(z - 1);
    // The driver gets off; the other moves up and may steer.
    ride(0, { sneak: true });
    expect(m.riders).toEqual(['q']);
    server.tick();
    expect(q.p.z - m.z).toBeCloseTo(-0.5);
  });

  it('gallop with a sprinting rider, and dash far but not twice in a row', () => {
    const { server, steed, hold, send, ride } = setup('survival', 5);
    const m = steed('camel', 0.5, 30.5, false);
    m.steed!.saddle = S('saddle');
    hold(null);
    const p = [...server.players.values()][0];
    p.x = 0.5; p.z = 31.5;
    send({ t: 'interact', id: m.id });
    const pace = (sprint: boolean) => { run(server, 15, () => ride(1, { sprint })); const z = m.z; run(server, 20, () => ride(1, { sprint })); return z - m.z; };
    const walk = pace(false), gallop = pace(true);
    expect(gallop).toBeGreaterThan(walk * 1.7);
    run(server, 10, () => ride(0));
    const z = m.z;
    ride(0, { leap: 100 });
    server.tick();
    expect(m.dashWait).toBeGreaterThan(50);
    let high = 0;
    run(server, 40, () => { ride(0, { leap: 100 }); high = Math.max(high, m.y); });
    expect(z - m.z).toBeGreaterThan(7);
    expect(high - 64).toBeLessThan(1.9); // 0.6 up at the start
    run(server, 20, () => ride(0));
    expect(m.dashWait).toBe(0);
  });

  it('kneel to rest, and get up when their rider wants to go', () => {
    const { server, steed, hold, send, ride } = setup();
    const m = steed('camel', 2.5, 0.5, false);
    m.steed!.saddle = S('saddle');
    kneelTo(m, true);
    run(server, 45);
    expect(m.kneel).toBe(1);
    expect(m.flags & MOB_SITTING).toBeTruthy();
    expect(m.height).toBeCloseTo(0.945);
    hold(null);
    send({ t: 'interact', id: m.id });
    server.tick();
    expect(server.players.get('p')!.y).toBeCloseTo(m.y + 0.57 - 0.6, 1);
    const z = m.z;
    run(server, 30, () => ride(1));
    expect(m.z).toBeCloseTo(z, 5); // still rising
    run(server, 60, () => ride(1));
    expect(m.kneel).toBe(0);
    expect(m.z).toBeLessThan(z - 0.5);
  });

  it('rest by themselves and save the pose', () => {
    const { server, steed } = setup();
    const m = steed('camel', 2.5, 0.5, false);
    let rested = false;
    run(server, 4000, () => { rested ||= m.sitting; });
    expect(rested).toBe(true);
    m.sitting = true;
    const n = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect(n.sitting).toBe(true);
    expect(n.kneel).toBe(1);
  });
});

describe('the skeleton horse trap', () => {
  it('springs four armed horsemen on whoever comes near, and leaves tame horses', () => {
    const { server, messages, p } = setup();
    p.x = 20; p.z = 20;
    const m = server.mobs.setTrap(0.5, 64, 0.5);
    run(server, 40);
    expect(m.trap).toBe(true);
    expect([...server.mobs.mobs.values()]).toHaveLength(1);
    p.x = 6; p.z = 0;
    run(server, 3);
    const all = [...server.mobs.mobs.values()], horses = all.filter((x) => x.type === 'skeleton_horse'), men = all.filter((x) => x.type === 'skeleton');
    expect(horses).toHaveLength(4);
    expect(men).toHaveLength(4);
    for (const s of men) {
      expect(s.vehicle?.type).toBe('skeleton_horse');
      expect(s.equipment.head).toBeTruthy();
      expect(s.held).toBe('blockbound:bow');
    }
    expect(horses.every((h) => h.tame && !h.trap)).toBe(true);
    expect(messages.some((x) => x.t === 'lightning')).toBe(true);
  });

  it('fades after fifteen minutes if nobody comes, and is saved until then', () => {
    const { server, p } = setup();
    p.x = 20; p.z = 20;
    const m = server.mobs.setTrap(0.5, 64, 0.5);
    m.trapTime = 17990;
    const n = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect(n.trap).toBe(true);
    expect(n.trapTime).toBe(17990);
    run(server, 12);
    expect(server.mobs.mobs.size).toBe(0);
  });
});
