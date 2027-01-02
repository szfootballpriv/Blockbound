import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import {
  ENCHANTMENTS, available, bonusDamage, burnTicks, cleanEnchants, compatible, enchantList, enchantability, enchantment, loadTicks,
  protection, sameEnchants, selectEnchants, wearAfter, type EnchantId, type Enchants,
} from '../../src/inventory/enchantments';
import { ARMOR_SLOT_BASE, Inventory, copyStack, sameItem, sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import { blockXp, breakTicks, lootFor } from '../../src/interaction/breaking';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { CraftingMenu } from '../../src/server/menus';
import type { ServerPlayer } from '../../src/server/GameServer';
import type { MobType } from '../../src/mobs/defs';
import { Random } from '../../src/world/gen/random';
import * as B from '../../src/world/blocks';

/** Every enchantment in Stage 7, checked by what it does in play. The numbers are vanilla 26.4's enchantment data. */

const E = (item: string, ench: Enchants, more: Partial<ItemStack> = {}): ItemStack => ({ ...S(item), ench, ...more });
const lcg = (seed = 1) => { const r = new Random(seed); return () => r.next(); };
const mean = (n: number, f: () => number) => { let t = 0; for (let i = 0; i < n; i++) t += f(); return t / n; };

/** A fighter and a mob that stands still two blocks in front of them. */
function duel(type: MobType = 'zombie', weapon: ItemStack | null = null) {
  const f = field();
  const m = f.server.mobs.spawn(type, 0.5, 64, 6.5)!;
  m.noAi = true;
  m.healthBonus = 10; m.health = 100;
  for (const s of ['head', 'chest', 'legs', 'feet', 'mainhand'] as const) m.setEquip(s, null);
  f.a.hold(weapon);
  const hit = () => { m.invulnerable = 0; f.a.p.attackTicker = 100; const h = m.health; f.a.send({ t: 'attack', id: m.id }); return h - m.health; };
  return { ...f, m, hit };
}

describe('the list', () => {
  it('has all forty-three, at vanilla levels', () => {
    const max = Object.fromEntries(ENCHANTMENTS.map((e) => [e.id, e.max]));
    expect(max).toEqual({
      breach: 4, density: 5, wind_burst: 3, swift_sneak: 3, sharpness: 5, smite: 5, bane_of_arthropods: 5, knockback: 2, fire_aspect: 2, looting: 3, sweeping_edge: 3,
      efficiency: 5, fortune: 3, silk_touch: 1, unbreaking: 3,
      protection: 4, fire_protection: 4, blast_protection: 4, projectile_protection: 4, thorns: 3, feather_falling: 4, respiration: 3, aqua_affinity: 1, depth_strider: 3, frost_walker: 2,
      power: 5, punch: 2, flame: 1, infinity: 1, quick_charge: 3, multishot: 1, piercing: 4,
      mending: 1, binding_curse: 1, vanishing_curse: 1, soul_speed: 3,
      luck_of_the_sea: 3, lure: 3, lunge: 3, riptide: 3, channeling: 1, impaling: 5, loyalty: 3,
    });
  });

  it('keeps those apart that do the same work', () => {
    const apart: [EnchantId, EnchantId][] = [['sharpness', 'smite'], ['smite', 'bane_of_arthropods'], ['protection', 'fire_protection'], ['blast_protection', 'projectile_protection'], ['fortune', 'silk_touch'],
      ['depth_strider', 'frost_walker'], ['infinity', 'mending'], ['multishot', 'piercing']];
    for (const [a, b] of apart) { expect(compatible(a, b), `${a}+${b}`).toBe(false); expect(compatible(b, a)).toBe(false); }
    expect(compatible('sharpness', 'knockback')).toBe(true);
    expect(compatible('unbreaking', 'mending')).toBe(true);
    expect(compatible('protection', 'feather_falling')).toBe(true);
    expect(compatible('thorns', 'protection')).toBe(true);
  });

  it('works only on what it is for', () => {
    const on = (e: EnchantId, item: string) => enchantment(e).on(getItem(`blockbound:${item}`)!);
    expect(on('sharpness', 'iron_sword')).toBe(true);
    expect(on('sharpness', 'iron_axe')).toBe(true);
    expect(on('sharpness', 'iron_pickaxe')).toBe(false);
    expect(on('sweeping_edge', 'iron_axe')).toBe(false);
    expect(on('fortune', 'shears')).toBe(false);
    expect(on('efficiency', 'shears')).toBe(true);
    expect(on('thorns', 'iron_boots')).toBe(true);
    expect(on('respiration', 'iron_chestplate')).toBe(false);
    expect(on('depth_strider', 'diamond_boots')).toBe(true);
    expect(on('infinity', 'crossbow')).toBe(false);
    expect(on('mending', 'shield')).toBe(true);
    expect(on('unbreaking', 'flint_and_steel')).toBe(true);
    expect(on('mending', 'stick')).toBe(false);
  });

  it('reads as in the game', () => {
    expect(enchantList({ mending: 1, sharpness: 4, vanishing_curse: 1 }).map((e) => [e.name, e.curse])).toEqual([['Curse of Vanishing', true], ['Sharpness IV', false], ['Mending', false]]);
  });
});

describe('choosing them', () => {
  it('goes by the material (vanilla enchantment values)', () => {
    const v = (i: string) => enchantability(getItem(`blockbound:${i}`));
    expect([v('golden_sword'), v('diamond_sword'), v('stone_axe'), v('iron_pickaxe'), v('golden_boots'), v('leather_helmet'), v('chainmail_leggings'), v('bow'), v('book'), v('stick'), v('shears')]).toEqual([22, 10, 5, 14, 25, 15, 12, 1, 1, 0, 0]);
  });

  it('never offers treasure or curses, what does not fit, or two that exclude each other', () => {
    const rand = lcg(7);
    for (const item of ['diamond_sword', 'golden_pickaxe', 'iron_boots', 'bow', 'crossbow', 'book', 'turtle_helmet']) {
      const def = getItem(`blockbound:${item}`)!;
      for (let k = 0; k < 400; k++) {
        const picks = selectEnchants(rand, def, 1 + Math.floor(rand() * 30));
        picks.forEach((p, i) => {
          const e = enchantment(p.id);
          expect(e.treasure || e.curse, p.id).toBeFalsy();
          expect(p.level).toBeLessThanOrEqual(e.max);
          if (item !== 'book') expect(e.on(def), `${p.id} on ${item}`).toBe(true);
          for (const q of picks.slice(i + 1)) expect(compatible(p.id, q.id), `${p.id}+${q.id}`).toBe(true);
        });
      }
    }
  });

  it('gives more, and higher, at higher levels', () => {
    const def = getItem('blockbound:diamond_sword')!, rand = lcg(3);
    const n = (level: number) => mean(2000, () => selectEnchants(rand, def, level).length);
    expect(n(30)).toBeGreaterThan(n(5) + 0.3);
    expect(available(def, 1).map((p) => p.id)).toEqual(['sharpness']);
    expect(available(def, 30).find((p) => p.id === 'sharpness')?.level).toBe(3);
  });
});

describe('on a stack', () => {
  it('stays through copying, saving, and unsaving, and keeps stacks apart', () => {
    const s = E('diamond_sword', { sharpness: 5, unbreaking: 3 }, { damage: 12, name: 'Edge', prior: 3 });
    expect(copyStack(s)).toEqual(s);
    expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(sameItem(s, copyStack(s))).toBe(true);
    expect(sameItem(s, { ...s, ench: { sharpness: 4, unbreaking: 3 } })).toBe(false);
    const inv = new Inventory();
    inv.slots[3] = s;
    inv.armor[1] = E('iron_chestplate', { protection: 4 });
    const back = new Inventory();
    back.load(JSON.parse(JSON.stringify(inv.snapshot())));
    expect(back.slots[3]).toEqual(s);
    expect(back.armor[1]).toEqual(inv.armor[1]);
  });

  it('is cleaned of what cannot be', () => {
    expect(cleanEnchants({ sharpness: 99, nonsense: 3, mending: 0, smite: 'x' })).toEqual({ sharpness: 5 });
    expect(cleanEnchants({ nonsense: 1 })).toBeUndefined();
    expect(sameEnchants({ sharpness: 1 }, { sharpness: 1 })).toBe(true);
    expect(sameEnchants({ sharpness: 1 }, undefined)).toBe(false);
  });

  it('does nothing from inside a book', () => {
    const { hit } = duel('cow', { item: 'blockbound:enchanted_book', count: 1, ench: { sharpness: 5, knockback: 2 } });
    expect(hit()).toBeCloseTo(1);
  });
});

describe('swords', () => {
  it('Sharpness adds 1 and half a point a level, to everyone', () => {
    const plain = duel('cow', S('iron_sword')).hit();
    expect(duel('cow', E('iron_sword', { sharpness: 1 })).hit() - plain).toBeCloseTo(1);
    expect(duel('cow', E('iron_sword', { sharpness: 5 })).hit() - plain).toBeCloseTo(3);
  });

  it('Smite adds 2.5 a level to the undead alone, Bane of Arthropods to spiders, which it slows', () => {
    expect(duel('skeleton', E('iron_sword', { smite: 2 })).hit()).toBeCloseTo(11);
    expect(duel('cow', E('iron_sword', { smite: 2 })).hit()).toBeCloseTo(6);
    const s = duel('spider', E('iron_sword', { bane_of_arthropods: 3 }));
    expect(s.hit()).toBeCloseTo(13.5);
    const slow = s.m.effects.get('slowness')!;
    expect(slow.amplifier).toBe(3);
    expect(slow.duration).toBeGreaterThanOrEqual(30);
    expect(slow.duration).toBeLessThanOrEqual(50);
    const z = duel('skeleton', E('iron_sword', { bane_of_arthropods: 3 }));
    expect(z.hit()).toBeCloseTo(6);
    expect(z.m.effects.has('slowness')).toBe(false);
  });

  it('weaken with the strength of the swing, but take no part in a critical hit', () => {
    const { a, m, server } = duel('cow', E('iron_sword', { sharpness: 5 }));
    a.p.attackTicker = 0;
    const h = m.health;
    a.send({ t: 'attack', id: m.id });
    const f = 0.5 / 12.5;
    expect(h - m.health).toBeCloseTo(6 * (0.2 + f * f * 0.8) + 3 * f, 3);
    m.invulnerable = 0;
    a.p.attackTicker = 100; a.p.onGround = false; a.p.stats.fallDistance = 0.5;
    const g = m.health;
    a.send({ t: 'attack', id: m.id });
    expect(g - m.health).toBeCloseTo(6 * 1.5 + 3);
    expect(server.players.size).toBe(2);
  });

  it('Knockback throws farther, and a sprint adds to it', () => {
    const push = (ench: Enchants) => { const d = duel('cow', E('iron_sword', ench)); d.hit(); return Math.hypot(d.m.vx, d.m.vz); };
    const none = push({ sharpness: 1 }), one = push({ knockback: 1 }), two = push({ knockback: 2 });
    expect(one).toBeGreaterThan(none + 0.2);
    expect(two).toBeGreaterThan(one + 0.2);
  });

  it('Fire Aspect burns 4 seconds a level, players too, and cooks what it kills', () => {
    const d = duel('cow', E('iron_sword', { fire_aspect: 2 }));
    d.hit();
    expect(d.m.fire).toBe(160);
    const f = field();
    f.b.p.z = 6.5;
    f.a.hold(E('iron_sword', { fire_aspect: 1 }));
    f.a.send({ t: 'attack', id: f.b.p.entityId });
    expect(f.b.p.stats.fire).toBe(80);
    const k = duel('cow', E('iron_sword', { fire_aspect: 1 }));
    k.m.health = 1;
    k.hit();
    k.run(25);
    // On the ground, or already gathered up.
    const drops = [...[...k.server.entities.items.values()].map((i) => i.stack), ...k.a.inv.slots].map((s) => s?.item);
    expect(drops).toContain('blockbound:cooked_beef');
    expect(drops).not.toContain('blockbound:beef');
  });

  it('Sweeping Edge gives those beside a share of the blow', () => {
    const side = (ench: Enchants) => {
      const d = duel('cow', E('diamond_sword', ench)), o = d.server.mobs.spawn('cow', 1.6, 64, 6.5)!;
      o.noAi = true; o.healthBonus = 10; o.health = 100;
      d.hit();
      return 100 - o.health;
    };
    expect(side({ unbreaking: 1 })).toBeCloseTo(1);
    expect(side({ sweeping_edge: 1 })).toBeCloseTo(1 + 7 / 2);
    expect(side({ sweeping_edge: 3 })).toBeCloseTo(1 + 7 * 3 / 4);
  });

  it('Looting raises what mobs leave, and the odds of the rare things', () => {
    const { server } = field(), cow = server.mobs.spawn('cow', 0.5, 64, 4.5)!, zombie = server.mobs.spawn('zombie', 0.5, 64, 3.5)!;
    const beef = (looting: number) => mean(4000, () => server.mobs.loot(cow, true, undefined, { looting }).filter((s) => s.item === 'blockbound:beef').reduce((n, s) => n + s.count, 0));
    expect(beef(0)).toBeCloseTo(2, 1);
    expect(beef(3)).toBeCloseTo(3.5, 0);
    const rare = (looting: number) => mean(12000, () => (server.mobs.loot(zombie, true, undefined, { looting }).some((s) => s.item !== 'blockbound:rotten_flesh') ? 1 : 0));
    expect(rare(0)).toBeCloseTo(0.025, 1.7);
    expect(rare(3)).toBeCloseTo(0.055, 1.7);
    expect(rare(3)).toBeGreaterThan(rare(0));
    // Fish and wool are not multiplied (vanilla).
    const cod = server.mobs.spawn('cod', 0.5, 64, 2.5)!;
    for (let i = 0; i < 100; i++) expect(server.mobs.loot(cod, true, undefined, { looting: 3 })[0].count).toBe(1);
  });
});

describe('tools', () => {
  const at = (id: number, ench: Enchants, item = 'diamond_pickaxe') => breakTicks(id, 'survival', true, false, E(item, ench));
  it('Efficiency adds its square and one to the speed, only where the tool fits', () => {
    expect(at(B.OBSIDIAN, { unbreaking: 1 })).toBe(188);
    expect(at(B.OBSIDIAN, { efficiency: 5 })).toBe(45); // 50 / ((8 + 26) / 30)
    expect(at(B.STONE, { efficiency: 5 })).toBe(2);
    expect(at(B.DIRT, { efficiency: 5 })).toBe(breakTicks(B.DIRT, 'survival', true, false, S('diamond_pickaxe')));
  });

  it('Aqua Affinity digs under water as fast as above', () => {
    const wet = (aqua: boolean) => breakTicks(B.STONE, 'survival', true, true, S('iron_pickaxe'), { aqua });
    expect(wet(true)).toBe(breakTicks(B.STONE, 'survival', true, false, S('iron_pickaxe')));
    expect(wet(false)).toBeGreaterThan(wet(true) * 4);
  });

  it('Fortune multiplies ores and raises crops and gravel', () => {
    const r = lcg(11), n = (id: number, f: number, item: string) => mean(6000, () => lootFor(id, E('diamond_pickaxe', f ? { fortune: f } : { unbreaking: 1 }), r).filter((s) => s.item === `blockbound:${item}`).reduce((t, s) => t + s.count, 0));
    expect(n(B.DIAMOND_ORE, 0, 'diamond')).toBe(1);
    expect(n(B.DIAMOND_ORE, 3, 'diamond')).toBeCloseTo(2.2, 1);
    expect(n(B.DIAMOND_ORE, 1, 'diamond')).toBeCloseTo(4 / 3, 1);
    expect(n(B.GRAVEL, 3, 'flint')).toBe(1);
    expect(n(B.GRAVEL, 0, 'flint')).toBeCloseTo(0.1, 1);
    expect(n(B.CARROTS[7], 3, 'carrot')).toBeCloseTo(1 + 6 * 0.5714, 0);
    expect(n(B.MELON, 3, 'melon_slice')).toBeLessThanOrEqual(9);
    expect(n(B.MELON, 3, 'melon_slice')).toBeGreaterThan(n(B.MELON, 0, 'melon_slice') + 0.5);
    expect(n(B.NETHER_WART[3], 0, 'nether_wart')).toBeCloseTo(3, 1);
  });

  it('Silk Touch takes the block itself, without its experience', () => {
    const r = lcg(5), silk = E('diamond_pickaxe', { silk_touch: 1 });
    const one = (id: number, tool = silk) => lootFor(id, tool, r).map((s) => `${s.count} ${s.item.slice(11)}`);
    expect(one(B.DIAMOND_ORE)).toEqual(['1 diamond_ore']);
    expect(one(B.STONE)).toEqual(['1 stone']);
    expect(one(B.GRASS_BLOCK)).toEqual(['1 grass_block']);
    expect(one(B.GLASS)).toEqual(['1 glass']);
    expect(one(B.ICE)).toEqual(['1 ice']);
    expect(one(B.BOOKSHELF)).toEqual(['1 bookshelf']);
    expect(one(B.MELON)).toEqual(['1 melon']);
    expect(one(B.BOOKSHELF, S('diamond_axe'))).toEqual(['3 book']);
    expect(one(B.FROSTED_ICE[0])).toEqual([]);
    // Still only with a tool good enough for it.
    expect(one(B.DIAMOND_ORE, E('stone_pickaxe', { silk_touch: 1 }))).toEqual([]);
    for (let i = 0; i < 50; i++) expect(blockXp(B.DIAMOND_ORE, silk, r)).toBe(0);
    expect(blockXp(B.DIAMOND_ORE, S('diamond_pickaxe'), r)).toBeGreaterThanOrEqual(3);
  });

  it('Unbreaking spares tools l in l+1 times, and armor less', () => {
    const r = lcg(9), wear = (s: ItemStack) => mean(8000, () => wearAfter(s, 1, r));
    expect(wear(E('iron_pickaxe', { unbreaking: 3 }))).toBeCloseTo(0.25, 1);
    expect(wear(E('iron_pickaxe', { unbreaking: 1 }))).toBeCloseTo(0.5, 1);
    expect(wear(E('iron_chestplate', { unbreaking: 3 }))).toBeCloseTo(0.7, 1); // vanilla: 60% + 40% / (level + 1)
    expect(wearAfter(S('iron_pickaxe'), 2, r)).toBe(2);
  });
});

describe('armor', () => {
  it('counts protection points, 4% each, 20 at most', () => {
    const worn = (e: Enchants) => [E('diamond_helmet', e), E('diamond_chestplate', e), E('diamond_leggings', e), E('diamond_boots', e)];
    expect(protection(worn({ protection: 4 }), 'mob')).toBeCloseTo(0.64);
    expect(protection(worn({ protection: 4 }), 'starve')).toBe(0);
    expect(protection(worn({ protection: 4 }), 'outOfWorld')).toBe(0);
    expect(protection(worn({ fire_protection: 4 }), 'lava')).toBeCloseTo(0.8);
    expect(protection(worn({ fire_protection: 4 }), 'mob')).toBe(0);
    expect(protection(worn({ projectile_protection: 1 }), 'arrow')).toBeCloseTo(0.32);
    expect(protection(worn({ blast_protection: 2 }), 'explosion')).toBeCloseTo(0.64);
    expect(protection([E('iron_boots', { feather_falling: 4, protection: 4 })], 'fall')).toBeCloseTo(0.64);
    expect(protection([null, undefined], 'mob')).toBe(0);
  });

  it('Protection and Feather Falling lessen real damage', () => {
    const { server, a } = field();
    a.inv.armor[3] = E('iron_boots', { feather_falling: 4 });
    server.strike(a.p, 10, 'fall');
    expect(a.p.stats.health).toBeCloseTo(20 - 10 * (1 - 12 / 25), 4); // boots themselves do not soften a fall
    const f = field();
    f.a.inv.armor[1] = E('diamond_chestplate', { protection: 4 });
    f.server.strike(f.a.p, 10, 'mob', { x: 0.5, z: 0.5 });
    const g = field();
    g.a.inv.armor[1] = S('diamond_chestplate');
    g.server.strike(g.a.p, 10, 'mob', { x: 0.5, z: 0.5 });
    expect(20 - f.a.p.stats.health).toBeCloseTo((20 - g.a.p.stats.health) * (1 - 4 / 25), 4);
  });

  it('protects mobs that wear it as well', () => {
    const d = duel('zombie', S('iron_sword'));
    d.m.setEquip('chest', S('iron_chestplate'));
    const bare = d.hit();
    d.m.setEquip('chest', E('iron_chestplate', { protection: 4 }));
    expect(d.hit()).toBeCloseTo(bare * (1 - 4 / 25), 4);
  });

  it('Fire Protection shortens burning', () => {
    expect(burnTicks(300, [E('iron_helmet', { fire_protection: 4 })])).toBe(120);
    expect(burnTicks(300, [E('iron_helmet', { fire_protection: 4 }), E('iron_boots', { fire_protection: 4 })])).toBe(0);
    const { a } = field();
    a.inv.armor[0] = E('iron_helmet', { fire_protection: 2 });
    a.p.stats.ignite(100);
    expect(a.p.stats.fire).toBe(70);
  });

  it('Thorns prick who strikes, 15% of the time a level, and wear the piece', () => {
    const d = duel('zombie', S('stick'));
    d.m.setEquip('chest', E('diamond_chestplate', { thorns: 3 }));
    let pricked = 0;
    for (let i = 0; i < 400; i++) {
      d.m.health = 100; d.a.p.stats.health = 20; d.a.p.stats.invulnerable = 0;
      d.hit();
      const lost = 20 - d.a.p.stats.health;
      if (lost > 0) { pricked++; expect(lost).toBeGreaterThanOrEqual(1); expect(lost).toBeLessThanOrEqual(5); }
      if (d.m.equipment.chest) d.m.equipment.chest.damage = 0;
    }
    expect(pricked / 400).toBeGreaterThan(0.36);
    expect(pricked / 400).toBeLessThan(0.54);
    expect(d.a.of('hurt').at(-1)!.cause).toBe('thorns');
  });

  it('Respiration spends fewer breaths, one in level + 1', () => {
    const lost = (ench: Enchants | null) => {
      const { server, a, world } = field();
      for (let x = -1; x <= 1; x++) for (let z = 7; z <= 9; z++) for (let y = 64; y <= 67; y++) world.setBlock(x, y, z, B.WATER);
      if (ench) a.inv.armor[0] = E('iron_helmet', ench);
      for (let i = 0; i < 200; i++) server.tick();
      return 300 - a.p.stats.air;
    };
    expect(lost(null)).toBeGreaterThan(190);
    const three = lost({ respiration: 3 });
    expect(three).toBeGreaterThan(25);
    expect(three).toBeLessThan(80);
  });

  it('Depth Strider III walks the bottom as fast as land, and helps half as much afloat', () => {
    const run = (strider: number, wet: boolean) => {
      const world = { getBlockOr: (_x: number, y: number) => (y < 64 ? B.STONE : wet && y < 70 ? B.WATER : B.AIR) };
      const s = createPhysicsState(0.5, 64, 0.5);
      s.onGround = true;
      for (let i = 0; i < 60; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0, strider }, world);
      const z = s.z;
      for (let i = 0; i < 20; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0, strider }, world);
      return z - s.z;
    };
    const land = run(0, false), slow = run(0, true), three = run(3, true), one = run(1, true);
    expect(land).toBeCloseTo(4.317, 1);
    expect(slow).toBeLessThan(land * 0.55);
    expect(one).toBeGreaterThan(slow * 1.1);
    expect(three).toBeGreaterThan(land * 0.9);
  });

  it('Frost Walker freezes the water around, which thaws in the light but holds in a wide sheet', () => {
    const { server, a, world, run } = field();
    for (let x = -6; x <= 7; x++) for (let z = 0; z <= 14; z++) world.setBlock(x, 63, z, B.WATER);
    world.setBlock(0, 63, 8, B.STONE);
    a.inv.armor[3] = E('iron_boots', { frost_walker: 1 });
    a.p.onGround = true;
    a.send({ t: 'move', x: 0.5, y: 64, z: 8.4, yaw: 0, pitch: 0, onGround: true, flying: false });
    a.p.lastCell = '';
    run(2);
    const frozen = () => { let n = 0; for (let x = -6; x <= 7; x++) for (let z = 0; z <= 14; z++) if (B.FROSTED_ICE.includes(world.getBlock(x, 63, z))) n++; return n; };
    expect(world.getBlock(2, 63, 8)).toBe(B.FROSTED_ICE[0]);
    expect(world.getBlock(5, 63, 8)).toBe(B.WATER);
    expect(frozen()).toBeGreaterThanOrEqual(20);
    a.inv.armor[3] = null;
    server.world.setBlock(0, 70, 8, B.GLOWSTONE);
    for (let i = 0; i < 1200 && frozen(); i++) server.tick();
    expect(frozen()).toBe(0);
    expect(world.getBlock(2, 63, 8)).toBe(B.WATER);
  });
});

