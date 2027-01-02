import { expect as slowExpect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import type { Room } from '../../server/room';
import type { ItemStack } from '../../src/inventory/Inventory';
import * as B from '../../src/world/blocks';
import { BadLine } from '../net/line';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/**
 * How playing far from the server feels: every single thing one does, with a
 * real key or button, and how long after it the page first shows it. Nothing
 * one does oneself may wait for the server's answer; and what was shown must
 * not go away again and come back.
 */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 10_000 });
/** To the server and back, at least (ms); what shows before SOON has not waited for it. */
const ROUND = Number(process.env.FEEL_ROUND ?? 400), SOON = ROUND * 0.6;
/** Only measure: nothing fails (for the numbers of a version that is not made for it). */
const ONLY = !!process.env.FEEL_ONLY;
let app: OnlineApp, line: BadLine, a: WebPlayer, room: Room, id = '', Y = 0;
const me = () => [...room.server.players.values()].find((x) => x.name === a.name)!;
const it = (item: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${item}`, count, ...more });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await onlineApp();
  line = new BadLine(app.port);
  await line.open();
  a = await WebPlayer.open(`http://127.0.0.1:${line.port}`, 'Far');
  await a.signUp();
  id = (await a.ask('createServer', { name: 'Feel', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal', pvp: true, keepInventory: true }, seed: 'ring', flat: true })).id;
  line.oneWay = ROUND / 2; line.jitter = 15;
  await a.joinByCode(id);
  await a.playing();
  room = app.hub.rooms.get(id)!;
  room.server.mobs.spawning = false; room.server.mobs.plenty = 0;
  for (const m of [...room.server.mobs.mobs.values()]) room.server.mobs.remove(m);
  Y = Math.round(me().y);
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.online.ping), { timeout: 20_000 }).toBeGreaterThan(ROUND * 0.75);
  await a.page.evaluate(() => {
    const g = () => window.__blockbound!.game!;
    const inside = (o: unknown, name: string) => (o as Record<string, Map<number, any>>)[name];
    const h: any = {
      g,
      slot: (i: number) => (i === 40 ? g().inventory.offhand : i >= 36 ? g().inventory.armor![i - 36] : g().inventory.slots[i]) ?? null,
      at: (i: number, item: string, count = 1) => { const s = h.slot(i); return s?.item === `blockbound:${item}` && s.count === count; },
      cursor: (item: string, count: number) => { const c = g().inventory.cursor; return c?.item === `blockbound:${item}` && c.count === count; },
      menu: (i: number, item: string) => g().menu?.slots[i]?.item === `blockbound:${item}`,
      count: (item: string) => g().inventory.slots.reduce((n: number, s: any) => n + (s?.item === `blockbound:${item}` ? s.count : 0), 0),
      items: () => [...inside(g().items, 'items').values()],
      item: (item: string) => h.items().some((r: any) => r.stack.item === `blockbound:${item}` && !r.pickup),
      arrows: () => inside(g().arrows, 'arrows').size,
      block: (x: number, y: number, z: number) => g().world.getBlock(x, y, z),
      open: () => !document.querySelector('[data-testid=inventory-screen]')!.classList.contains('hidden'),
      mobs: () => inside(g().mobs, 'mobs').size,
    };
    (window as any).F = Object.assign(() => h, h);
  });
});
test.afterAll(async () => { await a?.close(); line?.close(); await app?.stop(); });

const times: { what: string; ms: number; flips: number; own: number }[] = [];
/** A key or button, or a question to the page: `() => ...`. */
type Start = 'keydown' | 'mousedown' | 'mouseup' | `() => ${string}`;
/**
 * Do something, and see when it shows: `is` is asked in the page, picture by
 * picture. The clock starts with the key or button itself, or when `from`
 * becomes true; `own` is what the thing takes anyway (a meal's 1.6 s).
 * What is in `ends` goes again by itself (a snowball lands).
 */
