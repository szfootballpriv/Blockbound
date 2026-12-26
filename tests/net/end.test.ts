import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { END, OVERWORLD } from '../../src/world/dimensions';
import type { ItemStack } from '../../src/inventory/Inventory';
import type { Mob } from '../../src/server/mobs/Mob';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** The End of one server with two players over real connections: one dragon for both, through people who drop out and a server that is started again in the middle. */
const dir = mkdtempSync(join(tmpdir(), 'bb-end-'));
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, server = '';
const room = () => app.room(server), end = () => room().dimensions.get(END.id)!.server, fight = () => end().end!.fight;
const all = (type: string) => [...end().mobs.mobs.values()].filter((m) => m.type === type && !m.removed), dragons = () => all('ender_dragon');
const bar = (n: NetPlayer) => n.of('boss').at(-1)?.bar?.health ?? null;
const give = (n: NetPlayer, slot: number, item: string, count = 1, more: Partial<ItemStack> = {}) => { const p = app.body(n); p.inventory.slots[slot] = { item: `blockbound:${item}`, count, ...more }; p.sent.invDirty = true; };
const inEnd = (n: NetPlayer) => until(() => !n.away && n.world.dimension.id === END.id && n.world.isLoadedAt(n.p.x, n.p.z) && !app.body(n).unsettled, 20_000, 'arriving in the End');
const hurt = (m: Mob, n: number, by: NetPlayer) => { m.invulnerable = 0; return end().mobs.hurt(m, n, { cause: 'player', player: { id: app.body(by).id, x: 0, z: 0 }, part: 'head' }); };
/** The server's clock, faster than life. */
const hurry = async (ticks: number, done: () => unknown = () => false) => { for (let i = 0; i < ticks && !done(); i++) { room().dimensions.tick(); if (i % 40 === 39) await wait(1); } };
const quiet = () => { for (const r of room().dimensions.all) { r.server.mobs.spawning = false; r.server.mobs.plenty = 0; } };
const safe = () => { for (const n of [a, b]) app.body(n).stats.addEffect('resistance', 1e6, 4); };
const restart = async () => {
  await app.stop();
  await until(() => a.closed && b.closed);
  app = await testApp({ database: join(dir, 'w.db') });
  a = await a.again(app.url); b = await b.again(app.url);
};

