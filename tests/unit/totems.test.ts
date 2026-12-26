import { describe, expect, it, vi } from 'vitest';
import { OFFHAND_SLOT, Inventory } from '../../src/inventory/Inventory';
import { DEFAULT_LAYOUT, DEFAULT_SETUP, TOTEM_AMOUNTS, cleanLayout, cleanSetup, giveKit } from '../../src/pvp/kit';
import { S, field } from './fighters';
import { duel, idle } from './duel';

vi.setConfig({ testTimeout: 60_000 });
const TOTEM = 'blockbound:totem_of_undying';

describe('totems of undying (vanilla DeathProtection)', () => {
  it('in either hand save a life once: half a heart, everything else gone, and three effects', () => {
    for (const hand of ['main', 'off'] as const) {
      const f = field(), p = f.a.p;
      if (hand === 'main') f.a.hold(S('totem_of_undying')); else f.a.off(S('totem_of_undying'));
      p.stats.addEffect('poison', 200, 0);
      f.server.damage(p, 500, 'fall');
      expect(p.stats.dead).toBe(false);
      expect(p.stats.health).toBe(1);
      expect([...p.stats.effects.keys()].sort()).toEqual(['absorption', 'fire_resistance', 'regeneration']);
      expect(p.stats.effects.get('regeneration')).toMatchObject({ duration: 900, amplifier: 1 });
      expect(p.stats.absorption).toBe(8);
      expect(hand === 'main' ? f.a.held() : f.a.inv.offhand).toBeNull();
      // Both see it.
      expect(f.a.of('playerEvent').some((m) => m.event === 'totem' && m.id === p.entityId)).toBe(true);
      expect(f.b.of('playerEvent').some((m) => m.event === 'totem' && m.id === p.entityId)).toBe(true);
      p.stats.invulnerable = 0;
      f.server.damage(p, 500, 'fall');
      expect(p.stats.dead).toBe(true);
    }
  });
  it('do nothing in a pocket, nor against the void or /kill', () => {
    const f = field();
    f.a.inv.slots[5] = S('totem_of_undying');
    f.server.damage(f.a.p, 500, 'fall');
    expect(f.a.p.stats.dead).toBe(true);
    for (const cause of ['outOfWorld', 'genericKill'] as const) { const g = field(); g.a.off(S('totem_of_undying')); g.server.damage(g.a.p, 5000, cause); expect(g.a.p.stats.dead, cause).toBe(true); }
  });
});

describe('totems in a kit', () => {
  const kit = (over: Partial<typeof DEFAULT_SETUP>) => { const inv = new Inventory(); giveKit(inv, { ...DEFAULT_SETUP, ...over }, DEFAULT_LAYOUT); return inv; };
  it('come 1, 3 or 5, one of them in the offhand unless a shield is there, and then in the hotbar', () => {
    expect([...TOTEM_AMOUNTS]).toEqual([0, 1, 3, 5]);
    for (const n of TOTEM_AMOUNTS) for (const shield of [true, false]) {
      const inv = kit({ totems: n, shield }), all = [...inv.slots, inv.offhand].filter((s) => s?.item === TOTEM);
      expect(all.length).toBe(n);
      if (n) expect(shield ? inv.slots.slice(0, 9).some((s) => s?.item === TOTEM) : inv.offhand?.item === TOTEM).toBe(true);
      if (shield) expect(inv.offhand?.item).toBe('blockbound:shield');
    }
  });
  it('what was stored before there were any still opens', () => {
    expect(cleanSetup({ armor: 'diamond' }).totems).toBe(0);
    expect(cleanSetup({ totems: 4 }).totems).toBe(0);
    const { totems: _, ...old } = DEFAULT_LAYOUT;
    expect(cleanLayout(old).totems).toBe(26);
    expect(cleanLayout({ ...DEFAULT_LAYOUT, totems: OFFHAND_SLOT, shield: 5 }).totems).toBe(OFFHAND_SLOT);
  });
});

describe('a bot with totems', () => {
  it('takes the next one in hand when one has gone off, from the hotbar or out of the bag, at every level', () => {
    for (const level of ['easy', 'normal', 'hard', 'expert'] as const) {
      const d = duel({ rounds: 1, armor: 'diamond', sword: 'diamond', shield: false, food: 'none', totems: 5 }, idle, level, 2), p = d.b.player;
      d.run(400, () => d.match.state.phase === 'fight');
      let used = 0;
      for (let i = 0; i < 5; i++) {
        const n = d.run(400, () => p.inventory.offhand?.item === TOTEM);
        if (n >= 400) break;
        used++;
        p.stats.invulnerable = 0;
        d.server.damage(p, 500, 'fall');
        expect(p.stats.dead, `${level}: hit ${i + 1}`).toBe(false);
      }
      expect(used, level).toBe(5);
      p.stats.invulnerable = 0;
      d.server.damage(p, 500, 'fall');
      expect(p.stats.dead).toBe(true);
    }
  });
  it('with a shield, it swaps to the totem when little health is left', () => {
    const d = duel({ rounds: 1, armor: 'diamond', sword: 'diamond', shield: true, food: 'none', totems: 1 }, idle, 'hard', 2), p = d.b.player;
    d.run(400, () => d.match.state.phase === 'fight');
    d.run(20);
    expect(p.inventory.offhand?.item).toBe('blockbound:shield');
    p.stats.health = 5;
    expect(d.run(60, () => p.inventory.offhand?.item === TOTEM)).toBeLessThan(60);
  });
});
