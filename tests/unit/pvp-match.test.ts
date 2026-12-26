import { describe, expect, it, vi } from 'vitest';
import { ARENAS, CEILING, FLOOR, RADIUS, STARTS, inside, type ArenaId } from '../../src/pvp/arena';
import { ARMORS, DEFAULT_LAYOUT, DEFAULT_SETUP, PIECES, PRESETS, TIERS, cleanLayout, cleanSetup, giveKit, kitArmor, kitExtras, kitPieces } from '../../src/pvp/kit';
import { COUNTDOWN_TICKS, OVER_TICKS } from '../../src/pvp/match';
import { Inventory, OFFHAND_SLOT } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import * as B from '../../src/world/blocks';
import type { World } from '../../src/world/World';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { arenaWorld, duel, idle, seeded } from './duel';

/** The PvP arena and its rounds: no way out, nothing lasting, and every round starting from the same place. */

vi.setConfig({ testTimeout: 40_000 });

const solid = (id: number) => !Number.isNaN(B.COLLISION[id * 6]);

/** Every block of a world, for comparing it with itself later. */
function blocks(w: World): number[] {
  const out: number[] = [];
  for (let x = -26; x <= 26; x++) for (let z = -26; z <= 26; z++) for (let y = FLOOR - 4; y <= CEILING; y++) out.push(w.getBlock(x, y, z));
  return out;
}
const differences = (a: number[], b: number[]) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
const EVERYTHING = PRESETS.find((p) => p.name === 'Everything')!.gear;

describe.each(ARENAS)('the %s arena', (id: ArenaId) => {
  it('is sealed: whatever can be reached from the start lies inside the wall', () => {
    const w = arenaWorld(id), seen = new Set<string>(), queue: [number, number, number][] = [[0, FLOOR, 12]];
    let far = 0, top = 0, low = Infinity;
    while (queue.length) {
      const [x, y, z] = queue.pop()!, k = `${x},${y},${z}`;
      if (seen.has(k) || solid(w.getBlock(x, y, z))) continue;
      seen.add(k);
      far = Math.max(far, Math.hypot(x, z)); top = Math.max(top, y); low = Math.min(low, y);
      if (seen.size > 400_000) break;
      // Diagonal gaps count as ways through as well.
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const dz of [-1, 0, 1]) if (dx || dy || dz) queue.push([x + dx, y + dy, z + dz]);
    }
    expect(seen.size).toBeGreaterThan(20_000);
    expect(far).toBeLessThanOrEqual(RADIUS + 0.01);
    expect(top).toBeLessThan(CEILING);
    expect(CEILING - FLOOR).toBeGreaterThanOrEqual(100); // (room for a wind burst)
    expect(low).toBe(FLOOR);
  });

  it('gives both fighters a clear place to start, facing one another', () => {
    const w = arenaWorld(id);
    for (const s of STARTS) {
      for (const dy of [0, 1, 2]) expect(w.getBlock(Math.floor(s.x), s.y + dy, Math.floor(s.z))).toBe(B.AIR);
      expect(solid(w.getBlock(Math.floor(s.x), s.y - 1, Math.floor(s.z)))).toBe(true);
      expect(-Math.cos(s.yaw) * -s.z).toBeGreaterThan(10);
    }
  });

  it('holds a player running, jumping and climbing on things at the wall all the way round', () => {
    const w = arenaWorld(id);
    let worst = 0;
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, s = createPhysicsState(0.5, FLOOR, 12.5);
      for (let t = 0; t < 160; t++) {
        tickPhysics(s, { forward: 1, strafe: t % 40 < 20 ? 1 : -1, jump: true, descend: false, sprint: true, sneak: false, yaw: a + Math.sin(t * 0.05) * 0.6 }, w);
        worst = Math.max(worst, Math.hypot(s.x, s.z));
        expect(s.y).toBeGreaterThanOrEqual(FLOOR - 0.01);
      }
    }
    expect(worst).toBeLessThan(RADIUS + 1.5);
  });
});

