import { spawn, type ChildProcess } from 'node:child_process';
import { packSkin } from '../../src/skin/pack';
import { SKIN_BYTES, tidySkin } from '../../src/skin/skin';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { OwnProfile, MemberInfo, ServerInfo } from '../../src/net/wire';
import * as B from '../../src/world/blocks';
import { refusal } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

/** The built server as a process of its own, as it is hosted. */
const dir = mkdtempSync(join(tmpdir(), 'bb-'));
const running = new Set<ChildProcess>();
async function start(database: string): Promise<{ url: string; port: number; proc: ChildProcess; end(signal: NodeJS.Signals): Promise<number | null> }> {
  const proc = spawn(process.execPath, ['dist-server/main.js'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', IDLE_SECONDS: '60', SIGNUPS_PER_HOUR: '1000', CONNECTIONS_PER_IP: '100', ...(database.startsWith('postgres') ? { DATABASE_URL: database } : { DATA_FILE: database }) },
  });
  running.add(proc);
  let out = '';
  proc.stdout!.on('data', (d) => { out += d; });
  proc.stderr!.on('data', (d) => { out += d; });
  const port = Number((await until(() => /ready on port (\d+)/.exec(out), 15_000, 'the server to start').catch((e: Error) => { throw new Error(`${e.message}. It said: ${out}`); }))[1]);
  return {
    url: `ws://127.0.0.1:${port}/ws`, port, proc,
    end: (signal) => new Promise((done) => { proc.on('exit', (code) => { running.delete(proc); if (code) console.error(out); done(code); }); proc.kill(signal); }),
  };
}
afterAll(() => { for (const p of running) p.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }); });

const pg = process.env.TEST_DATABASE_URL;
describe.concurrent.each([['SQLite', join(dir, 'world.db')], ...(pg ? [['PostgreSQL', pg]] : [])])('a server process with %s', (_kind, database) => {
  it('keeps accounts, servers, members, worlds and what players carry through a restart, and a crash', async () => {
    const tag = Math.random().toString(36).slice(2, 7);
    let s = await start(database);
    // It says itself where it saves: what a host whose disk does not last must be asked.
    expect(await (await fetch(`http://127.0.0.1:${s.port}/health`)).json()).toMatchObject({ ok: true, saves: _kind === 'PostgreSQL' ? 'database' : 'file' });
    const a = await NetPlayer.signUp(s.url, `Ada_${tag}`), b = await NetPlayer.signUp(s.url, `Bea_${tag}`);
    const info = await a.ask<ServerInfo>('createServer', { name: `Lasting ${tag}`, password: 'open please', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: 'lasting' });
    await a.join(info.id, { view: 3 });
    await b.join(info.id, { view: 3, password: 'open please' });
    await until(() => a.p.onGround && b.p.onGround);
    const X = Math.floor(a.p.x), Z = Math.floor(a.p.z), Y = Math.floor(a.p.y);
    a.now({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:bookshelf', count: 1 } });
    a.now({ t: 'creativeSetSlot', slot: 5, stack: { item: 'blockbound:diamond_pickaxe', count: 1, ench: { efficiency: 3 } } } as never);
    a.now({ t: 'selectSlot', slot: 0 });
    let set: [number, number, number] | null = null;
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 1], [1, 2]]) {
      for (let y = Y + 2; y > Y - 3 && !set; y--) if (a.world.getBlock(X + dx, y, Z + dz) !== B.AIR && a.world.getBlock(X + dx, y + 1, Z + dz) === B.AIR) {
        a.now({ t: 'placeBlock', x: X + dx, y, z: Z + dz, face: 2 });
        const there = () => [a, b].every((n) => n.world.isLoadedAt(X + dx, Z + dz) && n.world.getBlock(X + dx, y + 1, Z + dz) === B.BOOKSHELF);
        for (const end = Date.now() + 1500; !there() && Date.now() < end;) await wait(20);
        if (there()) set = [X + dx, y + 1, Z + dz];
      }
      if (set) break;
    }
    expect(set).not.toBe(null);
    await a.ask('role', { id: info.id, username: b.me.username, role: 'admin' });
    const at = { x: a.p.x, y: a.p.y, z: a.p.z }, skin = packSkin(tidySkin({ px: Uint8Array.from({ length: SKIN_BYTES }, (_, i) => (i % 4 === 3 ? 255 : (i * 7) % 253)), slim: true }));
    const own = (await a.ask<OwnProfile>('skin', { data: skin, slim: true })).outfit.own!;
    // Restarted while both play.
    expect(await s.end('SIGTERM')).toBe(0);
    await until(() => a.closed && b.closed);
    s = await start(database);
    const a2 = await a.again(s.url), b2 = await b.again(s.url);
    await a2.join(info.id, { view: 3 }); await b2.join(info.id, { view: 3 }); // no password asked again
    // (What they carry comes with the first tick after joining.)
    await until(() => a2.world.isLoadedAt(set![0], set![2]) && a2.inventory.slots.some(Boolean));
    expect(a2.world.getBlock(...set!)).toBe(B.BOOKSHELF);
    expect(Math.hypot(a2.info.x - at.x, a2.info.y - at.y, a2.info.z - at.z)).toBeLessThan(0.2);
    expect(a2.inventory.slots[5]).toMatchObject({ item: 'blockbound:diamond_pickaxe', ench: { efficiency: 3 } });
    expect((await a2.ask<MemberInfo[]>('members', { id: info.id })).map((m) => [m.username, m.role])).toEqual(expect.arrayContaining([[a.me.username, 'owner'], [b.me.username, 'admin']]));
    expect(a2.me.outfit.own).toEqual(own);
    expect(await b2.ask('skinOf', { id: own.id })).toEqual({ data: skin, slim: true });
    // The process dies without a word, once something was saved by leaving.
    a2.now({ t: 'creativeSetSlot', slot: 7, stack: { item: 'blockbound:emerald', count: 9 } });
    await wait(200);
    await a2.leave(); await b2.leave();
    await wait(700);
    await s.end('SIGKILL');
    // (Another process has to wait until the dead one's claim on the world has run out.)
    s = await start(database);
    const a3 = await a.again(s.url);
    for (const end = Date.now() + 40_000; ;) { const r = await refusal(a3.join(info.id, { view: 3 })); if (!r) break; if (Date.now() > end) throw new Error(`still ${r}`); await wait(1000); }
    await until(() => a3.world.isLoadedAt(set![0], set![2]) && a3.inventory.slots.some(Boolean));
    expect(a3.inventory.slots[7]).toMatchObject({ item: 'blockbound:emerald', count: 9 });
    expect(a3.world.getBlock(...set!)).toBe(B.BOOKSHELF);
    a3.close();
    await s.end('SIGTERM');
  }, 90_000);
});