async function feel(act: () => Promise<unknown>, shows: Record<string, () => unknown>, o: { from?: Start; own?: number; wait?: number; ends?: string[] } = {}): Promise<void> {
  const from = o.from ?? 'mousedown', key = !from.startsWith('(');
  await a.page.evaluate(`{
    const is = { ${Object.entries(shows).map(([k, f]) => `${JSON.stringify(k)}: ${f}`).join(', ')} };
    const w = window.feel = { t0: 0, at: {}, was: {}, flips: {}, done: false };
    ${key ? `addEventListener('${from}', () => { w.t0 ||= performance.now(); }, { once: true, capture: true });` : `const from = ${from};`}
    const look = () => {
      if (w.done) return;
      const now = performance.now();
      ${key ? '' : 'if (!w.t0 && from()) w.t0 = now;'}
      for (const k in is) { const v = !!is[k](); if (v && w.t0 && w.at[k] === undefined) w.at[k] = now - w.t0; if (w.at[k] !== undefined && v !== w.was[k] && w.was[k] !== undefined && now - w.t0 > w.at[k]) w.flips[k] = (w.flips[k] ?? 0) + 1; w.was[k] = v; }
      requestAnimationFrame(look);
    };
    look();
  }`);
  await act();
  // Until all of it shows, and then as long as the server's word takes to arrive, which must change nothing.
  const own = o.own ?? 0;
  await a.page.waitForFunction((n) => Object.keys((window as any).feel.at).length === n, Object.keys(shows).length, { timeout: (o.wait ?? 4000) + own, polling: 30 }).catch(() => undefined);
  await a.page.waitForTimeout(ROUND + 200);
  const got = await a.page.evaluate(() => { const w = (window as any).feel; w.done = true; return { at: w.at, flips: w.flips, was: w.was }; }) as { at: Record<string, number>; flips: Record<string, number>; was: Record<string, boolean> };
  for (const what of Object.keys(shows)) times.push({ what, ms: got.at[what] === undefined ? Infinity : Math.round(got.at[what] - own), flips: o.ends?.includes(what) ? 0 : got.was[what] ? got.flips[what] ?? 0 : 99, own });
}

/** The things in one's bag, as the server has them, and the page too; at rest at the usual place, with a clear floor. */
async function ready(slots: Record<number, ItemStack>, blocks: [number, number, number, number][] = [], food = 20): Promise<void> {
  const p = me(), s = room.server, w = s.world;
  for (const e of [...s.entities.all()]) s.entities.remove(e as never);
  for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
  const want = new Map(blocks.map(([x, y, z, b]) => [`${x},${y},${z}`, b]));
  for (let z = 1; z <= 10; z++) for (let x = 5; x <= 11; x++) for (let y = Y - 1; y <= Y + 2; y++) { const b = want.get(`${x},${y},${z}`) ?? (y < Y ? B.GRASS_BLOCK : B.AIR); if (w.getBlock(x, y, z) !== b) w.setBlock(x, y, z, b); }
  const list: (ItemStack | null)[] = new Array(36).fill(null);
  for (const [i, st] of Object.entries(slots)) if (Number(i) < 36) list[Number(i)] = st;
  p.inventory.load({ slots: list, offhand: slots[40] ?? null, selected: 0, cursor: null });
  p.stats.food = food; p.stats.health = 20; p.cooldowns.clear();
  p.sent.invDirty = true;
  if (Math.hypot(p.x - 8.5, p.y - Y, p.z - 8.5) > 0.01) s.teleport(p, 8.5, Y, 8.5);
  const same = JSON.stringify(p.inventory.snapshot().slots.map((x) => x && [x.item, x.count]));
  await expect.poll(() => a.page.evaluate(() => { const g = window.__blockbound!.game!; return JSON.stringify(g.inventory.slots.map((x) => x && [x.item, x.count])) + g.state + g.physics.x.toFixed(1) + g.physics.z.toFixed(1) + g.interaction.eating; })).toBe(`${same}playing8.58.5null`);
  await a.page.waitForFunction((list) => list.every(([x, y, z, b]) => window.__blockbound!.game!.world.getBlock(x, y, z) === b), blocks);
  await a.page.waitForTimeout(60);
}
const lock = async () => { await a.page.mouse.move(480, 300); if (await a.page.evaluate(() => !document.pointerLockElement)) { await a.look(0, 60); await a.page.mouse.click(480, 300); await expect.poll(() => a.page.evaluate(() => !!document.pointerLockElement)).toBe(true); await a.page.waitForTimeout(ROUND + 100); } };
const click = (button: 'left' | 'right' = 'left', ms = 40) => a.page.mouse.click(480, 300, { button, delay: ms });
const slot = (i: number) => a.page.locator(`[data-testid=inventory-screen] [data-slot="${i}"]`).first();
/** Towards the ground two steps ahead, and towards the middle of a block standing there. */
const GROUND: [number, number] = [0, -39], BLOCK: [number, number] = [0, -36];
const F = (): any => (window as any).F;

