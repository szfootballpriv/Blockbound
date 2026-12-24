import { describe, expect, it, vi } from 'vitest';
import { BOT_LEVELS, DEFAULT_LAYOUT, DEFAULT_SETUP, PRESETS, cleanLayout, cleanSetup, giveKit, kitPieces, laidOut, type MatchSetup } from '../../src/pvp/kit';
import { FLOOR } from '../../src/pvp/arena';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { Inventory } from '../../src/inventory/Inventory';
import { duel, idle, swinger } from './duel';

vi.setConfig({ testTimeout: 40_000 });
const spear = PRESETS.find((p) => p.name === 'Spear')!.gear;
const only: Partial<MatchSetup> = { ...spear, sword: 'none' };

describe('a spear in the kit', () => {
  it('is off unless chosen, comes in every material, and lies next to the sword', () => {
    expect(cleanSetup({}).spear).toBe('none');
    expect(cleanSetup({ spear: 'netherite' }).spear).toBe('netherite');
    expect(cleanSetup({ spear: 'cheese' }).spear).toBe('none');
    const { slots } = laidOut({ ...DEFAULT_SETUP, ...spear }, DEFAULT_LAYOUT);
    expect([slots[0]!.item, slots[1]!.item]).toEqual(['blockbound:diamond_sword', 'blockbound:diamond_spear']);
    const max = kitPieces({ ...DEFAULT_SETUP, spear: 'netherite', ench: 'max' }).spear!, full = kitPieces({ ...DEFAULT_SETUP, spear: 'netherite', ench: 'full' }).spear!;
    expect(max.ench).toMatchObject({ sharpness: 5, lunge: 3 });
    expect(full.ench).toMatchObject({ sharpness: 5, lunge: 3 }); expect(full.ench).not.toHaveProperty('knockback');
  });

  it('goes where it was laid out, also in a layout from before there were spears', () => {
    const { spear: _, ...old } = DEFAULT_LAYOUT;
    expect(cleanLayout(old)).toEqual(DEFAULT_LAYOUT);
    expect(laidOut({ ...DEFAULT_SETUP, ...spear }, { ...DEFAULT_LAYOUT, spear: 6, lava: 21 }).slots[6]!.item).toBe('blockbound:diamond_spear');
    const inv = new Inventory(); giveKit(inv, { ...DEFAULT_SETUP, ...only }, DEFAULT_LAYOUT);
    expect(inv.slots[inv.selected]!.item).toBe('blockbound:diamond_spear');
  });
});

describe('the bot with a spear', () => {
  it('charges with it from afar, hits, and goes on with the sword', () => {
    const d = duel({ arena: 'ruins', rounds: 1, ...spear }, idle, 'expert', 3);
    d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
    d.server.teleport(d.a.player, 0.5, FLOOR, -6.5, 0); d.server.teleport(d.b.player, 0.5, FLOOR, 6.5, 0);
    const full = d.a.player.stats.health;
    let lowered = false, first = 0;
    d.run(100, () => { lowered ||= d.b.interaction.useKind === 'spear'; if (!first && d.a.player.stats.health < full) first = Math.hypot(d.a.physics.x - d.b.physics.x, d.a.physics.z - d.b.physics.z); return first > 0; });
    expect(lowered).toBe(true);
    expect(d.brainB.habits.charges).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(3.2); // farther than a sword reaches
    d.run(200, () => d.brainB.habits.hits > 0);
    expect(d.brainB.habits.hits).toBeGreaterThan(0);
    expect(d.b.inventory.slots[d.b.inventory.selected]!.item).toBe('blockbound:diamond_sword');
  });

  it('with nothing else it jabs from beyond the reach of a hand', () => {
    const d = duel({ arena: 'ruins', rounds: 1, ...only }, swinger(), 'expert', 4);
    d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
    d.run(20 * 90, () => d.match.state.phase !== 'fight');
    expect(d.brainB.habits.jabs).toBeGreaterThan(3);
    expect(d.match.state.winner).toBe('b');
  });

  it('is used on every level, more and better by the higher ones', () => {
    const charges = BOT_LEVELS.map((level) => { let n = 0; for (let seed = 1; seed <= 4; seed++) { const d = duel({ arena: 'colosseum', rounds: 1, ...spear }, idle, level, seed); d.run(20 * 20, () => d.match.state.phase === 'over' || d.match.state.phase === 'done'); n += d.brainB.habits.charges; } return n; });
    expect(charges[3]).toBeGreaterThan(charges[0]);
    expect(charges[3]).toBeGreaterThanOrEqual(3);
  });
});
