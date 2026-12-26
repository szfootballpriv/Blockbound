import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { BABY_START_AGE, BREED_COOLDOWN, LOVE_TICKS, type Mob } from '../../src/server/mobs/Mob';
import { mixedColour } from '../../src/server/mobs/manager';
import { MOBS, itemActsOnMob } from '../../src/mobs/defs';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const hold = (item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.select(0); };
  return { world, server, p, messages, send, hold };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const of = <T extends ServerMessage['t']>(msgs: ServerMessage[], t: T) => msgs.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];
const mobsOf = (s: GameServer, type: string) => [...s.mobs.mobs.values()].filter((m) => m.type === type && m.alive);

describe('breeding food', () => {
  it('is vanilla: pigs take carrots, potatoes and beetroots, cows and sheep wheat, chickens seeds; and tempts them', () => {
    expect(MOBS.pig.food).toEqual(['blockbound:carrot', 'blockbound:potato', 'blockbound:beetroot']);
    expect(MOBS.pig.tempt).toEqual(expect.arrayContaining(['blockbound:carrot', 'blockbound:potato']));
    expect(MOBS.cow.food).toEqual(['blockbound:wheat']);
    expect(MOBS.sheep.food).toEqual(['blockbound:wheat']);
    expect(MOBS.chicken.food).toEqual(['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds', 'torchflower_seeds', 'pitcher_pod'].map((s) => `blockbound:${s}`));
    // Clients use the same rule to know a carrot held at a pig feeds it rather than being eaten.
    expect(itemActsOnMob('blockbound:carrot', 'pig')).toBe(true);
    expect(itemActsOnMob('blockbound:carrot', 'cow')).toBe(false);
    expect(itemActsOnMob('blockbound:red_dye', 'sheep')).toBe(true);
    expect(itemActsOnMob('blockbound:pig_spawn_egg', 'pig')).toBe(true);
    expect(itemActsOnMob('blockbound:zombie_spawn_egg', 'zombie')).toBe(false); // zombies are not ageable
  });

  it('puts a grown animal in love once, using one item; a second helping is refused and kept', () => {
    const { server, p, messages, send, hold } = setup();
    const cow = server.mobs.spawn('cow', 2.5, 64, 0.5);
    hold('wheat', 3);
    send({ t: 'interact', id: cow.id });
    expect(cow.inLove).toBe(LOVE_TICKS);
    expect(p.inventory.slots[0]?.count).toBe(2);
    ticks(server, 1);
    expect(of(messages, 'mobEvent').some((m) => m.id === cow.id && m.event === 'love')).toBe(true);
    send({ t: 'interact', id: cow.id });
    expect(p.inventory.slots[0]?.count).toBe(2);
    // Hearts every half second while in love, and love wears off after 30 seconds.
    messages.length = 0;
    cow.noAi = true;
    ticks(server, 40);
    expect(of(messages, 'mobEvent').filter((m) => m.id === cow.id && m.event === 'heart').length).toBe(4);
    ticks(server, LOVE_TICKS);
    expect(cow.inLove).toBe(0);
  });

  it('does not use up the item in creative', () => {
    const { server, p, send, hold } = setup('creative');
    const pig = server.mobs.spawn('pig', 2.5, 64, 0.5);
    hold('potato', 1);
    send({ t: 'interact', id: pig.id });
    expect(pig.inLove).toBe(LOVE_TICKS);
    expect(p.inventory.slots[0]?.count).toBe(1);
  });
});