test('one\'s own bag, the grid in it and the recipe book', async () => {
  await ready({ 9: it('oak_log', 8), 10: it('dirt', 32), 11: it('stick', 10) });
  await lock();
  await feel(() => a.page.keyboard.press('e'), { 'Inventory opens': () => F().open(), 'Its crafting grid is there': () => F().g().menu?.kind === 'inventory' && F().open() }, { from: 'keydown' });
  await feel(() => slot(10).click(), { 'Pick a stack up': () => F().cursor('dirt', 32) && !F().slot(10) });
  await feel(() => slot(20).click(), { 'Put it down': () => F().at(20, 'dirt', 32) && !F().g().inventory.cursor });
  await feel(() => slot(20).click({ button: 'right' }), { 'Take half': () => F().cursor('dirt', 16) && F().at(20, 'dirt', 16) });
  await feel(() => slot(21).click(), { 'Put the half down': () => F().at(21, 'dirt', 16) });
  await feel(() => slot(20).click({ modifiers: ['Shift'] }), { 'Shift-click a stack': () => F().at(0, 'dirt', 16) && !F().slot(20) });
  await slot(21).hover();
  await feel(() => a.page.keyboard.press('5'), { 'Number key over a stack': () => F().at(4, 'dirt', 16) && !F().slot(21) }, { from: 'keydown' });
  // Three clicks one after the other, faster than the line.
  await feel(async () => { await slot(9).click(); await slot(101).click({ button: 'right' }); await slot(9).click(); }, { 'A log into the grid': () => F().menu(1, 'oak_log'), 'Planks are offered': () => F().menu(0, 'oak_planks'), 'The other logs back': () => F().at(9, 'oak_log', 7) });
  await feel(() => slot(100).click(), { 'Take the planks': () => F().cursor('oak_planks', 4) });
  await feel(() => slot(22).click(), { 'Put them away': () => F().at(22, 'oak_planks', 4) });
  if (!(await a.page.evaluate(() => !!document.querySelector('.recipe-book:not(.hidden) .recipe-list')?.getClientRects().length))) await a.page.click('[data-testid=recipe-toggle]');
  await a.page.fill('.recipe-search', 'stick');
  await feel(() => a.page.click('[data-recipe="blockbound:stick"], [data-recipe*="stick"]'), { 'A recipe from the book': () => F().menu(0, 'stick') });
  await feel(() => slot(100).click({ modifiers: ['Shift'] }), { 'Shift-click the result': () => F().count('stick') === 14 });
  await a.page.fill('.recipe-search', '');
  await a.page.click('[data-testid=recipe-toggle]');
  await slot(30).hover();
  await feel(() => a.page.keyboard.press('e'), { 'Inventory closes': () => !F().open() && F().g().state === 'playing' }, { from: 'keydown' });
});

