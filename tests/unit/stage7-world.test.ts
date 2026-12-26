import { describe, expect, it, vi } from 'vitest';
import { field } from './fighters';
import { duel, idle, seeded } from './duel';
import type { Player } from '../../src/bot/BotClient';
import { FLOOR } from '../../src/pvp/arena';
import { BUFF_POTIONS, BOT_LEVELS, DEFAULT_LAYOUT, DEFAULT_SETUP, ENCHANT_LEVELS, HEAL_POTION, PRESETS, cleanLayout, cleanSetup, giveKit, kitArmor, laidOut, type BotLevel, type MatchSetup } from '../../src/pvp/kit';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { Inventory, OFFHAND_SLOT } from '../../src/inventory/Inventory';
import { cleanEnchants, enchantLevel, enchantment, type EnchantId } from '../../src/inventory/enchantments';
import { getItem } from '../../src/inventory/items';
import { potionItem } from '../../src/inventory/potions';
import { TRADES, TRADER_STOCK, jobAt, learnt, offerOf, traderOffers } from '../../src/mobs/trades';
import { enchantGear } from '../../src/server/mobs/finalize';
import * as B from '../../src/world/blocks';

/** Enchantments and potions out in the world: monsters' gear, villagers' wares, match kits and the bot. */
vi.setConfig({ testTimeout: 40_000 });
const it_ = (s: string) => `blockbound:${s}`;
const legal = (item: string, ench: object | undefined) => Object.entries(ench ?? {}).every(([e, l]) => {
  const d = enchantment(e as EnchantId);
  return (item === it_('enchanted_book') || d.on(getItem(item)!)) && l >= 1 && l <= d.max;
});

describe('monsters', () => {
  const armed = (sm: number, n = 400) => {
    const d = field(), rand = seeded(5);
    let weapons = 0, armor = 0;
    for (let i = 0; i < n; i++) {
      const m = d.server.mobs.spawn('skeleton', 0.5, 64, 4.5)!;
      m.setEquip('mainhand', { item: it_('bow'), count: 1 });
      m.setEquip('head', { item: it_('iron_helmet'), count: 1 });
      enchantGear(m, { rand } as never, sm);
      const bow = m.equipment.mainhand!, cap = m.equipment.head!;
      expect(legal(bow.item, bow.ench) && legal(cap.item, cap.ench)).toBe(true);
      // Never a treasure, as at a table.
      for (const s of [bow, cap]) for (const e of Object.keys(s.ench ?? {})) expect(enchantment(e as EnchantId).treasure).toBeFalsy();
      if (bow.ench) weapons++;
      if (cap.ench) armor++;
      expect(m.extra()?.glint ?? 0).toBe((bow.ench ? 1 : 0) | (cap.ench ? 4 : 0));
      d.server.mobs.mobs.delete(m.id);
    }
    return { weapons: weapons / n, armor: armor / n };
  };
  it('have a quarter of their weapons and half their armor enchanted at the worst, and none where it is calm', () => {
    const worst = armed(1);
    expect(worst.weapons).toBeGreaterThan(0.17); expect(worst.weapons).toBeLessThan(0.33);
    expect(worst.armor).toBeGreaterThan(0.41); expect(worst.armor).toBeLessThan(0.59);
    expect(armed(0, 60)).toEqual({ weapons: 0, armor: 0 });
  });
});

