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