describe('breeding', () => {
  it('two animals in love walk together and have a baby; both parents rest for 5 minutes', () => {
    const { server, send, hold } = setup();
    const a = server.mobs.spawn('cow', 2.5, 64, 0.5);
    const b = server.mobs.spawn('cow', 0.5, 64, 2.5); // both within reach
    hold('wheat', 2);
    send({ t: 'interact', id: a.id });
    send({ t: 'interact', id: b.id });
    for (let i = 0; i < 400 && mobsOf(server, 'cow').length < 3; i++) server.tick();
    const cows = mobsOf(server, 'cow');
    expect(cows.length).toBe(3);
    const baby = cows.find((m) => m !== a && m !== b)!;
    expect(baby.baby).toBe(true);
    expect(baby.growAge).toBeGreaterThan(BABY_START_AGE - 1);
    expect(baby.growAge).toBeLessThan(BABY_START_AGE + 400);
    expect(baby.width).toBeCloseTo(0.45);
    for (const parent of [a, b]) {
      expect(parent.inLove).toBe(0);
      expect(parent.growAge).toBeGreaterThan(BREED_COOLDOWN - 400);
    }
    // On cooldown: fed again, they do not fall in love (and the wheat is kept).
    hold('wheat', 1);
    send({ t: 'interact', id: a.id });
    expect(a.inLove).toBe(0);
  });

  it('only pairs of one kind breed, and not with a baby', () => {
    const { server } = setup();
    const cow = server.mobs.spawn('cow', 2.5, 64, 0.5);
    const pig = server.mobs.spawn('pig', 3.5, 64, 0.5);
    cow.inLove = pig.inLove = LOVE_TICKS;
    ticks(server, 200);
    expect(mobsOf(server, 'cow').length).toBe(1);
    expect(mobsOf(server, 'pig').length).toBe(1);
    expect(server.mobs.canMate(cow, pig)).toBe(false);
  });

  it('a lamb mixes its parents\' wool like two dyes craft, else takes one parent\'s colour', () => {
    const r = () => 0.3;
    expect(mixedColour('red', 'yellow', r)).toBe('orange');
    expect(mixedColour('blue', 'red', r)).toBe('purple');
    expect(mixedColour('black', 'white', r)).toBe('gray');
    expect(mixedColour('white', 'white', r)).toBe('white');
    expect(mixedColour('red', 'green', () => 0.3)).toBe('red');
    expect(mixedColour('red', 'green', () => 0.7)).toBe('green');
    const { server } = setup();
    const a = server.mobs.spawn('sheep', 2.5, 64, 0.5);
    const b = server.mobs.spawn('sheep', 3.5, 64, 0.5);
    a.colour = 'blue'; b.colour = 'white';
    const lamb = server.mobs.breed(a, b);
    expect(lamb).toBeNull(); // not in love
    a.inLove = b.inLove = LOVE_TICKS;
    expect(server.mobs.breed(a, b)?.colour).toBe('light_blue');
  });
});

