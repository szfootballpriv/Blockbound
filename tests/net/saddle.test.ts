import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import type { ClientMessage } from '../../src/game/protocol';
import type { Mob } from '../../src/server/mobs/Mob';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

type Ride = Extract<ClientMessage, { t: 'ride' }>;

/** Steering from the other side of the world: the page moves the mount at once, by the server's rules, and the server agrees. */
describe('mounts over a long line (280 ms there and back)', () => {
  let app: Awaited<ReturnType<typeof testApp>>, line: BadLine, a: NetPlayer, b: NetPlayer, id: string;
  const Y = 120;
  /** (Always the same place: nothing of the last lake is left to run in from the side.) */
  let home: { x: number; z: number } | undefined;
  beforeAll(async () => {
    app = await testApp(); line = new BadLine(app.port); line.oneWay = 140; line.jitter = 20;
    a = await NetPlayer.signUp(await line.open(), 'Rider_1'); b = await NetPlayer.signUp(app.url, 'Watcher_1');
    ({ id } = await a.ask('createServer', { name: 'Stables', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: 'load' }));
    await a.join(id, { view: 4 }); await b.join(id, { view: 4 });
    app.room(id).server.mobs.spawning = false;
    await until(() => a.link!.chunksReceived > 40 && b.link!.chunksReceived > 40, 20_000, 'the land');
  }, 45_000);
  afterAll(async () => { a.close(); b.close(); line.close(); await app.stop(); });

  /** A mount on a flat floor (or a lake) in the air, long enough for the fastest here, with the rider on it. */
  async function mounted(kind: 'horse' | 'camel' | 'motor_boat' | 'submarine' | 'happy_ghast', wall?: number, own?: (m: Mob) => void): Promise<Mob> {
    const s = app.room(id).server, w = s.world, p = app.body(a), { x: X, z: Z } = home ??= { x: Math.floor(a.p.x), z: Math.floor(a.p.z) }, boat = /boat|submarine/.test(kind);
    if (p.riding !== null) { s.getOff(p); await wait(500); }
    for (let x = -12; x <= 12; x++) for (let z = -48; z <= 6; z++) {
      for (let y = 0; y < 8; y++) w.setBlock(X + x, Y + y, Z + z, z === wall ? B.STONE : boat && y < 4 ? B.WATER : B.AIR);
      w.setBlock(X + x, Y - 1, Z + z, B.STONE);
    }
    const m = s.mobs.spawn(kind, X + 0.5, boat ? Y + 3.6 : Y, Z + 0.5, 0);
    m.persistent = true;
    if (m.steed) { m.owner = p.id; m.steed.saddle = { item: 'blockbound:saddle', count: 1 }; m.steed.body = { item: 'blockbound:white_harness', count: 1 }; m.steed.speed = kind === 'horse' ? 0.225 : m.steed.speed; m.steed.jump = 0.7; }
    s.teleport(p, X + 2.5, Y + (boat ? 4 : 0), Z + 0.5);
    await until(() => a.mobs.has(m.id) && b.mobs.has(m.id), 15_000, 'the mount to be seen');
    await wait(700);
    // (A ghast has been drifting about meanwhile and looks that way: it would have to turn round first.)
    m.yaw = m.headYaw = 0;
    expect(s.getOn(p, m)).toBe(true);
    own?.(m);
    await until(() => a.link!.saddle?.shown(), 3000, 'the reins');
    return m;
  }
  /** So many ticks of the keys; what the rider sees after each, and how far each word of the server was off. */
  async function drive(m: Mob, ticks: number, keys: (i: number) => Partial<Ride>): Promise<{ path: { x: number; y: number; z: number }[]; slips: number[] }> {
    const path: { x: number; y: number; z: number }[] = [], slips: number[] = [], sad = a.link!.saddle!;
    a.away = true; // (sitting: the walking of the test's player rests)
    for (let i = 0; i < ticks; i++) {
      a.now({ t: 'ride', forward: 0, strafe: 0, sneak: false, yaw: 0, pitch: 0, ...keys(i) });
      await wait(50);
      path.push({ ...a.mobs.get(m.id)! }); slips.push(sad.lastSlip);
    }
    a.away = false;
    if (process.env.SHOW) console.log(m.type, slips.map((v) => v.toFixed(3)).join(' '));
    return { path, slips };
  }
  const worst = (l: number[]) => Math.max(...l);

  for (const kind of ['horse', 'motor_boat', 'submarine', 'happy_ghast'] as const) it(`${kind}: moves at once, and is where the server has it`, async () => {
    const m = await mounted(kind), z = m.z;
    const { path, slips } = await drive(m, 70, (i) => ({ forward: 1, yaw: Math.sin(i / 12) * 0.5, strafe: kind === 'motor_boat' ? Math.sin(i / 9) * 0.4 : 0, ...(kind === 'submarine' ? { down: i % 30 < 12 } : {}) }));
    // Under way before the server can even have heard of it.
    expect(z - path[3].z).toBeGreaterThan(kind === 'happy_ghast' ? 0.005 : 0.05);
    expect(z - path.at(-1)!.z).toBeGreaterThan(4);
    // (Until the first word of ours is heard over there it still goes by its own head, a little.)
    expect(worst(slips)).toBeLessThan(0.5);
    expect(worst(slips.slice(40))).toBeLessThan(0.05);
    // Keys let go: it comes to rest in the same place for all.
    let rest = await drive(m, 30, () => ({}));
    for (let i = 0; i < 8 && Math.hypot(m.vx, m.onGround ? 0 : m.vy, m.vz) > 0.003; i++) // (the ground takes a fall's speed off again each tick)
      rest = await drive(m, 15, () => ({}));
    rest = await drive(m, 10, () => ({}));
    expect(Math.hypot(rest.path.at(-1)!.x - m.x, rest.path.at(-1)!.y - m.y, rest.path.at(-1)!.z - m.z)).toBeLessThan(0.1);
    expect(Math.hypot(b.mobs.get(m.id)!.x - m.x, b.mobs.get(m.id)!.z - m.z)).toBeLessThan(0.3);
  }, 20_000);

  it('a horse leaps when the key is let go, not a quarter of a second after', async () => {
    const m = await mounted('horse'), { path, slips } = await drive(m, 40, (i) => ({ forward: 1, ...(i === 10 ? { leap: 100 } : {}) }));
    expect(path[12].y - Y).toBeGreaterThan(0.5);
    expect(worst(path.map((p) => p.y)) - Y).toBeGreaterThan(1.5);
    expect(worst(slips)).toBeLessThan(0.05);
  }, 20_000);

  it('a horse with a mind to stroll waits for the word of its rider', async () => {
    // (It thinks of a stroll a tick after they sat down, long before they are heard.)
    const m = await mounted('horse', undefined, (m) => m.navigateTo(app.room(id).server.world, m.x + 6, m.y, m.z + 4, 1));
    const { slips } = await drive(m, 30, () => ({ forward: 1 }));
    expect(worst(slips)).toBeLessThan(0.05);
  }, 20_000);

  it('a wall that only the server knows of holds it, and the rider sees it slide back', async () => {
    const m = await mounted('horse'), s = app.room(id).server, X = Math.floor(m.x), Z = Math.floor(m.z);
    setTimeout(() => { for (let x = -12; x <= 12; x++) for (let y = 0; y < 5; y++) s.world.setBlock(X + x, Y + y, Z - 6, B.STONE); }, 450);
    await drive(m, 50, () => ({ forward: 1 }));
    expect(m.z).toBeGreaterThan(Z - 5);
    expect(Math.hypot(a.mobs.get(m.id)!.x - m.x, a.mobs.get(m.id)!.z - m.z)).toBeLessThan(0.1);
  }, 20_000);

  it('sending more ticks than there are makes no mount faster', async () => {
    const m = await mounted('horse'), z = m.z;
    a.away = true;
    for (let i = 0; i < 40; i++) { for (let k = 0; k < 5; k++) a.do({ t: 'ride', forward: 1, strafe: 0, sneak: false, yaw: 0, pitch: 0 }); a.link!.flush(); await wait(50); }
    a.away = false;
    // Two seconds, with one more saved up at the most: a horse of 0.225 runs under 10 blocks a second.
    expect(z - m.z).toBeLessThan(31);
  }, 20_000);

  for (const kind of ['horse', 'motor_boat'] as const) it(`${kind}: on it with the click, off it with the key, and never put anywhere again`, async () => {
    const m = await mounted(kind), p = app.body(a), s = app.room(id).server;
    s.getOff(p);
    await until(() => a.riding === null, 3000, 'getting off');
    await wait(600);
    const seen: { x: number; z: number }[] = [], watch = setInterval(() => seen.push({ x: a.p.x, z: a.p.z }), 10);
    for (let round = 0; round < 2; round++) {
      a.now({ t: 'interact', id: m.id });
      expect(a.riding).toBe(m.id);
      expect(p.riding).toBeNull();
      await drive(m, 25, () => ({ forward: 1 }));
      expect(p.riding).toBe(m.id);
      const at = { ...a.mobs.get(m.id)! }, puts = a.of('teleport').length;
      a.now({ t: 'ride', forward: 0, strafe: 0, sneak: true, yaw: 0, pitch: 0 });
      expect(a.riding).toBeNull();
      expect(Math.hypot(a.p.x - at.x, a.p.z - at.z)).toBeLessThan(3.5);
      expect(p.riding).toBe(m.id);
      // Away on foot before the server has heard of it.
      seen.length = 0;
      a.input = { forward: 1 }; a.yaw = -Math.PI / 2;
      await wait(400);
      a.input = {};
      await wait(700);
      expect(p.riding).toBeNull();
      expect(a.of('teleport').length).toBe(puts + 1); // our own
      for (let i = 1; i < seen.length; i++) expect(Math.hypot(seen[i].x - seen[i - 1].x, seen[i].z - seen[i - 1].z)).toBeLessThan(0.7);
      expect(Math.hypot(p.x - a.p.x, p.z - a.p.z)).toBeLessThan(0.05);
      // Back to it.
      s.teleport(p, m.x + 1.5, m.y + 0.6, m.z);
      await wait(500);
    }
    clearInterval(watch);
  }, 20_000);

  it('sits down on nothing the server will not have them on', async () => {
    const m = await mounted('horse'), p = app.body(a), s = app.room(id).server;
    s.getOff(p);
    await until(() => a.riding === null, 3000, 'getting off');
    await wait(600);
    const at = { x: a.p.x, y: a.p.y, z: a.p.z };
    m.riders.push('somebody'); // (a moment ago; nobody has heard of it)
    a.now({ t: 'interact', id: m.id });
    expect(a.riding).toBe(m.id);
    await wait(1100);
    m.riders.length = 0;
    expect([a.riding, p.riding]).toEqual([null, null]);
    expect(Math.hypot(a.p.x - at.x, a.p.y - at.y, a.p.z - at.z)).toBeLessThan(0.5);
    // And they walk as before.
    a.input = { forward: 1 }; await wait(500); a.input = {}; await wait(500);
    expect(Math.hypot(p.x - a.p.x, p.z - a.p.z)).toBeLessThan(0.05);
    expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeGreaterThan(0.5);
  }, 20_000);

  it('silence: the mount comes to rest by itself, and goes on with the rider when the line is back', async () => {
    const m = await mounted('horse');
    await drive(m, 15, () => ({ forward: 1 }));
    await wait(1500);
    expect(Math.hypot(m.vx, m.vz)).toBeLessThan(0.02);
    const z = m.z; await drive(m, 25, () => ({ forward: 1 }));
    expect(z - m.z).toBeGreaterThan(2);
    app.room(id).server.getOff(app.body(a));
    await until(() => a.link!.saddle === null, 3000, 'getting off');
    expect(m.reins).toBeNull();
  }, 20_000);
});
