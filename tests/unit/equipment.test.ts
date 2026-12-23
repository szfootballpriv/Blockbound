import { describe, expect, it } from 'vitest';
import { getItem, attackStrengthDelay } from '../../src/inventory/items';
import { Inventory, type ItemStack } from '../../src/inventory/Inventory';
import { creativeItems } from '../../src/inventory/items';
import type { GameMode } from '../../src/game/protocol';
import { S, field } from './fighters';

/** Every piece of fighting gear together: in hand, worn, thrown, dropped, lost and saved, in survival and in creative. */

const TIERS = ['wooden', 'golden', 'stone', 'iron', 'diamond', 'netherite'];
const DAMAGE = { sword: [4, 4, 5, 6, 7, 8], axe: [7, 7, 9, 9, 9, 10] };
const ARMOR = { leather: 7, golden: 11, chainmail: 12, iron: 15, diamond: 20, netherite: 20 };
const SLOTS = ['helmet', 'chestplate', 'leggings', 'boots'];
const GEAR = [...TIERS.flatMap((t) => [`${t}_sword`, `${t}_axe`]), ...Object.keys(ARMOR).flatMap((m) => SLOTS.map((s) => `${m}_${s}`)), 'turtle_helmet', 'shield', 'bow', 'crossbow', 'arrow', 'egg', 'snowball'];

describe('weapons and armor', () => {
  it.each(['sword', 'axe'] as const)('every %s hits for what Java gives it, once charged, and wears', (kind) => {
    TIERS.forEach((t, i) => {
      const { a, b, server } = field();
      a.p.z = 2.5;
      a.hold(S(`${t}_${kind}`));
      server.attackEntity(a.p, b.p.entityId);
      expect(20 - b.p.stats.health, `${t}_${kind}`).toBeCloseTo(DAMAGE[kind][i], 5);
      expect(a.held()!.damage).toBe(kind === 'sword' ? 1 : 2);
      expect(attackStrengthDelay(`blockbound:${t}_${kind}`)).toBeCloseTo(20 / getItem(`blockbound:${t}_${kind}`)!.tool!.attackSpeed, 5);
    });
  });

  it('every suit takes off as much of a crossbow bolt as its points say', () => {
    for (const [m, points] of Object.entries(ARMOR)) {
      const { b, server } = field();
      SLOTS.forEach((s, i) => { b.inv.armor[i] = S(`${m}_${s}`); });
      server.strike(b.p, 8, 'arrow', { x: 0.5, z: 8 });
      const tough = m === 'diamond' ? 8 : m === 'netherite' ? 12 : 0, cut = Math.min(20, Math.max(points / 5, points - (4 * 8) / (tough + 8))) / 25;
      expect(20 - b.p.stats.health, m).toBeCloseTo(8 * (1 - cut), 4);
      for (const s of b.inv.armor) expect(s!.damage, m).toBe(2);
    }
  });
});

describe('from one thing to the next', () => {
  it('sword, bow, crossbow, snowball, shield and axe in turn: each works, none disturbs the others', () => {
    const { a, b, run, server } = field();
    ['diamond_sword', 'bow', 'crossbow', 'snowball', 'iron_axe'].forEach((g, i) => { a.inv.slots[i] = S(g, g === 'snowball' ? 16 : 1); });
    a.inv.slots[9] = S('arrow', 64);
    a.off(S('shield'));
    const pick = (slot: number) => { a.send({ t: 'selectSlot', slot }); run(1); };
    // Load the crossbow first and keep it for later.
    pick(2); a.send({ t: 'startUse' }); run(25); a.send({ t: 'stopUse' });
    expect(a.held()!.loaded).toBe('arrow');
    // A bow half drawn and left does nothing.
    pick(1); a.send({ t: 'startUse' }); run(10); pick(0);
    expect(server.entities.arrows.size).toBe(0);
    pick(1); a.send({ t: 'startUse' }); run(20); a.p.yaw = 2; a.send({ t: 'stopUse' }); a.p.yaw = 0;
    expect(server.entities.arrows.size).toBe(1);
    // The shield still goes up, and comes down for a sword stroke at full strength.
    pick(0); a.send({ t: 'startUse', hand: 'off' }); run(6);
    server.strike(a.p, 5, 'player', b.p);
    expect(a.p.stats.health).toBe(20);
    expect(a.inv.offhand!.damage).toBe(6);
    a.send({ t: 'stopUse' });
    run(20);
    a.p.z = 2.5;
    server.attackEntity(a.p, b.p.entityId);
    expect(b.p.stats.health).toBe(13);
    // The bolt is still in: one press and it is gone.
    a.p.z = 5.5; b.p.z = 0.5; b.p.stats.invulnerable = 0;
    pick(2);
    expect(a.held()!.loaded).toBe('arrow');
    a.send({ t: 'useItem', yaw: 0, pitch: -0.05 }); run(3);
    expect(b.p.stats.health).toBeLessThanOrEqual(6);
    // Straight on to a snowball: another push, no more hurt.
    const left = b.p.stats.health, pushes = b.of('knockback').length;
    b.p.stats.invulnerable = 0; b.p.stats.food = 10;
    pick(3); a.send({ t: 'useItem', yaw: 0, pitch: 0 }); run(5);
    expect(b.p.stats.health).toBe(left);
    expect(b.of('knockback').length).toBe(pushes + 1);
    expect(a.inv.slots[3]!.count).toBe(15);
    // Changing weapons starts the swing over: an axe straight after is weak.
    a.p.z = 2.5; b.p.z = 0.5; b.p.stats.invulnerable = 0; b.p.stats.health = 20;
    pick(4);
    server.attackEntity(a.p, b.p.entityId);
    expect(20 - b.p.stats.health).toBeLessThan(4);
  });

  it('swapping hands moves a loaded crossbow over, loaded, and it shoots from there', () => {
    const { a, server } = field();
    a.hold({ ...S('crossbow'), loaded: 'arrow' });
    a.off(S('shield'));
    a.send({ t: 'swapHands' });
    expect(a.held()!.item).toBe('blockbound:shield');
    expect(a.inv.offhand!.loaded).toBe('arrow');
    a.send({ t: 'useItem', yaw: 0, pitch: 0, hand: 'off' });
    expect(server.entities.arrows.size).toBe(1);
  });
});

