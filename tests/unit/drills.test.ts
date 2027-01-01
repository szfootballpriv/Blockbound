import { describe, expect, it, vi } from 'vitest';
import { BotClient, type Player } from '../../src/bot/BotClient';
import { ShieldDummy } from '../../src/bot/ShieldDummy';
import { SHIELD_DELAY_TICKS } from '../../src/inventory/items';
import { CEILING, FLOOR, RADIUS, STARTS } from '../../src/pvp/arena';
import { DEFAULT_LAYOUT, DEFAULT_SETUP, type MatchSetup } from '../../src/pvp/kit';
import { DEFAULT_DRILL, DRILL_KINDS, DROP, SHIELD_REST, SLAM_WITHIN, Training, cleanDrill, drillSetup, scenario, type Drill, type DrillKind } from '../../src/pvp/training';
import { GameServer } from '../../src/server/GameServer';
import { arenaWorld, idle, seeded } from './duel';

/** Mace scenarios, stun slams and the bot that cannot die. */

vi.setConfig({ testTimeout: 60_000 });

function train(kind: DrillKind, who: Player = idle, seed = 3, own: MatchSetup = DEFAULT_SETUP) {
  const drill: Drill = { ...DEFAULT_DRILL, kind }, setup = drillSetup(drill, own);
  const world = arenaWorld(drill.arena), server = new GameServer(world, { seed, spawn: STARTS[0], difficulty: 'normal' });
  const you = new BotClient(server, 'you', 'You', who, STARTS[0]), bot = new BotClient(server, 'bot', 'Bot', new ShieldDummy(drill, world), STARTS[1], true);
  const match = new Training(server, setup, { you: DEFAULT_LAYOUT, bot: DEFAULT_LAYOUT }, ['you', 'bot'], kind);
  match.start();
  const step = () => { server.tick(); match.tick(); you.tick(); bot.tick(); };
  const hold = (item: string) => { you.player.inventory.selected = you.player.inventory.slots.findIndex((s) => s?.item === `blockbound:${item}`); };
  const hit = (item: string, fell = 0) => { hold(item); you.player.attackTicker = 100; you.player.stats.fallDistance = fell; server.handle('you', { t: 'attack', id: bot.player.entityId }); };
  return { server, match, you, bot, step, hit, covers: () => (bot.player.using?.ticks ?? -1) >= SHIELD_DELAY_TICKS, run(n: number, until: () => boolean = () => false): number { let i = 0; for (; i < n && !until(); i++) step(); return i; } };
}
/** Steers at the bot with the keys everyone has, and swings when it is in reach. */
const pilot = (): Player => ({
  play(me) {
    const r = [...me.rivals.values()][0], p = me.physics;
    if (!r) return;
    const dx = r.x - p.x, dz = r.z - p.z, flat = Math.hypot(dx, dz);
    me.yaw = Math.atan2(-dx, -dz);
    me.pitch = Math.atan2(r.y + 0.9 - me.eyeY, Math.max(0.05, flat));
    me.input.forward = flat > 1.2 ? 1 : 0;
    me.input.sprint = flat > 1.2;
    if (me.interaction.entityTarget && p.vy < 0 && me.interaction.attackStrength(0.5) >= 1) me.input.press('attack');
  },
});

describe('the settings', () => {
  it('knows every kind, and a stored one without any is with a shield', () => {
    for (const kind of DRILL_KINDS) expect(cleanDrill({ ...DEFAULT_DRILL, kind }).kind ?? 'shield').toBe(kind);
    expect(cleanDrill({ kind: 'swimming' })).toEqual(DEFAULT_DRILL);
  });
  it('the immortal bot has the kit the player made', () => {
    const t = train('immortal', idle, 1, { ...DEFAULT_SETUP, armor: 'golden', sword: 'stone', winds: 16, teams: '2v2', rounds: 5, minutes: 5 });
    for (const p of [t.you.player, t.bot.player]) { expect(p.inventory.armor[1]?.item).toBe('blockbound:golden_chestplate'); expect(p.inventory.slots.some((s) => s?.item === 'blockbound:stone_sword')).toBe(true); }
  });
});

