import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, MOB_CONVERTING, MOB_INVISIBLE, itemActsOnMob, type MobType } from '../../src/mobs/defs';
import { JOBS, LEVEL_XP, TRADER_STOCK, TRADES, learnt, offerOf, parseLook, priceOf, type Job } from '../../src/mobs/trades';
import { getItem } from '../../src/inventory/items';
import { buildModel } from '../../src/engine/mobs/model';
import { MAX_BONES, modelFor } from '../../src/engine/mobs/MobRenderer';
import { hourOf } from '../../src/server/mobs/villager';
import { TraderSpawner } from '../../src/server/mobs/trader';
import { monstersOf } from '../../src/server/mobs/spawner';
import { compostChance } from '../../src/server/composting';
import { MENU_SLOT_BASE, type ClientMessage, type MenuSnapshot, type ServerMessage } from '../../src/game/protocol';
import type { Mob } from '../../src/server/mobs/Mob';
import { flatWorld } from './helpers';

const it_ = (n: string) => `blockbound:${n}`;
const id = (n: string) => B.blockIdByName(it_(n));
const MORNING = 1000, WORK = 2500, MEET = 9500, NIGHT = 13000;

function setup(o: { time?: number; difficulty?: 'peaceful' | 'easy' | 'normal' | 'hard'; mode?: 'survival' | 'creative'; seed?: number } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 7, spawn: { x: 40, y: 64, z: 40 }, difficulty: o.difficulty });
  server.mobs.spawning = false;
  server.setDayTime(o.time ?? WORK);
  const sent: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: -8.5, gameMode: o.mode ?? 'survival', send: (m) => { sent.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const all = (type: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === type && m.alive);
  const villager = (x = 0.5, z = 0.5, f?: (m: Mob) => void) => { const m = server.mobs.spawn('villager', x, 64, z); f?.(m); return m; };
  /** A bed lying north from its foot. */
  const bed = (x: number, z: number) => { world.setBlock(x, 64, z, id('white_bed_foot_north')); world.setBlock(x, 64, z - 1, id('white_bed_head_north')); return { x, y: 64, z: z - 1 }; };
  const put = (n: string, x: number, z: number, y = 64) => world.setBlock(x, y, z, id(n));
  const beside = (m: Mob) => { p.x = m.x + 1.5; p.z = m.z; p.y = 64; };
  const send = (m: ClientMessage) => server.handle('p', m);
  const give = (item: string, count = 1, slot = 0) => { p.inventory.slots[slot] = { item: it_(item), count }; };
  const count = (item: string) => p.inventory.slots.reduce((n, s) => n + (s?.item === it_(item) ? s.count : 0), 0);
  const menu = () => { const s = sent.filter((m) => m.t === 'menu').at(-1) as { menu: MenuSnapshot | null } | undefined; return s?.menu ?? null; };
  const has = (m: Mob, item: string) => m.trader!.pockets.reduce((n, s) => n + (s.item === it_(item) ? s.count : 0), 0);
  const work = (m: Mob, job: Job) => { m.trader!.job = job; m.trader!.offers = learnt(job, 1, [], () => 0); m.trader!.xp = 1; };
  return { world, server, p, sent, run, all, villager, bed, put, beside, send, give, count, menu, has, work };
}

