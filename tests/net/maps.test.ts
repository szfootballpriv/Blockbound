import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAP_SIZE, unpackPixels, type MapMark, type MapView } from '../../src/game/maps';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** Maps on a server: everybody with the same one sees the same picture, and a restart loses nothing of it. */
const dir = mkdtempSync(join(tmpdir(), 'bb-maps-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
// (A schema of its own: see structures.test.ts.)
const given = process.env.TEST_DATABASE_URL, SCHEMA = 'maps_test';
const pg = given && `${given}${given.includes('?') ? '&' : '?'}options=${encodeURIComponent(`-c search_path=${SCHEMA}`)}`;
beforeAll(async () => { if (!given) return; const c = new Client({ connectionString: given }); await c.connect(); await c.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`); await c.end(); });

/** What somebody has been shown of a map so far. */
function seen(n: NetPlayer, id: number): { px: Uint8Array; marks: MapMark[]; patches: number } {
  const px = new Uint8Array(MAP_SIZE * MAP_SIZE);
  let marks: MapMark[] = [], patches = 0;
  for (const m of n.got as ({ t: string } & MapView)[]) if (m.t === 'map' && m.id === id) {
    marks = m.marks;
    if (!m.patch) continue;
    const { x, z, w, h } = m.patch, part = unpackPixels(m.patch.px, w * h)!;
    for (let j = 0; j < h; j++) px.set(part.subarray(j * w, j * w + w), (z + j) * MAP_SIZE + x);
    patches++;
  }
  return { px, marks, patches };
}
const drawn = (px: Uint8Array) => px.reduce((n, v) => n + (v ? 1 : 0), 0);

describe.each([['SQLite', join(dir, 'w.db')], ...(pg ? [['PostgreSQL', pg]] : [])])('maps on a server with %s', (_kind, database) => {
  it('two hold the same map and see the same, each other on it as well, and find it so after a restart; one that leads somewhere still does', async () => {
    const tag = Math.random().toString(36).slice(2, 7);
    let app = await testApp({ database });
    let [a, b] = await Promise.all(['Ann', 'Ben'].map((n) => NetPlayer.signUp(app.url, `${n}_${tag}`)));
    const server = (await a.ask('createServer', { name: `Charts ${tag}`, visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: '777' })).id;
    await a.join(server, { view: 4 }); await b.join(server, { view: 4 });
    const maps = () => app.room(server).server.maps;
    a.now({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:map', count: 1 } });
    a.now({ t: 'selectSlot', slot: 0 });
    await wait(150);
    a.now({ t: 'useItem', yaw: 0, pitch: 0 });
    const held = await until(() => app.body(a).inventory.slots.find((s) => s?.map), 5000, 'a map begun');
    const { id } = held.map!;
    // Ben has one of the same number, and a map to a treasure beside it.
    const give = (n: NetPlayer) => { const { inventory } = app.body(n); inventory.slots[0] = { item: 'blockbound:filled_map', count: 1, map: { id } }; app.room(server).server.markInv(app.body(n)); };
    give(a); give(b);
    const lead = maps().chart('treasure', a.p.x, a.p.z)!, X = lead.map!.id;
    app.body(b).inventory.offhand = lead;
    await until(() => drawn(seen(a, id).px) > 3000 && drawn(seen(b, id).px) > 3000, 20_000, 'the land drawn on both');
    await until(() => seen(b, id).marks.length === 2, 5000, 'both of them on it');
    expect(seen(b, id).marks.map((m) => m.k).sort()).toEqual(['other', 'you']);
    await until(() => seen(b, X).marks.some((m) => m.k === 'cross'), 30_000, 'the treasure found');
    const cross = seen(b, X).marks.find((m) => m.k === 'cross')!;
    await wait(1500);
    const before = maps().get(id)!, was = before.px.slice(), made = maps().made, old = [a, b];
    await app.stop();
    app = await testApp({ database });
    [a, b] = await Promise.all(old.map((n) => n.again(app.url)));
    await a.join(server, { view: 4 }); await b.join(server, { view: 4 });
    expect(maps().made).toBe(made);
    await until(() => seen(a, id).patches > 0 && seen(b, id).patches > 0 && seen(b, X).patches > 0, 10_000, 'the maps out of the store');
    const now = seen(b, id).px;
    let lost = 0;
    for (let i = 0; i < was.length; i++) if (was[i] && !now[i]) lost++;
    expect(lost).toBe(0);
    expect(drawn(seen(a, id).px)).toBeGreaterThanOrEqual(drawn(was));
    expect(seen(b, X).marks.find((m) => m.k === 'cross')).toEqual(cross);
    // The next one is a new one, not one of those there are.
    expect(maps().start('blockbound:overworld', 0, 0).map!.id).toBe(made);
    await app.stop();
  }, 90_000);
});