beforeAll(async () => {
  app = await testApp({ database: join(dir, 'w.db') });
  [a, b] = await Promise.all(['Edda', 'Finn'].map((n) => NetPlayer.signUp(app.url, n)));
  server = (await a.ask('createServer', { name: 'Ending', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' }, seed: 'ending' })).id;
  await a.join(server, { view: 3 }); await b.join(server, { view: 3 });
  quiet();
}, 40_000);
afterAll(async () => { await app.stop(); rmSync(dir, { recursive: true, force: true }); });

describe('the End for two on a real server', () => {
  it('one walks into the portal and meets the dragon; the other, still above, hears nothing of it', async () => {
    const p = app.body(a);
    room().server.world.setBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), B.END_PORTAL);
    await inEnd(a);
    room().server.world.setBlock(Math.floor(b.p.x), Math.floor(b.p.y), Math.floor(b.p.z), B.AIR);
    expect(Math.hypot(a.p.x - 100.5, a.p.z - 0.5)).toBeLessThan(3);
    quiet(); safe();
    await until(() => bar(a) === 1, 20_000, 'the bar');
    await until(() => dragons().length === 1 && all('end_crystal').length === 10, 5000, 'the dragon and ten crystals');
    dragons()[0].noAi = true;
    expect(b.world.dimension.id).toBe(OVERWORLD.id);
    expect(b.of('boss')).toHaveLength(0);
    expect(a.sees(b)).toBeFalsy();
  }, 40_000);

  it('who comes later finds the fight as it stands: the same health, the same crystals', async () => {
    // A crystal, struck by a real hit.
    const c = all('end_crystal')[0], q = app.body(a);
    end().teleport(q, c.x + 2, c.y, c.z);
    await until(() => a.mobs.has(c.id) && !app.body(a).unsettled, 8000, 'seeing the crystal');
    a.now({ t: 'attack', id: c.id });
    await until(() => c.removed, 3000, 'the crystal breaking');
    await until(() => a.of('explosion').length, 3000, 'its blast');
    expect(fight().crystals()).toBe(9);
    hurt(dragons()[0], 50, a);
    const health = dragons()[0].health;
    room().dimensions.travel(app.body(b), { to: END.id, x: 100.5, y: 50, z: 0.5, reach: 1, arrive: () => ({ x: 100.5, y: 49, z: 0.5 }) });
    await inEnd(b);
    await until(() => bar(b) !== null && bar(a) === bar(b), 5000, 'the same bar');
    expect(bar(b)).toBeCloseTo(health / 200, 2);
    expect(all('end_crystal')).toHaveLength(9);
    expect(dragons()).toHaveLength(1);
  }, 40_000);

  it('goes on when one drops out, and is the same after a restart in the middle of it', async () => {
    const health = dragons()[0].health;
    a.cut();
    await until(() => !end().players.has(a.info.playerId) || end().players.size < 2, 8000, 'being gone');
    expect(dragons()).toHaveLength(1);
    hurt(dragons()[0], 20, b);
    const left = dragons()[0].health;
    expect(left).toBeLessThan(health);
    a = await a.again(app.url);
    await restart();
    await a.join(server, { view: 3 }); await b.join(server, { view: 3 });
    quiet(); safe();
    expect(a.info.dimension).toBe(END.id); expect(b.info.dimension).toBe(END.id);
    await until(() => dragons().length === 1 && bar(a) !== null && bar(a) === bar(b), 20_000, 'the fight again');
    dragons()[0].noAi = true;
    expect(dragons()[0].health).toBeCloseTo(left, 0);
    expect(all('end_crystal')).toHaveLength(9);
  }, 60_000);

  it('is slain once, whoever strikes last: one egg, one gateway, its experience once', async () => {
    const m = dragons()[0];
    m.noAi = false; m.x = 0.5; m.z = 0.5; m.y = 100;
    for (const n of [a, b]) { app.body(n).inventory.slots.fill(null); end().teleport(app.body(n), 100.5, 49, 0.5); }
    // Both at the same moment, and once more for good measure.
    for (const n of [a, b, a, b]) hurt(m, 500, n);
    let xp = 0;
    const seen = new Set<number>(), count = () => { for (const o of end().entities.orbs.values()) if (!seen.has(o.id)) { seen.add(o.id); xp += o.value; } };
    for (let i = 0; i < 2500 && !fight().slainNow; i++) { room().dimensions.tick(); count(); if (i % 40 === 39) await wait(1); }
    room().dimensions.tick(); count();
    expect(fight().slainNow).toBe(true);
    expect(xp).toBe(12000);
    await until(() => bar(a) === null && bar(b) === null, 5000, 'the bar going');
    const eggs = () => { let n = 0; for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 40; y < 100; y++) if (end().world.getBlock(x, y, z) === B.DRAGON_EGG) n++; return n; };
    const gates = () => { let n = 0; for (let x = -100; x <= 100; x++) for (let z = -100; z <= 100; z++) if (end().world.isLoadedAt(x, z) && end().world.getBlock(x, 75, z) === B.END_GATEWAY) n++; return n; };
    expect([eggs(), gates()]).toEqual([1, 1]);
    await restart();
    await a.join(server, { view: 3 }); await b.join(server, { view: 3 });
    quiet(); safe();
    await wait(1500);
    await hurry(100);
    expect(dragons()).toHaveLength(0);
    expect(fight().save()).toMatchObject({ slain: true, before: true, gates: 1 });
    expect(eggs()).toBe(1);
  }, 60_000);

  it('comes back for four crystals, two from each, also when the server stops halfway; and never twice', async () => {
    const y = end().end!.land.fountain, sides = [[3, 0], [-3, 0], [0, 3], [0, -3]] as const;
    // Above the fountain, out of its portal.
    for (const [n, x, z] of [[a, 3.5, 2.5], [b, -2.5, -2.5]] as const) { const p = app.body(n); p.inventory.slots.fill(null); give(n, 0, 'end_crystal', 2); end().teleport(p, x, y + 2, z); n.now({ t: 'selectSlot', slot: 0 }); }
    await until(() => !app.body(a).unsettled && !app.body(b).unsettled && a.count('blockbound:end_crystal') === 2 && b.count('blockbound:end_crystal') === 2, 8000, 'both at the fountain');
    for (const [i, [x, z]] of sides.entries()) {
      const n = i % 2 ? b : a, before = all('end_crystal').length;
      n.now({ t: 'placeBlock', x, y, z, face: 2 });
      await until(() => all('end_crystal').length > before, 4000, `crystal ${i + 1}`);
    }
    await until(() => fight().returning, 3000, 'the call');
    expect(a.count('blockbound:end_crystal') + b.count('blockbound:end_crystal')).toBe(0);
    await hurry(260);
    expect(fight().returning).toBe(true);
    await restart();
    await a.join(server, { view: 3 }); await b.join(server, { view: 3 });
    quiet(); safe();
    await until(() => fight().returning && end().players.size === 2, 5000, 'the call going on');
    await until(() => room().dimensions.get(END.id)!.chunks.around(0, 0, 6), 20_000, 'the middle');
    await hurry(900, () => dragons().length);
    expect(dragons()).toHaveLength(1);
    expect(fight().slainNow).toBe(false);
    expect(all('end_crystal')).toHaveLength(10);
    dragons()[0].noAi = true;
    await until(() => bar(a) === 1 && bar(b) === 1, 5000, 'the bar for both');
    await hurry(200);
    expect(dragons()).toHaveLength(1);
  }, 90_000);
});
