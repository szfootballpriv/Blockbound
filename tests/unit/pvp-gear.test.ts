import { describe, expect, it, vi } from 'vitest';
import { SKILLS } from '../../src/bot/skill';
import { bowAim } from '../../src/bot/Brain';
import { BOT_LEVELS, DEFAULT_LAYOUT, DEFAULT_SETUP, PIECES, PRESETS, cleanLayout, cleanSetup, giveKit, kitPieces, placed, type BotLevel, type MatchSetup } from '../../src/pvp/kit';
import { FLOOR } from '../../src/pvp/arena';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { Inventory } from '../../src/inventory/Inventory';
import type { BotClient, Player } from '../../src/bot/BotClient';
import * as B from '../../src/world/blocks';
import { duel, idle, seeded } from './duel';

/** Crossbows and snowballs in the arena: the kit, and what the bot makes of them. */

vi.setConfig({ testTimeout: 40_000 });

const gear = (name: string) => PRESETS.find((p) => p.name === name)!.gear;
const XB = 'blockbound:crossbow';

function fight(level: BotLevel, setup: Partial<MatchSetup>, other: Player = idle, seed = 3) {
  const d = duel({ arena: 'ruins', rounds: 1, ...setup }, other, level, seed);
  d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
  const put = (c: BotClient, x: number, z: number, yaw = 0) => { d.server.teleport(c.player, x, FLOOR, z, yaw); };
  /** What hits the one who is not the bot, by cause. */
  const struck: Record<string, number> = {};
  const strike = d.server.strike.bind(d.server);
  d.server.strike = (p, amount, cause, ...rest) => { const r = strike(p, amount, cause, ...rest); if (p === d.a.player) struck[cause] = (struck[cause] ?? 0) + 1; return r; };
  return { ...d, bot: d.b, brain: d.brainB, foe: d.a, put, struck };
}
/** Its inventory was changed behind its back: tell it. */
const mark = (d: { server: unknown }, c: BotClient) => (d.server as { markInv(p: unknown): void }).markInv(c.player);
const facingBot: Player = { play(me) { const r = [...me.rivals.values()][0]; if (r) me.yaw = Math.atan2(-(r.x - me.physics.x), -(r.z - me.physics.z)); } };

describe('the kit', () => {
  it('has crossbows, snowballs, and arrows for either weapon', () => {
    const p = kitPieces({ ...DEFAULT_SETUP, crossbow: true, arrows: 32, snowballs: 16 });
    expect(p.crossbow).toEqual({ item: XB, count: 1 });
    expect(p.arrows!.count).toBe(32);
    expect(p.snowballs).toEqual({ item: 'blockbound:snowball', count: 16 });
    expect(p.bow).toBeUndefined();
    expect(kitPieces(DEFAULT_SETUP).arrows).toBeUndefined();
    expect(cleanSetup({ crossbow: true, snowballs: 8 })).toMatchObject({ crossbow: true, snowballs: 8 });
    // A setup stored before there were any.
    expect(cleanSetup({ bow: true })).toMatchObject({ bow: true, crossbow: false, snowballs: 0 });
    expect(PRESETS.map((x) => x.name)).toContain('Crossbow');
  });

  it('keeps an older layout, and brings the snowballs down into the hotbar when there is room', () => {
    const old = { sword: 8, axe: 0, bow: 1, food: 2, webs: 3, water: 4, lava: 5, flint: 6, arrows: 9, shield: 40 };
    const l = cleanLayout(old);
    expect(l).toMatchObject(old);
    expect(new Set(Object.values(l)).size).toBe(PIECES.length);
    const p = kitPieces({ ...DEFAULT_SETUP, ...gear('Crossbow') });
    expect(placed(p, DEFAULT_LAYOUT).snowballs).toBe(7);
    expect(placed(p, { ...DEFAULT_LAYOUT, snowballs: 20 }).snowballs).toBe(20); // put there on purpose
    // Everything at once fills the hotbar: then they wait above it.
    expect(placed(kitPieces({ ...DEFAULT_SETUP, ...gear('Everything') }), DEFAULT_LAYOUT).snowballs).toBe(10);
    const inv = new Inventory();
    giveKit(inv, { ...DEFAULT_SETUP, ...gear('Crossbow') }, DEFAULT_LAYOUT);
    expect(inv.slots[7]!.item).toBe('blockbound:snowball');
    expect(inv.slots[8]!.item).toBe(XB);
  });

  it('is given out new every round: nothing stays loaded, thrown or worn, and no arrows are left lying', () => {
    const d = duel({ ...gear('Crossbow'), rounds: 3 }, idle, idle);
    d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
    Object.assign(d.a.player.inventory.slots[8]!, { loaded: 'arrow', damage: 9 });
    d.server.handle('a', { t: 'selectSlot', slot: 8 });
    d.server.handle('a', { t: 'useItem', yaw: 1, pitch: 0.3 });
    d.server.handle('a', { t: 'selectSlot', slot: 7 });
    d.server.handle('a', { t: 'useItem', yaw: 1, pitch: 0.3 });
    d.run(3);
    d.server.damage(d.b.player, 1000, 'fall');
    d.run(400, () => d.match.state.round === 2 && d.match.state.phase === 'fight');
    expect(d.server.entities.arrows.size + d.server.entities.thrown.size).toBe(0);
    expect(d.a.player.inventory.slots[8]).toEqual({ item: XB, count: 1 });
    expect(d.a.player.inventory.slots[7]!.count).toBe(16);
  });
});