describe('mace scenarios', () => {
  it('come from every side, inside the arena, and near enough to be reached', () => {
    const rand = seeded(9), sides = new Set<number>(), ahead = new Set<boolean>();
    for (let i = 0; i < 400; i++) {
      const s = scenario(rand);
      expect(s.you.y).toBe(FLOOR + DROP);
      expect(s.you.y).toBeLessThan(CEILING - 10);
      expect(s.bot.y).toBeLessThan(s.you.y - 10);
      expect(s.bot.y).toBeGreaterThan(FLOOR + 50);
      for (const o of [s.you, s.bot]) expect(Math.hypot(o.x, o.z)).toBeLessThan(RADIUS - 2);
      const way = Math.atan2(s.bot.x - s.you.x, s.bot.z - s.you.z);
      sides.add(Math.floor((way + Math.PI) / (Math.PI / 4)) % 8);
      ahead.add(Math.abs(Math.atan2(Math.sin(Math.atan2(-(s.bot.x - s.you.x), -(s.bot.z - s.you.z)) - s.you.yaw), Math.cos(Math.atan2(-(s.bot.x - s.you.x), -(s.bot.z - s.you.z)) - s.you.yaw))) < 0.3);
    }
    expect(sides.size).toBe(8);
    expect(ahead.size).toBe(2);
  });

  it('whoever steers well smashes nearly every one, and is at the top again each time with a new one', () => {
    const t = train('mace', pilot());
    const starts = new Set<string>();
    let tops = 0;
    for (let i = 0; i < 1600; i++) {
      t.step();
      if ((t.match as unknown as { falling: number }).falling === 1) { tops++; starts.add(`${t.bot.player.x.toFixed(1)},${t.bot.player.z.toFixed(1)}`); }
    }
    const d = t.match.drill;
    expect(tops).toBeGreaterThan(15);
    expect(starts.size).toBe(tops);
    expect(d.disabled).toBeGreaterThan(tops * 0.8);
    expect(d.word === 'Missed' || /^Smash! \d+ blocks, [\d.]+ damage$/.test(d.word)).toBe(true);
    expect(d.show).toMatchObject({ big: String(d.disabled), label: 'Smashes' });
    expect(t.you.player.stats.health).toBe(20);
  });

  it('who does nothing falls, is not hurt, and comes back to the top', () => {
    const t = train('mace');
    t.run(200, () => t.match.drill.word === 'Missed');
    expect(t.match.drill.word).toBe('Missed');
    expect(t.you.player.onGround).toBe(true);
    expect(t.you.player.stats.health).toBe(20);
    t.run(20);
    expect(t.you.player.y).toBeGreaterThan(FLOOR + 80);
    expect(t.match.state.phase).toBe('fight');
  });
});

describe('stun slam', () => {
  it('shields for good; an axe knocks it aside, and it is up again after one second, not after five', () => {
    const t = train('stun');
    t.run(30);
    expect(t.covers()).toBe(true);
    for (let i = 0; i < 6; i++) {
      t.hit('netherite_axe');
      expect(t.match.drill.disabled).toBe(i + 1);
      expect(t.covers()).toBe(false);
      const n = t.run(60, t.covers);
      expect(n, 'ticks until it is up again').toBeLessThanOrEqual(SHIELD_REST + SHIELD_DELAY_TICKS + 3);
      expect(n).toBeGreaterThanOrEqual(SHIELD_REST + SHIELD_DELAY_TICKS - 1);
    }
  });

  it('axe and then mace while falling counts; the mace alone does not get through, and too late is too late', () => {
    const t = train('stun');
    t.run(30);
    t.hit('mace', 12);
    expect(t.match.drill.kills).toBe(0);
    expect(t.bot.player.stats.health).toBe(20);
    t.hit('netherite_axe', 12);
    t.step();
    t.hit('mace', 12);
    expect(t.match.drill).toMatchObject({ kills: 1, streak: 1, good: true });
    expect(t.match.drill.word).toMatch(/^Stun slam! [\d.]+ damage$/);
    t.run(80);
    // (The wind of the mace has thrown them apart: back to where it began.)
    t.server.teleport(t.you.player, t.bot.player.x, t.bot.player.y, t.bot.player.z + 2.5);
    t.run(5);
    t.hit('netherite_axe', 12);
    t.run(SLAM_WITHIN + 2);
    expect(t.match.drill.word).toMatch(/^Too slow/);
    expect(t.match.drill.streak).toBe(0);
  });

  it('what is used up comes back', () => {
    const t = train('stun'), inv = t.you.player.inventory, count = () => inv.slots.reduce((n, s) => n + (s?.item === 'blockbound:wind_charge' ? s.count : 0), 0);
    expect(count()).toBe(64);
    inv.slots.forEach((s, i) => { if (s?.item === 'blockbound:wind_charge') inv.slots[i] = { ...s, count: 20 }; });
    t.run(45);
    expect(count()).toBe(64);
  });
});

describe('the immortal bot', () => {
  it('takes every hit and never dies, and tells how hard it was', () => {
    const own: MatchSetup = { ...DEFAULT_SETUP, armor: 'none', sword: 'netherite', mace: 'density', shield: false, ench: 'max' };
    const t = train('immortal', idle, 3, own);
    t.run(10);
    let hits = 0;
    for (const fell of [30, 0, 60, 3]) {
      // (Where the last one threw it.)
      t.server.teleport(t.you.player, t.bot.player.x, t.bot.player.y, t.bot.player.z + 2);
      t.step();
      t.hit(fell ? 'mace' : 'netherite_sword', fell);
      hits++;
      expect(t.match.drill.show?.more).toMatch(new RegExp(`^Hits ${hits} `));
      expect(t.bot.player.stats.dead).toBe(false);
      expect(t.bot.player.stats.health).toBeGreaterThanOrEqual(1);
      t.run(25);
      expect(t.bot.player.stats.health).toBe(20);
    }
    expect(t.match.drill.best).toBeGreaterThan(80);
    expect(t.match.drill.kills).toBe(0);
  });
});
