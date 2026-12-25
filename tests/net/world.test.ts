import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { getBlock } from '../../src/world/blocks';
import * as B from '../../src/world/blocks';
import type { Room } from '../../server/room';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, room: Room, X = 0, Y = 0, Z = 0;
const slot = (n: NetPlayer, item: string) => n.inventory.slots.findIndex((s) => s?.item === item);
const give = (n: NetPlayer, item: string, count: number) => { const p = app.body(n); p.inventory.add(item, count); p.sent.invDirty = true; };
const place = (n: NetPlayer, x: number, y: number, z: number) => { const p = app.body(n); room.server.teleport(p, x, y, z); };
const both = (x: number, y: number, z: number) => [a.world.getBlock(x, y, z), b.world.getBlock(x, y, z), room.world.getBlock(x, y, z)];

beforeAll(async () => {
  app = await testApp();
  [a, b] = await Promise.all(['Digger', 'Mason'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await a.ask('createServer', { name: 'Building site', visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' }, seed: 'site' });
  await a.join(s.id, { view: 3 });
  await b.join(s.id, { view: 3 });
  room = app.room(s.id);
  room.server.mobs.spawning = false;
  room.server.setDayTime(1000);
  // A stone floor high up, with nothing round it.
  X = Math.floor(a.p.x); Z = Math.floor(a.p.z); Y = 150;
  for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) room.world.setBlock(X + x, Y - 1, Z + z, B.STONE);
  place(a, X - 1.5, Y, Z + 0.5); place(b, X + 2.5, Y, Z + 0.5);
  await until(() => a.p.y === Y && b.p.y === Y && a.p.onGround && b.p.onGround, 5000, 'both on the floor');
}, 30_000);
afterAll(() => app.stop());

describe('one world for everyone', () => {
  it('what one builds or breaks the other sees; whoever does it sees it at once', async () => {
    give(a, 'blockbound:cobblestone', 10);
    await until(() => slot(a, 'blockbound:cobblestone') >= 0);
    a.now({ t: 'selectSlot', slot: slot(a, 'blockbound:cobblestone') });
    await until(() => a.inventory.selected === slot(a, 'blockbound:cobblestone'));
    a.now({ t: 'placeBlock', x: X, y: Y - 1, z: Z, face: 2 });
    expect(a.world.getBlock(X, Y, Z)).toBe(B.COBBLESTONE); // before the server can have answered
    expect(a.count('blockbound:cobblestone')).toBe(9);
    await until(() => b.world.getBlock(X, Y, Z) === B.COBBLESTONE);
    await until(() => (a.link as any).guesses.size === 0);
    expect(both(X, Y, Z)).toEqual([B.COBBLESTONE, B.COBBLESTONE, B.COBBLESTONE]);
    expect(a.link!.wrongGuesses).toBe(0);
    expect(a.of('fx').filter((m) => m.kind === 'place')).toHaveLength(1); // heard once, not twice
    expect(b.of('fx').filter((m) => m.kind === 'place')).toHaveLength(1);
    await wait(150);
    expect(a.count('blockbound:cobblestone')).toBe(9);
    expect(b.count('blockbound:cobblestone')).toBe(0); // what one has is no business of the other
  });

  it('two placing in the same spot at once: one block, one block fewer, and nobody is left with a ghost', async () => {
    give(b, 'blockbound:dirt', 5);
    await until(() => slot(b, 'blockbound:dirt') >= 0);
    b.now({ t: 'selectSlot', slot: slot(b, 'blockbound:dirt') });
    await wait(100);
    a.now({ t: 'placeBlock', x: X, y: Y - 1, z: Z + 2, face: 2 });
    b.now({ t: 'placeBlock', x: X, y: Y - 1, z: Z + 2, face: 2 });
    expect(b.world.getBlock(X, Y, Z + 2)).toBe(B.DIRT);
    await until(() => (a.link as any).guesses.size + (b.link as any).guesses.size === 0);
    const [x, y, z] = both(X, Y, Z + 2);
    expect(x).toBe(z); expect(y).toBe(z);
    await wait(150);
    expect(a.count('blockbound:cobblestone') + b.count('blockbound:dirt')).toBe(9 + 5 - 1);
  });

  it('digging takes its time, and what comes out goes to one player only', async () => {
    const t0 = Date.now();
    a.now({ t: 'breakBlock', x: X, y: Y, z: Z }); // at once, without digging
    await until(() => (a.link as any).guesses.size === 0);
    expect(both(X, Y, Z)).toEqual([B.COBBLESTONE, B.COBBLESTONE, B.COBBLESTONE]);
    room.world.setBlock(X, Y, Z - 2, B.DIRT);
    await until(() => a.world.getBlock(X, Y, Z - 2) === B.DIRT);
    a.now({ t: 'startBreak', x: X, y: Y, z: Z - 2 });
    await wait(800);
    a.now({ t: 'breakBlock', x: X, y: Y, z: Z - 2 });
    expect(a.world.getBlock(X, Y, Z - 2)).toBe(B.AIR);
    await until(() => b.world.getBlock(X, Y, Z - 2) === B.AIR);
    expect(Date.now() - t0).toBeGreaterThan(700);
    await until(() => [...a.items.values()].length && [...b.items.values()].length);
    // Both step on it in the same moment.
    const had = a.count('blockbound:dirt') + b.count('blockbound:dirt');
    place(a, X + 0.2, Y, Z - 1.5); place(b, X + 0.8, Y, Z - 1.5);
    await until(() => a.count('blockbound:dirt') + b.count('blockbound:dirt') > had, 4000);
    await wait(300);
    expect(a.count('blockbound:dirt') + b.count('blockbound:dirt')).toBe(had + 1);
    // (Far below, the wild goes on: a fox takes a sheep, and its wool lies about.)
    expect([...a.items.values(), ...b.items.values()].filter((i) => i.y > Y - 2).map((i) => i.item)).toEqual([]);
  }, 12_000);

  it('a chest both have open: what one takes is gone for the other, and nothing doubles', async () => {
    room.world.setBlock(X, Y, Z - 3, getBlock(B.blockByName('blockbound:chest')!.id).id);
    give(a, 'blockbound:diamond', 8);
    place(a, X - 0.7, Y, Z - 1.5); place(b, X + 1.7, Y, Z - 1.5);
    await wait(200);
    a.now({ t: 'placeBlock', x: X, y: Y, z: Z - 3, face: 4 });
    b.now({ t: 'placeBlock', x: X, y: Y, z: Z - 3, face: 4 });
    const menuA = await until(() => a.of('menu').at(-1)?.menu), menuB = await until(() => b.of('menu').at(-1)?.menu);
    expect(menuA.kind).toBe(menuB.kind);
    const at = slot(a, 'blockbound:diamond');
    a.now({ t: 'inventoryClick', slot: at, button: 0, shift: true });
    await until(() => b.of('menu').at(-1)?.menu?.slots.slice(0, 27).some((s) => s?.item === 'blockbound:diamond' && s.count === 8));
    // Both grab it at once.
    const from = MENU_SLOT_BASE + b.of('menu').at(-1)!.menu!.slots.findIndex((s) => s?.item === 'blockbound:diamond');
    a.now({ t: 'inventoryClick', slot: from, button: 0, shift: true });
    b.now({ t: 'inventoryClick', slot: from, button: 0, shift: true });
    await wait(400);
    a.now({ t: 'closeInventory' }); b.now({ t: 'closeInventory' });
    await wait(200);
    expect(a.count('blockbound:diamond') + b.count('blockbound:diamond')).toBe(8);
  }, 12_000);

  it('a mob is the same one for both, and dies once with one drop', async () => {
    const m = room.server.mobs.spawn('chicken', X + 0.5, Y, Z + 4.5)!;
    await until(() => a.mobs.has(m.id) && b.mobs.has(m.id));
    m.health = 1;
    place(a, X - 0.5, Y, Z + 3.5); place(b, X + 1.5, Y, Z + 3.5);
    await wait(700);
    a.now({ t: 'attack', id: m.id }); b.now({ t: 'attack', id: m.id });
    await until(() => m.dead);
    await until(() => !a.mobs.has(m.id) && !b.mobs.has(m.id), 4000);
    expect(app.body(a) && [...room.server.players.values()].reduce((n, p) => n + (room.seats.get(p.id)!.account.totals.mobKills), 0)).toBe(1);
  }, 12_000);

  it('player fights: hurt, knocked back, killed and told; not where they are turned off', async () => {
    for (const n of [a, b]) app.body(n).inventory.slots.fill(null);
    place(a, X - 0.5, Y, Z + 0.5 - 3); place(b, X - 0.5, Y, Z + 2.5 - 3);
    await until(() => a.sees(b) && Math.abs(a.sees(b)!.z - (Z - 0.5)) < 0.1);
    await wait(700);
    const z = b.p.z, id = a.sees(b)!.id;
    a.yaw = Math.PI; // towards +Z
    await wait(120);
    a.now({ t: 'attack', id });
    await until(() => b.of('hurt').length);
    await until(() => b.p.z > z + 0.2, 2000, 'the push');
    room.applyRules({ ...room.rules, pvp: false });
    const hurts = b.of('hurt').length;
    await wait(700);
    a.now({ t: 'attack', id });
    await wait(300);
    expect(b.of('hurt').length).toBe(hurts);
    room.applyRules({ ...room.rules, pvp: true });
    await wait(700);
    place(b, X - 0.5, Y, Z - 0.5);
    await wait(300);
    app.body(b).stats.health = 0.5;
    a.now({ t: 'attack', id });
    const d = await until(() => b.of('death')[0]);
    expect(d.message).toBe('Mason was slain by Digger');
    await until(() => a.notice('system').some((n) => n.text === 'Mason was slain by Digger'));
    await until(() => b.stats?.dead); // (the news of the death can be here a moment before)
    b.now({ t: 'respawn' });
    await until(() => b.stats && !b.stats.dead && b.stats.health === 20);
    expect(room.seats.get(a.info.playerId)!.account.totals.playerKills).toBe(1);
    expect(room.seats.get(b.info.playerId)!.account.totals.deaths).toBe(1);
  }, 15_000);
});

describe('sleeping', () => {
  it('one in bed waits for the other; with both in bed the night is over for both', async () => {
    place(a, X - 1.5, Y, Z + 4.5); place(b, X + 2.5, Y, Z + 4.5);
    for (const n of [a, b]) { n.yaw = 0; give(n, 'blockbound:white_bed', 1); }
    await until(() => slot(a, 'blockbound:white_bed') >= 0 && slot(b, 'blockbound:white_bed') >= 0);
    for (const [n, x] of [[a, X - 2], [b, X + 2]] as const) {
      app.body(n).stats.health = 20;
      n.now({ t: 'selectSlot', slot: slot(n, 'blockbound:white_bed') });
      await wait(150);
      n.now({ t: 'placeBlock', x, y: Y - 1, z: Z + 3, face: 2 });
    }
    await until(() => [X - 2, X + 2].every((x) => getBlock(room.world.getBlock(x, Y, Z + 3)).bedPart && getBlock(a.world.getBlock(x, Y, Z + 3)).bedPart), 2000, 'both beds');
    room.server.setDayTime(14_000);
    await wait(150);
    a.now({ t: 'placeBlock', x: X - 2, y: Y, z: Z + 3, face: 2 });
    await until(() => a.of('sleep').length, 2000, 'the first in bed');
    await until(() => b.of('message').some((m) => m.text === '1/2 players sleeping'));
    await wait(6000);
    expect(a.of('wake')).toHaveLength(0); // five seconds are enough alone, not with somebody up
    b.now({ t: 'placeBlock', x: X + 2, y: Y, z: Z + 3, face: 2 });
    await until(() => a.of('wake').length && b.of('wake').length, 8000, 'morning');
    expect([a, b].map((n) => n.of('wake')[0].slept)).toEqual([true, true]);
    expect(room.server.sim.time.day % 24_000).toBeLessThan(200);
  }, 25_000);
});