describe('trade lists', () => {
  it('deal only in things there are, in stacks that fit', () => {
    const wares = [...Object.values(TRADES).flat(2), ...TRADER_STOCK.flatMap((s) => s.wares)];
    expect(wares.length).toBeGreaterThan(150);
    for (const w of wares) {
      const o = offerOf(w);
      for (const s of [o.a, o.b, o.gives]) if (s) {
        expect(getItem(s.item), s.item).toBeTruthy();
        expect(s.count, s.item).toBeLessThanOrEqual(getItem(s.item)!.maxStack);
        expect(s.count).toBeGreaterThan(0);
      }
      o.demand = 1000;
      expect(priceOf(o)).toBeLessThanOrEqual(getItem(o.a.item)!.maxStack);
      o.demand = 0; o.special = -1000;
      expect(priceOf(o)).toBe(1);
    }
  });
  it('give no way to turn emeralds into more emeralds at one villager', () => {
    // Bought and sold at the plain price, no job sells a thing for less than it pays for it.
    for (const levels of Object.values(TRADES)) {
      const flat = levels.flat();
      for (const s of flat.filter((w) => w.a[0] === 'emerald' && !w.b)) for (const b of flat.filter((w) => w.gives[0] === 'emerald' && w.a[0] === s.gives[0])) {
        expect(b.gives[1] / b.a[1], s.gives[0]).toBeLessThanOrEqual(s.a[1] / s.gives[1]);
      }
    }
  });
  it('have two or more lines at every level in the end, never the same twice', () => {
    for (const job of JOBS) if (job !== 'none') {
      const known = learnt(job, 1, [], Math.random);
      for (let l = 2; l <= 5; l++) known.push(...learnt(job, l, known, Math.random));
      expect(new Set(known.map((o) => `${o.a.item}>${o.gives.item}${o.gives.item === it_('enchanted_book') ? JSON.stringify(o.gives.ench) + Math.random() : ''}`)).size, job).toBe(known.length);
      expect(known.length, job).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('work and beds', () => {
  it('a villager walks to a work block, takes its trade, and drops it when the block goes', () => {
    const s = setup(), m = s.villager();
    s.put('smithing_table', 6, 2);
    expect(m.trader!.job).toBe('none');
    expect(s.run(600, () => m.trader!.job === 'toolsmith')).toBeLessThan(600);
    expect(m.trader!.work).toEqual({ x: 6, y: 64, z: 2 });
    expect(Math.hypot(m.x - 6.5, m.z - 2.5)).toBeLessThan(2);
    expect(m.trader!.offers.length).toBe(2);
    expect(parseLook(m.variant!).job).toBe('toolsmith');
    s.world.setBlock(6, 64, 2, B.AIR);
    s.run(60);
    expect(m.trader!.job).toBe('none');
    expect(m.trader!.offers).toEqual([]);
  });
  it('one that has traded keeps its trade and looks for a block of the same kind', () => {
    const s = setup(), m = s.villager(0.5, 0.5, (v) => s.work(v, 'mason'));
    s.put('loom', 3, 0);
    s.run(300);
    expect(m.trader!.job).toBe('mason');
    expect(m.trader!.work).toBeNull();
    s.put('stonecutter', -3, 0);
    expect(s.run(600, () => m.trader!.work !== null)).toBeLessThan(600);
    expect(m.trader!.work).toEqual({ x: -3, y: 64, z: 0 });
  });
  it('two villagers never share a work block or a bed', () => {
    const s = setup({ time: MORNING }), a = s.villager(), b = s.villager(2.5, 0.5);
    s.put('composter', 5, 5); s.bed(-4, 4);
    s.run(900);
    expect([a, b].filter((m) => m.trader!.job === 'farmer').length).toBe(1);
    expect([a, b].filter((m) => m.trader!.bed).length).toBe(1);
  });
  it('they sleep in their beds at night, lying still, and get up in the morning', () => {
    const s = setup({ time: 11500 }), at = s.bed(5, 5), m = s.villager();
    s.run(200);
    expect(m.trader!.bed).toEqual(at);
    expect(m.sleeping).toBe(false);
    s.server.setDayTime(NIGHT);
    expect(s.run(600, () => m.sleeping)).toBeLessThan(600);
    s.run(100);
    expect([m.x, m.z]).toEqual([5.5, at.z + 0.5]);
    expect(m.y).toBeCloseTo(64.5625);
    s.server.setDayTime(24000 + 200);
    s.run(5);
    expect(m.sleeping).toBe(false);
    expect(B.BLOCKS[s.world.getBlock(Math.floor(m.x), 64, Math.floor(m.z))].bedPart).toBeNull();
  });
  it('a player taking its bed turns it out first', () => {
    const s = setup({ time: 11500 }), at = s.bed(3, 3), m = s.villager(2.5, 1.5);
    s.run(200); s.server.setDayTime(NIGHT); s.run(600, () => m.sleeping);
    expect(m.sleeping).toBe(true);
    s.p.x = 4.5; s.p.z = 2.5; s.p.y = 64;
    s.send({ t: 'placeBlock', x: at.x, y: 64, z: at.z, face: 2 });
    expect(m.sleeping).toBe(false);
    expect(s.p.sleeping).toBeNull();
  });
  it('they open doors in their way and shut them behind them', () => {
    const s = setup(), m = s.villager(0.5, 0.5);
    for (let i = -3; i <= 3; i++) for (let y = 64; y < 67; y++) { s.put('stone', i, 4, y); s.put('stone', i, -3, y); s.put('stone', -3, i, y); s.put('stone', 3, i, y); }
    s.put('stone', 3, 4); s.put('stone', 3, 4, 65);
    s.send({ t: 'ping' } as never);
    const door = (half: string, open: boolean) => B.BLOCKS.find((b) => b.item === it_('oak_door') && B.DOOR_STATE[b.id]?.half === half && B.DOOR_STATE[b.id]?.open === open && B.DOOR_STATE[b.id]?.facing === 'north' && B.DOOR_STATE[b.id]?.hinge === 'left')!.id;
    s.world.setBlock(0, 64, 4, door('lower', false)); s.world.setBlock(0, 65, 4, door('upper', false));
    s.put('loom', 0, 9);
    let opened = false;
    expect(s.run(900, () => { opened ||= !!B.DOOR_STATE[s.world.getBlock(0, 64, 4)]?.open; return m.trader!.job === 'shepherd'; })).toBeLessThan(900);
    expect(opened).toBe(true);
    s.run(60);
    expect(B.DOOR_STATE[s.world.getBlock(0, 64, 4)]?.open).toBe(false);
  });
  it('keep the hours of the day', () => {
    expect([MORNING, WORK, MEET, 11500, NIGHT, 0].map((t) => hourOf(t, false))).toEqual(['idle', 'work', 'meet', 'idle', 'rest', 'rest']);
    expect(hourOf(4000, true)).toBe('play');
  });
});

describe('trading', () => {
  const open = (s: ReturnType<typeof setup>, m: Mob) => { s.beside(m); s.send({ t: 'interact', id: m.id }); s.run(1); return s.menu(); };
  const shop = (o: Parameters<typeof setup>[0] = {}) => {
    const s = setup(o), m = s.villager(0.5, 0.5, (v) => s.work(v, 'farmer'));
    m.trader!.offers = [offerOf(TRADES.farmer[0][0]), offerOf(TRADES.farmer[0][3])];
    return { s, m };
  };
  it('opens the list on a click; the unemployed and children shake their heads', () => {
    const { s, m } = shop();
    const got = open(s, m)!;
    expect(got.kind).toBe('merchant');
    expect(got.title).toBe('Farmer');
    expect(got.offers!.length).toBe(2);
    expect(got.level).toBe(1);
    s.send({ t: 'closeInventory' });
    expect(m.trader!.customer).toBeNull();
    const idle = s.villager(4.5, 0.5);
    s.beside(idle); s.send({ t: 'interact', id: idle.id });
    expect(s.p.menu).toBeNull();
    expect(itemActsOnMob(null, 'villager', {})).toBe(true);
    expect(itemActsOnMob(it_('stone'), 'villager', { sneaking: true })).toBe(false);
  });
  it('takes the price and gives the goods, nothing more or less', () => {
    const { s, m } = shop();
    s.give('wheat', 50);
    open(s, m);
    s.send({ t: 'menuButton', index: 0 });
    s.run(1);
    expect(s.menu()!.slots.map((x) => x?.count ?? 0)).toEqual([50, 0, 1]);
    expect(s.count('wheat')).toBe(0);
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    expect(s.p.inventory.cursor).toEqual({ item: it_('emerald'), count: 1 });
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    expect(s.p.inventory.cursor!.count).toBe(2);
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false }); // only 10 wheat left
    expect(s.p.inventory.cursor!.count).toBe(2);
    s.send({ t: 'closeInventory' });
    expect([s.count('wheat'), s.count('emerald')]).toEqual([10, 2]);
    expect(m.trader!.offers[0].uses).toBe(2);
    expect(m.trader!.xp).toBe(5);
  });
  it('an enchanted ware comes with its enchantments, bought by the emeralds alone or with a book', () => {
    const { s, m } = shop();
    m.trader!.offers = [offerOf(TRADES.weaponsmith[0].find((w) => w.ench)!), offerOf(TRADES.librarian[0].find((w) => w.ench)!)];
    m.trader!.offers[1].a.count = 9;
    const [sword, book] = m.trader!.offers.map((o) => structuredClone(o));
    s.give('emerald', 64); s.give('book', 1, 1);
    open(s, m);
    for (const i of [0, 1]) { s.send({ t: 'menuButton', index: i }); s.run(1); s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false }); s.send({ t: 'inventoryClick', slot: 20 + i, button: 0, shift: false }); }
    s.send({ t: 'closeInventory' });
    const got = (item: string) => s.p.inventory.slots.filter((x) => x?.item === it_(item));
    expect(got('iron_sword')).toEqual([sword.gives]);
    expect(Object.keys(sword.gives.ench!).length).toBeGreaterThan(0);
    expect(got('enchanted_book')).toEqual([book.gives]);
    expect([s.count('emerald'), s.count('book')]).toEqual([64 - sword.a.count - 9, 0]);
  });
  it('shift-clicking the goods trades until the money or the stock is out', () => {
    const { s, m } = shop();
    for (let i = 0; i < 6; i++) s.give('wheat', 64, i);
    open(s, m);
    for (let i = 0; i < 12; i++) { s.send({ t: 'menuButton', index: 0 }); s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: true }); }
    expect(m.trader!.offers[0].uses).toBe(16);
    s.send({ t: 'closeInventory' });
    expect(s.count('emerald')).toBe(16);
    expect(s.count('wheat')).toBe(6 * 64 - 16 * 20);
    s.run(45);
    open(s, m);
    expect(s.menu()!.offers![0].soldOut).toBe(true);
  });
  it('leaving, dying or walking away ends it and gives back what was laid down', () => {
    const { s, m } = shop();
    s.give('wheat', 50);
    open(s, m);
    s.send({ t: 'menuButton', index: 0 });
    s.p.x = 20.5;
    s.run(2);
    expect(s.p.menu).toBeNull();
    expect(s.count('wheat')).toBe(50);
    expect(m.trader!.customer).toBeNull();
  });
  it('serves one customer at a time', () => {
    const { s, m } = shop();
    open(s, m);
    const q = createServerPlayer({ id: 'q', x: m.x, y: 64, z: m.z + 1.5, gameMode: 'survival', send: () => {} });
    s.server.addPlayer(q);
    s.server.handle('q', { t: 'interact', id: m.id });
    expect(q.menu).toBeNull();
    expect(m.trader!.customer).toBe('p');
  });
  it('rises a level with custom, learning new lines and changing its pin', () => {
    const { s, m } = shop();
    m.trader!.xp = LEVEL_XP[2] - 1;
    s.give('wheat', 20);
    open(s, m);
    s.send({ t: 'menuButton', index: 0 });
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: true });
    s.send({ t: 'closeInventory' });
    s.run(60);
    expect(m.trader!.level).toBe(2);
    expect(m.trader!.offers.length).toBe(4);
    expect(parseLook(m.variant!).level).toBe(2);
    expect(m.effects.has('regeneration')).toBe(true);
  });
  it('restocks at its work, and asks more for what sold out', () => {
    const { s, m } = shop();
    s.put('composter', 3, 0);
    m.trader!.offers[1].uses = 16;
    const before = priceOf(m.trader!.offers[1]);
    expect(s.run(2500, () => m.trader!.offers[1].uses === 0)).toBeLessThan(2500);
    m.trader!.offers[1].mult = 0.5;
    expect(priceOf(m.trader!.offers[1])).toBeGreaterThan(before);
  });
  it('holds grudges: a blow raises its prices, a kill before its eyes more', () => {
    const { s, m } = shop();
    const other = s.villager(3.5, 0.5);
    s.server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } } as never);
    expect(m.trader!.opinions.p.hurt).toBe(25);
    other.y = 64;
    s.server.mobs.hurt(other, 100, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } } as never);
    expect(m.trader!.opinions.p.killed).toBeGreaterThan(0);
    s.run(200, () => m.onGround);
    m.lastHurtBy = null;
    s.beside(m);
    s.send({ t: 'interact', id: m.id }); s.run(1);
    const o = s.menu()!.offers![0];
    expect(o.a.count).toBeGreaterThan(o.base);
  });
});

