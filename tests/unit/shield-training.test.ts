import { describe, expect, it, vi } from 'vitest';
import { BotClient, type Player } from '../../src/bot/BotClient';
import { ShieldDummy } from '../../src/bot/ShieldDummy';
import { AXE_DISABLE_TICKS, SHIELD_DELAY_TICKS } from '../../src/inventory/items';
import { ARENAS, FLOOR, RADIUS, STARTS } from '../../src/pvp/arena';
import { DEFAULT_LAYOUT } from '../../src/pvp/kit';
import { DEFAULT_DRILL, DRILL_SPEEDS, SHIELD_CYCLE, Training, cleanDrill, drillSetup, type Drill } from '../../src/pvp/training';
import { GameServer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { arenaWorld, idle } from './duel';

/** Shield training: the partner that only shields, all the time or in a beat, and never stays down. */

vi.setConfig({ testTimeout: 60_000 });

const AXE = 'blockbound:diamond_axe', SWORD = 'blockbound:diamond_sword', SHIELD = 'blockbound:shield';

function train(d: Partial<Drill>, who: Player = idle) {
  const drill: Drill = { ...DEFAULT_DRILL, ...d };
  const world = arenaWorld(drill.arena), server = new GameServer(world, { seed: 3, spawn: STARTS[0], difficulty: 'normal' });
  const you = new BotClient(server, 'you', 'You', who, STARTS[0]), bot = new BotClient(server, 'bot', 'Shield Bot', new ShieldDummy(drill, world), STARTS[1], true);
  const match = new Training(server, drillSetup(drill), { you: DEFAULT_LAYOUT, bot: DEFAULT_LAYOUT }, ['you', 'bot']);
  match.start();
  const step = () => { server.tick(); match.tick(); you.tick(); bot.tick(); };
  const hold = (item: string) => { you.player.inventory.selected = you.player.inventory.slots.findIndex((s) => s?.item === item); };
  /** One full swing at the bot from where the player stands. */
  const hit = (item: string) => { hold(item); you.player.attackTicker = 100; bot.player.stats.invulnerable = 0; server.handle('you', { t: 'attack', id: bot.player.entityId }); };
  return { server, match, you, bot, step, hold, hit, covers: () => (bot.player.using?.ticks ?? -1) >= SHIELD_DELAY_TICKS,
    run(n: number, until: () => boolean = () => false): number { let i = 0; for (; i < n && !until(); i++) step(); return i; } };
}

describe('the settings', () => {
  it('remembers what was chosen, and puts anything unknown back', () => {
    expect(cleanDrill({ mode: 'timing', speed: 'fast', arena: 'ruins' })).toEqual({ mode: 'timing', speed: 'fast', arena: 'ruins' });
    for (const bad of [null, 7, 'x', {}, { mode: 'sometimes', speed: 9, arena: 'moon' }]) expect(cleanDrill(bad)).toEqual(DEFAULT_DRILL);
  });

  it('gives both plain diamond: armor, sword and axe without enchantments, and a shield', () => {
    const t = train({});
    for (const p of [t.you.player, t.bot.player]) {
      expect(p.inventory.armor.map((s) => s?.item)).toEqual(['helmet', 'chestplate', 'leggings', 'boots'].map((a) => `blockbound:diamond_${a}`));
      const all = [...p.inventory.slots, ...p.inventory.armor, p.inventory.offhand].filter((s) => !!s);
      expect(all.map((s) => s!.item).sort()).toEqual([AXE, 'blockbound:diamond_boots', 'blockbound:diamond_chestplate', 'blockbound:diamond_helmet', 'blockbound:diamond_leggings', SWORD, SHIELD].sort());
      for (const s of all) expect(s!.ench ?? {}).toEqual({});
      expect(p.inventory.offhand?.item).toBe(SHIELD);
    }
  });
});

describe('always shielding', () => {
  it('starts at once, near the player, with the shield up for good and never a blow', () => {
    const t = train({});
    expect(t.match.state.phase).toBe('fight');
    t.run(20);
    expect(Math.hypot(t.bot.player.x - t.you.player.x, t.bot.player.z - t.you.player.z)).toBeLessThan(4.5);
    for (let i = 0; i < 600; i++) { t.step(); expect(t.covers(), `tick ${i}`).toBe(true); }
    expect(t.you.player.stats.health).toBe(20);
  });

  it('a sword does nothing to it; an axe knocks it aside for five seconds, and then it is up again', () => {
    const t = train({});
    t.run(30);
    t.hit(SWORD);
    expect(t.bot.player.stats.health).toBe(20);
    expect(t.match.drill.disabled).toBe(0);
    t.run(12);
    expect(t.covers()).toBe(true);
    t.hit(AXE);
    expect(t.bot.player.stats.health).toBe(20);
    expect(t.match.drill).toMatchObject({ disabled: 1, streak: 1, best: 1, good: true });
    expect(t.match.drill.word).toMatch(/^Shield disabled!/);
    // Open: now it can be hurt, and hitting it then is no mistake.
    let open = 0;
    t.run(3);
    t.hit(AXE);
    expect(t.bot.player.stats.health).toBeLessThan(20);
    expect(t.match.drill).toMatchObject({ disabled: 1, streak: 1, good: true });
    open = 3 + t.run(300, () => !!t.bot.player.using);
    expect(open).toBeGreaterThanOrEqual(AXE_DISABLE_TICKS - 1);
    expect(open).toBeLessThanOrEqual(AXE_DISABLE_TICKS + 4);
  });

  it('turns with the player, and comes after them', () => {
    const t = train({});
    t.run(20);
    for (const [x, z] of [[-6, 4], [8, -3], [0, 14], [-12, -9]]) {
      t.server.teleport(t.you.player, x + 0.5, FLOOR, z + 0.5);
      t.run(140);
      expect(Math.hypot(t.bot.player.x - t.you.player.x, t.bot.player.z - t.you.player.z), `${x} ${z}`).toBeLessThan(4);
      const n = t.match.drill.disabled;
      t.run(200, () => t.covers());
      t.hit(SWORD);
      expect(t.bot.player.stats.health, 'from the front the shield covers it').toBe(20);
      expect(t.match.drill.disabled).toBe(n);
    }
  });
});

describe('shield timing', () => {
  it.each(DRILL_SPEEDS)('%s: up and down in an even beat', (speed) => {
    const t = train({ mode: 'timing', speed }), { up, down } = SHIELD_CYCLE[speed];
    t.run(10);
    t.run(200, () => !t.bot.player.using);
    const lengths: { up: boolean; n: number }[] = [];
    let last = false, n = 0;
    for (let i = 0; i < 6 * (up + down); i++) { t.step(); const now = !!t.bot.player.using; if (now === last) n++; else { lengths.push({ up: last, n }); last = now; n = 1; } }
    const whole = lengths.slice(1);
    expect(whole.length).toBeGreaterThanOrEqual(8);
    for (const l of whole) expect(Math.abs(l.n - (l.up ? up : down)), JSON.stringify(whole)).toBeLessThanOrEqual(1);
  });

  it('gets quicker from slow to fast, and even the fastest leaves time to hit it', () => {
    const all = DRILL_SPEEDS.map((s) => SHIELD_CYCLE[s]);
    for (let i = 1; i < all.length; i++) { expect(all[i].up).toBeLessThan(all[i - 1].up); expect(all[i].down).toBeLessThan(all[i - 1].down); }
    for (const c of all) expect(c.up - SHIELD_DELAY_TICKS).toBeGreaterThanOrEqual(8);
  });

  it('an axe at the right moment counts, at the wrong one it breaks the run', () => {
    const t = train({ mode: 'timing', speed: 'slow' });
    for (let k = 1; k <= 2; k++) {
      t.run(400, () => t.covers());
      t.hit(AXE);
      expect(t.match.drill).toMatchObject({ disabled: k, streak: k, best: k });
      t.run(AXE_DISABLE_TICKS + 3);
    }
    t.run(400, () => t.covers());
    t.run(400, () => !t.bot.player.using);
    t.hit(AXE);
    expect(t.match.drill).toMatchObject({ disabled: 2, streak: 0, best: 2, good: false, word: 'Missed: the shield was down' });
    t.run(400, () => !!t.bot.player.using);
    expect(t.covers()).toBe(false);
    t.hit(AXE);
    expect(t.match.drill).toMatchObject({ disabled: 2, streak: 0, good: false, word: 'Too soon: the shield was still going up' });
  });

  it('hits with the sword are never counted as tries', () => {
    const t = train({ mode: 'timing', speed: 'fast' });
    t.run(400, () => t.covers());
    t.run(100, () => !t.bot.player.using);
    const n = t.match.drill.words;
    t.hit(SWORD);
    expect(t.match.drill.words).toBe(n);
  });
});

describe('no rounds', () => {
  it('the bot is back a moment after it falls, whatever killed it, whole and in front of the player', () => {
    const t = train({}), p = t.bot.player;
    t.run(20);
    for (let k = 1; k <= 5; k++) {
      p.inventory.armor[1] = null;
      p.stats.invulnerable = 0;
      t.server.damage(p, 1000, k % 2 ? 'generic' : 'fall');
      expect(p.stats.dead).toBe(true);
      const took = t.run(100, () => !p.stats.dead);
      expect(took).toBeLessThanOrEqual(25);
      expect(p.stats.health).toBe(20);
      expect(t.bot.player.inventory.armor[1]?.item).toBe('blockbound:diamond_chestplate');
      const gap = Math.hypot(p.x - t.you.player.x, p.z - t.you.player.z);
      expect(gap).toBeGreaterThan(2); expect(gap).toBeLessThan(6);
      expect(t.match.state).toMatchObject({ phase: 'fight', round: 1, winner: null });
      expect(t.match.drill.kills).toBe(k);
      expect(t.run(60, () => t.covers())).toBeLessThan(20);
    }
  });

  it('so is the player, and the count goes on', () => {
    const t = train({}), p = t.you.player;
    t.run(20);
    t.hit(AXE);
    t.server.damage(p, 1000, 'generic');
    expect(p.stats.dead).toBe(true);
    expect(t.run(100, () => !p.stats.dead)).toBeLessThanOrEqual(25);
    expect(p.inventory.slots.some((s) => s?.item === AXE)).toBe(true);
    expect(t.match.state.phase).toBe('fight');
    expect(t.match.drill).toMatchObject({ disabled: 1, kills: 0 });
  });

  it.each(ARENAS)('wherever the player stands in the %s, the bot comes back on firm ground inside', (arena) => {
    const t = train({ arena }), p = t.bot.player;
    for (let k = 0; k < 16; k++) {
      const a = k * 0.7, r = 3 + (k * 5) % 18;
      t.server.teleport(t.you.player, Math.floor(Math.cos(a) * r) + 0.5, FLOOR, Math.floor(Math.sin(a) * r) + 0.5, k);
      p.stats.invulnerable = 0;
      t.server.damage(p, 1000, 'generic');
      t.run(100, () => !p.stats.dead);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(RADIUS);
      const y = p.y, at = (dy: number) => B.COLLISION[t.server.world.getBlock(Math.floor(p.x), Math.round(y) + dy, Math.floor(p.z)) * 6];
      expect([at(0), at(1)].every(Number.isNaN), `spot ${k}: room to stand`).toBe(true);
      expect(Number.isNaN(at(-1)), `spot ${k}: ground`).toBe(false);
      // (It may hop up onto something on its way to the player, but never drops.)
      t.run(8);
      expect(p.y, `spot ${k}`).toBeGreaterThan(y - 0.05);
      expect(p.stats.health).toBe(20);
    }
  });

  it('nothing wears out: a hundred blows later both still have everything', () => {
    const t = train({});
    t.run(20);
    for (let i = 0; i < 100; i++) { t.hit(SWORD); t.run(5); }
    t.run(41);
    for (const c of [t.you, t.bot]) for (const s of [...c.player.inventory.slots, ...c.player.inventory.armor, c.player.inventory.offhand]) if (s) expect(s.damage ?? 0).toBeLessThanOrEqual(1);
    expect(t.bot.player.inventory.offhand?.item).toBe(SHIELD);
  });

  it('starting again puts the count back to nothing', () => {
    const t = train({});
    t.run(20);
    t.hit(AXE);
    t.match.start();
    expect(t.match.drill).toMatchObject({ disabled: 0, streak: 0, best: 0, kills: 0 });
    expect(t.bot.player.cooldowns.size).toBe(0);
  });
});
