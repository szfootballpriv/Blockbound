import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as B from '../../src/world/blocks';
import { chunkKey } from '../../src/world/constants';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import { NetherGenerator } from '../../src/world/gen/NetherGenerator';
import type { Chest } from '../../src/server/blockEntities';
import type { Placed } from '../../src/world/gen/nether/structures';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** What a structure holds is made once: shared by all who come, and the same after a restart with players among it. */
const dir = mkdtempSync(join(tmpdir(), 'bb-struct-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
// Only one server at a time may open worlds of a database (server/lease.ts), and restart.test.ts runs beside this: a schema of its own.
const given = process.env.TEST_DATABASE_URL, SCHEMA = 'structures_test';
const pg = given && `${given}${given.includes('?') ? '&' : '?'}options=${encodeURIComponent(`-c search_path=${SCHEMA}`)}`;
beforeAll(async () => { if (!given) return; const c = new Client({ connectionString: given }); await c.connect(); await c.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`); await c.end(); });

describe.each([['SQLite', join(dir, 'w.db')], ...(pg ? [['PostgreSQL', pg]] : [])])('structures on a server with %s', (_kind, database) => {
  it('a chest is looted once, by whoever is first, and stays so; spawners and inhabitants are neither lost nor doubled', async () => {
    const tag = Math.random().toString(36).slice(2, 7);
    let app = await testApp({ database });
    let [a, b] = await Promise.all(['Ann', 'Ben'].map((n) => NetPlayer.signUp(app.url, `${n}_${tag}`)));
    const server = (await a.ask('createServer', { name: `Ruins ${tag}`, visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' }, seed: '777' })).id;
    await a.join(server, { view: 4 }); await b.join(server, { view: 4 });
    const realm = () => app.room(server).dimensions.get(NETHER.id)!, hell = () => realm().server;
    hell().mobs.spawning = app.room(server).server.mobs.spawning = false;
    // The world's own seed says where they stand.
    const gen = new NetherGenerator(app.room(server).meta.seed);
    const find = (test: (p: Placed) => boolean): Placed => { for (let r = 0; r < 8; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { const p = gen.structures.region(x, z); if (Math.max(Math.abs(x), Math.abs(z)) === r && test(p)) return p; } throw new Error('none'); };
    const base = find((p) => p.kind === 'bastion'), door = base.parts[0].door;
    const go = (n: NetPlayer, x: number, y: number, z: number, to: string = NETHER.id) => app.room(server).dimensions.travel(app.body(n), { to, x, y, z, reach: 2, arrive: () => ({ x, y, z }) });
    const there = (n: NetPlayer) => until(() => !n.away && n.world.dimension.id === NETHER.id && n.world.isLoadedAt(n.p.x, n.p.z) && !app.body(n).unsettled, 15_000, 'arriving');
    go(a, door.x + 0.5, 100, door.z + 0.5);
    await there(a);
    const chest = await until(() => [...hell().blockEntities.chests.entries()].find(([, c]) => (c as Chest).items.some(Boolean)), 10_000, 'a chest with something in it');
    const at = chest[0].split(',').map(Number) as [number, number, number];
    // Both stand on it, in a space cut out for them, safe from those who guard it.
    for (let y = 1; y < 4; y++) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) hell().world.setBlock(at[0] + x, at[1] + y, at[2] + z, B.AIR);
    for (const n of [a, b]) app.body(n).stats.addEffect('resistance', 1e6, 4);
    app.room(server).dimensions.travel(app.body(a), { to: OVERWORLD.id, x: 0.5, y: 90, z: 0.5, reach: 1, arrive: () => app.room(server).server.spawn });
    await until(() => !a.away && a.world.dimension.id === OVERWORLD.id && !app.body(a).unsettled, 15_000, 'home');
    for (const n of [a, b]) go(n, at[0] + 0.5, at[1] + 1, at[2] + 0.5);
    await there(a); await there(b);
    for (const m of [...hell().mobs.mobs.values()]) if (Math.hypot(m.x - at[0], m.z - at[2]) < 24) hell().mobs.remove(m);
    const items = () => (hell().blockEntities.chests.get(chest[0]) as Chest).items, count = (l: ({ item: string; count: number } | null)[]) => l.reduce((n, s) => n + (s?.count ?? 0), 0);
    const before = count(items()), slot = items().findIndex(Boolean), first = { ...items()[slot]! };
    a.now({ t: 'placeBlock', x: at[0], y: at[1], z: at[2], face: 2 });
    b.now({ t: 'placeBlock', x: at[0], y: at[1], z: at[2], face: 2 });
    await until(() => app.body(a).menu && app.body(b).menu, 5000, 'both looking into it');
    // Both reach for the same thing at once.
    for (const n of [a, b]) n.now({ t: 'inventoryClick', slot: MENU_SLOT_BASE + slot, button: 0, shift: true });
    await wait(500);
    const got = [a, b].map((n) => count(app.body(n).inventory.slots));
    expect(got[0] + got[1]).toBe(first.count);
    expect(count(items())).toBe(before - first.count);
    // A spawner that will not come to an end of its waiting here.
    const cage: [number, number, number] = [at[0] + 1, at[1] + 1, at[2]];
    hell().world.setBlock(...cage, B.SPAWNER);
    hell().blockEntities.spawners.get(cage.join())!.mob = 'blaze';
    await wait(200);
    hell().mobs.spawn('piglin_brute', door.x + 0.5, 101, door.z + 0.5).persistent = true;
    // (Not the blaze's own, nor an enderman: one that came by and picked up a block stays for good too.)
    // (And only in the land there is now: what comes into sight for the first time later brings striders of its own.)
    const land = new Set([...hell().world.allChunks()].map((c) => chunkKey(c.cx, c.cz))), here = (m: { x: number; z: number }): boolean => land.has(chunkKey(Math.floor(m.x) >> 4, Math.floor(m.z) >> 4));
    const left = structuredClone(items()), folk = () => { const o: Record<string, number> = {}; for (const m of hell().mobs.mobs.values()) if (m.persistent && m.type !== 'blaze' && m.type !== 'enderman' && here(m)) o[m.type] = (o[m.type] ?? 0) + 1; return o; };
    const people = folk(), cells = [...hell().blockEntities.spawners.keys()].sort();
    const old = [a, b];
    await app.stop();
    app = await testApp({ database });
    [a, b] = await Promise.all(old.map((n) => n.again(app.url)));
    await a.join(server, { view: 4 }); await b.join(server, { view: 4 });
    hell().mobs.spawning = app.room(server).server.mobs.spawning = false;
    expect([a.info.dimension, b.info.dimension]).toEqual([NETHER.id, NETHER.id]);
    await there(a); await there(b);
    await until(() => hell().blockEntities.chests.has(chest[0]), 10_000, 'the chest');
    expect(items()).toEqual(left);
    expect([a, b].map((n) => count(app.body(n).inventory.slots))).toEqual(got);
    await until(() => hell().blockEntities.spawners.size >= cells.length, 10_000, 'the spawners');
    expect([...hell().blockEntities.spawners.keys()].sort()).toEqual(cells);
    expect(hell().blockEntities.spawners.get(cage.join())!.mob).toBe('blaze');
    await wait(1500);
    for (const [k, n] of Object.entries(folk())) expect(n, k).toBeLessThanOrEqual(people[k] ?? 0);
    expect(folk().piglin_brute).toBeGreaterThan(0);
    await app.stop();
  }, 90_000);
});
