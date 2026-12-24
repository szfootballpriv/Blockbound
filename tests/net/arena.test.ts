import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Room } from '../../server/room';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

it('PvP practice: two fight, the third watches; the winner stays; nothing of it touches other worlds', async () => {
  const [a, b, c] = await Promise.all(['Red_1', 'Blue_1', 'Green_1'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await a.ask('createServer', { name: 'Practice pit', visibility: 'public', rules: { mode: 'arena', arena: { rounds: 1 } } });
  expect(s.rules.mode).toBe('arena');
  expect((await a.ask('worlds'))).toEqual([]); // it has no world to save
  await a.join(s.id, { view: 3 });
  expect(a.info.mode).toBe('spectator');
  await b.join(s.id, { view: 3 }); await c.join(s.id, { view: 3 });
  const room: Room = app.room(s.id), view = (n: NetPlayer) => n.notice('match').at(-1)?.view;
  await until(() => view(c)?.waiting.length === 1 && view(c)!.waiting[0] === 'Green_1');
  await until(() => a.mode === 'survival' && b.mode === 'survival');
  expect(c.mode).toBe('spectator');
  expect(a.inventory.slots.filter(Boolean).length).toBeGreaterThan(1); // the kit
  await until(() => view(a)?.phase === 'fight', 12_000, 'the countdown');
  await wait(300);
  // Up to each other, and swords out.
  const pa = app.body(a), pb = app.body(b), before = pb.stats.health;
  pb.stats.health = 1.5; pb.stats.absorption = 0; pb.inventory.armor.fill(null as never);
  room.server.teleport(pb, pa.x, pa.y, pa.z + 1.8);
  a.yaw = Math.PI;
  await wait(400);
  a.now({ t: 'selectSlot', slot: 0 });
  await wait(900);
  expect(before).toBe(20);
  a.now({ t: 'attack', id: pb.entityId });
  await until(() => view(a)?.phase === 'done', 3000, 'the match to end');
  await until(() => view(b)?.phase === 'done', 3000, 'the other to hear of it');
  expect(view(b)!.winner).toBe(a.info.playerId);
  await until(() => view(c)?.b.name === 'Green_1' && view(c)!.a.name === 'Red_1', 9000, 'the next pair');
  await until(() => c.mode === 'survival' && b.mode === 'spectator');
  expect(view(a)!.waiting).toEqual(['Blue_1']);
  // One of them leaves in the middle of it.
  await a.leave();
  await until(() => b.mode === 'survival' && c.mode === 'survival', 4000);
  b.close(); c.close(); a.close();
}, 45_000);

it('everyone lays out the kit for themselves, in the middle of a match too: it counts from the next round', async () => {
  const [a, b] = await Promise.all(['Red_2', 'Blue_2'].map((n) => NetPlayer.signUp(app.url, n)));
  await expect(a.ask('kit', { layout: {} })).rejects.toThrow('not on a server');
  const s = await a.ask('createServer', { name: 'Kit pit', visibility: 'public', rules: { mode: 'arena', arena: { rounds: 3, sword: 'iron', axe: 'stone', shield: true, food: 'steak' } } });
  await a.join(s.id, { view: 2, layout: { sword: 3 } }); await b.join(s.id, { view: 2 });
  const view = (n: NetPlayer) => n.notice('match').at(-1)?.view, at = (n: NetPlayer, item: string) => n.inventory.slots.findIndex((x) => x?.item === `blockbound:${item}`);
  await until(() => view(a)?.phase === 'fight', 12_000, 'the countdown');
  // Laid out before coming in, and as usual for who has never touched it.
  expect([at(a, 'iron_sword'), at(b, 'iron_sword')]).toEqual([3, 0]);
  await a.ask('kit', { layout: { sword: 7, axe: 12, food: 0, shield: 8 } });
  await b.ask('kit', { layout: { sword: 99, axe: 'x', food: 4, nonsense: 1 } });
  await wait(200);
  expect(at(a, 'iron_sword')).toBe(3); // nothing moves in the middle of a round
  app.body(b).stats.health = 0.5;
  app.room(s.id).server.rules!.died(app.body(b), 'gone');
  await until(() => view(a)?.round === 2 && view(a)!.phase === 'fight', 12_000, 'the next round');
  expect(['iron_sword', 'stone_axe', 'cooked_beef', 'shield'].map((i) => at(a, i))).toEqual([7, 12, 0, 8]);
  // What makes no sense is put where it usually is, and nothing is there twice or missing.
  expect(['iron_sword', 'stone_axe', 'cooked_beef'].map((i) => at(b, i))).toEqual([0, 1, 4]);
  for (const n of [a, b]) expect(app.body(n).inventory.slots.filter(Boolean).length + (app.body(n).inventory.offhand ? 1 : 0)).toBe(4);
  await b.leave(); await a.leave();
  const w = await a.ask('createServer', { name: 'A world', visibility: 'private', rules: { mode: 'creative' }, flat: true });
  await a.join(w.id, { view: 2 });
  await expect(a.ask('kit', { layout: {} })).rejects.toThrow('no kits');
  a.close(); b.close();
}, 45_000);

it('an arena can be played with spears: both get one where they want it, and it hits from beyond a sword\'s reach', async () => {
  const [a, b] = await Promise.all(['Red_3', 'Blue_3'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await a.ask('createServer', { name: 'Spear pit', visibility: 'public', rules: { mode: 'arena', arena: { rounds: 1, sword: 'none', spear: 'netherite', shield: false } } });
  await a.join(s.id, { view: 2 }); await b.join(s.id, { view: 2, layout: { spear: 4 } });
  const view = (n: NetPlayer) => n.notice('match').at(-1)?.view, at = (n: NetPlayer) => n.inventory.slots.findIndex((x) => x?.item === 'blockbound:netherite_spear');
  await until(() => view(a)?.phase === 'fight', 12_000, 'the countdown');
  expect([at(a), at(b)]).toEqual([0, 4]);
  const pa = app.body(a), pb = app.body(b);
  pb.stats.absorption = 0; pb.inventory.armor.fill(null as never);
  app.room(s.id).server.teleport(pb, pa.x, pa.y, pa.z + 3.9);
  a.yaw = Math.PI; a.pitch = 0;
  a.now({ t: 'selectSlot', slot: 0 });
  await wait(1400); // the arm recovers
  expect(pb.stats.health).toBe(20);
  a.now({ t: 'stab' });
  await until(() => pb.stats.health < 20, 2000, 'the jab');
  expect(pb.stats.health).toBeCloseTo(15, 1); // a netherite spear jabs for 5, the hand's own 1 among them
  await b.leave(); await a.leave(); a.close(); b.close();
}, 45_000);
