import { describe, expect, it } from 'vitest';
import { GameServer } from '../../src/server/GameServer';
import { getItem } from '../../src/inventory/items';
import { craftingResult, findSmeltingRecipe } from '../../src/inventory/recipes';
import { enchantability } from '../../src/inventory/enchantments';
import { mends } from '../../src/inventory/stations';
import { LOOT, rollLoot } from '../../src/server/loot';
import { equipSound } from '../../src/audio/effects';
import { flatWorld } from './helpers';

const it_ = (n: string) => getItem(`blockbound:${n}`)!;
const s = (n: string) => ({ item: `blockbound:${n}`, count: 1 });

describe('copper tools, spear and armor (numbers of Java 26.4)', () => {
  it('last, hit, dig and protect as they do there', () => {
    for (const [k, hit, speed] of [['sword', 5, 1.6], ['pickaxe', 3, 1.2], ['axe', 9, 0.8], ['shovel', 3.5, 1], ['hoe', 1, 2]] as const) {
      const d = it_(`copper_${k}`);
      expect([d.maxDamage, d.tool!.attackDamage, d.tool!.attackSpeed, d.tool!.tier!.speed, d.tool!.tier!.level]).toEqual([190, hit, speed, 5, 1]);
      expect(enchantability(d)).toBe(13);
    }
    const spear = it_('copper_spear');
    expect(spear.tool!.attackDamage).toBe(2); expect(spear.tool!.attackSpeed).toBeCloseTo(4 - 2.8235, 3);
    expect(spear.tool!.charge).toEqual({ delay: 13, multiplier: 0.82, hurts: 250, pushes: 165, unseats: [80, 12] });
    for (const [k, points, lasts] of [['helmet', 2, 121], ['chestplate', 4, 176], ['leggings', 3, 165], ['boots', 1, 143]] as const) {
      const d = it_(`copper_${k}`);
      expect([d.armor!.defense, d.armor!.toughness, d.maxDamage, enchantability(d)]).toEqual([points, 0, lasts, 8]);
    }
    expect(equipSound('copper')).not.toBe('item.armor.equip_generic');
  });
  it('are made of copper ingots, mended with them, and melt down to a nugget', () => {
    const X = s('copper_ingot'), I = s('stick');
    expect(craftingResult([X, X, X, null, I, null, null, I, null], 3)?.item).toBe('blockbound:copper_pickaxe');
    expect(craftingResult([null, null, X, null, I, null, I, null, null], 3)?.item).toBe('blockbound:copper_spear');
    expect(craftingResult([X, null, X, X, X, X, X, X, X], 3)?.item).toBe('blockbound:copper_chestplate');
    for (const k of ['sword', 'spear', 'boots']) { expect(mends('blockbound:copper_ingot', `blockbound:copper_${k}`)).toBe(true); expect(findSmeltingRecipe(`blockbound:copper_${k}`)?.result).toBe('blockbound:copper_nugget'); }
  });
});

describe('what lies in chests', () => {
  it('is in the game, but for what later stages bring', () => {
    const missing = new Set<string>();
    for (const pools of Object.values(LOOT)) for (const p of pools) for (const l of p.lines) if (l.item && !getItem(`blockbound:${l.item}`)) missing.add(l.item);
    expect([...missing].sort()).toEqual([]);
  });
  it('camps give copper gear now and then', () => {
    let n = 0;
    for (let i = 0; i < 200; i++) for (const x of rollLoot('abandoned_camp_common_chest', i)) if (/copper_(axe|sword|spear|boots|leggings|chestplate)/.test(x.item)) n++;
    expect(n).toBeGreaterThan(80);
  });
});

describe('monsters', () => {
  it('may wear copper', () => {
    const server = new GameServer(flatWorld(1), { seed: 5 }); server.setDifficulty('hard');
    const worn = new Set<string>();
    for (let i = 0; i < 4000 && worn.size < 6; i++) { const m = server.mobs.spawnFinalized('zombie', 4, 64, 4, 0, 'natural'); for (const e of Object.values(m.equipment)) { const a = e && getItem(e.item)?.armor?.material; if (a) worn.add(a); } server.mobs.remove(m); }
    expect(worn.has('copper')).toBe(true); expect(worn.has('leather')).toBe(true); expect(worn.has('golden')).toBe(true);
  });
});