describe('losing and keeping it', () => {
  it('everything carried, worn and held falls at death, as it was, and nothing twice', () => {
    const { a, server } = field(), had: ItemStack[] = [];
    const put = (s: ItemStack) => { had.push(structuredClone(s)); return s; };
    GEAR.filter((g) => !/_(helmet|chestplate|leggings|boots)$/.test(g)).forEach((g, i) => {
      const def = getItem(`blockbound:${g}`)!;
      a.inv.slots[i] = put({ ...S(g, def.maxStack), ...(def.maxDamage ? { damage: 3 } : {}), ...(g === 'crossbow' ? { loaded: 'arrow' as const } : {}) });
    });
    SLOTS.forEach((s, i) => { a.inv.armor[i] = put({ ...S(`iron_${s}`), damage: 5 }); });
    a.off(put({ ...S('shield'), damage: 40 }));
    server.damage(a.p, 1000, 'generic');
    const key = (s: ItemStack) => JSON.stringify([s.item, s.count, s.damage ?? 0, s.loaded ?? '']);
    const fell = [...server.entities.items.values()].map((e) => e.stack);
    expect(fell.map(key).sort()).toEqual(had.map(key).sort());
    expect([...a.inv.slots, ...a.inv.armor, a.inv.offhand].filter(Boolean)).toEqual([]);
  });

  it('all of it survives being saved and loaded', () => {
    const inv = new Inventory();
    GEAR.slice(0, 36).forEach((g, i) => { inv.slots[i] = { ...S(g), ...(getItem(`blockbound:${g}`)!.maxDamage ? { damage: i + 1 } : {}) }; });
    inv.slots[35] = { ...S('crossbow'), damage: 100, loaded: 'arrow' };
    SLOTS.forEach((s, i) => { inv.armor[i] = { ...S(`golden_${s}`), damage: 7 }; });
    inv.offhand = { ...S('shield'), damage: 9 };
    const back = new Inventory();
    back.load(JSON.parse(JSON.stringify(inv.snapshot())));
    expect(back.snapshot()).toEqual(inv.snapshot());
  });

  it('a loaded crossbow lying on the ground is still loaded after the world was saved', () => {
    const { a, server, world } = field();
    a.hold({ ...S('crossbow'), loaded: 'arrow' });
    a.send({ t: 'drop', all: false });
    const e = [...server.entities.items.values()][0], c = world.getChunk(Math.floor(e.x / 16), Math.floor(e.z / 16))!;
    server.entities.storeInChunk(c, true);
    expect(server.entities.items.size).toBe(0);
    server.entities.chunkLoaded(c);
    expect([...server.entities.items.values()][0].stack.loaded).toBe('arrow');
  });
});

describe('in creative', () => {
  it('all of it is in the inventory', () => {
    const all = new Set(creativeItems().map((i) => i.id));
    for (const g of GEAR) expect(all.has(`blockbound:${g}`), g).toBe(true);
  });

  it('nothing wears and nothing runs out', () => {
    const mode: GameMode = 'creative', { a, b, run, server } = field();
    a.p.gameMode = mode;
    a.p.z = 2.5;
    for (const g of ['diamond_sword', 'iron_axe']) { a.hold(S(g)); a.p.attackTicker = 100; b.p.stats.invulnerable = 0; server.attackEntity(a.p, b.p.entityId); expect(a.held()).toEqual(S(g)); }
    a.hold(S('crossbow'));
    a.send({ t: 'startUse' }); run(25); a.send({ t: 'stopUse' }); a.send({ t: 'useItem', yaw: 0, pitch: 1 });
    expect(a.held()).toEqual(S('crossbow'));
    for (const g of ['egg', 'snowball']) { a.hold(S(g, 2)); a.send({ t: 'useItem', yaw: 0, pitch: 1 }); expect(a.held()!.count).toBe(2); run(5); }
  });
});
