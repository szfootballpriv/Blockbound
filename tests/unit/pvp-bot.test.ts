import { describe, expect, it, vi } from 'vitest';
import { bowAim, type Habits } from '../../src/bot/Brain';
import { SKILLS } from '../../src/bot/skill';
import { BOT_LEVELS, PRESETS, type BotLevel, type MatchSetup } from '../../src/pvp/kit';
import { FLOOR } from '../../src/pvp/arena';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import type { BotClient, Player } from '../../src/bot/BotClient';
import * as B from '../../src/world/blocks';
import { duel, idle, swinger } from './duel';

/** The PvP bot: what it knows, what it can do, what it does, and how the levels differ. */

// Whole fights take a while on a busy machine.
vi.setConfig({ testTimeout: 40_000 });

const gear = (name: string) => PRESETS.find((p) => p.name === name)!.gear;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A fight about to begin, the bot (b) against someone who does as told. */
function fight(level: BotLevel, setup: Partial<MatchSetup> = gear('Sword'), other: Player = idle, seed = 3) {
  const d = duel({ arena: 'ruins', rounds: 1, ...setup }, other, level, seed);
  const go = () => d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
  /** Put someone somewhere, looking some way. */
  const put = (c: BotClient, x: number, z: number, yaw = 0) => { d.server.teleport(c.player, x, FLOOR, z, yaw); };
  return { ...d, bot: d.b, brain: d.brainB, foe: d.a, go, put };
}

describe('what the bot knows', () => {
  it('does not know of a rival behind its back or behind a wall', () => {
    const d = fight('expert');
    d.go();
    d.brain.senses.reset();
    // Looking away, and quiet: nothing to go by.
    d.put(d.bot, 0.5, 5.5, 0);
    d.put(d.foe, 0.5, 9.5, 0);
    const rival = [...d.bot.rivals.values()][0];
    Object.assign(rival, { x: 0.5, y: FLOOR, z: 9.5 });
    expect(d.brain.senses.sees(d.bot, rival)).toBe(false);
    d.bot.yaw = Math.PI;
    expect(d.brain.senses.sees(d.bot, rival)).toBe(true);
    for (let x = -3; x <= 3; x++) for (let y = 0; y < 3; y++) d.world.setBlock(x, FLOOR + y, 7, B.STONE);
    expect(d.brain.senses.sees(d.bot, rival)).toBe(false);
  });

  it.each(BOT_LEVELS)('learns of things only after its reaction time (%s)', (level) => {
    const d = fight(level, { ...gear('Sword') });
    d.go();
    d.brain.senses.reset();
    const rival = [...d.bot.rivals.values()][0], s = d.brain.senses;
    // Turned towards a rival that has just come into view.
    let told = -1;
    const from = d.bot.ticks;
    d.bot.yaw = Math.atan2(-(rival.x - d.bot.physics.x), -(rival.z - d.bot.physics.z));
    for (let t = 0; t < 20 && told < 0; t++) { d.bot.ticks++; s.look(d.bot, rival); if (s.belief(d.bot.ticks)) told = d.bot.ticks - from - 1; }
    expect(told).toBe(SKILLS[level].reaction);
    expect(told).toBeGreaterThanOrEqual(4); // 200 ms: about the best a person does
  });

  it('goes to look where it last saw a rival who hid, and finds them', () => {
    const d = fight('hard', gear('Sword'), idle);
    d.go();
    d.run(8);
    // Behind a wall across the middle, off to one side.
    for (let x = -6; x <= 6; x++) for (let y = 0; y < 3; y++) d.world.setBlock(x, FLOOR + y, 3, B.STONE);
    d.put(d.foe, 0.5, 6.5);
    const took = d.run(600, () => d.brain.habits.hits > 0);
    expect(took).toBeLessThan(600);
    expect(d.brain.nav.searches).toBeGreaterThan(0);
  });
});