describe('village life', () => {
  it('farmers reap, sow again and bake', () => {
    const s = setup(), m = s.villager(0.5, 0.5, (v) => s.work(v, 'farmer'));
    s.put('composter', -3, 0);
    for (let x = 2; x < 5; x++) for (let z = 0; z < 3; z++) { s.world.setBlock(x, 63, z, B.FARMLAND_MOISTURE.findIndex((v) => v === 7)); s.world.setBlock(x, 64, z, B.CROPS[1][7]); }
    s.run(3500, () => s.has(m, 'wheat') + s.has(m, 'bread') * 3 >= 5);
    expect(s.has(m, 'wheat') + s.has(m, 'bread') * 3).toBeGreaterThanOrEqual(5);
    let sown = 0;
    for (let x = 2; x < 5; x++) for (let z = 0; z < 3; z++) if (B.CROP_KIND[s.world.getBlock(x, 64, z)] === 1) sown++;
    expect(sown).toBeGreaterThanOrEqual(6);
  });
  it('two well fed ones with a bed to spare have a child, that takes the bed and grows up', () => {
    const s = setup({ time: MEET });
    s.bed(4, 4); s.bed(6, 4); s.bed(8, 4);
    const feed = (v: Mob) => { v.trader!.pockets = [{ item: it_('bread'), count: 6 }]; };
    const a = s.villager(0.5, 0.5, feed), b = s.villager(2.5, 0.5, feed);
    expect(s.run(1200, () => s.all('villager').length === 3)).toBeLessThan(1200);
    const child = s.all('villager').find((m) => m !== a && m !== b)!;
    expect(child.baby).toBe(true);
    expect(child.trader!.job).toBe('none');
    expect(child.trader!.bed).not.toBeNull();
    expect([a, b].map((m) => s.has(m, 'bread')).every((n) => n === 3)).toBe(true);
    expect(a.growAge).toBeGreaterThan(5000);
    child.setGrowAge(-5); s.run(10);
    expect(child.baby).toBe(false);
  });
  it('without a spare bed there is none, and no food is spent', () => {
    const s = setup({ time: MEET });
    s.bed(4, 4); s.bed(6, 4);
    const feed = (v: Mob) => { v.trader!.pockets = [{ item: it_('bread'), count: 6 }]; };
    const a = s.villager(0.5, 0.5, feed); s.villager(2.5, 0.5, feed);
    s.run(800);
    expect(s.all('villager').length).toBe(2);
    expect(s.has(a, 'bread')).toBe(6);
  });
  it('they pick up food, and share what they have too much of', () => {
    const s = setup({ time: MORNING }), m = s.villager();
    s.server.entities.spawnItem(2.5, 64.2, 0.5, { item: it_('bread'), count: 10 }, [0, 0, 0], 0);
    s.server.entities.spawnItem(2.5, 64.2, 1.5, { item: it_('stone'), count: 10 }, [0, 0, 0], 0);
    expect(s.run(400, () => s.has(m, 'bread') === 10)).toBeLessThan(400);
    expect([...s.server.entities.items.values()].map((e) => e.stack.item)).toEqual([it_('stone')]);
    const hungry = s.villager(3.5, 3.5);
    expect(s.run(800, () => s.has(hungry, 'bread') > 0)).toBeLessThan(800);
    expect(s.has(m, 'bread') + s.has(hungry, 'bread')).toBe(10);
  });
  it('they run from zombies, and zombies hunt them', () => {
    const s = setup({ time: 18000 }), m = s.villager(0.5, 0.5);
    s.p.gameMode = 'creative';
    const z = s.server.mobs.spawn('zombie', 6.5, 64, 0.5);
    s.run(40);
    expect(z.target).toBe(`mob:${m.id}`);
    expect(m.navigating).toBe(true);
  });
  it('are saved whole', () => {
    const s = setup({ time: MORNING }), at = s.bed(3, 3), m = s.villager(0.5, 0.5, (v) => s.work(v, 'cleric'));
    m.trader!.pockets = [{ item: it_('carrot'), count: 5 }];
    m.trader!.opinions.p = { cured: 0, helped: 0, traded: 9, hurt: 0, killed: 0 };
    m.trader!.offers[0].uses = 3;
    s.run(300, () => !!m.trader!.bed);
    const before = JSON.parse(JSON.stringify(m.save()));
    s.server.mobs.remove(m);
    s.server.mobs.load(before);
    const [n] = s.all('villager');
    expect(n.trader!.bed).toEqual(at);
    expect(n.trader).toMatchObject({ job: 'cleric', xp: 1, pockets: [{ item: it_('carrot'), count: 5 }], opinions: { p: { traded: 9 } } });
    expect(n.trader!.offers).toEqual(m.trader!.offers);
    expect(parseLook(n.variant!)).toEqual({ job: 'cleric', face: m.trader!.face, level: 1 });
    expect(n.persistent).toBe(true);
  });
  it('shrugs off a broken save', () => {
    const s = setup();
    for (const trader of [null, 5, { offers: 'x', pockets: [1, null], job: 'king', level: 99, opinions: { q: null }, bed: { x: 'a' } }, { offers: [{ a: { item: 'nope', count: 1 }, gives: null }] }]) {
      s.server.mobs.load({ ...JSON.parse(JSON.stringify(s.villager().save())), trader } as never);
    }
    s.run(20);
    expect(s.all('villager').length).toBeGreaterThanOrEqual(4);
  });
});

