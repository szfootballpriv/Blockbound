import { describe, expect, it, vi } from 'vitest';
import { ENCHANTMENTS, compatible, enchantment, type EnchantId } from '../../src/inventory/enchantments';
import { getItem } from '../../src/inventory/items';
import { OFFHAND_SLOT } from '../../src/inventory/Inventory';
import { DEFAULT_LAYOUT, DEFAULT_SETUP, PRESETS, cleanSetup, kitArmor, laidOut } from '../../src/pvp/kit';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { tooltipHtml } from '../../src/ui/itemText';
import { duel, idle } from './duel';
import { S, field } from './fighters';

/** Netherite between players: what it takes off a knock, what its sword does, and the kit with every enchantment but Thorns. */
vi.setConfig({ testTimeout: 40_000 });
const PIECES = ['helmet', 'chestplate', 'leggings', 'boots'];
const plain = (html: string) => html.replace(/<[^>]*>/g, '').split('\n').map((l) => l.trim());

/** Hit b once, face to face, with b wearing `n` pieces of netherite and iron elsewhere; what b is sent. */
function hit(n: number, o: { sprint?: boolean; weapon?: string; ench?: Partial<Record<EnchantId, number>>; armor?: string } = {}) {
  const f = field(), { a, b } = f;
  b.p.inventory.armor = PIECES.map((p, i) => S(`${i < n ? 'netherite' : o.armor ?? 'iron'}_${p}`));
  b.p.z = 6.5; a.p.attackTicker = 100;
  a.hold({ ...S(o.weapon ?? 'netherite_sword'), ...(o.ench ? { ench: o.ench } : {}) });
  a.p.sprinting = !!o.sprint;
  const before = b.p.stats.health;
  a.send({ t: 'attack', id: b.p.entityId });
  const k = b.of('knockback').at(-1)!;
  return { flat: Math.hypot(k.vx, k.vz), up: k.vy, harm: before - b.p.stats.health };
}

describe('knockback resistance', () => {
  // vanilla LivingEntity.knockback: strength x (1 - resistance), then v/2 - push, and up by at most 0.4.
  const FALL = -0.0784;
  it('a tenth of every knock is lost on each piece of netherite, sideways and upwards', () => {
    for (let n = 0; n <= 4; n++) {
      const s = 0.4 * (1 - 0.1 * n), k = hit(n);
      expect(k.flat, `${n} pieces`).toBeCloseTo(s, 5);
      expect(k.up, `${n} pieces`).toBeCloseTo(Math.min(0.4, FALL / 2 + s), 5);
    }
  });
  it('also of a sprint hit and of Knockback II', () => {
    for (const [o, extra] of [[{ sprint: true }, 0.5], [{ ench: { knockback: 2 } }, 1], [{ sprint: true, ench: { knockback: 2 } }, 1.5]] as const) for (const n of [0, 4]) {
      const r = 1 - 0.1 * n, k = hit(n, o);
      expect(k.flat).toBeCloseTo(0.4 * r / 2 + extra * r, 5);
      expect(k.up).toBeCloseTo(Math.min(0.4, Math.min(0.4, FALL / 2 + 0.4 * r) / 2 + extra * r), 5);
    }
  });
  it('diamond has none', () => { expect(hit(0, { armor: 'diamond' }).flat).toBeCloseTo(0.4, 5); });
  it('mobs in netherite: less from a blow and less from Punch', () => {
    const push = (dressed: boolean) => {
      const { server, a } = field(), m = server.mobs.spawn('zombie', 0.5, 64, 6, 0);
      m.noAi = true;
      for (const [i, s] of (['head', 'chest', 'legs', 'feet'] as const).entries()) m.setEquip(s, dressed ? S(`netherite_${PIECES[i]}`) : null);
      const w = server.entities.spawnArrow(0.5, 65.2, 7.5);
      w.owner = a.p.id; w.punch = 2; w.shoot(0, 0, -1, 2, 0, () => 0.5);
      let fastest = 0;
      for (let i = 0; i < 6; i++) { server.tick(); fastest = Math.max(fastest, Math.abs(m.vz)); }
      return fastest;
    };
    const bare = push(false), dressed = push(true);
    expect(bare).toBeGreaterThan(0.5);
    expect(dressed / bare).toBeCloseTo(0.6, 1);
  });
});

