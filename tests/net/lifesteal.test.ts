import { afterAll, beforeAll, expect, it } from 'vitest';
import { refusal, testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

const two = (...names: string[]) => Promise.all(names.map((n) => NetPlayer.signUp(app.url, n)));
const open = (n: NetPlayer, name: string, rules: Record<string, unknown>) => n.ask('createServer', { name, visibility: 'public', flat: true, rules });
const lines = (n: NetPlayer) => n.notice('system').map((x) => x.text);

/** Face to face, and one blow; `health`: what the other has left before it. */
async function hit(a: NetPlayer, b: NetPlayer, health = 20): Promise<void> {
  const pa = app.body(a), pb = app.body(b), { server } = app.hub.rooms.get(a.info.server.id)!;
  server.teleport(pb, pa.x, pa.y, pa.z + 1.8);
  a.yaw = Math.PI;
  await wait(900); // the arm is ready again, and nobody is still flinching
  // (Only now, and with a sword: Peaceful heals, and on a slow machine once more before the blow lands.)
  pa.inventory.slots[pa.inventory.selected] = { item: 'blockbound:iron_sword', count: 1 };
  pb.stats.health = health;
  a.now({ t: 'attack', id: pb.entityId });
}
async function kill(a: NetPlayer, b: NetPlayer): Promise<void> {
  await hit(a, b, 0.5);
  await until(() => b.stats?.dead, 3000, 'the blow to kill');
}
const rise = async (n: NetPlayer) => { n.now({ t: 'respawn' }); await until(() => !n.stats?.dead, 3000, 'rising again'); };

it('lifesteal: a kill moves a heart, other deaths cost none, 20 is the most, and at none one is out until let back in', async () => {
  const [a, b] = await two('Thief_1', 'Prey_1');
  const s = await open(a, 'Hearts', { mode: 'lifesteal', pvp: false, difficulty: 'peaceful' });
  expect(s.rules).toMatchObject({ mode: 'lifesteal', pvp: true });
  await a.join(s.id); await b.join(s.id);
  await until(() => a.stats && b.stats);
  expect([a.stats!.maxHealth, b.stats!.maxHealth]).toEqual([20, 20]);
  await kill(a, b);
  await until(() => a.stats!.maxHealth === 22, 2000, 'the heart to arrive');
  await rise(b);
  expect([b.stats!.maxHealth, b.stats!.health]).toEqual([18, 18]);
  expect(lines(a)).toContain('You took a heart from Prey_1. You have 11.');
  expect(lines(b)).toContain('Thief_1 took a heart from you. You have 9 left.');
  // Of something else, long after any fight: nothing changes.
  app.body(b).foe = null;
  app.room(s.id).server.damage(app.body(b), 100, 'fall');
  await until(() => b.stats!.dead);
  await rise(b);
  expect([a.stats!.maxHealth, b.stats!.maxHealth]).toEqual([22, 18]);
  // Off a cliff to get away from the thief: that is theirs.
  await hit(a, b);
  await until(() => app.body(b).foe);
  app.room(s.id).server.damage(app.body(b), 100, 'fall');
  // (Each hears of it on a line of their own: b may still think itself alive when a has the heart.)
  await until(() => a.stats!.maxHealth === 24 && b.stats!.dead);
  await rise(b);
  expect(b.stats!.maxHealth).toBe(16);
  // It stays with them, through leaving and coming back.
  await b.leave(); await b.join(s.id);
  await until(() => b.stats);
  expect(app.body(b).stats.hearts).toBe(8);
  // Twenty is the most.
  app.body(a).stats.hearts = 20;
  await kill(a, b);
  await until(() => lines(a).some((l) => l.includes('the most there are')));
  expect(app.body(a).stats.hearts).toBe(20);
  await rise(b);
  // The last one.
  app.body(b).stats.hearts = 1;
  await hit(a, b, 0.5);
  await until(() => b.notice('left').length, 3000, 'being put out');
  expect(b.notice('left')[0]).toMatchObject({ reason: 'banned' });
  expect(await refusal(b.join(s.id))).toBe('banned');
  await a.ask('unban', { id: s.id, username: 'Prey_1' });
  await b.join(s.id);
  expect(app.body(b).stats.hearts).toBe(10);
  // The owner loses their last: they look on, and may set themselves back.
  if (b.stats?.dead) await rise(b);
  app.body(a).stats.hearts = 1;
  await kill(b, a);
  await rise(a);
  await until(() => a.mode === 'spectator', 2000, 'the owner to look on');
  await a.ask('mode', { id: s.id, username: 'Thief_1', mode: 'survival' });
  await until(() => a.mode === 'survival' && a.stats!.maxHealth === 20);
  a.close(); b.close();
}, 60_000);

it('hardcore: one life, then only watching, after coming back too; the owner can bring them back', async () => {
  const [a, b] = await two('Hard_1', 'Hard_2');
  const s = await open(a, 'Once', { mode: 'hardcore', difficulty: 'easy' });
  expect(s.rules).toMatchObject({ mode: 'hardcore', difficulty: 'hard' });
  await a.join(s.id); await b.join(s.id);
  app.room(s.id).server.damage(app.body(b), 100, 'fall');
  await until(() => b.stats?.dead);
  await rise(b);
  await until(() => b.mode === 'spectator');
  await b.leave(); await b.join(s.id);
  expect(b.info.mode).toBe('spectator');
  await a.ask('editServer', { id: s.id, rules: { ...s.rules, keepInventory: true } });
  expect(app.body(b).gameMode).toBe('spectator'); // another rule changes nothing about that
  await a.ask('mode', { id: s.id, username: 'Hard_2', mode: 'survival' });
  await until(() => b.mode === 'survival');
  a.close(); b.close();
}, 40_000);

it('mace limit: told to all, kept through a restart of the room, and changed by the owner', async () => {
  const [a, b] = await two('Smith_1', 'Smith_2');
  const s = await open(a, 'Maces', { mode: 'lifesteal', maces: 1 });
  expect(s.rules.maces).toBe(1);
  await a.join(s.id); await b.join(s.id);
  await until(() => a.stats && b.stats);
  const craft = async (n: NetPlayer) => {
    n.now({ t: 'openInventory' } as never);
    await until(() => app.body(n).menu, 2000, 'the crafting grid');
    const p = app.body(n), m = p.menu!;
    m.slots[1] = { item: 'blockbound:heavy_core', count: 1 }; m.slots[3] = { item: 'blockbound:breeze_rod', count: 1 };
    (m as unknown as { updateResult(): void }).updateResult();
    m.click(100, 0, true);
    return p.inventory.slots.filter((x) => x?.item === 'blockbound:mace').length;
  };
  expect(await craft(a)).toBe(1);
  await until(() => lines(b).includes('Smith_1 made a mace: number 1 of 1. No more can be made here.'), 2000, 'the news');
  expect(await craft(b)).toBe(0);
  await a.leave(); await b.leave();
  await app.hub['shut'](app.room(s.id));
  await b.join(s.id); await until(() => b.stats);
  expect(app.room(s.id).server.maces.made).toBe(1);
  expect(await craft(b)).toBe(0);
  await a.ask('editServer', { id: s.id, rules: { ...s.rules, maces: 2 } });
  await until(() => lines(b).includes('Only 2 maces can be crafted here'), 2000, 'the new rule');
  expect(await craft(b)).toBe(1);
});

it('border: nobody gets past it on foot, by command, as a spectator or underground, and nothing is built beyond', async () => {
  const [a] = await two('Edge_1');
  const s = await open(a, 'Fence', { mode: 'creative', border: 40 });
  expect(s.rules.border).toBe(40);
  await a.join(s.id);
  const room = app.room(s.id), body = () => app.body(a);
  const { y } = body();
  a.world.border = 40;
  room.server.teleport(body(), 38, y, 0.5);
  await until(() => a.p.x === 38);
  a.yaw = -Math.PI / 2; a.input = { forward: 1, sprint: true }; // east
  await wait(1500);
  expect(a.p.x).toBeCloseTo(39.7, 3);
  expect(body().x).toBeCloseTo(39.7, 3);
  // A client that knows of no border is held back by the server alone.
  a.world.border = Infinity;
  for (let i = 0; i < 30; i++) { await wait(50); expect(body().x).toBeLessThan(39.71); }
  a.input = {};
  // Carried past it, at any height.
  for (const [x, h, z] of [[500, y, 0.5], [0.5, y + 150, -3000], [-90, -50, 90]]) {
    room.server.teleport(body(), x, h, z);
    await until(() => Math.abs(body().x) < 40 && Math.abs(body().z) < 40, 2000, 'being put back');
  }
  await a.ask('mode', { id: s.id, username: 'Edge_1', mode: 'survival' });
  room.server.setGameMode(body(), 'spectator');
  room.server.teleport(body(), 80, 100, 80);
  await until(() => Math.abs(body().x) < 40 && Math.abs(body().z) < 40);
  expect(room.server.mayChange(40, 60, 0)).toBe(false);
  expect(room.server.mayChange(39, 60, -40)).toBe(true);
  // The border comes closer: whoever is beyond it now is inside again.
  room.server.setGameMode(body(), 'survival');
  await a.ask('editServer', { id: s.id, rules: { ...s.rules, border: 20 } });
  await until(() => Math.abs(body().x) < 20 && Math.abs(body().z) < 20);
  await a.ask('editServer', { id: s.id, rules: { ...s.rules, border: 0 } });
  expect(room.server.world.border).toBe(Infinity);
  a.close();
}, 40_000);

it('combat logging: leaving a fight is death; a broken line leaves the body standing; after 15 seconds one may go', async () => {
  const [a, b] = await two('Duel_1', 'Duel_2');
  const s = await open(a, 'No running', { mode: 'lifesteal', combatLog: true, difficulty: 'peaceful' });
  await a.join(s.id); await b.join(s.id);
  await until(() => a.stats && b.stats);
  await hit(a, b);
  await until(() => b.notice('combat').length && a.notice('combat').length, 2000, 'both to be told');
  expect(b.notice('combat')[0]).toMatchObject({ seconds: 15, foe: 'Duel_1' });
  expect(lines(b).some((l) => l.startsWith('You are in combat with Duel_1'))).toBe(true);
  // Walks out by the menu.
  await b.leave();
  await until(() => app.body(a).stats.hearts === 11, 2000, 'the heart of who ran');
  await b.join(s.id);
  await until(() => b.stats);
  expect(app.body(b).stats).toMatchObject({ dead: true, hearts: 9 });
  await rise(b);
  // The line breaks: the body stands there, and back in time costs nothing.
  await hit(a, b);
  await until(() => b.notice('combat').at(-1)?.seconds === 15);
  b.cut();
  await wait(500);
  expect(app.room(s.id).seats.has(b.info.playerId)).toBe(true);
  const c = await b.again(app.url);
  await c.join(s.id);
  await until(() => c.stats);
  expect(app.body(c).stats).toMatchObject({ dead: false, hearts: 9 });
  expect(c.notice('combat').at(-1)!.seconds).toBeGreaterThan(5);
  // Not back in time: it dies there.
  await hit(a, c);
  await until(() => c.notice('combat').at(-1)?.seconds === 15);
  c.cut();
  await until(() => !app.room(s.id).seats.has(c.info.playerId), 18_000, 'the body to fall');
  expect(app.body(a).stats.hearts).toBe(12);
  const d = await c.again(app.url);
  await d.join(s.id);
  await until(() => d.stats);
  expect(app.body(d).stats).toMatchObject({ dead: true, hearts: 8 });
  await rise(d);
  // Waits it out, and goes in peace.
  await hit(a, d);
  await until(() => d.notice('combat').at(-1)?.seconds === 15);
  await until(() => d.notice('combat').at(-1)?.seconds === 0, 17_000, 'the fight to be over');
  await d.leave(); await d.join(s.id);
  await until(() => d.stats);
  expect(app.body(d).stats).toMatchObject({ dead: false, hearts: 8 });
  a.close(); d.close();
}, 90_000);

it('elytra not allowed in combat: wings shut at a blow, stay shut for 45 seconds after the last one, and rejoining does not open them', async () => {
  const [a, b] = await two('Wing_1', 'Wing_2');
  const s = await open(a, 'No wings', { mode: 'survival', pvp: true, elytraCombat: false, difficulty: 'peaceful' });
  expect(s.rules).toMatchObject({ elytraCombat: false });
  await a.join(s.id); await b.join(s.id);
  await until(() => a.stats && b.stats);
  const room = app.room(s.id), wear = (n: NetPlayer) => { app.body(n).inventory.armor[1] = { item: 'blockbound:elytra', count: 1 }; }, may = (n: NetPlayer) => { const p = app.body(n), was = p.onGround; p.onGround = false; const r = room.server.mayGlide(p); p.onGround = was; return r; };
  wear(a); wear(b);
  expect([may(a), may(b)]).toEqual([true, true]);
  await hit(a, b);
  await until(() => a.notice('wings').length && b.notice('wings').length, 2000, 'both to be told');
  expect(b.notice('wings')[0].seconds).toBe(45);
  expect(lines(b)).toContain('No elytra in combat, nor for 30 seconds after it.');
  expect([may(a), may(b)]).toEqual([false, false]);
  // (Combat logging is another rule, and off here.)
  expect(b.notice('combat')).toHaveLength(0);
  // Out and in again: still shut.
  await b.leave(); await b.join(s.id);
  await until(() => b.stats);
  expect(may(b)).toBe(false);
  expect(b.notice('wings').at(-1)!.seconds).toBeGreaterThan(20);
  // The time is up.
  for (const c of (room as unknown as { clipped: Map<string, { until: number }> }).clipped.values()) c.until = room.server.tickCount + 20;
  await until(() => a.notice('wings').at(-1)!.seconds === 0 && b.notice('wings').at(-1)!.seconds === 0, 4000, 'the wings to open');
  expect([may(a), may(b)]).toEqual([true, true]);
  // Allowed again by the owner in the middle of a fight: at once.
  await hit(a, b);
  await until(() => !may(b));
  await a.ask('editServer', { id: s.id, rules: { ...s.rules, elytraCombat: true } });
  await until(() => may(b), 2000, 'the rule to be gone');
  await hit(a, b);
  await wait(300);
  expect(may(b)).toBe(true);
  a.close(); b.close();
}, 40_000);