describe('zombie villagers', () => {
  it('rise from villagers a zombie kills: never on easy, always on hard', () => {
    for (const [difficulty, n] of [['easy', 0], ['hard', 6]] as const) {
      const s = setup({ difficulty, time: 18000 }), z = s.server.mobs.spawn('zombie', 9.5, 64, 9.5);
      for (let i = 0; i < 6; i++) {
        const v = s.villager(i - 3, 0.5, (m) => s.work(m, 'fletcher'));
        s.server.mobs.hurt(v, 100, { cause: 'mob', mob: z } as never);
      }
      const risen = s.all('zombie_villager');
      expect(risen.length, difficulty).toBe(n);
      expect(s.all('villager').length).toBe(0);
      for (const r of risen) { expect(r.trader!.job).toBe('fletcher'); expect(r.trader!.offers.length).toBe(2); expect(r.persistent).toBe(true); }
    }
  });
  it('are cured by weakness and a golden apple, and are grateful', () => {
    const s = setup({ time: 18000 }), z = s.server.mobs.spawn('zombie_villager', 0.5, 64, 0.5);
    s.work(z, 'butcher');
    s.beside(z);
    s.give('golden_apple', 2);
    s.send({ t: 'interact', id: z.id });
    expect(s.count('golden_apple')).toBe(2); // not weak: nothing happens
    z.addEffect('weakness', 1800, 0);
    s.send({ t: 'interact', id: z.id });
    expect(s.count('golden_apple')).toBe(1);
    expect(z.trader!.cure).toBeGreaterThanOrEqual(3600);
    expect(z.trader!.cure).toBeLessThanOrEqual(6000);
    expect(z.flags & MOB_CONVERTING).toBeTruthy();
    s.p.x = 30.5;
    z.trader!.cure = 30;
    s.run(40);
    const [v] = s.all('villager');
    expect(s.all('zombie_villager').length).toBe(0);
    expect(v.trader!.job).toBe('butcher');
    expect(v.trader!.opinions.p.cured).toBeGreaterThan(0);
    s.p.gameMode = 'creative';
    s.beside(v); s.send({ t: 'interact', id: v.id }); s.run(1);
    const offers = s.menu()!.offers!;
    expect(offers.every((o) => o.a.count <= o.base)).toBe(true);
    expect(offers.some((o) => o.a.count < o.base)).toBe(true);
  });
  it('come one in twenty among zombies, burn by day and drop what zombies do', () => {
    const table = monstersOf('plains' as never);
    const weight = (t: string) => table.find((e) => e[0] === t)?.[1];
    expect([weight('zombie'), weight('zombie_villager')]).toEqual([95, 5]);
    expect(MOBS.zombie_villager).toMatchObject({ sunBurns: true, undead: true, family: 'zombie', maxHealth: 20, attack: 3 });
  });
});

