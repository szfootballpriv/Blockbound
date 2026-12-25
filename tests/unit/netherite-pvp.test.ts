import { describe, expect, it, vi } from 'vitest';
import { ENCHANTMENTS, compatible, enchantment, type EnchantId } from '../../src/inventory/enchantments';
import { getItem } from '../../src/inventory/items';
import { OFFHAND_SLOT } from '../../src/inventory/Inventory';
import { DEFAULT_LAYOUT, DEFAULT_SETUP, PRESETS, cleanSetup, kitArmor, kitPieces, laidOut } from '../../src/pvp/kit';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { tooltipHtml } from '../../src/ui/itemText';
import { duel, idle } from './duel';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { flatWorld } from './helpers';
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
  it('every other armor has none, in a plain hit and in a sprint hit', () => {
    for (const armor of ['leather', 'golden', 'chainmail', 'iron', 'diamond']) {
      const k = hit(0, { armor }), s = hit(0, { armor, sprint: true });
      expect([k.flat, k.up], armor).toEqual([expect.closeTo(0.4, 5), expect.closeTo(0.3608, 5)]);
      expect([s.flat, s.up], armor).toEqual([expect.closeTo(0.7, 5), expect.closeTo(0.4, 5)]);
    }
  });
  it('how far that throws somebody who stands still, as Java works it out tick by tick', () => {
    // The motion by itself: 0.91 in the air, 0.6 x 0.91 on the ground, 0.08 of gravity and 0.98 of drag.
    const java = (flat: number, up: number) => { let d = 0, y = 0, v = flat, vy = up, ground = true; for (let i = 0; i < 80; i++) { d += v; y = Math.max(0, y + vy); const lands = y === 0 && vy < 0; v *= ground ? 0.546 : 0.91; ground = lands; vy = ((lands ? 0 : vy) - 0.08) * 0.98; if (v < 0.003) v = 0; } return d; };
    const flies = (o: Parameters<typeof hit>[1], n: number) => {
      const k = hit(n, o), w = flatWorld(3, 64), s = createPhysicsState(0.5, 64, 0.5), still = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
      for (let i = 0; i < 3; i++) tickPhysics(s, still, w); // (standing, not just put there)
      s.vx = 0; s.vz = k.flat; s.vy = k.up;
      for (let i = 0; i < 80; i++) tickPhysics(s, still, w);
      return [s.z - 0.5, java(k.flat, k.up)];
    };
    const far: Record<string, number> = {};
    for (const [name, o, n] of [['diamond', {}, 0], ['diamond sprint', { sprint: true }, 0], ['netherite', {}, 4], ['netherite sprint', { sprint: true }, 4], ['netherite sprint + Knockback II', { sprint: true, ench: { knockback: 2 } }, 4]] as const) {
      const [here, there] = flies(o, n);
      expect(here, name).toBeCloseTo(there, 3);
      far[name] = Math.round(here * 100) / 100;
    }
    expect(far['netherite sprint'] / far['diamond sprint']).toBeCloseTo(0.6, 1);
    expect(far['netherite sprint + Knockback II']).toBeGreaterThan(far['netherite sprint'] * 2);
    expect(far).toEqual({ diamond: 1.99, 'diamond sprint': 3.62, netherite: 1.03, 'netherite sprint': 2.17, 'netherite sprint + Knockback II': 5.27 });
  });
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
      for (const f of fits) if (!has.includes(f.id) && f.id !== 'knockback') expect(has.some((h) => !compatible(h, f.id)), `${x.item} lacks ${f.id}`).toBe(true);
      for (const p of has) for (const q of has) if (p !== q) expect(compatible(p, q)).toBe(true);
    }
    expect(seen).toBe(13); // four of armor, sword, axe, spear, two maces, bow, crossbow, shield, flint and steel
    const of = (id: string) => all.find((x) => x.item === `blockbound:${id}`)!.ench;
    expect(of('netherite_sword')).toEqual({ sharpness: 5, sweeping_edge: 3, fire_aspect: 2, looting: 3, unbreaking: 3, mending: 1 });
    expect(of('diamond_spear')).toMatchObject({ sharpness: 5, lunge: 3, unbreaking: 3, mending: 1 });
    expect(of('netherite_boots')).toEqual({ protection: 4, feather_falling: 4, depth_strider: 3, soul_speed: 3, unbreaking: 3, mending: 1 });
    expect(of('bow')).toEqual({ power: 5, punch: 2, flame: 1, infinity: 1, unbreaking: 3 });
  });
  it('has Knockback on the sword only when asked for, whatever else is on it', () => {
    const sword = (o: object) => kitPieces({ ...DEFAULT_SETUP, sword: 'netherite', ...o }).sword!.ench ?? {};
    for (const ench of ['none', 'max', 'full'] as const) { expect(sword({ ench }).knockback).toBeUndefined(); expect(sword({ ench, knock: 2 }).knockback).toBe(2); }
    expect(cleanSetup({ knock: 7 }).knock).toBe(0);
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