test('chest, crafting table and furnace', async () => {
  const chest = B.chestBlock('south', 'single');
  await ready({ 0: it('cobblestone', 10), 9: it('oak_log', 8), 10: it('raw_iron', 5), 11: it('coal', 7) }, [[8, Y, 6, chest]]);
  room.server.blockEntities.chestAt(8, Y, 6)!.items.splice(0, 2, it('diamond', 3), it('bread', 5));
  await lock();
  await a.look(...BLOCK);
  // (A moment's look at it, and what it holds is here.)
  await a.page.waitForTimeout(ROUND + 250);
  await feel(() => click('right'), { 'Chest opens': () => F().open() && F().g().menu?.kind === 'chest', 'What is in it': () => F().menu(0, 'diamond') });
  await feel(() => slot(100).click({ modifiers: ['Shift'] }), { 'Take something out': () => F().count('diamond') === 3 && !F().g().menu.slots[0] });
  await feel(() => slot(9).click({ modifiers: ['Shift'] }), { 'Put something in': () => F().menu(0, 'oak_log') && !F().slot(9) });
  await a.page.keyboard.press('e');
  await a.page.waitForTimeout(ROUND + 200);
  await feel(() => click('right'), { 'The same chest again': () => F().menu(0, 'oak_log') && F().open() });
  await a.page.keyboard.press('e');
  await ready({ 0: it('cobblestone', 10), 9: it('oak_log', 8), 10: it('raw_iron', 5), 11: it('coal', 7) }, [[8, Y, 6, B.CRAFTING_TABLE]]);
  await lock(); await a.look(...BLOCK); await a.page.waitForTimeout(150);
  await feel(() => click('right'), { 'Crafting table opens': () => F().open() && F().g().menu?.kind === 'crafting' });
  await a.page.keyboard.press('e');
  await ready({ 0: it('cobblestone', 10), 9: it('oak_log', 8), 10: it('raw_iron', 5), 11: it('coal', 7) }, [[8, Y, 6, B.FURNACE]]);
  await lock(); await a.look(...BLOCK); await a.page.waitForTimeout(150);
  await feel(() => click('right'), { 'Furnace opens': () => F().open() && F().g().menu?.kind === 'furnace' });
  await feel(() => slot(10).click({ modifiers: ['Shift'] }), { 'Ore into the furnace': () => F().menu(0, 'raw_iron') });
  await feel(() => slot(11).click({ modifiers: ['Shift'] }), { 'Coal into the furnace': () => F().count('coal') === 0 });
  await a.page.keyboard.press('e');
});

test('in the hand: dropping, swapping, wearing, eating, throwing and shooting', async () => {
  await ready({ 0: it('cobblestone', 10), 1: it('iron_chestplate'), 2: it('bread', 3), 3: it('snowball', 8), 4: it('bow'), 5: it('crossbow', 1, { loaded: 'arrow' }), 6: it('ender_pearl', 4), 7: it('arrow', 16) }, [], 10);
  await lock();
  await a.look(0, 0);
  await feel(() => a.page.keyboard.press('q'), { 'Drop one: gone from the hand': () => F().at(0, 'cobblestone', 9), 'Drop one: it falls': () => F().item('cobblestone') }, { from: 'keydown' });
  await feel(() => a.page.keyboard.press('f'), { 'Swap hands': () => F().at(40, 'cobblestone', 9) && !F().slot(0) }, { from: 'keydown' });
  await a.page.keyboard.press('f');
  // (In one and the same tick the slot is changed first and the hands swapped after, as in Java.)
  await a.page.waitForTimeout(100);
  await a.page.keyboard.press('2');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Put on armour': () => F().at(37, 'iron_chestplate') && !F().slot(1) });
  await a.page.keyboard.press('3');
  await a.page.waitForTimeout(100);
  await feel(async () => { await a.page.mouse.down({ button: 'right' }); await a.page.waitForTimeout(1900 + ROUND); await a.page.mouse.up({ button: 'right' }); }, { 'Bread eaten': () => F().at(2, 'bread', 2) }, { own: 1600 });
  await a.page.keyboard.press('4');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Snowball: gone from the hand': () => F().at(3, 'snowball', 7), 'Snowball: it flies': () => F().item('snowball') }, { ends: ['Snowball: it flies'] });
  await a.look(0, -25);
  await a.page.keyboard.press('5');
  await a.page.waitForTimeout(100);
  await feel(async () => { await a.page.mouse.down({ button: 'right' }); await a.page.waitForTimeout(1200); await a.page.mouse.up({ button: 'right' }); }, { 'Bow: the arrow flies': () => F().arrows() > 0, 'Bow: one arrow less': () => F().at(7, 'arrow', 15) }, { from: 'mouseup' });
  for (const e of [...room.server.entities.arrows.values()]) room.server.entities.remove(e);
  await a.page.waitForTimeout(ROUND + 100);
  await a.page.keyboard.press('6');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Crossbow: the arrow flies': () => F().arrows() > 0 });
  await a.page.keyboard.press('7');
  await a.look(0, 5);
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Pearl: gone from the hand': () => F().at(6, 'ender_pearl', 3), 'Pearl: it flies': () => F().item('ender_pearl') }, { ends: ['Pearl: it flies'] });
  await a.page.waitForTimeout(1500);
});