describe('the wandering trader', () => {
  it('comes with two llamas on leads, trades in its things, and is gone after two days', () => {
    const s = setup({ mode: 'creative' });
    const m = s.server.mobs.visit(6.5, 64, 6.5, { x: 0, y: 64, z: 0 });
    s.run(5);
    const llamas = s.all('trader_llama');
    expect(llamas.length).toBe(2);
    expect(llamas.every((l) => l.leashMob === m)).toBe(true);
    s.beside(m); s.send({ t: 'interact', id: m.id }); s.run(1);
    expect(s.menu()!.offers!.length).toBe(12); // vanilla's nine, and three from the shelf that stands in for the Nether
    expect(s.menu()!.title).toBe('Wandering Trader');
    expect(s.menu()!.level).toBeUndefined();
    m.leaveIn = 5;
    s.run(20);
    expect(m.alive && s.server.mobs.mobs.has(m.id)).toBe(true); // not in the middle of a trade
    s.send({ t: 'closeInventory' });
    s.run(20);
    expect(s.all('wandering_trader').length + s.all('trader_llama').length).toBe(0);
    expect(s.server.entities.items.size).toBe(0); // the leads go with them
  });
  it('drinks itself out of sight at dusk and back at dawn', () => {
    const s = setup({ time: 13500 }), m = s.server.mobs.spawn('wandering_trader', 5.5, 64, 5.5);
    expect(s.run(300, () => m.effects.has('invisibility'))).toBeLessThan(300);
    expect(m.flags & MOB_INVISIBLE).toBeTruthy();
    expect(m.held).toBeNull();
    s.server.setDayTime(24000 + 1000);
    expect(s.run(300, () => !m.effects.has('invisibility'))).toBeLessThan(300);
  });
  it('visits by a clock that grows likelier until one comes', () => {
    let came = 0;
    const clock = { delay: 24000, chance: 25 }, rolls: number[] = [];
    const t = new TraderSpawner(clock, { rand: () => rolls.shift() ?? 0.99, players: () => [{ x: 0, y: 64, z: 0 }], ground: () => 64, room: () => true, bring: () => { came++; return true; } });
    for (let i = 0; i < 24000; i++) t.tick();
    expect([came, clock.chance, clock.delay]).toEqual([0, 50, 24000]);
    rolls.push(0.4, 0.05, 0, 0.5, 0.5);
    for (let i = 0; i < 24000; i++) t.tick();
    expect([came, clock.chance]).toEqual([1, 25]);
  });
  it('its llamas spit at whoever hurts it', () => {
    const s = setup(), m = s.server.mobs.visit(4.5, 64, 4.5, { x: 0, y: 64, z: 0 });
    s.run(5);
    s.p.x = 1.5; s.p.z = 1.5;
    s.server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } } as never);
    expect(s.run(200, () => s.all('trader_llama').some((l) => l.target === 'p'))).toBeLessThan(200);
  });
});

