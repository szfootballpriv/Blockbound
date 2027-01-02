import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import type { ServerMessage } from '../../src/game/protocol';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** What Stage 8.5 added, between two players on one server, over real connections. */
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, server = '';
const Y = 200, room = () => app.room(server), over = () => room().dimensions.get(OVERWORLD.id)!.server;
const S = (item: string, count = 1, more = {}) => ({ item: `blockbound:${item}`, count, ...more });
const give = (n: NetPlayer, slot: number, s: ReturnType<typeof S>) => { const p = app.body(n); p.inventory.slots[slot] = s; p.sent.invDirty = true; };
const signs = (n: NetPlayer) => n.got.filter((m): m is Extract<ServerMessage, { t: 'blockData' }> => m.t === 'blockData' && m.data.kind === 'sign').map((m) => (m.data.kind === 'sign' ? m.data.front.lines : []));

beforeAll(async () => {
  app = await testApp();
  [a, b] = await Promise.all(['Writer', 'Reader'].map((n) => NetPlayer.signUp(app.url, n)));
  await a.ask('profile', { filter: false });
  server = (await a.ask('createServer', { name: 'Between', visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' }, seed: 'between' })).id;
  await a.join(server, { view: 3 }); await b.join(server, { view: 3 });
  for (const r of room().dimensions.all) r.server.mobs.spawning = false;
  const w = over().world, { x: sx, z: sz } = app.body(a), ox = Math.floor(sx), oz = Math.floor(sz);
  for (let z = -8; z <= 8; z++) for (let x = -8; x <= 8; x++) w.setBlock(ox + x, Y - 1, oz + z, B.STONE);
  [a, b].forEach((n, i) => over().teleport(app.body(n), ox + 0.5 + i * 2, Y, oz + 3.5));
  await until(() => a.world.getBlock(ox, Y - 1, oz) === B.STONE && b.world.getBlock(ox, Y - 1, oz) === B.STONE && a.p.y > Y - 1 && b.p.y > Y - 1, 8000, 'the platform');
}, 40_000);
afterAll(() => app.stop());

describe('signs', () => {
  it('show foul words only to those who want to see them, and a pen in filtered hands does not wipe them out', async () => {
    const p = app.body(a), x = Math.floor(p.x), z = Math.floor(p.z) - 2;
    give(a, 0, S('oak_sign')); a.now({ t: 'selectSlot', slot: 0 });
    a.now({ t: 'placeBlock', x, y: Y - 1, z, face: 2 });
    await until(() => a.got.some((m) => m.t === 'editSign'), 3000, 'the pen');
    a.now({ t: 'signText', x, y: Y, z, lines: ['well shit', 'nice day', '', ''] });
    await until(() => signs(a).at(-1)?.[1] === 'nice day' && signs(b).at(-1)?.[1] === 'nice day', 3000, 'the text');
    expect(signs(a).at(-1)![0]).toBe('well shit');
    expect(signs(b).at(-1)![0]).toBe('well ****');
    app.body(b).inventory.slots.fill(null);
    b.now({ t: 'placeBlock', x, y: Y, z, face: 4 });
    const pen = await until(() => b.got.find((m) => m.t === 'editSign'), 3000, 'the other pen');
    expect(pen.t === 'editSign' && pen.lines[0]).toBe('well ****');
    b.now({ t: 'signText', x, y: Y, z, lines: ['well ****', 'fine day', '', ''] });
    await until(() => signs(a).at(-1)?.[1] === 'fine day', 3000, 'the new line');
    expect(signs(a).at(-1)![0]).toBe('well shit');
  });
});

describe('a portal and a cut line', () => {
  it('whoever logs in inside one goes through; whoever had just come out of it stays; nothing is lost or doubled', async () => {
    const main = over(), p = app.body(b), x = Math.floor(p.x) + 1, z = Math.floor(p.z) - 6;
    for (let i = -1; i <= 2; i++) for (let j = -1; j <= 3; j++) if (i < 0 || i > 1 || j < 0 || j > 2) main.world.setBlock(x + i, Y + j, z, B.OBSIDIAN);
    main.portals.light(x, Y, z);
    give(b, 3, S('diamond', 7));
    main.teleport(p, x + 1, Y, z + 0.5);
    await until(() => b.world.getBlock(x, Y, z) === B.NETHER_PORTAL_X && Math.abs(b.p.x - x - 1) < 0.1, 4000, 'standing in it');
    await b.leave(); await wait(300);
    b.got = [];
    await b.join(server, { view: 3 });
    expect(b.info.dimension).toBe(OVERWORLD.id);
    expect(b.got.some((m) => m.t === 'portalRest')).toBe(false);
    await until(() => !b.away && b.world.dimension.id === NETHER.id && !app.body(b).unsettled, 20_000, 'going through without a step');
    // The line is cut as they stand in the other portal.
    const at = { ...b.p };
    await b.leave(); await wait(300);
    await b.join(server, { view: 3 });
    expect(b.info.dimension).toBe(NETHER.id);
    await until(() => b.got.some((m) => m.t === 'portalRest'), 2000, 'being told the portal rests');
    await wait(6000);
    expect(b.world.dimension.id).toBe(NETHER.id);
    expect(Math.hypot(b.p.x - at.x, b.p.z - at.z)).toBeLessThan(0.5);
    const bodies = [...room().dimensions.all].flatMap((r) => [...r.server.players.values()]).filter((q) => q.id === app.body(b).id);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].inventory.slots.filter((s) => s?.item === 'blockbound:diamond').map((s) => s!.count)).toEqual([7]);
  }, 60_000);
});

describe('a superflat world', () => {
  it('can be chosen for a new server: everyone gets the same flat land, and its owner sees which world it is', async () => {
    const c = await NetPlayer.signUp(app.url, 'Flatlander'), d = await NetPlayer.signUp(app.url, 'Visitor');
    const s = await c.ask('createServer', { name: 'Flat land', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'any', flat: true });
    await c.join(s.id, { view: 3 }); await d.join(s.id, { view: 3 });
    for (const n of [c, d]) {
      const x = Math.floor(n.p.x), z = Math.floor(n.p.z);
      await until(() => n.world.getBlock(x, -61, z) === B.GRASS_BLOCK, 8000, 'the grass');
      expect([-64, -63, -62, -61, -60].map((y) => n.world.getBlock(x, y, z))).toEqual([B.BEDROCK, B.DIRT, B.DIRT, B.GRASS_BLOCK, B.AIR]);
      expect(app.body(n).y).toBeCloseTo(-60, 1);
    }
    const mine = await c.ask('worlds');
    expect(mine).toMatchObject([{ kind: 'flat' }]);
    expect((await a.ask('worlds'))[0].kind).toBeUndefined();
    c.close?.(); d.close?.();
  }, 40_000);
});