describe('bows and crossbows', () => {
  const flight = (weapon: string, ench: Enchants, arrows = 10) => {
    const f = field();
    f.a.hold(E(weapon, ench));
    f.a.inv.slots[9] = S('arrow', arrows);
    const shoot = () => {
      if (weapon === 'bow') { f.a.send({ t: 'startUse' }); f.run(22); f.a.send({ t: 'stopUse' }); }
      else { f.a.send({ t: 'startUse' }); f.run(loadTicks(f.a.held())); f.a.send({ t: 'stopUse' }); f.a.send({ t: 'useItem', yaw: 0, pitch: 0 }); }
      return [...f.server.entities.arrows.values()];
    };
    return { ...f, shoot };
  };

  it('Power adds half a point and half a point a level to the arrow', () => {
    expect(flight('bow', { unbreaking: 1 }).shoot()[0].damage).toBeCloseTo(2);
    expect(flight('bow', { power: 5 }).shoot()[0].damage).toBeCloseTo(5);
  });

  it('Punch pushes farther, on players and mobs', () => {
    const push = (ench: Enchants) => { const f = flight('bow', ench); f.shoot(); f.run(12); return Math.hypot(...(['vx', 'vz'] as const).map((k) => f.b.of('knockback').reduce((n, m) => n + Math.abs(m[k]), 0))); };
    expect(push({ punch: 2 })).toBeGreaterThan(push({ unbreaking: 1 }) + 0.5);
  });

  it('Flame lights the arrow and whom it hits, until water puts it out', () => {
    const f = flight('bow', { flame: 1 }), [a] = f.shoot();
    expect(a.fire).toBeGreaterThan(1900);
    expect(a.state().burning).toBe(true);
    f.run(12);
    expect(f.b.p.stats.fire).toBeGreaterThan(80);
    const g = flight('bow', { flame: 1 }), [w] = g.shoot();
    for (let x = -1; x <= 1; x++) for (let y = 64; y <= 67; y++) g.world.setBlock(x, y, 5, B.WATER);
    g.run(6);
    expect(w.fire).toBe(0);
  });

  it('Infinity needs one arrow and spends none; its arrows cannot be gathered', () => {
    const f = flight('bow', { infinity: 1 }, 1);
    expect(f.shoot()[0].pickup).toBe('creativeOnly');
    f.shoot();
    expect(f.a.arrows()).toBe(1);
    const none = flight('bow', { infinity: 1 }, 1);
    none.a.inv.slots[9] = null;
    expect(none.shoot()).toHaveLength(0);
  });

  it('Quick Charge takes a quarter of a second off a level', () => {
    expect([0, 1, 2, 3].map((l) => loadTicks(E('crossbow', l ? { quick_charge: l } : {})))).toEqual([25, 20, 15, 10]);
    const f = flight('crossbow', { quick_charge: 3 });
    f.a.send({ t: 'startUse' }); f.run(9); f.a.send({ t: 'stopUse' });
    expect(f.a.held()!.loaded).toBeUndefined();
    f.a.send({ t: 'startUse' }); f.run(10); f.a.send({ t: 'stopUse' });
    expect(f.a.held()!.loaded).toBe('arrow');
  });

  it('Multishot sends three for one arrow and wears three; only the middle one can be picked up', () => {
    const f = flight('crossbow', { multishot: 1 }), arrows = f.shoot();
    expect(arrows).toHaveLength(3);
    expect(f.a.arrows()).toBe(9);
    expect(f.a.held()!.damage).toBe(3);
    expect(arrows.map((a) => a.pickup)).toEqual(['allowed', 'creativeOnly', 'creativeOnly']);
    const yaw = arrows.map((a) => Math.atan2(a.vx, -a.vz) * 180 / Math.PI);
    expect(Math.abs(yaw[1] - yaw[0])).toBeGreaterThan(8);
    expect(Math.abs(yaw[2] - yaw[1])).toBeGreaterThan(17);
  });

  it('Piercing goes through one more a level, and through shields', () => {
    const f = flight('crossbow', { piercing: 1 }), mobs = [6.5, 5, 3.5].map((z) => { const m = f.server.mobs.spawn('cow', 0.5, 64, z)!; m.noAi = true; m.healthBonus = 10; m.health = 100; return m; });
    f.shoot();
    f.run(10);
    expect(mobs.map((m) => m.health < 100)).toEqual([true, true, false]);
    const g = flight('crossbow', { piercing: 1 });
    g.guard(g.b);
    g.shoot();
    g.run(10);
    expect(g.b.p.stats.health).toBeLessThan(20);
  });
});