describe('work blocks', () => {
  const use = (s: ReturnType<typeof setup>, x: number, z: number) => { s.p.x = x + 1.5; s.p.z = z + 0.5; s.p.y = 64; s.send({ t: 'placeBlock', x, y: 64, z, face: 2 }); };
  it('a composter fills, waits a second, and gives one bone meal', () => {
    const s = setup();
    s.put('composter', 2, 2);
    s.give('hay_block', 64);
    expect(compostChance(it_('stone'))).toBeFalsy();
    for (let i = 0; i < 64 && B.COMPOST_LEVEL[s.world.getBlock(2, 64, 2)] < 7; i++) use(s, 2, 2);
    expect(B.COMPOST_LEVEL[s.world.getBlock(2, 64, 2)]).toBe(7);
    const left = s.count('hay_block');
    use(s, 2, 2);
    expect(s.count('hay_block')).toBe(left); // full
    s.run(25);
    expect(B.COMPOST_LEVEL[s.world.getBlock(2, 64, 2)]).toBe(8);
    use(s, 2, 2);
    expect(B.COMPOST_LEVEL[s.world.getBlock(2, 64, 2)]).toBe(0);
    s.run(60);
    expect(s.count('bone_meal') + [...s.server.entities.items.values()].reduce((n, e) => n + e.stack.count, 0)).toBe(1);
  });
  it('a cauldron takes a bucket of water and gives it back', () => {
    const s = setup();
    s.put('cauldron', 2, 2);
    s.give('water_bucket');
    use(s, 2, 2);
    expect(B.CAULDRON_LEVEL[s.world.getBlock(2, 64, 2)]).toBe(3);
    expect(s.p.inventory.slots[0]!.item).toBe(it_('bucket'));
    use(s, 2, 2);
    expect(B.CAULDRON_LEVEL[s.world.getBlock(2, 64, 2)]).toBe(0);
    expect(s.p.inventory.slots[0]!.item).toBe(it_('water_bucket'));
  });
  it('a stonecutter cuts one stone to the chosen shape at a time', () => {
    const s = setup();
    s.put('stonecutter', 2, 2);
    s.p.inventory.selected = 8;
    use(s, 2, 2); s.run(1);
    expect(s.menu()!.kind).toBe('stonecutter');
    s.p.inventory.cursor = { item: it_('stone'), count: 3 };
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false }); s.run(1);
    const cuts = s.menu()!.cuts!;
    expect(cuts.length).toBeGreaterThan(0);
    expect(s.menu()!.slots[1]).toBeNull();
    s.send({ t: 'menuButton', index: 0 });
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    expect(s.p.inventory.cursor!.item).toBe(cuts[0]);
    s.send({ t: 'closeInventory' });
    expect(s.count('stone')).toBe(2);
  });
  it('a grindstone makes one tool of two', () => {
    const s = setup();
    s.put('grindstone', 2, 2);
    s.p.inventory.selected = 8;
    use(s, 2, 2);
    const max = getItem(it_('iron_pickaxe'))!.maxDamage;
    for (const i of [0, 1]) { s.p.inventory.cursor = { item: it_('iron_pickaxe'), count: 1, damage: max - 50 }; s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + i, button: 0, shift: false }); }
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: true });
    s.send({ t: 'closeInventory' });
    expect(s.count('iron_pickaxe')).toBe(1);
    expect(s.p.inventory.slots.find((x) => x?.item === it_('iron_pickaxe'))!.damage).toBe(max - 100 - Math.floor(max * 0.05));
  });
  it('smokers cook food only, twice as fast; barrels keep things and spill them', () => {
    const s = setup();
    s.put('smoker', 2, 2);
    s.p.inventory.selected = 8;
    use(s, 2, 2);
    for (const [i, item, n] of [[0, 'beef', 2], [1, 'coal', 1]] as const) { s.p.inventory.cursor = { item: it_(item), count: n }; s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + i, button: 0, shift: false }); }
    s.run(1);
    expect(s.menu()!.title).toBe('Smoker');
    s.run(105);
    expect(s.menu()!.slots[2]).toMatchObject({ item: it_('cooked_beef'), count: 1 });
    s.send({ t: 'closeInventory' });
    s.put('barrel', -3, 2);
    use(s, -3, 2);
    s.p.inventory.cursor = { item: it_('diamond'), count: 7 };
    s.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 3, button: 0, shift: false });
    s.run(1);
    expect(s.menu()!.title).toBe('Barrel');
    s.send({ t: 'closeInventory' });
    s.world.setBlock(-3, 64, 2, B.AIR);
    s.run(1);
    expect([...s.server.entities.items.values()].filter((e) => e.stack.item === it_('diamond')).reduce((n, e) => n + e.stack.count, 0)).toBe(7);
  });
});

describe('how they look', () => {
  it('every outfit fits the shader, and all share one shape', () => {
    let verts = -1;
    for (const job of JOBS) for (const face of [0, 3, 6]) for (const type of ['villager', 'zombie_villager'] as const) {
      const m = buildModel(modelFor(type, `${job}:${face}:3`));
      expect(m.parts.length).toBeLessThanOrEqual(MAX_BONES);
      const n = m.geometry.getAttribute('position').count;
      if (verts < 0) verts = n;
      expect(n).toBe(verts);
    }
  });
});