describe('what the bot is held to', () => {
  it.each(BOT_LEVELS)('turns its view no faster than its wrist allows (%s)', (level) => {
    const d = duel({ ...gear('Everything'), rounds: 1 }, 'expert', level, 5);
    d.run(COUNTDOWN_TICKS + 1);
    let most = 0, yaw = d.b.yaw, pitch = d.b.pitch, x = d.b.physics.x, z = d.b.physics.z, jump = 0;
    d.run(900, () => {
      const p = d.b.physics;
      most = Math.max(most, Math.hypot(wrap(d.b.yaw - yaw), d.b.pitch - pitch) * 180 / Math.PI);
      jump = Math.max(jump, Math.hypot(p.x - x, p.z - z));
      yaw = d.b.yaw; pitch = d.b.pitch; x = p.x; z = p.z;
      return d.match.state.phase !== 'fight';
    });
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(SKILLS[level].turn + 0.01);
    // And it walks everywhere: no steps longer than a sprint jump or a hard knock.
    expect(jump).toBeLessThan(1);
  });

  it('is never refused by the server: every move and every hit is one a player could make', () => {
    const d = duel({ ...gear('Everything'), rounds: 1 }, 'expert', 'hard', 8);
    const refused: string[] = [];
    const reject = d.server.reject.bind(d.server);
    d.server.reject = (p, what, why) => { refused.push(`${p.id} ${what}: ${why}`); reject(p, what, why); };
    d.run(1500, () => d.match.state.phase === 'done');
    expect(refused.filter((r) => /move|attack|not in sight|out of reach/.test(r))).toEqual([]);
  });

  it('cannot hit through a wall', () => {
    const d = fight('expert');
    d.go();
    d.put(d.foe, 0.5, 5.5);
    d.put(d.bot, 0.5, 3.0, Math.PI);
    // Shut in together with a wall between them.
    for (let x = -30; x <= 30; x++) for (let y = 0; y < 12; y++) if (d.world.getBlock(x, FLOOR + y, 4) === B.AIR) d.world.setBlock(x, FLOOR + y, 4, B.STONE);
    d.run(300);
    expect(d.foe.player.stats.health).toBe(20);
  });

  it.each(BOT_LEVELS)('has a player\'s health, armor, damage and kit (%s)', (level) => {
    const d = fight(level);
    d.go();
    expect(d.bot.player.inventory.snapshot()).toEqual(d.foe.player.inventory.snapshot());
    expect(d.bot.player.stats.health).toBe(20);
    // A plain hit from each takes the same from the other.
    const lost = [[d.bot, d.foe], [d.foe, d.bot]].map(([by, to]) => {
      by.player.attackTicker = 100; by.player.sprinting = false; by.player.onGround = true; by.player.stats.fallDistance = 0; to.player.stats.invulnerable = 0; to.player.stats.health = 20;
      d.put(by, 0.5, 0.5); d.put(to, 0.5, -1.5);
      by.player.yaw = 0;
      d.server.attackEntity(by.player, to.player.entityId);
      return 20 - to.player.stats.health;
    });
    expect(lost[0]).toBeGreaterThan(1);
    expect(lost[0]).toBeCloseTo(lost[1], 5);
  });
});

/** Habits shown over a few rounds of two bots of a level. */
function habits(level: BotLevel, kit: string, rounds: number, seed = 40): Habits & { rounds: number } {
  const sum: Record<string, number> = {};
  for (let n = 0; n < rounds; n++) {
    const d = duel({ ...gear(kit), rounds: 1, arena: (['colosseum', 'glade', 'ruins'] as const)[n % 3] }, level, level, seed + n);
    d.run(3000, () => d.match.state.phase === 'done');
    for (const br of [d.brainA, d.brainB]) for (const [k, v] of Object.entries(br.habits)) sum[k] = (sum[k] ?? 0) + v;
  }
  return { ...(sum as unknown as Habits), rounds };
}