describe('the bot with a crossbow', () => {
  it.each(BOT_LEVELS.slice(1))('loads it, shoots it and hits what stands still (%s)', (level) => {
    let loads = 0, bolts = 0, hits = 0;
    for (let n = 0; n < 4; n++) {
      const d = fight(level, { ...gear('Crossbow'), sword: 'none', shield: false, snowballs: 0 }, idle, 50 + n);
      d.run(500, () => d.match.state.phase === 'done');
      loads += d.brain.habits.loads; bolts += d.brain.habits.bolts; hits += d.struck.arrow ?? 0;
    }
    expect(loads).toBeGreaterThanOrEqual(3);
    expect(bolts).toBeGreaterThanOrEqual(3);
    expect(hits / bolts).toBeGreaterThan(0.5);
  });

  it('never shoots faster than anyone can: 25 ticks of drawing for every shot', () => {
    const d = fight('expert', { ...gear('Crossbow'), sword: 'none', shield: false, snowballs: 0, armor: 'diamond' });
    const at: number[] = [];
    const shoot = d.server.entities.spawnArrow.bind(d.server.entities);
    d.server.entities.spawnArrow = (...a) => { at.push(d.server.tickCount); return shoot(...a); };
    d.run(900, () => d.match.state.phase === 'done');
    expect(at.length).toBeGreaterThan(2);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(25);
  });

  it('holds its shot while a shield is up, and takes it when the shield comes down', () => {
    let down = false;
    const d = fight('expert', { ...gear('Crossbow'), sword: 'none', snowballs: 0 }, { play(me) { facingBot.play(me); me.input.use = !down; } });
    d.bot.player.inventory.slots[8]!.loaded = 'arrow';
    mark(d, d.bot);
    d.put(d.foe, 0.5, 7.5); d.put(d.bot, 0.5, -7.5, Math.PI);
    d.run(40);
    expect(d.brain.habits.bolts).toBe(0);
    expect(d.bot.player.inventory.slots[8]!.loaded).toBe('arrow');
    down = true;
    d.run(60, () => d.brain.habits.bolts > 0);
    expect(d.brain.habits.bolts).toBe(1);
  });

  it('goes back to its sword up close', () => {
    const d = fight('hard', { ...gear('Crossbow'), snowballs: 0 });
    d.run(900, () => d.match.state.phase === 'done');
    expect(d.match.state.winner).toBe('b');
    expect(d.brain.habits.bolts).toBeGreaterThan(0);
    expect(d.brain.habits.hits).toBeGreaterThan(0);
  });

  it('puts its shield up against a loaded crossbow pointed at it, but does not stand behind it for good', () => {
    const aimer: Player = { play(me) { facingBot.play(me); me.selectSlot(8); } };
    let up = 0, n = 0, reached = 0;
    for (let k = 0; k < 6; k++) {
      const d = fight('expert', { ...gear('Crossbow'), snowballs: 0 }, aimer, 70 + k);
      d.foe.player.inventory.slots[8]!.loaded = 'arrow';
      mark(d, d.foe);
      d.put(d.foe, 0.5, 8.5); d.put(d.bot, 0.5, -8.5, Math.PI);
      d.run(400, () => { n++; if (d.bot.player.using?.item === 'blockbound:shield') up++; return d.brain.habits.hits > 0; });
      if (d.brain.habits.hits) reached++;
    }
    expect(up).toBeGreaterThan(10);
    expect(up / n).toBeLessThan(0.7);
    expect(reached).toBe(6);
  });
});