describe('villagers', () => {
  it('sell their better goods enchanted, dearer by the levels it took', () => {
    const rand = seeded(9);
    const fine = Object.values(TRADES).flat(2).filter((w) => w.ench === 'levels');
    expect(fine.map((w) => w.gives[0]).sort()).toEqual(['bow', 'crossbow', 'diamond_axe', 'diamond_axe', 'diamond_boots', 'diamond_chestplate', 'diamond_helmet', 'diamond_leggings', 'diamond_pickaxe', 'diamond_shovel', 'diamond_sword', 'fishing_rod', 'iron_axe', 'iron_pickaxe', 'iron_shovel', 'iron_sword']);
    for (const w of fine) for (let i = 0; i < 40; i++) {
      const o = offerOf(w, rand);
      expect(o.gives.ench, w.gives[0]).toBeTruthy();
      expect(legal(o.gives.item, o.gives.ench)).toBe(true);
      expect(o.a.count).toBeGreaterThanOrEqual(w.a[1] + 5);
      expect(o.a.count).toBeLessThanOrEqual(w.a[1] + 19);
    }
  });
  it('librarians work at a lectern and sell books of any one enchantment, treasures twice as dear', () => {
    expect(jobAt(B.LECTERN)).toBe('librarian');
    const rand = seeded(3), tome = TRADES.librarian[0].find((w) => w.ench === 'book')!, seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const o = offerOf(tome, rand), [[e, l], ...more] = Object.entries(o.gives.ench!) as [EnchantId, number][];
      expect(more.length).toBe(0);
      expect(o.b).toEqual({ item: it_('book'), count: 1 });
      const k = enchantment(e).treasure ? 2 : 1;
      expect(cleanEnchants(o.gives.ench)).toEqual(o.gives.ench);
      expect(o.a.count).toBeGreaterThanOrEqual(Math.min(64, (2 + 3 * l) * k));
      expect(o.a.count).toBeLessThanOrEqual(Math.min(64, (6 + 13 * l) * k));
      seen.add(e);
    }
    expect(seen.has('mending') && seen.has('sharpness') && seen.size > 25).toBe(true);
  });
  it('a librarian can have a book at each level', () => {
    let books = 0;
    for (let s = 0; s < 40; s++) {
      const rand = seeded(s), known = learnt('librarian', 1, [], rand);
      for (let l = 2; l <= 4; l++) known.push(...learnt('librarian', l, known, rand));
      books = Math.max(books, known.filter((o) => o.gives.item === it_('enchanted_book')).length);
    }
    expect(books).toBeGreaterThanOrEqual(3);
  });
  it('the wandering trader has its potion, and nothing brewing has a source of its own for', () => {
    const names = TRADER_STOCK.at(-2)!.wares.concat(TRADER_STOCK.at(-1)!.wares, TRADER_STOCK.flatMap((s) => s.wares)).map((w) => w.gives[0]);
    expect(names).not.toContain('phantom_membrane'); // phantoms leave it (Stage 8.5)
    expect(names).not.toContain('dragon_breath'); // the dragon breathes it (Stage 11)
    expect(names).toContain('long_invisibility_potion');
    const o = traderOffers(seeded(4));
    for (const x of o) { expect(getItem(x.a.item)).toBeTruthy(); expect(getItem(x.gives.item)).toBeTruthy(); }
  });
});

const gear = (name: string) => PRESETS.find((p) => p.name === name)!.gear;

describe('kits with enchantments and potions', () => {
  it('every enchantment in them is one the thing can have, and none are given unasked', () => {
    for (const ench of ENCHANT_LEVELS) for (const armor of ['iron', 'turtle'] as const) {
      const s: MatchSetup = { ...DEFAULT_SETUP, ...gear('Everything'), ench, armor };
      const all = [...laidOut(s, DEFAULT_LAYOUT).slots, ...kitArmor(s)].filter((x) => !!x);
      for (const x of all) { expect(legal(x.item, x.ench), x.item).toBe(true); if (ench === 'none') expect(x.ench).toBeUndefined(); }
      if (ench === 'max') expect(enchantLevel(all.find((x) => x.item === it_('diamond_sword')), 'sharpness')).toBe(5);
    }
    // A setup stored before there were any stays as it was.
    const old = { ...DEFAULT_SETUP } as Record<string, unknown>;
    for (const k of ['ench', 'heals', 'drinks', 'splashes', 'strengths', 'speeds', 'fires']) delete old[k];
    expect(cleanSetup(old)).toEqual(DEFAULT_SETUP);
    expect(cleanSetup({ ...DEFAULT_SETUP, heals: 99, ench: 'all' })).toEqual(DEFAULT_SETUP);
    expect(cleanLayout({ sword: 0, snowballs: 10 }).heals).toBe(DEFAULT_LAYOUT.heals);
  });
  it('potions take a slot each: as many as asked for, the hotbar first, nothing overwritten', () => {
    for (const p of PRESETS) {
      const s = { ...DEFAULT_SETUP, ...p.gear }, inv = new Inventory();
      giveKit(inv, s, DEFAULT_LAYOUT);
      const heals = inv.slots.filter((x) => x?.item === HEAL_POTION);
      expect(heals.length, p.name).toBe(s.heals);
      expect(heals.every((x) => x!.count === 1)).toBe(true);
    }
    const inv = new Inventory();
    giveKit(inv, { ...DEFAULT_SETUP, ...gear('Potions') }, DEFAULT_LAYOUT);
    expect(inv.slots.slice(0, 9).every((x) => !!x)).toBe(true);
    // Moved somewhere on purpose: there it is.
    const l = laidOut({ ...DEFAULT_SETUP, ...gear('Potions') }, { ...DEFAULT_LAYOUT, heals: OFFHAND_SLOT, shield: 30 });
    expect(l.slots[OFFHAND_SLOT]?.item).toBe(HEAL_POTION);
  });
});