describe('bad lines', () => {
  it('a player far away (200 ms, uneven, with stalls) plays without being set back; a cut line is mended by coming back', async () => {
    const s = await start(join(dir, 'far.db')), line = new BadLine(s.port), far = await line.open();
    Object.assign(line, { oneWay: 90, jitter: 25, loss: 0.02, stall: 250 }); // (before the first ping)
    const near = await NetPlayer.signUp(s.url, 'Near_1'), away = await NetPlayer.signUp(far, 'Away_1');
    const info = await near.ask<ServerInfo>('createServer', { name: 'Distances', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'meadow' });
    await near.join(info.id, { view: 3 }); await away.join(info.id, { view: 3 });
    await until(() => near.sees(away) && away.sees(near) && away.p.onGround, 8000);
    const start0 = { x: away.p.x, z: away.p.z };
    const steps: number[] = [];
    let last = { ...near.sees(away)! };
    const watch = setInterval(() => { const o = near.sees(away); if (o) { steps.push(Math.hypot(o.x - last.x, o.z - last.z)); last = { ...o }; } }, 50);
    for (let i = 0; i < 6; i++) { away.yaw = i * 1.1; away.input = { forward: 1, jump: i % 2 === 0, sprint: i % 3 === 0 }; await wait(900); }
    away.input = {};
    clearInterval(watch);
    expect(away.conn.ping).toBeGreaterThan(150);
    expect(away.of('teleport')).toHaveLength(0);
    expect(Math.hypot(away.p.x - start0.x, away.p.z - start0.z) + steps.reduce((n, d) => n + d, 0)).toBeGreaterThan(5);
    expect(Math.max(...steps)).toBeLessThan(1.2); // seen walking, not jumping about
    await until(() => { const o = near.sees(away)!; return Math.hypot(o.x - away.p.x, o.z - away.p.z) < 0.01; }, 4000, 'both to agree where they stand');
    // The line stalls for three seconds, then goes on.
    line.freeze(3000);
    await wait(3600);
    expect(away.conn.up).toBe(true);
    // It breaks. Coming back puts them where they were, once.
    const at = { x: away.p.x, z: away.p.z };
    line.cut();
    await until(() => away.closed);
    await until(() => near.others.size === 0, 5000);
    const back = await away.again(far);
    await back.join(info.id, { view: 3 });
    expect(Math.hypot(back.info.x - at.x, back.info.z - at.z)).toBeLessThan(0.3);
    await until(() => near.others.size === 1);
    near.close(); back.close(); line.close();
    await s.end('SIGTERM');
  }, 60_000);
});