describe('the bot with snowballs', () => {
  it('leads them by their slower, flatter flight', () => {
    expect(bowAim(10, 0, 1.5, 0.03).ticks).toBeGreaterThan(6.5);
    expect(bowAim(10, 0, 1.5, 0.03).pitch).toBeGreaterThan(bowAim(10, 0).pitch);
  });

  it('throws them at someone lining up a shot, and hits', () => {
    const aimer: Player = { play(me) { facingBot.play(me); me.selectSlot(8); } };
    let thrown = 0, hit = 0;
    for (let k = 0; k < 10; k++) {
      const d = fight('expert', { ...gear('Crossbow'), sword: 'none', shield: false }, aimer, 90 + k);
      d.foe.player.inventory.slots[8]!.loaded = 'arrow';
      mark(d, d.foe);
      d.bot.player.inventory.slots[8] = null;
      mark(d, d.bot);
      d.put(d.foe, 0.5, 5.5); d.put(d.bot, 0.5, -5.5, Math.PI);
      d.run(80);
      thrown += d.brain.habits.snowballs; hit += d.struck.thrown ?? 0;
      expect(d.foe.player.stats.health).toBeGreaterThan(10); // pushed about, no more (fists aside)
    }
    expect(thrown).toBeGreaterThan(5);
    expect(hit / thrown).toBeGreaterThan(0.6);
  });
});