describe('how the bot fights', () => {
  it('finds a rival standing still and beats them with full-strength, running and critical hits', () => {
    let crits = 0, sprints = 0;
    for (let n = 0; n < 4; n++) {
      const d = fight('hard', gear('Sword'), idle, 3 + n);
      d.go();
      const start = d.server.tickCount;
      const event = d.server.playerSync.event.bind(d.server.playerSync);
      d.server.playerSync.event = (p, e) => { if (e === 'crit' && p === d.foe.player) crits++; event(p, e); };
      d.run(1200, () => d.match.state.phase === 'done');
      expect(d.match.state.winner).toBe('b');
      expect(d.server.tickCount - start).toBeLessThan(700);
      sprints += d.brain.habits.sprintHits;
    }
    expect(sprints).toBeGreaterThan(8);
    expect(crits).toBeGreaterThan(2);
  });

  it('shows the habits of a good player at Expert and hardly any at Easy', () => {
    const e = habits('expert', 'Axe & Shield', 5), z = habits('easy', 'Axe & Shield', 5);
    for (const k of ['wTaps', 'sTaps', 'critTries', 'shields', 'dodges', 'axeSwaps', 'strafeTurns'] as const) expect(e[k], k).toBeGreaterThan(0);
    expect(z.wTaps + z.sTaps + z.jumpResets + z.axeSwaps + z.dodges).toBe(0);
    expect(e.critTries / e.hits).toBeGreaterThan(2 * z.critTries / z.hits);
  });

  it('jumps into blows it sees coming', () => {
    expect(habits('expert', 'Sword', 5).jumpResets).toBeGreaterThan(3);
  });

  it('puts its shield up against a blow that is due, and takes it down to strike', () => {
    const taken = (level: BotLevel) => {
      let up = 0, blocked = 0, hits = 0, dealt = 0;
      for (let n = 0; n < 12; n++) {
        const d = fight(level, { ...gear('Axe & Shield'), axe: 'none' }, swinger(), 12 + n);
        const strike = d.server.strike.bind(d.server);
        d.server.strike = (...a) => { const r = strike(...a); if (a[0] === d.bot.player) { if (r.blocked) blocked++; else if (r.dealt > 0) hits++; } return r; };
        d.run(3000, () => { if (d.bot.player.using?.item === 'blockbound:shield') up++; return d.match.state.phase === 'done'; });
        dealt += d.match.tally.b.hits;
      }
      return { up, blocked, hits, dealt };
    };
    const e = taken('expert'), z = taken('easy');
    expect(e.up).toBeGreaterThan(40);
    expect(e.blocked).toBeGreaterThan(24);
    expect(e.dealt).toBeGreaterThan(40);
    expect(e.blocked / (e.blocked + e.hits)).toBeGreaterThan(z.blocked / Math.max(1, z.blocked + z.hits));
  });

  it('takes its axe to a shield held up, then goes back to the sword', () => {
    // Someone who hides behind a shield, always facing the bot.
    const turtle: Player = { play(me) { const r = [...me.rivals.values()][0]; if (r) me.yaw = Math.atan2(-(r.x - me.physics.x), -(r.z - me.physics.z)); me.input.use = true; } };
    const d = fight('expert', gear('Axe & Shield'), turtle);
    d.go();
    let disabled = -1, sword = false;
    d.run(500, () => {
      if (disabled < 0 && d.foe.player.cooldowns.has('blockbound:shield')) disabled = d.server.tickCount;
      if (disabled > 0 && d.bot.inventory.slots[d.bot.inventory.selected]?.item === 'blockbound:diamond_sword' && d.brain.habits.hits > 2) sword = true;
      return sword;
    });
    expect(disabled).toBeGreaterThan(0);
    expect(sword).toBe(true);
    expect(d.brain.habits.axeSwaps).toBeGreaterThan(0);
  });

  it('fights with the better weapon of those it has', () => {
    for (const [sword, axe, want] of [['diamond', 'diamond', 'diamond_sword'], ['wooden', 'diamond', 'diamond_axe'], ['none', 'stone', 'stone_axe']] as const) {
      const d = fight('normal', { ...gear('Sword'), sword, axe });
      d.go();
      expect(d.bot.inventory.slots[d.brain.weapon(d.bot, false)]!.item).toBe(`blockbound:${want}`);
    }
    // And with its fists when there is nothing.
    const d = fight('normal', { ...gear('Sword'), sword: 'none', armor: 'none' });
    d.run(3000, () => d.match.state.phase === 'done');
    expect(d.match.state.winner).toBe('b');
  });

  it('gets away and eats when it is hurt', () => {
    const d = fight('hard', { ...gear('UHC'), webs: 0, water: false, lava: false, bow: false }, idle);
    d.go();
    d.bot.player.stats.health = 6;
    d.run(200, () => d.bot.player.stats.absorption > 0);
    expect(d.bot.player.stats.absorption).toBeGreaterThan(0);
    expect(d.brain.habits.meals).toBeGreaterThan(0);
    expect(d.bot.player.inventory.slots.find((s) => s?.item === 'blockbound:golden_apple')!.count).toBeLessThan(10);
  });

  it('shoots from afar and hits what stands still', () => {
    let shots = 0, hit = 0;
    for (let n = 0; n < 4; n++) {
      const d = fight('hard', { ...gear('Archer'), shield: false, armor: 'none', sword: 'none' }, idle, 30 + n);
      d.go();
      const strike = d.server.strike.bind(d.server);
      d.server.strike = (...a) => { if (a[2] === 'arrow') hit++; return strike(...a); };
      d.run(300, () => d.match.state.phase === 'done');
      shots += d.brain.habits.shots;
    }
    expect(shots).toBeGreaterThan(5);
    expect(hit / shots).toBeGreaterThan(0.5);
  });

  it('leads an arrow by its drop', () => {
    expect(bowAim(5, 0).pitch).toBeLessThan(bowAim(25, 0).pitch);
    expect(bowAim(25, 0).pitch).toBeGreaterThan(0.05);
    expect(bowAim(20, 0).ticks).toBeGreaterThan(6);
  });

  it.each([['webs', 3], ['lavas', 2], ['fires', 2], ['waters', 1]] as const)('makes use of %s', (what, times) => {
    // Round after round until it has been seen often enough.
    let seen = 0;
    for (let n = 0; n < 12 && seen < times; n++) {
      const d = duel({ ...gear('Everything'), rounds: 1, arena: (['colosseum', 'glade', 'ruins'] as const)[n % 3] }, 'expert', 'expert', 40 + n);
      const count = () => d.brainA.habits[what] + d.brainB.habits[what];
      d.run(1500, () => d.match.state.phase === 'done' || seen + count() >= times);
      seen += count();
    }
    expect(seen).toBeGreaterThanOrEqual(times);
  });

  it('cuts its way out of a web', () => {
    const d = fight('normal', gear('UHC'));
    d.go();
    d.put(d.foe, 0.5, 15.5);
    const x = Math.floor(d.bot.physics.x), z = Math.floor(d.bot.physics.z);
    for (const y of [0, 1]) d.world.setBlock(x, FLOOR + y, z, B.COBWEB);
    const took = d.run(200, () => Math.hypot(d.bot.physics.x - x - 0.5, d.bot.physics.z - z - 0.5) > 2);
    expect(took).toBeLessThan(200);
  });

  it('washes webs away when it has water', () => {
    let poured = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const d = fight('expert', gear('UHC'), idle, seed);
      d.go();
      d.put(d.foe, 0.5, 15.5);
      const x = Math.floor(d.bot.physics.x), z = Math.floor(d.bot.physics.z);
      for (const y of [0, 1]) d.world.setBlock(x, FLOOR + y, z, B.COBWEB);
      const webs = () => [0, 1].filter((y) => d.world.getBlock(x, FLOOR + y, z) === B.COBWEB).length;
      expect(d.run(80, () => webs() === 0)).toBeLessThan(80);
      poured += d.brain.habits.waters;
    }
    expect(poured).toBeGreaterThanOrEqual(3); // it does not always think of it
  });

  it('shuts itself in between two webs when hurt, eats where no blow gets through, and washes its way out', () => {
    let shut = 0, washed = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const d = fight('expert', gear('UHC'), swinger(), seed);
      d.go();
      d.put(d.foe, 0.5, 9.5);
      d.put(d.bot, 0.5, 5.5, Math.PI);
      d.brain.senses.reset();
      d.bot.player.stats.health = 7;
      const cell = (y: number) => d.world.getBlock(Math.floor(d.bot.physics.x), FLOOR + y, Math.floor(d.bot.physics.z));
      const both = () => cell(0) === B.COBWEB && cell(1) === B.COBWEB;
      if (d.run(120, both) >= 120) continue;
      shut++;
      expect(d.brain.habits.webs).toBeGreaterThanOrEqual(2);
      // Eight seconds with a sword swinging at it from a step away.
      let least = Infinity, was = d.match.tally.a.hits;
      d.put(d.foe, d.bot.physics.x, d.bot.physics.z + 2);
      d.run(160, () => { least = Math.min(least, d.bot.player.stats.health); return !both(); });
      expect(d.match.tally.a.hits, 'blows landed through the webs').toBe(was);
      expect(d.bot.player.stats.health + d.bot.player.stats.absorption).toBeGreaterThan(9);
      expect(d.brain.habits.meals).toBeGreaterThanOrEqual(1);
      d.run(300, () => cell(0) !== B.COBWEB && cell(1) !== B.COBWEB && d.brain.habits.hits > 0);
      washed += d.brain.habits.waters;
      expect(cell(0)).not.toBe(B.COBWEB);
    }
    expect(shut).toBeGreaterThanOrEqual(3);
    expect(washed).toBeGreaterThanOrEqual(2);
  });

  it('cuts through to a rival who has done the same', () => {
    const d = fight('hard', gear('UHC'));
    d.go();
    d.put(d.foe, 0.5, 9.5);
    d.put(d.bot, 0.5, 5.5, Math.PI);
    for (const y of [0, 1]) d.world.setBlock(0, FLOOR + y, 9, B.COBWEB);
    expect(d.run(400, () => d.match.tally.b.hits > 0)).toBeLessThan(400);
  });

  it('walks round lava and fire in its way', () => {
    const d = fight('normal');
    d.go();
    d.put(d.foe, 0.5, 9.5);
    d.put(d.bot, 0.5, -9.5, Math.PI);
    for (let x = -5; x <= 5; x++) { d.world.setBlock(x, FLOOR, 0, B.LAVA); }
    d.world.ticks.clear();
    let burnt = false;
    const took = d.run(500, () => { d.world.ticks.clear(); burnt ||= d.bot.stats.onFire; return d.brain.habits.hits > 0; });
    expect(took).toBeLessThan(500);
    expect(burnt).toBe(false);
  });

  it('gets round the pillars and rocks of every arena to a rival in any corner', () => {
    for (const arena of ['colosseum', 'glade', 'ruins'] as const) for (const [x, z] of [[15.5, 15.5], [-14.5, 9.5], [15.5, -11.5], [-9.5, -14.5]]) {
      const d = fight('normal', { ...gear('Sword'), arena });
      d.go();
      d.put(d.foe, x, z);
      const took = d.run(700, () => d.match.tally.b.hits > 0);
      expect(took, `${arena} ${x},${z}`).toBeLessThan(700);
    }
  });
});