describe('babies', () => {
  it('grow up when their time is up, to full size', () => {
    const { server } = setup();
    const calf = server.mobs.spawn('cow', 2.5, 64, 0.5);
    calf.setGrowAge(-5);
    expect(calf.baby).toBe(true);
    ticks(server, 6);
    expect(calf.baby).toBe(false);
    expect(calf.growAge).toBe(0);
    expect(calf.height).toBeCloseTo(1.4);
  });

  it('grow a tenth of the way when fed, with sparkles', () => {
    const { server, messages, send, hold } = setup();
    const piglet = server.mobs.spawn('pig', 2.5, 64, 0.5);
    piglet.setGrowAge(BABY_START_AGE);
    hold('carrot', 1);
    send({ t: 'interact', id: piglet.id });
    // vanilla: (int)(24000 / 20 * 0.1) = 120 seconds = 2400 ticks.
    expect(piglet.growAge).toBe(BABY_START_AGE + 2400);
    ticks(server, 1);
    expect(of(messages, 'mobEvent').some((m) => m.id === piglet.id && m.event === 'grow')).toBe(true);
  });

  it('follow a grown-up of their kind', () => {
    const { server } = setup();
    const ewe = server.mobs.spawn('sheep', 10.5, 64, 0.5);
    ewe.noAi = true;
    const lamb = server.mobs.spawn('sheep', 3.5, 64, 0.5);
    lamb.setGrowAge(BABY_START_AGE);
    let closest = Infinity;
    for (let i = 0; i < 300; i++) { server.tick(); closest = Math.min(closest, Math.abs(lamb.x - ewe.x)); }
    expect(closest).toBeLessThan(4);
  });

  it('drop nothing when killed; baby chickens lay no eggs', () => {
    const { server } = setup();
    const piglet = server.mobs.spawn('pig', 2.5, 64, 0.5);
    piglet.setGrowAge(BABY_START_AGE);
    server.mobs.hurt(piglet, 100, { cause: 'generic' });
    ticks(server, 2);
    expect(server.entities.items.size).toBe(0);
    const chick = server.mobs.spawn('chicken', 4.5, 64, 0.5);
    chick.setGrowAge(BABY_START_AGE);
    chick.eggTime = 1;
    ticks(server, 20);
    expect([...server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:egg').length).toBe(0);
  });

  it('come from a spawn egg used on an animal of the same kind', () => {
    const { server, p, send, hold } = setup();
    const cow = server.mobs.spawn('cow', 2.5, 64, 0.5);
    hold('cow_spawn_egg', 2);
    send({ t: 'interact', id: cow.id });
    const calves = mobsOf(server, 'cow').filter((m) => m.baby);
    expect(calves.length).toBe(1);
    expect(p.inventory.slots[0]?.count).toBe(1);
    // On another kind it does nothing.
    const pig = server.mobs.spawn('pig', 4.5, 64, 0.5);
    send({ t: 'interact', id: pig.id });
    expect(mobsOf(server, 'pig').length).toBe(1);
  });

  it('keep their age and love through saving', () => {
    const { server } = setup();
    const lamb = server.mobs.spawn('sheep', 2.5, 64, 0.5);
    lamb.setGrowAge(-1234);
    const ewe = server.mobs.spawn('sheep', 4.5, 64, 0.5);
    ewe.inLove = 321;
    const l2 = server.mobs.load(lamb.save())!, e2 = server.mobs.load(ewe.save())!;
    expect(l2.baby).toBe(true);
    expect(l2.growAge).toBe(-1234);
    expect(e2.inLove).toBe(321);
    expect(e2.baby).toBe(false);
  });
});

describe('sheep dyeing', () => {
  it('recolours an unsheared sheep with one dye; shearing then gives that wool', () => {
    const { server, p, send, hold } = setup();
    const sheep = server.mobs.spawn('sheep', 2.5, 64, 0.5);
    sheep.colour = 'white';
    hold('lime_dye', 2);
    send({ t: 'interact', id: sheep.id });
    expect(sheep.colour).toBe('lime');
    expect(p.inventory.slots[0]?.count).toBe(1);
    // The same colour again: nothing happens and the dye is kept.
    send({ t: 'interact', id: sheep.id });
    expect(p.inventory.slots[0]?.count).toBe(1);
    hold('shears', 1);
    send({ t: 'interact', id: sheep.id });
    const wool = [...server.entities.items.values()].map((e) => e.stack.item);
    expect(wool.length).toBeGreaterThan(0);
    expect(new Set(wool)).toEqual(new Set(['blockbound:lime_wool']));
    // Sheared sheep cannot be dyed.
    hold('red_dye', 1);
    send({ t: 'interact', id: sheep.id });
    expect(sheep.colour).toBe('lime');
    expect(p.inventory.slots[0]?.count).toBe(1);
  });

  it('a dyed sheep drops its own wool colour when killed, and tells clients its new colour', () => {
    const { server, messages, send, hold } = setup();
    const sheep = server.mobs.spawn('sheep', 2.5, 64, 0.5);
    ticks(server, 1);
    hold('purple_dye', 1);
    send({ t: 'interact', id: sheep.id });
    ticks(server, 1);
    const data = of(messages, 'mobData').filter((m) => m.id === sheep.id);
    expect(data.at(-1)?.colour).toBe(10); // purple in vanilla order
    server.mobs.hurt(sheep, 100, { cause: 'generic' });
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:purple_wool')).toBe(true);
  });
});

describe('thrown eggs', () => {
  it('fly, break with crumbs, and hatch a chick 1 time in 8 (4 chicks 1 time in 32 of those)', () => {
    const { server, p, messages, send, hold } = setup();
    p.x = 0.5; p.z = 0.5;
    let thrown = 0;
    for (let i = 0; i < 480; i++) {
      hold('egg', 16);
      send({ t: 'useItem', yaw: (i % 16) * Math.PI / 8, pitch: 0.3 });
      thrown++;
      if (i % 16 === 15) ticks(server, 60);
    }
    ticks(server, 60);
    expect(server.entities.thrown.size).toBe(0);
    const chicks = mobsOf(server, 'chicken');
    expect(chicks.every((c) => c.baby)).toBe(true);
    // Expected 480 / 8 * (1 + 3/32) = 65.6.
    expect(chicks.length).toBeGreaterThan(40);
    expect(chicks.length).toBeLessThan(95);
    expect(of(messages, 'fx').filter((m) => m.kind === 'thrownBreak').length).toBe(thrown);
    expect(of(messages, 'fx').some((m) => m.kind === 'eggThrow')).toBe(true);
  });

  it('uses up one egg in survival and none in creative', () => {
    const { p, send, hold } = setup();
    hold('egg', 3);
    send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(p.inventory.slots[0]?.count).toBe(2);
    p.gameMode = 'creative';
    send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(p.inventory.slots[0]?.count).toBe(2);
  });

  it('hit a mob for no damage, but knock it back and startle it', () => {
    const { server, p, send, hold } = setup();
    p.x = 0.5; p.z = 0.5;
    const cow: Mob = server.mobs.spawn('cow', 0.5, 64, -4.5);
    cow.noAi = true;
    hold('egg', 1);
    send({ t: 'useItem', yaw: 0, pitch: 0.05 });
    for (let i = 0; i < 10 && cow.hurtTime === 0; i++) server.tick();
    expect(cow.hurtTime).toBeGreaterThan(0);
    expect(cow.health).toBe(MOBS.cow.maxHealth);
    expect(cow.lastHurtBy).toBe('p');
    expect(cow.vz).toBeLessThan(0); // pushed away from the thrower
  });

  it('are saved in flight with their chunk', () => {
    const { server, p, send, hold } = setup();
    hold('egg', 1);
    send({ t: 'useItem', yaw: 0, pitch: 0.5 });
    const t = [...server.entities.thrown.values()][0];
    const saved = t.save();
    expect(saved).toMatchObject({ kind: 'thrown', item: 'blockbound:egg' });
    expect(p.inventory.slots[0]).toBeNull();
  });
});
