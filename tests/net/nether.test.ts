import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** The Nether's own things between two players on one server, over real connections. */
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, server = '';
const Y = 60, room = () => app.room(server), hell = () => room().dimensions.get(NETHER.id)!.server;
const S = (item: string, count = 1, more = {}) => ({ item: `blockbound:${item}`, count, ...more });
/** A hall of blackstone high in the Nether, wide enough for a blast. */
const go = (n: NetPlayer, x: number) => room().dimensions.travel(app.body(n), { to: NETHER.id, x, y: Y, z: 0.5, reach: 2, arrive: (t) => {
  if (t.world.getBlock(0, Y - 1, 0) !== B.OBSIDIAN) for (let y = -1; y < 5; y++) for (let z = -6; z <= 6; z++) for (let x = -12; x <= 12; x++) t.world.setBlock(x, Y + y, z, y < 0 ? B.OBSIDIAN : B.AIR);
  return { x, y: Y, z: 0.5 };
} });
const give = (n: NetPlayer, slot: number, s: ReturnType<typeof S>) => { const p = app.body(n); p.inventory.slots[slot] = s; p.sent.invDirty = true; };

beforeAll(async () => {
  app = await testApp();
  [a, b] = await Promise.all(['Smith', 'Watcher'].map((n) => NetPlayer.signUp(app.url, n)));
  server = (await a.ask('createServer', { name: 'Below', visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' }, seed: 'below' })).id;
  await a.join(server, { view: 3 }); await b.join(server, { view: 3 });
  for (const r of room().dimensions.all) r.server.mobs.spawning = false;
  go(a, 0.5); go(b, 9.5);
  for (const n of [a, b]) await until(() => !n.away && n.world.dimension.id === NETHER.id && n.world.isLoadedAt(n.p.x, n.p.z) && !app.body(n).unsettled, 15_000, 'arriving');
  await until(() => a.sees(b) && b.sees(a), 5000, 'both seeing each other');
}, 40_000);
afterAll(() => app.stop());

describe('the Nether for two', () => {
  it('one smithing table: each works on their own things, and netherite is made once', async () => {
    hell().world.setBlock(2, Y, 0, B.blockIdByName('blockbound:smithing_table'));
    give(a, 0, S('netherite_upgrade_smithing_template')); give(a, 1, S('diamond_sword', 1, { ench: { sharpness: 5 } })); give(a, 2, S('netherite_ingot'));
    app.body(b).inventory.slots.fill(null);
    a.now({ t: 'placeBlock', x: 2, y: Y, z: 0, face: 2 });
    await until(() => app.body(a).menu, 3000, 'the table');
    for (const slot of [0, 1, 2]) a.now({ t: 'inventoryClick', slot, button: 0, shift: true });
    // Taken twice in one breath, as a cheat would.
    for (let i = 0; i < 2; i++) a.now({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 3, button: 0, shift: true });
    a.now({ t: 'closeInventory' });
    await until(() => a.inventory.slots.some((s) => s?.item === 'blockbound:netherite_sword'), 3000, 'the sword');
    await wait(300);
    const all = [...app.body(a).inventory.slots, ...app.body(b).inventory.slots, ...[...hell().entities.items.values()].map((e) => e.stack)].filter(Boolean);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ item: 'blockbound:netherite_sword', count: 1, ench: { sharpness: 5 } });
  });
  it('a bed blows up for both, and takes the same blocks from both worlds', async () => {
    const wool = B.blockIdByName('blockbound:white_wool');
    for (let z = -2; z <= 2; z++) hell().world.setBlock(4, Y + 1, z, wool);
    hell().world.setBlock(-3, Y, 0, wool);
    await until(() => b.world.getBlock(4, Y + 1, 0) === wool && a.world.getBlock(4, Y + 1, 0) === wool, 3000, 'the wool');
    app.body(a).stats.addEffect('resistance', 1e6, 4); app.body(b).stats.addEffect('resistance', 1e6, 4);
    app.body(a).inventory.slots.fill(null);
    give(a, 0, S('white_bed')); a.now({ t: 'selectSlot', slot: 0 });
    a.now({ t: 'placeBlock', x: 1, y: Y - 1, z: 3, face: 2 }); // (nothing in the way of seeing it)
    const bed = await until(() => { for (let x = 1; x < 7; x++) for (let z = -3; z < 4; z++) if (b.world.isLoadedAt(x, z) && B.BLOCKS[b.world.getBlock(x, Y, z)].bedPart) return [x, z]; return null; }, 3000, 'the bed');
    a.now({ t: 'placeBlock', x: bed[0], y: Y, z: bed[1], face: 2 });
    await until(() => [a, b].every((n) => n.got.some((m) => m.t === 'explosion')), 3000, 'the blast');
    await wait(500);
    expect(b.world.getBlock(4, Y + 1, 0)).not.toBe(wool);
    // (Lava the blast let loose may be on its way to them yet.)
    const differ = () => { for (let y = Y - 1; y < Y + 5; y++) for (let z = -6; z <= 6; z++) for (let x = -12; x <= 12; x++) { const id = hell().world.getBlock(x, y, z); if (a.world.getBlock(x, y, z) !== id || b.world.getBlock(x, y, z) !== id) return `${x},${y},${z}`; } return ''; };
    await until(() => !differ(), 3000, 'the worlds to agree');
    expect(app.body(a).spawnPoint).toBeNull();
  });
  it('an anchor brings back only who set it; the other wakes where the world begins', async () => {
    const at: [number, number, number] = [-3, Y, 0];
    hell().world.setBlock(...at, B.RESPAWN_ANCHORS[1]);
    give(a, 0, S('dirt'));
    a.now({ t: 'placeBlock', x: at[0], y: at[1], z: at[2], face: 2 });
    await until(() => app.body(a).spawnPoint, 3000, 'the anchor being theirs');
    for (const n of [a, b]) { app.body(n).stats.effects.clear(); hell().damage(app.body(n), 1000, 'outOfWorld'); }
    await until(() => [a, b].every((n) => (n.stats?.health ?? 1) <= 0), 4000, 'both dying');
    for (const n of [a, b]) n.now({ t: 'respawn' });
    await until(() => !b.away && b.world.dimension.id === OVERWORLD.id && !app.body(b).unsettled, 15_000, 'waking above');
    await until(() => (app.body(a).stats.health ?? 0) > 0 && !app.body(a).unsettled, 5000, 'waking at the anchor');
    expect(a.world.dimension.id).toBe(NETHER.id);
    expect(Math.hypot(app.body(a).x - at[0], app.body(a).z - at[2])).toBeLessThan(4);
    expect(hell().world.getBlock(...at)).toBe(B.RESPAWN_ANCHORS[0]);
    expect(a.sees(b)).toBeFalsy(); expect(b.sees(a)).toBeFalsy();
  }, 30_000);
});