describe('where the bot puts its feet', () => {
  it('steps out of the way of arrows from afar that it has had time to see (Expert), and Easy does not', () => {
    const hits = (level: BotLevel) => {
      const d = fight(level, { sword: 'none', armor: 'none', shield: false, food: 'none' }, idle, 7), rand = seeded(5);
      let n = 0;
      for (let k = 0; k < 30; k++) {
        d.put(d.foe, 0.5, 15); d.put(d.bot, 0.5, -15, Math.PI); // from 24 blocks on there is time to; closer there is not
        // At any moment of its strafing.
        d.run(10 + Math.floor(rand() * 6));
        const a = d.foe.player, b = d.bot.player, v = d.bot.physics;
        b.stats.health = 20; b.stats.invulnerable = 0;
        // Aimed as well as can be: where it will be if it goes on as it does.
        const t = bowAim(Math.hypot(b.x - a.x, b.z - a.z), 0).ticks, x = b.x + v.vx * t - a.x, z = b.z + v.vz * t - a.z, l = Math.hypot(x, z), aim = bowAim(l, b.y - a.y - 0.52), c = Math.cos(aim.pitch);
        const w = d.server.entities.spawnArrow(a.x, a.y + 1.52, a.z);
        w.owner = a.id;
        w.shoot(x / l * c, Math.sin(aim.pitch), z / l * c, 3, 1, rand); // as unsteady as a player's bow
        d.run(25);
        if (b.stats.health < 20) n++;
      }
      return { n, steps: d.brain.habits.sidesteps };
    };
    const e = hits('expert'), z = hits('easy');
    expect(e.steps).toBeGreaterThan(8);
    expect(z.steps).toBe(0);
    expect(e.n).toBeLessThan(z.n - 3);
  });

  const lavaRows = (d: ReturnType<typeof duel>) => { for (let x = -6; x <= 6; x++) for (const z of [-6, 6]) d.world.setBlock(x, FLOOR, z, B.LAVA); };
  it('works its way round so as not to have lava at its back, and drives the rival into it', () => {
    // With lava three steps behind it: for how long does it stay between that and the rival?
    const before = (footwork: number) => {
      let n = 0;
      for (let k = 0; k < 12; k++) {
        const d = duel({ ...gear('Sword'), arena: 'ruins', rounds: 1 }, idle, { ...SKILLS.hard, footwork }, 300 + k);
        d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
        lavaRows(d);
        d.server.teleport(d.a.player, 0.5, FLOOR, -1, Math.PI); d.server.teleport(d.b.player, 0.5, FLOOR, -3.5, Math.PI);
        d.run(100, () => {
          d.world.ticks.clear();
          const p = d.b.physics, r = d.a.physics, l = Math.max(0.1, Math.hypot(p.x - r.x, p.z - r.z)), ux = (p.x - r.x) / l, uz = (p.z - r.z) / l;
          for (let s = 0.8; s <= 3.2; s += 0.8) if (d.world.getBlock(Math.floor(p.x + ux * s), FLOOR, Math.floor(p.z + uz * s)) === B.LAVA) { n++; break; }
          return d.match.state.phase !== 'fight';
        });
      }
      return n;
    };
    const minding = before(1), not = before(0);
    expect(minding, `${minding} ticks against ${not}`).toBeLessThan(not * 0.75);
  });

  it('does not walk into lava beside its way', () => {
    let burnt = 0;
    for (let k = 0; k < 20; k++) {
      const d = duel({ ...gear('Sword'), arena: 'ruins', rounds: 1 }, SKILLS.hard, SKILLS.hard, 300 + k);
      d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
      lavaRows(d);
      // (Till they meet: after that one is thrown into it by the other.)
      d.run(200, () => { d.world.ticks.clear(); if (d.a.stats.onFire || d.b.stats.onFire) { burnt++; return true; } return Math.hypot(d.a.physics.x - d.b.physics.x, d.a.physics.z - d.b.physics.z) < 3.5; });
    }
    expect(burnt).toBe(0);
  });

  it('keeps low while it loads with nobody in sight, except at Easy', () => {
    const sneaks = (level: BotLevel) => {
      let n = 0;
      for (let k = 0; k < 6; k++) {
        const d = fight(level, { ...gear('Crossbow'), snowballs: 0 }, idle, 20 + k);
        // Shut away behind a wall right across.
        for (let x = -30; x <= 30; x++) for (let y = 0; y < 8; y++) if (d.world.getBlock(x, FLOOR + y, 0) === B.AIR) d.world.setBlock(x, FLOOR + y, 0, B.STONE);
        d.brain.senses.reset();
        d.run(160, () => { if (d.bot.player.sneaking && d.bot.player.using?.item === XB) { n++; return true; } return false; });
      }
      return n;
    };
    expect(sneaks('expert')).toBeGreaterThanOrEqual(5);
    expect(sneaks('easy')).toBe(0);
  });
});

describe('fair play', () => {
  it.each(['Crossbow', 'Everything'])('is never refused by the server, and each level still beats the one below (%s)', (kit) => {
    const refused: string[] = [];
    let won = 0, of = 0;
    for (let i = 1; i < BOT_LEVELS.length; i++) for (let n = 0; n < 4; n++) {
      const d = duel({ ...gear(kit), rounds: 1 }, BOT_LEVELS[i - 1], BOT_LEVELS[i], 700 + n);
      const reject = d.server.reject.bind(d.server);
      d.server.reject = (p, what, why) => { refused.push(`${p.id} ${what}: ${why}`); reject(p, what, why); };
      d.run(8000, () => d.match.state.phase === 'done'); // to the end: some take over 200 seconds
      of++;
      if (d.match.state.winner === 'b') won++;
    }
    expect(refused.filter((r) => /move|attack|not in sight|out of reach/.test(r))).toEqual([]);
    expect(won / of).toBeGreaterThan(0.7);
  });
});