describe('the four levels', () => {
  it('a plain fighter with a perfect aim beats Easy, and loses to Expert', () => {
    const wins = (level: BotLevel) => {
      let won = 0;
      for (let n = 0; n < 6; n++) {
        const d = duel({ ...gear('Axe & Shield'), axe: 'none', rounds: 1 }, swinger(), level, 60 + n);
        d.run(4000, () => d.match.state.phase === 'done');
        if (d.match.state.winner === 'b') won++;
      }
      return won;
    };
    expect(wins('easy')).toBeLessThanOrEqual(1);
    expect(wins('expert')).toBeGreaterThanOrEqual(5);
  });

  it('each beats the one below, by playing better and nothing else', () => {
    for (let i = 1; i < BOT_LEVELS.length; i++) {
      let won = 0;
      for (let n = 0; n < 6; n++) {
        const d = duel({ ...gear('Sword'), rounds: 1 }, BOT_LEVELS[i - 1], BOT_LEVELS[i], 500 + n);
        d.run(3000, () => d.match.state.phase === 'done');
        if (d.match.state.winner === 'b') won++;
      }
      expect(won, `${BOT_LEVELS[i]} against ${BOT_LEVELS[i - 1]}`).toBeGreaterThanOrEqual(5);
    }
  });

  it('starts every round afresh, for as many rounds as it takes', () => {
    const d = duel({ ...gear('UHC'), rounds: 5 }, 'normal', 'normal', 21);
    d.run(20000, () => d.match.state.phase === 'done');
    const { score, phase, round } = d.match.state;
    expect(phase).toBe('done');
    expect(Math.max(score.a, score.b)).toBe(5);
    expect(round).toBeGreaterThanOrEqual(score.a + score.b);
  });
});