describe('kits', () => {
  it('offers only things that exist, and every one that does', () => {
    for (const sword of TIERS) for (const p of Object.values(kitPieces({ ...DEFAULT_SETUP, ...EVERYTHING, sword, axe: sword }))) expect(getItem(p!.item), p!.item).toBeTruthy();
    for (const armor of ARMORS) expect(kitArmor({ ...DEFAULT_SETUP, armor }).filter(Boolean).length).toBe(armor === 'none' ? 0 : armor === 'turtle' ? 1 : 4);
  });

  it('lays things out as asked, each in a slot of its own', () => {
    const ALL = { ...DEFAULT_SETUP, ...EVERYTHING, strengths: 3, speeds: 1, fires: 1 } as const;
    const inv = new Inventory();
    giveKit(inv, ALL, cleanLayout({ sword: 4, shield: 0, food: OFFHAND_SLOT, axe: 4, bow: 99 }));
    expect(inv.slots[4]!.item).toBe('blockbound:diamond_sword');
    expect(inv.slots[0]!.item).toBe('blockbound:shield');
    expect(inv.offhand).toEqual({ item: 'blockbound:golden_apple', count: 16 });
    expect([...inv.slots, inv.offhand].filter(Boolean).length).toBe(PIECES.length + kitExtras(ALL).length);
    expect(inv.selected).toBe(4);
  });

  it('puts right a stored setup that no longer makes sense', () => {
    expect(cleanSetup({ armor: 'emerald', rounds: 4, webs: 16, level: 'expert' })).toEqual({ ...DEFAULT_SETUP, webs: 16, level: 'expert' });
    expect(cleanSetup(null)).toEqual(DEFAULT_SETUP);
    expect(cleanLayout('x')).toEqual(DEFAULT_LAYOUT);
  });
});