describe('the netherite sword', () => {
  it('does 8 against a diamond one at 7 and an iron one at 6, before armor', () => {
    const bare = (weapon: string) => {
      const { a, b } = field();
      b.p.z = 6.5; a.p.attackTicker = 100; a.hold(S(weapon));
      a.send({ t: 'attack', id: b.p.entityId });
      return 20 - b.p.stats.health;
    };
    expect(['iron_sword', 'diamond_sword', 'netherite_sword', 'netherite_axe'].map(bare)).toEqual([6, 7, 8, 10]);
  });
  it('says so, and so does the armor', () => {
    expect(plain(tooltipHtml(S('netherite_sword')))).toEqual(['Netherite Sword', '', 'When in Main Hand:', '8 Attack Damage', '1.6 Attack Speed']);
    expect(plain(tooltipHtml(S('netherite_chestplate')))).toEqual(['Netherite Chestplate', '', 'When on Body:', '+8 Armor', '+3 Armor Toughness', '+1 Knockback Resistance']);
    expect(plain(tooltipHtml(S('iron_boots')))).toEqual(['Iron Boots', '', 'When on Feet:', '+2 Armor']);
  });
});

describe('the fully enchanted kit', () => {
  const s = { ...DEFAULT_SETUP, ...PRESETS.find((p) => p.name === 'Everything')!.gear, armor: 'netherite', sword: 'netherite', axe: 'netherite', ench: 'full' } as const;
  const all = [...laidOut(s, DEFAULT_LAYOUT).slots, ...kitArmor(s)].filter((x) => !!x);
  it('has everything each thing can take, at its highest, and never Thorns or a curse', () => {
    let seen = 0;
    for (const x of all) {
      const fits = ENCHANTMENTS.filter((e) => e.on(getItem(x.item)!) && !e.curse && e.id !== 'thorns');
      const has = Object.keys(x.ench ?? {}) as EnchantId[];
      if (!fits.length) { expect(x.ench).toBeUndefined(); continue; }
      seen++;
      expect(has).not.toContain('thorns');
      for (const e of has) { expect(x.ench![e], `${x.item} ${e}`).toBe(enchantment(e).max); expect(fits.map((f) => f.id)).toContain(e); expect(enchantment(e).curse).toBeFalsy(); }
      // Nothing is left out but what another of them rules out.
      for (const f of fits) if (!has.includes(f.id)) expect(has.some((h) => !compatible(h, f.id)), `${x.item} lacks ${f.id}`).toBe(true);
      for (const p of has) for (const q of has) if (p !== q) expect(compatible(p, q)).toBe(true);
    }
    expect(seen).toBe(10); // four of armor, sword, axe, bow, crossbow, shield, flint and steel
    const of = (id: string) => all.find((x) => x.item === `blockbound:${id}`)!.ench;
    expect(of('netherite_sword')).toEqual({ sharpness: 5, sweeping_edge: 3, fire_aspect: 2, knockback: 2, looting: 3, unbreaking: 3, mending: 1 });
    expect(of('netherite_boots')).toEqual({ protection: 4, feather_falling: 4, depth_strider: 3, soul_speed: 3, unbreaking: 3, mending: 1 });
    expect(of('bow')).toEqual({ power: 5, punch: 2, flame: 1, infinity: 1, unbreaking: 3 });
  });
  it('is remembered, and there is a ready-made kit of it', () => {
    expect(cleanSetup(s)).toEqual(s);
    expect(PRESETS.find((p) => p.name === 'Netherite')!.gear).toMatchObject({ armor: 'netherite', sword: 'netherite', ench: 'full' });
  });
  it('the bot gets the same, and a fight with it comes to an end', () => {
    const d = duel({ arena: 'ruins', rounds: 1, ...PRESETS.find((p) => p.name === 'Netherite')!.gear }, idle, 'hard', 3);
    d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
    expect(d.b.player.inventory.armor).toEqual(d.a.player.inventory.armor);
    expect(d.b.player.inventory.slots).toEqual(d.a.player.inventory.slots);
    expect(d.b.player.inventory.slots[OFFHAND_SLOT] ?? d.b.player.inventory.offhand).toEqual(S('shield').item ? { item: 'blockbound:shield', count: 1, ench: { unbreaking: 3, mending: 1 } } : null);
    d.run(20 * 240, () => d.match.state.phase !== 'fight');
    expect(d.match.state.phase).not.toBe('fight');
  });
});