describe('mending and curses', () => {
  it('Mending turns experience into durability, two a point, before the bar gets any', () => {
    const { server, a, run } = field();
    a.hold(E('iron_sword', { mending: 1 }, { damage: 100 }));
    server.entities.dropXp(a.p.x, a.p.y + 0.5, a.p.z, 20);
    run(120);
    expect(a.held()!.damage).toBe(60);
    expect(a.p.stats.xp.total).toBe(0);
    a.held()!.damage = 2;
    server.entities.dropXp(a.p.x, a.p.y + 0.5, a.p.z, 10);
    run(120);
    expect(a.held()!.damage ?? 0).toBe(0);
    expect(a.p.stats.xp.total).toBe(9);
  });

  const cursed = () => {
    const inv = new Inventory();
    inv.armor[0] = E('iron_helmet', { binding_curse: 1 });
    let creative = false;
    const menu = new CraftingMenu({ inventory: inv, drop: () => undefined, creative: () => creative }, 2, () => true);
    return { inv, menu, setCreative: () => { creative = true; } };
  };
  it('Curse of Binding holds a piece on in survival, whatever is clicked', () => {
    const { inv, menu, setCreative } = cursed();
    const slot = ARMOR_SLOT_BASE; // the helmet
    for (const [b, shift] of [[0, false], [1, false], [0, true]] as const) menu.click(slot, b, shift);
    expect(inv.armor[0]).not.toBeNull();
    expect(inv.cursor).toBeNull();
    inv.cursor = S('diamond_helmet');
    menu.click(slot, 0, false);
    expect(inv.armor[0]!.item).toBe('blockbound:iron_helmet');
    inv.cursor = null;
    setCreative();
    menu.click(slot, 0, false);
    expect(inv.armor[0]).toBeNull();
  });

  it('Curse of Vanishing takes the item with its owner', () => {
    const { server, a } = field();
    a.hold(E('diamond_sword', { vanishing_curse: 1 }));
    a.inv.slots[5] = S('dirt', 3);
    a.p.stats.health = 1;
    server.strike(a.p, 100, 'outOfWorld');
    const drops = [...server.entities.items.values()].map((i) => i.stack.item);
    expect(drops).toEqual(['blockbound:dirt']);
    expect(a.inv.slots.every((s) => !s)).toBe(true);
  });
});

