import { describe, expect, it } from 'vitest';
import { ENCHANTED_BOOK, ENCHANTMENTS, compatible, selectEnchants, type Enchants } from '../../src/inventory/enchantments';
import { anvilWork, tableOffers, offered } from '../../src/inventory/stations';
import { getItem } from '../../src/inventory/items';
import { DEFAULT_SETUP, ENCHANT_LEVELS, MACES, fullEnchants, kitPieces } from '../../src/pvp/kit';
import { S, field } from './fighters';
import { seeded } from './duel';

/** "You can't have both density and breach": no way there is puts both on one mace (vanilla #exclusive_set/damage). */
const both = (e: Enchants | undefined) => !!e?.density && !!e?.breach;
const mace = (ench: Enchants = {}) => ({ ...S('mace'), ench }), book = (ench: Enchants) => ({ item: ENCHANTED_BOOK, count: 1, ench });

describe('Density and Breach never go on one mace', () => {
  it('they shut each other out, and Smite and Bane of Arthropods too', () => {
    const group = ['density', 'breach', 'smite', 'bane_of_arthropods'] as const;
    for (const a of group) for (const b of group) if (a !== b) expect(compatible(a, b), `${a} ${b}`).toBe(false);
  });
  it('not on the anvil: neither a book, nor another mace, nor two books in one', () => {
    for (const [a, b] of [['density', 'breach'], ['breach', 'density']] as const) {
      expect(anvilWork(mace({ [a]: 3 }), book({ [b]: 4 }), '').result ?? null).toBeNull();
      expect(anvilWork(mace({ [a]: 3 }), mace({ [b]: 4 }), '').result?.ench ?? { [a]: 3 }).toEqual({ [a]: 3 });
      expect(both(anvilWork(book({ [a]: 3 }), book({ [b]: 4, unbreaking: 3 }), '').result?.ench)).toBe(false);
      const out = anvilWork(mace({ [a]: 3 }), book({ [b]: 4, wind_burst: 1 }), '').result;
      expect(out?.ench).toEqual({ [a]: 3, wind_burst: 1 });
    }
  });
  it('not from the table, at any level, in three thousand tries', () => {
    const rand = seeded(4), def = getItem('blockbound:mace')!, seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const e = Object.fromEntries(selectEnchants(rand, def, 1 + (i % 30)).map((p) => [p.id, p.level])) as Enchants;
      Object.keys(e).forEach((k) => seen.add(k));
      expect(both(e)).toBe(false);
    }
    expect(seen.has('density') && seen.has('breach')).toBe(true);
    for (let seed = 0; seed < 300; seed++) for (const [i, o] of tableOffers(S('mace'), 15, seed).entries()) if (o.level > 0) expect(both(Object.fromEntries(offered(S('mace'), seed, i, o.level).picks.map((p) => [p.id, p.level])) as Enchants)).toBe(false);
  });
  it('not with /enchant', () => {
    const f = field();
    f.a.p.rank = 4;
    f.a.hold(S('mace'));
    f.server.commands.typed(f.server, f.a.p, 'enchant @s density 5');
    f.server.commands.typed(f.server, f.a.p, 'enchant @s breach 4');
    expect(f.a.held()?.ench).toEqual({ density: 5 });
  });
  it('not in a PvP kit: `both` gives two maces with one each', () => {
    for (const ench of ENCHANT_LEVELS) for (const m of MACES) {
      const k = kitPieces({ ...DEFAULT_SETUP, mace: m, ench });
      for (const st of [k.mace, k.breach]) expect(both(st?.ench), `${m} ${ench}`).toBe(false);
      if (m === 'both' && ench !== 'none') { expect(k.mace?.ench?.density).toBeGreaterThan(0); expect(k.breach?.ench?.breach).toBeGreaterThan(0); }
    }
    expect(both(fullEnchants('blockbound:mace'))).toBe(false);
    expect(ENCHANTMENTS.some((e) => e.id === 'breach')).toBe(true);
  });
});