test('on the land: water, tools, fire, planting, doors, building and digging', async () => {
  const wheat = B.WHEAT[2], farm = B.FARMLAND[7];
  await ready({ 0: it('water_bucket'), 1: it('iron_hoe'), 2: it('flint_and_steel'), 3: it('bone_meal', 9), 4: it('iron_axe'), 5: it('iron_shovel'), 6: it('cobblestone', 20), 7: it('oak_door', 2), 8: it('wheat_seeds', 5) });
  await lock();
  await a.look(...GROUND);
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Pour water': `() => F.block(8, ${Y}, 6) === ${B.WATER}` as never, 'An empty bucket in hand': () => F().at(0, 'bucket') });
  await feel(() => click('right'), { 'Take the water up': `() => F.block(8, ${Y}, 6) !== ${B.WATER} && F.at(0, 'water_bucket')` as never });
  await a.page.waitForTimeout(1300);
  // (The water has carried the player along a little: back to the usual place.)
  await ready({ 0: it('water_bucket'), 1: it('iron_hoe'), 2: it('flint_and_steel'), 3: it('bone_meal', 9), 4: it('iron_axe'), 5: it('iron_shovel'), 6: it('cobblestone', 20), 7: it('oak_door', 2), 8: it('wheat_seeds', 5) });
  await a.page.keyboard.press('2');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Hoe the ground': `() => F.block(8, ${Y - 1}, 6) === ${B.FARMLAND[0]}` as never });
  await a.page.keyboard.press('9');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Plant a seed': `() => F.block(8, ${Y}, 6) === ${B.WHEAT[0]} && F.at(8, 'wheat_seeds', 4)` as never });
  await ready({ 0: it('water_bucket'), 1: it('iron_hoe'), 2: it('flint_and_steel'), 3: it('bone_meal', 9), 4: it('iron_axe'), 5: it('iron_shovel'), 6: it('cobblestone', 20), 7: it('oak_door', 2) }, [[8, Y, 6, wheat], [8, Y - 1, 6, farm]]);
  await a.page.keyboard.press('4');
  await a.look(...BLOCK);
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Bone meal: one less': () => F().at(3, 'bone_meal', 8), 'Bone meal: the wheat grows': `() => F.block(8, ${Y}, 6) !== ${wheat}` as never });
  await ready({ 0: it('water_bucket'), 1: it('iron_hoe'), 2: it('flint_and_steel'), 3: it('bone_meal', 9), 4: it('iron_axe'), 5: it('iron_shovel'), 6: it('cobblestone', 20), 7: it('oak_door', 2) }, [[8, Y, 6, B.OAK_LOG]]);
  await a.page.keyboard.press('5');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Strip a log': `() => F.block(8, ${Y}, 6) !== ${B.OAK_LOG} && F.block(8, ${Y}, 6) !== 0` as never });
  await ready({ 2: it('flint_and_steel') });
  await a.look(12, -39);
  await a.page.keyboard.press('3');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Light a fire': `() => [7, 8].some((x) => F.block(x, ${Y}, 6) !== 0)` as never });
  await ready({ 0: it('cobblestone', 20), 1: it('oak_door', 2), 2: it('iron_shovel') });
  await a.look(...GROUND);
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Place a block': `() => F.block(8, ${Y}, 6) === ${B.COBBLESTONE} && F.at(0, 'cobblestone', 19)` as never });
  await ready({ 0: it('cobblestone', 20), 1: it('oak_door', 2), 2: it('iron_shovel') });
  await a.page.keyboard.press('2');
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Place a door': `() => F.block(8, ${Y}, 6) !== 0 && F.at(1, 'oak_door', 1)` as never });
  await a.page.keyboard.press('1');
  await a.look(0, -20);
  await a.page.waitForTimeout(100);
  await feel(async () => { const was = `window.wasDoor = F.block(8, ${Y}, 6)`; await a.page.evaluate(was); await click('right'); }, { 'Open the door': `() => window.wasDoor && F.block(8, ${Y}, 6) !== window.wasDoor` as never });
  // Dig with a shovel, right in front of the feet: what falls out of it, and into the bag.
  // (Between walls: in the open one in six is thrown a step too far to be picked up from here.)
  await ready({ 2: it('iron_shovel') }, [[8, Y, 7, B.DIRT], [8, Y, 6, B.STONE], [7, Y, 7, B.STONE], [9, Y, 7, B.STONE]]);
  await a.page.keyboard.press('3');
  await a.look(0, -40);
  await a.page.waitForTimeout(100);
  await feel(async () => { await a.page.mouse.down(); await a.page.waitForFunction((y) => (window as any).F.block(8, y, 7) === 0, Y); await a.page.mouse.up(); }, { 'What falls out of a dug block': () => F().item('dirt') || F().count('dirt') === 1, 'It is picked up': () => F().count('dirt') === 1 }, { from: `() => F.block(8, ${Y}, 7) === 0` as never });
});