/** The bot (b) against someone who does as told, the count over. */
function fight(level: BotLevel, setup: Partial<MatchSetup>, other: Player = idle, seed = 3) {
  const d = duel({ arena: 'ruins', rounds: 1, ...setup }, other, level, seed);
  d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
  const put = (c: typeof d.a, x: number, z: number, yaw = 0) => d.server.teleport(c.player, x, FLOOR, z, yaw);
  const potions = (c: typeof d.a) => c.player.inventory.slots.filter((x) => x && getItem(x.item)?.potion).map((x) => x!.item).sort();
  return { ...d, bot: d.b, foe: d.a, brain: d.brainB, put, potions };
}

describe('the bot and potions', () => {
  it('drinks what it has before it comes to blows, by holding the button as long as anyone', () => {
    const d = fight('expert', { ...gear('Sword'), drinks: 'both' });
    expect(d.potions(d.bot)).toEqual([potionItem('strong_strength'), potionItem('strong_swiftness')].sort());
    const t = d.run(300, () => d.brain.habits.drinks >= 2);
    expect(d.bot.player.stats.effects.has('speed') && d.bot.player.stats.effects.has('strength')).toBe(true);
    expect(t).toBeGreaterThanOrEqual(64);
    expect(d.potions(d.bot)).toEqual([]);
  });
  it('throws healing at its own feet when hurt, and is healed by it', () => {
    const d = fight('expert', { ...gear('Sword'), heals: 3 });
    d.put(d.foe, 0.5, 12.5); d.put(d.bot, 0.5, -8.5, Math.PI);
    d.run(12);
    d.bot.player.stats.health = 7;
    d.run(60, () => d.brain.habits.healsThrown > 0);
    expect(d.brain.habits.healsThrown).toBe(1);
    d.run(12);
    expect(d.bot.player.stats.health).toBeGreaterThanOrEqual(14);
    expect(d.potions(d.bot).length).toBe(2);
  });
  it('splashes itself with Strength II, Speed and Fire Resistance for eight minutes, and again when it wears off', () => {
    const d = fight('expert', { ...gear('Splash Pots') });
    // Both have the same: everything asked for, and nothing left out.
    const count = (item: string) => d.potions(d.foe).filter((x) => x === item).length;
    expect([count(BUFF_POTIONS.strengths), count(BUFF_POTIONS.speeds), count(BUFF_POTIONS.fires), count(HEAL_POTION)]).toEqual([12, 2, 2, 12]);
    d.put(d.foe, 0.5, 14.5); d.put(d.bot, 0.5, -14.5, Math.PI);
    d.run(300, () => d.brain.habits.buffsThrown >= 3);
    d.run(14);
    const fx = d.bot.player.stats.effects, had = (e: 'strength' | 'speed' | 'fire_resistance') => fx.get(e)!;
    expect([had('strength').amplifier, had('speed').amplifier]).toEqual([1, 0]);
    // Its own feet: nearly all of the 1:30 and the 8:00.
    expect(had('strength').duration).toBeGreaterThan(1300);
    expect(had('speed').duration).toBeGreaterThan(7000);
    expect(had('fire_resistance').duration).toBeGreaterThan(7000);
    expect(d.brain.habits.buffsThrown).toBe(3);
    d.put(d.foe, 0.5, 14.5); d.put(d.bot, 0.5, -14.5, Math.PI);
    fx.delete('strength');
    d.run(200, () => d.brain.habits.buffsThrown >= 4);
    d.run(14);
    expect(fx.has('strength')).toBe(true);
  });
  it('gets more out of its bag when there is time, standing still with it open', () => {
    const d = fight('expert', { ...gear('Sword'), heals: 12, webs: 10, water: true, lava: true, bow: true, axe: 'iron', flint: true });
    d.put(d.foe, 0.5, 14.5); d.put(d.bot, 0.5, -14.5, Math.PI);
    const bar = () => d.bot.player.inventory.slots.slice(0, 9).filter((x) => x?.item === HEAL_POTION).length;
    d.bot.player.stats.health = 6;
    for (let i = 0; i < 9; i++) if (d.bot.player.inventory.slots[i]?.item === HEAL_POTION) d.bot.player.inventory.slots[i] = null;
    // (What was taken away here it has to be told of, as of any change.)
    (d.server as unknown as { markInv(p: unknown): void }).markInv(d.bot.player);
    const before = d.potions(d.bot).length;
    d.run(120, () => bar() > 0);
    expect(bar()).toBeGreaterThan(0);
    expect(d.potions(d.bot).length).toBe(before);
    d.run(120, () => d.brain.habits.healsThrown > 0);
    expect(d.brain.habits.healsThrown).toBeGreaterThan(0);
    d.run(30);
    expect(d.bot.player.inventory.cursor).toBeNull();
  });
  it('throws poison at a rival within reach of a throw, and it takes', () => {
    let hit = 0;
    for (let s = 1; s <= 6; s++) {
      const d = fight('expert', { ...gear('Sword'), splashes: 'poison' }, idle, s);
      d.run(400, () => d.foe.player.stats.effects.has('poison') || d.foe.dead);
      if (d.foe.player.stats.effects.has('poison')) hit++;
    }
    expect(hit).toBeGreaterThanOrEqual(3);
  });
  it('has nothing it was not given: only what is in the kit is ever used up', () => {
    for (const preset of ['Sword', 'UHC']) {
      const d = fight('expert', gear(preset), SKILLED());
      d.run(900, () => d.match.state.phase !== 'fight');
      const h = d.brain.habits;
      expect([h.drinks, h.healsThrown, h.potionsThrown, h.restocks]).toEqual([0, 0, 0, 0]);
    }
  });
  it.each(BOT_LEVELS)('whole fights with every potion: never more than it began with, no move refused (%s)', (level) => {
    const refused: string[] = [];
    const d = fight(level, gear('Potions'), SKILLED());
    const reject = d.server.reject.bind(d.server);
    d.server.reject = (p, what, why) => { refused.push(`${p.id} ${what}: ${why}`); reject(p, what, why); };
    let left = d.potions(d.bot).length;
    expect(left).toBe(15);
    for (let i = 0; i < 2400 && d.match.state.phase === 'fight'; i++) {
      d.step();
      if (i === 200) d.bot.player.stats.health = 5;
      const carried = d.bot.player.inventory.cursor, n = d.potions(d.bot).length + (carried && getItem(carried.item)?.potion ? 1 : 0);
      if (d.match.state.phase !== 'fight') break;
      expect(n).toBeLessThanOrEqual(left);
      left = n;
    }
    const h = d.brain.habits;
    if (level === 'expert') expect(h.healsThrown).toBeGreaterThan(0);
    expect(refused.filter((r) => r.startsWith('b'))).toEqual([]);
  });
  it('potions make a better level better still: Expert uses more of them to more effect than Easy', () => {
    const used = (level: BotLevel) => { let n = 0; for (let s = 1; s <= 3; s++) { const d = fight(level, gear('Potions'), SKILLED(), s); d.run(1500, () => d.match.state.phase !== 'fight'); const h = d.brain.habits; n += h.drinks + h.potionsThrown; } return n; };
    expect(used('expert')).toBeGreaterThan(used('easy'));
  });
  it('someone invisible with nothing on is not seen across the arena, but armor gives them away', () => {
    const d = fight('expert', { ...gear('Sword'), armor: 'none', sword: 'none' });
    d.put(d.foe, 0.5, 6.5); d.put(d.bot, 0.5, -3.5, Math.PI);
    d.run(3);
    const r = [...d.bot.rivals.values()][0], s = d.brain.senses;
    d.bot.yaw = Math.atan2(-(r.x - d.bot.physics.x), -(r.z - d.bot.physics.z)); d.bot.pitch = 0;
    expect(s.sees(d.bot, r)).toBe(true);
    r.look = { ...r.look, invisible: true, main: '', off: '', armor: ['', '', '', ''] };
    expect(s.sees(d.bot, r)).toBe(false);
    r.look = { ...r.look, armor: ['blockbound:iron_helmet', 'blockbound:iron_chestplate', 'blockbound:iron_leggings', 'blockbound:iron_boots'] };
    expect(s.sees(d.bot, r)).toBe(true);
  });
});

/** Someone who fights back plainly. */
function SKILLED(): Player {
  return {
    play(me) {
      const r = [...me.rivals.values()][0];
      if (!r) return;
      me.yaw = Math.atan2(-(r.x - me.physics.x), -(r.z - me.physics.z));
      me.pitch = -0.15;
      const gap = Math.hypot(r.x - me.physics.x, r.z - me.physics.z);
      me.input.forward = gap > 1.5 ? 1 : 0;
      me.input.sprint = gap > 3;
      if (me.interaction.entityTarget && me.interaction.attackStrength(0.5) >= 1) me.input.press('attack');
    },
  };
}