describe('in the world', () => {
  const mine = (id: number, tool: ItemStack, p?: (p: ServerPlayer) => void) => {
    const f = field();
    f.world.setBlock(0, 64, 6, id);
    f.a.hold(tool);
    p?.(f.a.p);
    f.a.send({ t: 'startBreak', x: 0, y: 64, z: 6 });
    f.run(400);
    f.a.send({ t: 'breakBlock', x: 0, y: 64, z: 6 });
    return { ...f, drops: [...f.server.entities.items.values()].map((i) => i.stack) };
  };

  it('Silk Touch and Fortune count when a player digs', () => {
    expect(mine(B.DIAMOND_ORE, E('iron_pickaxe', { silk_touch: 1 })).drops).toEqual([S('diamond_ore')]);
    const plain = mine(B.ICE, S('iron_pickaxe'));
    expect(plain.drops).toEqual([]);
    expect(plain.world.getBlock(0, 64, 6)).toBe(B.WATER);
    const silk = mine(B.ICE, E('iron_pickaxe', { silk_touch: 1 }));
    expect(silk.drops).toEqual([S('ice')]);
    expect(silk.world.getBlock(0, 64, 6)).toBe(B.AIR);
  });

  it('a hive taken with Silk Touch keeps its bees and honey, and lives on where it is put down', () => {
    const f = field(), full = B.hiveBlock({ ...B.HIVE_STATE[B.BEE_NEST]!, honey: 5 });
    f.world.setBlock(0, 64, 6, full);
    const bee = f.server.mobs.spawn('bee', 0.5, 65, 5)!;
    f.server.blockEntities.hiveAt(0, 64, 6)!.bees.push({ bee: bee.save(), ticks: 0, stay: 2400 });
    f.server.mobs.remove(bee);
    f.a.hold(E('iron_axe', { silk_touch: 1 }));
    f.a.send({ t: 'startBreak', x: 0, y: 64, z: 6 });
    f.run(60);
    f.a.send({ t: 'breakBlock', x: 0, y: 64, z: 6 });
    expect([...f.server.mobs.mobs.values()].filter((m) => m.type === 'bee')).toHaveLength(0);
    const nest = [...f.server.entities.items.values()].map((i) => i.stack).concat(f.a.inv.slots.filter((s) => s?.item === 'blockbound:bee_nest') as ItemStack[])[0];
    expect(nest).toMatchObject({ item: 'blockbound:bee_nest', count: 1, hive: { honey: 5 } });
    expect(nest.hive!.bees).toHaveLength(1);
    expect(sanitize(JSON.parse(JSON.stringify(nest)))).toEqual(nest);
    f.a.hold(copyStack(nest));
    f.a.send({ t: 'placeBlock', x: 2, y: 63, z: 6, face: 2 });
    expect(B.HIVE_STATE[f.world.getBlock(2, 64, 6)]!.honey).toBe(5);
    expect(f.server.blockEntities.hiveAt(2, 64, 6)!.bees).toHaveLength(1);
  });

  it('an anvil falls on whoever is under it, and may chip', () => {
    const { server, world, a, run } = field();
    const h = a.p.stats.health;
    world.setBlock(0, 72, 8, B.ANVILS[0].south);
    world.setBlock(0, 73, 8, B.STONE); world.setBlock(0, 73, 8, B.AIR);
    run(60);
    expect(h - a.p.stats.health).toBeGreaterThan(8);
    expect(a.of('hurt').some((m) => m.cause === 'fallingAnvil')).toBe(true);
    expect(B.ANVIL_WEAR[world.getBlock(0, 64, 8)]).toBeGreaterThanOrEqual(0);
    expect(server.entities.falling.size).toBe(0);
  });

  it('nether wart grows on soul sand alone, and soul sand slows', () => {
    const { world, server, a } = field();
    world.setBlock(3, 63, 3, B.SOUL_SAND);
    a.p.x = 3.5; a.p.z = 5.5;
    a.hold(S('nether_wart', 4));
    a.send({ t: 'placeBlock', x: 3, y: 63, z: 3, face: 2 });
    expect(B.WART_AGE[world.getBlock(3, 64, 3)]).toBe(0);
    a.send({ t: 'placeBlock', x: 3, y: 63, z: 4, face: 2 });
    expect(world.getBlock(3, 64, 4)).toBe(B.AIR);
    for (let i = 0; i < 400 && B.WART_AGE[world.getBlock(3, 64, 3)] < 3; i++) (server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void }).randomTick(3, 64, 3, world.getBlock(3, 64, 3));
    expect(B.WART_AGE[world.getBlock(3, 64, 3)]).toBe(3);
    const walk = (floor: number) => {
      const s = createPhysicsState(0.5, floor === B.SOUL_SAND ? 63.875 : 64, 0.5);
      for (let i = 0; i < 40; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 }, { getBlockOr: (_x, y) => (y < 64 ? floor : B.AIR) });
      return 0.5 - s.z;
    };
    expect(walk(B.SOUL_SAND)).toBeLessThan(walk(B.STONE) * 0.6);
  });

  it('bonus damage is part of what the bot and mobs do too', () => {
    expect(bonusDamage(E('iron_axe', { sharpness: 3 }), { undead: false, arthropod: false })).toBe(2);
    const { server, a } = field();
    const z = server.mobs.spawn('zombie', 0.5, 64, 7)!;
    z.setEquip('mainhand', E('iron_sword', { sharpness: 5, fire_aspect: 1 }));
    const g = field(), y = g.server.mobs.spawn('zombie', 0.5, 64, 7)!;
    y.setEquip('mainhand', S('iron_sword'));
    z.noAi = y.noAi = true;
    (server as unknown as { mobAttack(m: unknown, p: ServerPlayer): boolean }).mobAttack(z, a.p);
    (g.server as unknown as { mobAttack(m: unknown, p: ServerPlayer): boolean }).mobAttack(y, g.a.p);
    expect(g.a.p.stats.health - a.p.stats.health).toBeCloseTo(3);
    expect(a.p.stats.fire).toBeGreaterThan(0);
  });
});