test('animals and boats: getting on', async () => {
  await ready({ 0: it('motor_boat') });
  await lock();
  await a.look(...GROUND);
  await a.page.waitForTimeout(100);
  await feel(() => click('right'), { 'Put a boat down': () => F().mobs() > 0 });
  await ready({});
  const h = room.server.spawnMob('horse', 8.5, Y, 6.3, 0);
  h.noAi = true; h.owner = me().id; h.steed!.temper = 100;
  await a.page.waitForFunction(() => (window as any).F.mobs() > 0);
  await a.look(0, -15);
  await a.page.waitForTimeout(400);
  await feel(() => click('right'), { 'Mount a horse': () => !!F().g().mount });
  await a.page.keyboard.press('Shift');
  await a.page.waitForTimeout(ROUND + 300);
});

test('what it comes to', async () => {
  const rows = times.map((t) => `${t.what.padEnd(34)} ${String(t.ms === Infinity ? 'never' : t.ms).padStart(6)} ms${t.flips === 99 ? '  gone again' : t.flips ? `  back and forth ${t.flips}x` : ''}`);
  console.log(`\nTo the server and back: ${ROUND} ms\n${rows.join('\n')}`);
  if (process.env.FEEL_OUT) writeFileSync(process.env.FEEL_OUT, JSON.stringify(times.map((t) => ({ ...t, ms: t.ms === Infinity ? null : t.ms })), null, 1));
  expect(a.errors).toEqual([]);
  if (ONLY) return;
  // What takes its time wherever one plays: the second and third of three clicks; half a second before what fell can be picked up. And bone meal throws dice, which are the server's.
  const TAKES: Record<string, number> = { 'A log into the grid': 200, 'Planks are offered': 200, 'The other logs back': 400, 'It is picked up': 500, 'Bone meal: the wheat grows': Infinity };
  expect(times.filter((t) => t.ms > SOON + (TAKES[t.what] ?? 0)).map((t) => `${t.what}: ${t.ms}`)).toEqual([]);
  expect(times.filter((t) => t.flips).map((t) => `${t.what}: ${t.flips}`)).toEqual([]);
});