/** A match between two players who do nothing by themselves. */
function still(setup = {}) {
  const d = duel({ ...EVERYTHING, rounds: 3, ...setup }, idle, idle);
  const kill = (c: typeof d.a) => { c.player.stats.invulnerable = 0; d.server.damage(c.player, 1000, 'fall'); };
  return { ...d, kill, phase: () => d.match.state.phase, begin: () => d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight') };
}

describe('a match', () => {
  it('counts down with nobody able to move, act or be hurt', () => {
    const d = still();
    const x = d.a.player.x, z = d.a.player.z;
    d.run(10);
    expect(d.phase()).toBe('countdown');
    d.server.handle('a', { t: 'move', x: x + 3, y: FLOOR, z, yaw: 0, pitch: 0, onGround: true, flying: false });
    expect(d.a.player.x).toBe(x);
    d.server.handle('a', { t: 'placeBlock', x: 0, y: FLOOR - 1, z: 10, face: 2 });
    expect(d.match.changes).toBe(0);
    d.kill(d.a);
    expect(d.a.player.stats.health).toBe(20);
    d.begin();
    expect(d.phase()).toBe('fight');
  });

  it('gives both the same kit, and all of it again every round', () => {
    const d = still();
    d.begin();
    expect(d.a.player.inventory.snapshot()).toEqual(d.b.player.inventory.snapshot());
    const fresh = d.a.player.inventory.snapshot(), p = d.a.player;
    p.inventory.slots[3] = null;
    p.inventory.slots[0]!.damage = 900;
    p.inventory.armor[1]!.damage = 40;
    p.inventory.offhand = null;
    p.stats.food = 3;
    p.stats.fire = 100;
    d.server.setCooldown(p, 'blockbound:shield', 100);
    d.kill(d.b);
    d.run(2);
    expect(d.phase()).toBe('over');
    expect(d.match.state.score).toEqual({ a: 1, b: 0 });
    d.run(OVER_TICKS + 1);
    expect(d.phase()).toBe('countdown');
    expect(p.inventory.snapshot()).toEqual(fresh);
    expect(d.b.player.inventory.snapshot()).toEqual(fresh);
    for (const c of [d.a, d.b]) {
      expect(c.player.stats).toMatchObject({ health: 20, food: 20, fire: 0, dead: false, absorption: 0 });
      expect(c.player.cooldowns.size).toBe(0);
      expect(c.dead).toBe(false);
    }
  });

  it('lets nobody carry things over in a crafting grid', () => {
    const d = still();
    d.begin();
    const p = d.a.player, fresh = p.inventory.snapshot();
    d.server.handle('a', { t: 'openInventory' });
    d.server.handle('a', { t: 'inventoryClick', slot: DEFAULT_LAYOUT.food, button: 0, shift: false });
    d.server.handle('a', { t: 'inventoryClick', slot: 100, button: 0, shift: false });
    d.kill(d.b);
    d.run(OVER_TICKS + 3);
    expect(p.menu).toBeNull();
    expect(p.inventory.snapshot()).toEqual(fresh);
    expect([...d.server.entities.all()].length).toBe(0);
  });

  it('changes ends each round', () => {
    const d = still();
    d.begin();
    const first = d.a.player.z;
    d.kill(d.b);
    d.run(OVER_TICKS + 3);
    expect(Math.sign(d.a.player.z)).toBe(-Math.sign(first));
  });

  it.each([1, 3, 5, 10] as const)('is won by the first to %i', (rounds) => {
    const d = still({ rounds });
    let won = 0;
    for (let i = 0; i < 30 && d.phase() !== 'done'; i++) {
      d.run(COUNTDOWN_TICKS + OVER_TICKS + 5, () => d.phase() === 'fight');
      // The other takes one in three.
      if (i % 3 === 1) d.kill(d.a); else { d.kill(d.b); won++; }
      d.run(1);
    }
    expect(d.match.state).toMatchObject({ phase: 'done', winner: 'a' });
    expect(d.match.state.score.a).toBe(rounds);
    expect(won).toBe(rounds);
    d.run(200);
    expect(d.phase()).toBe('done');
    d.match.start();
    expect(d.match.state).toMatchObject({ phase: 'countdown', round: 1, score: { a: 0, b: 0 } });
    expect(d.a.player.stats.health).toBe(20);
  });

  it('plays a round again when both fall together', () => {
    const d = still();
    d.begin();
    d.kill(d.a);
    d.kill(d.b);
    d.run(1);
    expect(d.match.state).toMatchObject({ phase: 'over', winner: null, score: { a: 0, b: 0 } });
  });

  it('gives a timed round to whoever has more health left', () => {
    const d = still({ minutes: 2 });
    d.begin();
    d.server.damage(d.a.player, 4, 'fall');
    d.a.player.stats.food = 10; // no healing meanwhile
    d.run(2400);
    expect(d.match.state).toMatchObject({ phase: 'over', winner: 'b', message: 'Time is up' });
  });

  it('lets nobody respawn into a round', () => {
    const d = still();
    d.begin();
    d.kill(d.a);
    d.server.handle('a', { t: 'respawn' });
    expect(d.a.player.stats.dead).toBe(true);
  });
});

describe('what is done to the arena', () => {
  it.each(ARENAS)('is undone for the next round: water, lava, fire, webs and arrows in the %s', (arena) => {
    const d = still({ arena }), w = d.world, before = blocks(w), rand = seeded(9);
    d.begin();
    // Both throw everything they have at the place, from all over it.
    const use = (item: string) => { const s = d.a.player.inventory.slots; const i = s.findIndex((x) => x?.item === `blockbound:${item}`); if (i >= 0) d.server.handle('a', { t: 'selectSlot', slot: i }); return i >= 0; };
    for (let i = 0; i < 90; i++) {
      const a = rand() * Math.PI * 2, r = rand() * (RADIUS - 1), x = Math.sin(a) * r, z = Math.cos(a) * r;
      const p = d.a.player, item = ['cobweb', 'flint_and_steel', 'water_bucket', 'lava_bucket'][i % 4];
      if (solid(w.getBlock(Math.floor(x), FLOOR, Math.floor(z)))) continue;
      d.server.teleport(p, x, FLOOR, z);
      p.inventory.slots[5] = { item: 'blockbound:water_bucket', count: 1 };
      p.inventory.slots[6] = { item: 'blockbound:lava_bucket', count: 1 };
      p.stats.reset();
      if (!use(item)) continue;
      const yaw = rand() * 6.28, pitch = -0.4 - rand();
      p.yaw = yaw; p.pitch = pitch;
      if (item.endsWith('bucket')) d.server.handle('a', { t: 'useItem', yaw, pitch });
      else {
        const px = Math.floor(x + Math.sin(yaw) * -1.5), pz = Math.floor(z - Math.cos(yaw) * 1.5);
        d.server.handle('a', { t: 'placeBlock', x: px, y: FLOOR - 1, z: pz, face: 2 });
      }
      d.server.tick();
    }
    d.run(300);
    const during = blocks(w);
    expect(differences(before, during)).toBeGreaterThan(60);
    // Water and lava ran, but not over the wall.
    for (let x = -26; x <= 26; x++) for (let z = -26; z <= 26; z++) if (Math.hypot(x, z) > RADIUS) for (let y = FLOOR; y < CEILING; y++) expect(B.FLUID_KIND[w.getBlock(x, y, z)]).toBe(0);
    // Nothing of the arena itself burnt, washed away or was replaced.
    let i = 0, lost = 0;
    for (let x = -26; x <= 26; x++) for (let z = -26; z <= 26; z++) for (let y = FLOOR - 4; y <= CEILING; y++, i++) if (before[i] !== B.AIR && during[i] !== before[i]) lost++;
    expect(lost).toBe(0);
    d.server.damage(d.b.player, 1000, 'fall');
    d.run(OVER_TICKS + 3);
    expect(d.phase()).toBe('countdown');
    expect(differences(before, blocks(w))).toBe(0);
    // And nothing left over comes back to life later.
    d.run(COUNTDOWN_TICKS + 400);
    expect(differences(before, blocks(w))).toBe(0);
    expect([...d.server.entities.all()].length).toBe(0);
  });

  it('is limited to one\'s own things: the arena cannot be dug, a web can', () => {
    const d = still({ arena: 'glade' });
    d.begin();
    const p = d.a.player;
    const floor = [0, FLOOR - 1, 10] as const, was = d.world.getBlock(...floor);
    p.gameMode = 'creative'; // breaks at a touch, so only the rules are in the way
    d.server.handle('a', { t: 'breakBlock', x: floor[0], y: floor[1], z: floor[2] });
    expect(d.world.getBlock(...floor)).toBe(was);
    p.gameMode = 'survival';
    d.server.handle('a', { t: 'selectSlot', slot: DEFAULT_LAYOUT.webs });
    d.server.handle('a', { t: 'placeBlock', x: 0, y: FLOOR - 1, z: 10, face: 2 });
    expect(d.world.getBlock(0, FLOOR, 10)).toBe(B.COBWEB);
    expect(d.match.mayBreak(0, FLOOR, 10)).toBe(true);
    expect(d.match.mayBreak(0, FLOOR - 1, 10)).toBe(false);
  });

  it('nothing can be put on or beyond the wall', () => {
    expect(inside(RADIUS + 1, FLOOR, 0)).toBe(false);
    expect(inside(0, FLOOR + 20, 0)).toBe(false);
    expect(inside(0, FLOOR - 1, 0)).toBe(false);
    expect(inside(0, FLOOR, 0)).toBe(true);
  });

  it('time and weather stand still', () => {
    const d = still(), day = d.server.sim.time.day;
    d.run(300);
    expect(d.server.sim.time.day).toBe(day);
    expect(d.server.mobs.count).toBe(0);
  });
});
