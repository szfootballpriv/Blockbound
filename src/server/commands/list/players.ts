import { isFrame } from '../../../mobs/props';
import type { StandSlot } from '../../../mobs/propUse';
import { showIn } from '../../mobs/props';
import { CommandError } from '../../../commands/reader';
import { lay, plain, say, type Rich } from '../../../commands/rich';
import type { DamageCause, GameMode } from '../../../game/protocol';
import { ENCHANTMENTS, compatible, enchantName, enchantment, type EnchantId, type Enchants } from '../../../inventory/enchantments';
import { ARMOR_SLOT_BASE, OFFHAND_SLOT, copyStack, maxStack, type ItemStack } from '../../../inventory/Inventory';
import { getItem, type EffectId } from '../../../inventory/items';
import { EFFECTS, instantAmount } from '../../../mobs/effects';
import { MAX_LEVEL, addLevels, xpForNext } from '../../../player/xp';
import { AIR, FLUID_KIND, IS_SOLID } from '../../../world/blocks';
import { MAX_Y } from '../../../world/constants';
import type { ServerPlayer } from '../../GameServer';
import * as A from '../args';
import { Being } from '../beings';
import { change, ourPitch, ourYaw } from '../source';
import { a, command, fail, me, myself, num, ok, short, w, whom, type C, type N } from './common';

const players = () => a('targets', A.entities({ players: true }));
const all = (c: C, name = 'targets'): Being[] => (c.has(name) ? c.get<A.Who>(name).all(c.source) : [new Being(c.source.server, myself(c))]);
const MODE_NAMES: Record<GameMode, string> = { survival: 'Survival Mode', creative: 'Creative Mode', adventure: 'Adventure Mode', spectator: 'Spectator Mode' };

// --- Modes ----------------------------------------------------------------------
function setMode(c: C, targets: Being[], mode: GameMode): number {
  let n = 0;
  for (const b of targets) {
    const p = b.player!;
    if (p.gameMode === mode) continue;
    b.server.setGameMode(p, mode);
    c.source.commands.onMode?.(p, mode);
    n++;
    if (b.same(c.source.being)) ok(c, say(`Set own game mode to ${MODE_NAMES[mode]}`));
    else { if (c.source.commands.rules.get('send_command_feedback')) p.send({ t: 'line', text: say(`Your game mode has been updated to ${MODE_NAMES[mode]}`) }); ok(c, lay`Set ${b.rich}'s game mode to ${MODE_NAMES[mode]}`); }
  }
  return n;
}

// --- Effects --------------------------------------------------------------------
const MOST_TIME = 1_000_000;
function giveEffect(c: C): number {
  const id = c.get<EffectId | 'instant_health' | 'instant_damage'>('effect'), secs = c.has('seconds') ? c.get<number>('seconds') : c.has('infinite') ? -1 : null, amp = c.has('amplifier') ? c.get<number>('amplifier') : 0;
  const instant = id === 'instant_health' || id === 'instant_damage', ticks = secs === null ? 600 : secs < 0 ? -1 : secs * 20, targets = c.get<A.Who>('targets').all(c.source);
  let n = 0;
  for (const b of targets) {
    const p = b.player, m = b.mob;
    if (!p && (!m || m.lifeless)) continue;
    if (instant) {
      const e = { id, amplifier: amp, duration: 1 }, much = instantAmount(e, 1), undead = m?.def.undead ?? false, heals = (id === 'instant_health') !== undead;
      if (heals) { if (p) p.stats.heal(much); else m!.health = Math.min(m!.maxHealth, m!.health + much); } else if (p) b.server.damage(p, much, 'magic'); else b.server.mobs.hurt(m!, much, { cause: 'magic' });
      n++;
    } else if (p ? p.stats.addEffect(id, ticks, amp) : m!.addEffect(id, ticks, amp)) n++;
  }
  if (!n) fail('Unable to apply this effect (target is either immune to effects, or has something stronger)');
  const name = instant ? id === 'instant_health' ? 'Instant Health' : 'Instant Damage' : EFFECTS[id].name;
  ok(c, lay`Applied effect ${name} to ${whom(targets, 'targets')}`);
  return n;
}
function clearEffect(c: C): number {
  const targets = c.has('targets') ? c.get<A.Who>('targets').all(c.source) : [me(c)], id = c.has('effect') ? c.get<EffectId>('effect') : null;
  let n = 0;
  for (const b of targets) {
    const e = b.player?.stats.effects ?? b.mob?.effects;
    if (!e || (id ? !e.has(id) : !e.size)) continue;
    n++;
    for (const k of id ? [id] : [...e.keys()]) { if (b.player) b.player.stats.removeEffect(k); else b.mob!.removeEffect(k); }
  }
  if (!n) fail(id ? 'Target doesn\'t have the requested effect' : 'Target has no effects to remove');
  ok(c, id ? lay`Removed effect ${EFFECTS[id].name} from ${whom(targets, 'targets')}` : lay`Removed every effect from ${whom(targets, 'targets')}`);
  return n;
}

// --- Items ----------------------------------------------------------------------
export const nameOf = (s: ItemStack): Rich => [{ s: `[${s.name ?? getItem(s.item)?.displayName ?? s.item}]`, tip: getItem(s.item)?.displayName ?? s.item }];
function give(c: C): number {
  const count = c.has('count') ? c.get<number>('count') : 1, { stack } = c.get<A.ItemIs>('item'), most = maxStack(stack.item), targets = c.get<A.Who>('targets').all(c.source);
  if (count > most * 100) fail(`Can't give more than ${most * 100} of ${getItem(stack.item)!.displayName}`);
  for (const b of targets) {
    const p = b.player!;
    for (let left = count; left > 0; ) {
      const n = Math.min(most, left), over = p.inventory.addStack(copyStack(stack, n));
      left -= n;
      // What does not fit lies at their feet, and is theirs.
      if (over > 0) b.server.throwItem(p, copyStack(stack, over));
    }
    b.server.sound('entity.item.pickup', p.x, p.y, p.z, 0.2, ((b.server.rand() - b.server.rand()) * 0.7 + 1) * 2);
    b.server.markInv(p);
  }
  ok(c, lay`Gave ${count} ${nameOf(stack)} to ${whom(targets)}`);
  return targets.length;
}
function clear(c: C): number {
  const targets = all(c), test = c.has('item') ? c.get<A.ItemTest>('item') : null, most = c.has('maxCount') ? c.get<number>('maxCount') : -1;
  let n = 0;
  for (const b of targets) {
    const p = b.player!, inv = p.inventory;
    let left = most < 0 ? Infinity : most;
    const take = (s: ItemStack | null): ItemStack | null => {
      if (!s || (test && !test.fits(s))) return s;
      if (most === 0) { n += s.count; return s; }
      const k = Math.min(left, s.count);
      n += k; left -= k;
      return k >= s.count ? null : copyStack(s, s.count - k);
    };
    inv.slots = inv.slots.map(take); inv.armor = inv.armor.map(take); inv.offhand = take(inv.offhand); inv.cursor = take(inv.cursor);
    if (p.menu) p.sent.menuDirty = true;
    b.server.markInv(p);
  }
  if (!n) fail(targets.length === 1 ? `No items were found on player ${targets[0].name}` : `No items were found on ${targets.length} players`);
  ok(c, most === 0 ? lay`Found ${n} matching item(s) on ${whom(targets)}` : lay`Removed ${n} item(s) from ${whom(targets)}`);
  return n;
}
function enchant(c: C): number {
  const id = c.get<EnchantId>('enchantment'), e = enchantment(id), level = c.has('level') ? c.get<number>('level') : 1, targets = c.get<A.Who>('targets').all(c.source);
  if (level > e.max) fail(`${level} is higher than the maximum level of ${e.max} supported by that enchantment`);
  let n = 0;
  for (const b of targets) {
    const p = b.player, m = b.mob, held = p ? p.inventory.selectedStack() : m?.equipment.mainhand ?? null;
    if (!p && (!m || m.lifeless)) { if (targets.length === 1) fail(`${b.name} is not a valid entity for this command`); continue; }
    if (!held) { if (targets.length === 1) fail(`${b.name} is not holding any item`); continue; }
    const had = Object.keys(held.ench ?? {}) as EnchantId[];
    if (!e.on(getItem(held.item)!) || had.some((o) => o !== id && !compatible(o, id))) { if (targets.length === 1) fail(`${getItem(held.item)?.displayName} cannot support that enchantment`); continue; }
    held.ench = { ...held.ench, [id]: level } as Enchants;
    if (p) b.server.markInv(p); else m!.setEquip('mainhand', held);
    n++;
  }
  if (!n) fail('Nothing changed. Targets either have no item in their hands or the enchantment could not be applied');
  ok(c, lay`Applied enchantment ${enchantName(id, level)} to ${targets.length === 1 ? targets[0].rich : `${targets.length} entities`}${targets.length === 1 ? "'s item" : ''}`);
  return n;
}
/** Slots as Java names them: `weapon.mainhand`, `hotbar.3`, `armor.head`, `container.12`. */
const SLOTS: Record<string, number> = { 'weapon.offhand': OFFHAND_SLOT, 'armor.head': ARMOR_SLOT_BASE, 'armor.chest': ARMOR_SLOT_BASE + 1, 'armor.legs': ARMOR_SLOT_BASE + 2, 'armor.feet': ARMOR_SLOT_BASE + 3 };
for (let i = 0; i < 9; i++) SLOTS[`hotbar.${i}`] = i;
for (let i = 0; i < 27; i++) SLOTS[`inventory.${i}`] = 9 + i;
for (let i = 0; i < 54; i++) SLOTS[`container.${i}`] = i;
const slotNames = ['weapon', 'weapon.mainhand', 'contents', ...Object.keys(SLOTS)], slot = A.one(slotNames, (s) => `Unknown slot '${s}'`);
const MOB_SLOTS: Record<string, StandSlot> = { weapon: 'mainhand', 'weapon.offhand': 'offhand', 'weapon.mainhand': 'mainhand', 'armor.head': 'head', 'armor.chest': 'chest', 'armor.legs': 'legs', 'armor.feet': 'feet' };
function replaceItem(c: C): number {
  const at = c.get<string>('slot'), { stack } = c.get<A.ItemIs>('item'), count = c.has('count') ? c.get<number>('count') : 1, put = () => copyStack(stack, Math.min(count, maxStack(stack.item)));
  if (c.has('pos')) {
    const p = c.get<A.CellAt>('pos').at(c.source), box = c.source.server.containerNear(p.x, p.y, p.z), i = /^container\./.test(at) ? SLOTS[at] : -1;
    if (!box) return fail(`Target position ${p.x}, ${p.y}, ${p.z} is not a container`);
    if (i < 0 || i >= box.size) fail(`The target does not have slot ${at}`);
    box.set(i, put());
    ok(c, lay`Replaced a slot at ${p.x}, ${p.y}, ${p.z} with ${nameOf(stack)}`);
    return 1;
  }
  const targets = c.get<A.Who>('targets').all(c.source);
  let n = 0;
  for (const b of targets) {
    const p = b.player, m = b.mob;
    if (p) {
      const i = at === 'weapon' || at === 'weapon.mainhand' ? p.inventory.selected : SLOTS[at];
      if (i > OFFHAND_SLOT || (/^container/.test(at) && i > 35)) continue;
      if (i >= ARMOR_SLOT_BASE && i < OFFHAND_SLOT) p.inventory.armor[i - ARMOR_SLOT_BASE] = put(); else p.inventory.put(i, put());
      b.server.markInv(p); n++;
    } else if (m?.hold && /^container\./.test(at) && SLOTS[at] < m.hold.items.length) { m.hold.items[SLOTS[at]] = put(); m.hold.version++; n++; }
    else if (m?.prop && (at === 'contents' || at === 'container.0') && (isFrame(m.type) || m.type === 'item_display')) { showIn(b.server.mobs, m, put()); n++; }
    else if (m && (!m.lifeless || m.type === 'armor_stand') && MOB_SLOTS[at]) { const s = MOB_SLOTS[at]; if (s === 'offhand') m.setOffhand(put()); else m.setEquip(s, put()); n++; }
  }
  if (!n) fail(`No target has slot ${at}`);
  ok(c, lay`Replaced a slot on ${whom(targets, 'entities')} with ${nameOf(stack)}`);
  return n;
}

// --- Experience -----------------------------------------------------------------
const pointsOf = (p: ServerPlayer): number => Math.floor(p.stats.xp.progress * xpForNext(p.stats.xp.level) + 1e-6);
function xp(name: string): N {
  const add = (levels: boolean) => (c: C) => {
    const n = c.get<number>('amount'), t = all(c);
    for (const b of t) { const p = b.player!; if (levels) addLevels(p.stats.xp, n); else b.server.giveXp(p, n); }
    ok(c, lay`Gave ${n} experience ${levels ? 'levels' : 'points'} to ${whom(t)}`);
    return t.length;
  };
  const set = (levels: boolean) => (c: C) => {
    const n = c.get<number>('amount'), t = all(c);
    let k = 0;
    for (const b of t) {
      const x = b.player!.stats.xp;
      if (levels) { x.level = Math.min(MAX_LEVEL, n); k++; } else if (n < xpForNext(x.level)) { x.progress = n / xpForNext(x.level); k++; }
    }
    if (!k) fail('Cannot set experience points above the maximum points for the player\'s current level');
    ok(c, lay`Set ${n} experience ${levels ? 'levels' : 'points'} on ${whom(t)}`);
    return t.length;
  };
  const ask = (levels: boolean) => (c: C) => { const b = c.get<A.Who>('target').one(c.source), p = b.player!, n = levels ? p.stats.xp.level : pointsOf(p); ok(c, lay`${b.rich} has ${n} experience ${levels ? 'levels' : 'points'}`, false); return n; };
  return command(name,
    w('add').add(players().add(a('amount', A.int()).does(add(false)).add(w('points').does(add(false)), w('levels').does(add(true))))),
    w('set').add(players().add(a('amount', A.int(0)).does(set(false)).add(w('points').does(set(false)), w('levels').does(set(true))))),
    w('query').add(a('target', A.entities({ players: true, single: true })).add(w('points').does(ask(false)), w('levels').does(ask(true)))));
}

// --- Going somewhere --------------------------------------------------------------
/** Into this dimension if they are in another, and to the place. */
export function bring(c: C, b: Being, x: number, y: number, z: number, yaw?: number, pitch?: number): void {
  const to = c.source.server;
  if (Math.abs(x) > 3e7 || Math.abs(z) > 3e7 || Math.abs(y) > 2e7) fail('Invalid position for teleport');
  if (b.server === to) { b.moveTo(x, y, z, yaw, pitch); return; }
  const p = b.player, m = b.mob;
  if (p) { b.server.dimensions!.travel(p, { to: to.world.dimension.id, x, y, z, reach: 1, arrive: () => ({ x, y, z, ...(yaw !== undefined ? { yaw } : {}) }) }); return; }
  if (!to.world.isLoadedAt(x, z)) fail('That position is not loaded');
  if (m) { const s = m.save(); b.server.mobs.remove(m); to.mobs.load({ ...s, x, y, z, vx: 0, vy: 0, vz: 0, ...(yaw !== undefined ? { yaw } : {}) }); return; }
  fail(`${b.name} cannot be brought to another dimension`);
}
function tp(c: C): number {
  const targets = c.has('targets') ? c.get<A.Who>('targets').all(c.source) : [me(c)];
  if (c.has('destination')) {
    const d = c.get<A.Who>('destination').one(c.source), there = { ...c, source: { ...c.source, server: d.server } } as C;
    for (const b of targets) bring(there, b, d.x, d.y, d.z, d.yaw, d.pitch);
    ok(c, lay`Teleported ${whom(targets, 'entities')} to ${d.rich}`);
    return targets.length;
  }
  const where = c.get<A.Place>('location'), at = where.at(c.source);
  let turn: { yaw: number; pitch: number } | null = null;
  if (c.has('rotation')) { const r = c.get<A.Turn>('rotation').at(c.source); turn = { yaw: ourYaw(r.yaw), pitch: ourPitch(r.pitch) }; }
  for (const b of targets) {
    const look = c.has('facing') ? c.get<A.Place>('facing').at(c.source) : c.has('facingEntity') ? eye(c.get<A.Who>('facingEntity').one(c.source), c.has('anchor') && c.get<string>('anchor') === 'eyes') : null;
    const t = look ? towards(at.x, at.y + (c.source.eyes ? b.eyes : 0), at.z, look) : turn;
    // (Whoever is not asked to turn keeps looking where they look.)
    bring(c, b, at.x, at.y, at.z, t?.yaw, t?.pitch);
  }
  ok(c, lay`Teleported ${whom(targets, 'entities')} to ${num(at.x)}, ${num(at.y)}, ${num(at.z)}`);
  return targets.length;
}
export const eye = (b: Being, eyes: boolean) => ({ x: b.x, y: b.y + (eyes ? b.eyes : 0), z: b.z });
/** Which way to look, from a point to another. */
export function towards(x: number, y: number, z: number, o: { x: number; y: number; z: number }): { yaw: number; pitch: number } {
  const dx = o.x - x, dy = o.y - y, dz = o.z - z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}
function teleport(name: string): N {
  const facing = () => w('facing').add(a('facing', A.vec3()).does(tp), w('entity').add(a('facingEntity', A.entities({ single: true })).does(tp).add(a('anchor', A.anchor).does(tp))));
  return command(name,
    a('location', A.vec3()).does(tp),
    a('destination', A.entities({ single: true })).does(tp),
    a('targets', A.entities()).add(a('location', A.vec3()).does(tp).add(a('rotation', A.rotation).does(tp), facing()), a('destination', A.entities({ single: true })).does(tp)));
}
function spawnpoint(c: C): number {
  const t = all(c), s = c.source, p = c.has('pos') ? c.get<A.CellAt>('pos').at(s) : { x: Math.floor(s.x), y: Math.floor(s.y), z: Math.floor(s.z) }, dimension = s.server.world.dimension.id;
  for (const b of t) b.player!.spawnPoint = { ...p, dimension, forced: true };
  ok(c, lay`Set spawn point to ${p.x}, ${p.y}, ${p.z} in ${dimension.replace('blockbound:', '')} for ${whom(t)}`);
  return t.length;
}
function spread(c: C): number {
  const { x, z } = c.get<A.Place>('center').at(c.source), gap = c.get<number>('spreadDistance'), range = c.get<number>('maxRange'), under = c.has('maxHeight') ? c.get<number>('maxHeight') : MAX_Y, targets = c.get<A.Who>('targets').all(c.source), { server } = c.source, world = server.world;
  if (range < gap + 1) fail(`The maximum range has to be at least ${gap + 1}`);
  const ground = (px: number, pz: number): number | null => {
    if (!world.isLoadedAt(px, pz)) return null;
    let y = Math.min(under, MAX_Y - 1), open = 0;
    for (; y > world.minY; y--) { const id = world.getBlock(px, y, pz); if (id === AIR || (!IS_SOLID[id] && !FLUID_KIND[id])) open++; else { if (open >= 2 && !FLUID_KIND[id]) return y + 1; open = 0; } }
    return null;
  };
  const spots: { x: number; y: number; z: number }[] = [];
  for (const b of targets) {
    let got: { x: number; y: number; z: number } | null = null;
    for (let i = 0; i < 4000 && !got; i++) {
      const px = Math.floor(x + (server.rand() * 2 - 1) * range), pz = Math.floor(z + (server.rand() * 2 - 1) * range);
      if (spots.some((o) => Math.hypot(o.x - px - 0.5, o.z - pz - 0.5) < gap)) continue;
      const y = ground(px, pz);
      if (y !== null) got = { x: px + 0.5, y, z: pz + 0.5 };
    }
    if (!got) return fail(`Could not spread ${targets.length} entities around ${short(x)}, ${short(z)} (too many entities for space - try using spread of at most ${short(range / Math.max(1, Math.sqrt(targets.length)))})`);
    spots.push(got);
    bring(c, b, got.x, got.y, got.z);
  }
  ok(c, lay`Spread ${whom(targets, 'entities')} around ${short(x)}, ${short(z)}`);
  return targets.length;
}
function ride(c: C): number {
  const b = c.get<A.Who>('target').one(c.source);
  if (c.has('vehicle')) {
    const v = c.get<A.Who>('vehicle').one(c.source), m = v.mob;
    if (v.player) fail('Players cannot be ridden');
    if (!m || m === b.mob || v.server !== b.server || (m.vehicle && m.rootVehicle === b.mob)) return fail(`${b.name} can't start riding ${v.name}`);
    if (b.player ? !b.server.getOn(b.player, m) : !b.mob || b.mob.vehicle === m || (b.mob.mount(m), false)) return fail(`${b.name} couldn't start riding ${v.name}`);
    ok(c, lay`${b.rich} started riding ${v.rich}`);
    return 1;
  }
  const from = b.player ? b.server.mounted(b.player) : b.mob?.vehicle;
  if (!from) return fail(`${b.name} is not riding any vehicle`);
  if (b.player) b.server.getOff(b.player); else b.mob!.dismount();
  ok(c, lay`${b.rich} stopped riding ${new Being(b.server, from).rich}`);
  return 1;
}

// --- Harm -------------------------------------------------------------------------
const HARMS: Record<string, DamageCause> = {
  generic: 'generic', generic_kill: 'genericKill', fall: 'fall', lava: 'lava', in_fire: 'inFire', on_fire: 'onFire', drown: 'drown', in_wall: 'inWall', cactus: 'cactus', starve: 'starve', out_of_world: 'outOfWorld', magic: 'magic', cramming: 'cramming', wither: 'wither',
  explosion: 'explosion', wither_skull: 'witherSkull', hot_floor: 'hotFloor', campfire: 'campfire', lightning_bolt: 'lightning', sweet_berry_bush: 'sweetBerryBush', mob_attack: 'mob', player_attack: 'player', arrow: 'arrow', trident: 'trident', thorns: 'thorns', fireball: 'fireball', falling_anvil: 'fallingAnvil', falling_stalactite: 'fallingStalactite', stalagmite: 'stalagmite',
};
const harm = A.one(Object.keys(HARMS), (s) => `Can't find element '${s}' of type 'damage_type'`);
function damage(c: C): number {
  const b = c.get<A.Who>('target').one(c.source), n = c.get<number>('amount'), cause = c.has('damageType') ? HARMS[c.get<string>('damageType')] : 'generic', by = c.has('entity') ? c.get<A.Who>('entity').one(c.source) : null, { player: p, mob: m } = b;
  const from = by?.player ? by.player : by ? { x: by.x, z: by.z } : c.has('location') ? c.get<A.Place>('location').at(c.source) : undefined;
  const dealt = p ? b.server.damage(p, n, cause, from) : m ? b.server.mobs.hurt(m, n, { cause, ...(from ? { x: from.x, z: from.z } : {}), ...(by?.player ? { player: { id: by.player.id } } : {}) } as Parameters<typeof b.server.mobs.hurt>[2]) : 0;
  if (!(dealt > 0)) fail('Target is invulnerable to the given damage');
  ok(c, lay`Applied ${short(n)} damage to ${b.rich}`);
  return 1;
}

// --- Words ------------------------------------------------------------------------
function tell(c: C): number {
  const t = c.get<A.Who>('targets').all(c.source), text = c.get<(s: C['source']) => Rich>('message')(c.source), s = c.source, name: Rich = s.being?.rich ?? say(s.name), quiet = { c: '#AAAAAA', i: 1 as const }, grey = (r: Rich) => r.map((o) => ({ ...o, ...quiet }));
  for (const b of t) {
    const by = s.being?.player, no = by && by !== b.player && s.commands.house?.mayWrite(by.id, b.player!.id);
    if (no) fail(no);
    if (by && by !== b.player) s.commands.house?.hears(b.player!.id, by.id, plain(text));
    b.player!.send({ t: 'line', text: grey(lay`${name} whispers to you: ${s.being?.player ? s.commands.tame(text, b.player!) : text}`) });
    s.out?.(grey(lay`You whisper to ${b.rich}: ${text}`), 'ok');
  }
  return t.length;
}
function title(c: C, part: 'title' | 'subtitle' | 'actionbar'): number {
  const t = c.get<A.Who>('targets').all(c.source), text = c.get<(s: C['source']) => Rich>('title');
  for (const b of t) b.player!.send({ t: 'title', part, text: text(change(c.source, { being: b })) });
  ok(c, lay`Showing new ${part === 'actionbar' ? 'actionbar title' : part} for ${whom(t)}`);
  return t.length;
}
const component = () => a('title', A.component_);

export const PLAYER_COMMANDS = (): N[] => [
  command('gamemode', a('gamemode', A.gamemode).does((c) => setMode(c, [new Being(c.source.server, myself(c))], c.get('gamemode'))).add(a('target', A.entities({ players: true })).does((c) => setMode(c, c.get<A.Who>('target').all(c.source), c.get('gamemode'))))),
  command('defaultgamemode', a('gamemode', A.gamemode).does((c) => {
    const mode = c.get<GameMode>('gamemode');
    c.source.commands.mode = mode;
    ok(c, say(`The default game mode is now ${MODE_NAMES[mode]}`));
    return 0;
  })),
  command('effect',
    w('give').add(a('targets', A.entities()).add(a('effect', A.effect).does(giveEffect).add(
      a('seconds', A.int(1, MOST_TIME)).does(giveEffect).add(a('amplifier', A.int(0, 255)).does(giveEffect).add(a('hideParticles', A.bool).does(giveEffect))),
      a('infinite', A.one(['infinite'] as const, (s) => `Expected integer, found '${s}'`)).does(giveEffect).add(a('amplifier', A.int(0, 255)).does(giveEffect).add(a('hideParticles', A.bool).does(giveEffect)))))),
    w('clear').does(clearEffect).add(a('targets', A.entities()).does(clearEffect).add(a('effect', A.effect).does(clearEffect)))),
  command('give', a('targets', A.entities({ players: true })).add(a('item', A.item).does(give).add(a('count', A.int(1)).does(give)))),
  command('clear').does(clear).add(a('targets', A.entities({ players: true })).does(clear).add(a('item', A.itemTest).does(clear).add(a('maxCount', A.int(0)).does(clear)))),
  command('enchant', a('targets', A.entities()).add(a('enchantment', A.enchant).does(enchant).add(a('level', { ...A.int(0), suggest: (h) => { const e = ENCHANTMENTS.find((o) => o.id === h.args.get('enchantment')); return e ? Array.from({ length: e.max }, (_, i) => String(i + 1)) : []; } }).does(enchant)))),
  command('item', w('replace').add(
    w('block').add(a('pos', A.blockPos).add(a('slot', slot).add(w('with').add(a('item', A.item).does(replaceItem).add(a('count', A.int(1, 99)).does(replaceItem)))))),
    w('entity').add(a('targets', A.entities()).add(a('slot', slot).add(w('with').add(a('item', A.item).does(replaceItem).add(a('count', A.int(1, 99)).does(replaceItem)))))))),
  xp('experience'), xp('xp'),
  teleport('teleport'), teleport('tp'),
  command('spawnpoint').does(spawnpoint).add(a('targets', A.entities({ players: true })).does(spawnpoint).add(a('pos', A.blockPos).does(spawnpoint))),
  command('spreadplayers', a('center', A.vec2).add(a('spreadDistance', A.float(0)).add(a('maxRange', A.float(1)).add(
    a('respectTeams', A.bool).add(a('targets', A.entities()).does(spread)),
    w('under').add(a('maxHeight', A.int()).add(a('respectTeams', A.bool).add(a('targets', A.entities()).does(spread)))))))),
  command('ride', a('target', A.entities({ single: true })).add(w('mount').add(a('vehicle', A.entities({ single: true })).does(ride)), w('dismount').does(ride))),
  command('rotate', a('target', A.entities({ single: true })).add(
    a('rotation', A.rotation).does((c) => { const b = c.get<A.Who>('target').one(c.source), r = c.get<A.Turn>('rotation').at(change(c.source, { yaw: b.yaw, pitch: b.pitch })); b.moveTo(b.x, b.y, b.z, ourYaw(r.yaw), ourPitch(r.pitch)); ok(c, lay`Rotated ${b.rich}`); return 1; }),
    w('facing').add(
      a('facing', A.vec3()).does((c) => { const b = c.get<A.Who>('target').one(c.source), t = towards(b.x, b.y + b.eyes, b.z, c.get<A.Place>('facing').at(c.source)); b.moveTo(b.x, b.y, b.z, t.yaw, t.pitch); ok(c, lay`Rotated ${b.rich}`); return 1; }),
      w('entity').add(a('facingEntity', A.entities({ single: true })).does(faceEntity).add(a('anchor', A.anchor).does(faceEntity)))))),
  command('kill').does((c) => { const b = me(c); b.kill(); ok(c, lay`Killed ${b.rich}`); return 1; }).add(a('targets', A.entities()).does((c) => {
    const t = c.get<A.Who>('targets').all(c.source), name = whom(t, 'entities');
    for (const b of t) b.kill();
    ok(c, lay`Killed ${name}`);
    return t.length;
  })),
  command('damage', a('target', A.entities({ single: true })).add(a('amount', A.float(0)).does(damage).add(a('damageType', harm).does(damage).add(w('at').add(a('location', A.vec3()).does(damage)), w('by').add(a('entity', A.entities({ single: true })).does(damage)))))),
  command('tag', a('targets', A.entities()).add(
    w('add').add(a('name', A.word()).does((c) => tag(c, true))),
    w('remove').add(a('name', A.word((h) => new Set((h.args.get('targets') as A.Who).any(h.source).flatMap((b) => [...b.tags])))).does((c) => tag(c, false))),
    w('list').does((c) => {
      const t = c.get<A.Who>('targets').all(c.source), tags = new Set(t.flatMap((b) => [...b.tags]));
      if (t.length === 1) ok(c, tags.size ? lay`${t[0].rich} has ${tags.size} tags: ${[...tags].join(', ')}` : lay`${t[0].rich} has no tags`, false);
      else ok(c, say(tags.size ? `The ${t.length} entities have ${tags.size} total tags: ${[...tags].join(', ')}` : `There are no tags on the ${t.length} entities`), false);
      return tags.size;
    }))),
  command('title', a('targets', A.entities({ players: true })).add(
    w('clear').does((c) => { const t = c.get<A.Who>('targets').all(c.source); for (const b of t) b.player!.send({ t: 'title', part: 'clear' }); ok(c, lay`Cleared titles for ${whom(t)}`); return t.length; }),
    w('reset').does((c) => { const t = c.get<A.Who>('targets').all(c.source); for (const b of t) b.player!.send({ t: 'title', part: 'reset' }); ok(c, lay`Reset title options for ${whom(t)}`); return t.length; }),
    w('title').add(component().does((c) => title(c, 'title'))), w('subtitle').add(component().does((c) => title(c, 'subtitle'))), w('actionbar').add(component().does((c) => title(c, 'actionbar'))),
    w('times').add(a('fadeIn', A.time()).add(a('stay', A.time()).add(a('fadeOut', A.time()).does((c) => {
      const t = c.get<A.Who>('targets').all(c.source);
      for (const b of t) b.player!.send({ t: 'title', part: 'times', times: [c.get('fadeIn'), c.get('stay'), c.get('fadeOut')] });
      ok(c, lay`Changed title display times for ${whom(t)}`);
      return t.length;
    })))))),
  command('tellraw', a('targets', A.entities({ players: true })).add(a('message', A.component_).does((c) => {
    const t = c.get<A.Who>('targets').all(c.source), text = c.get<(s: C['source']) => Rich>('message');
    for (const b of t) b.player!.send({ t: 'line', text: text(change(c.source, { being: b })) });
    return t.length;
  }))),
  command('say', a('message', A.message).does((c) => { const s = c.source; s.commands.say(lay`[${s.being?.rich ?? s.name}] ${c.get<(s: C['source']) => Rich>('message')(s)}`, s.being?.player ?? null); return 1; })),
  command('me', a('action', A.message).does((c) => { const s = c.source; s.commands.say(lay`* ${s.being?.rich ?? s.name} ${c.get<(s: C['source']) => Rich>('action')(s)}`, s.being?.player ?? null); return 1; })),
  ...['tell', 'msg', 'w'].map((n) => command(n, a('targets', A.entities({ players: true })).add(a('message', A.message).does(tell)))),
];
function faceEntity(c: C): number {
  const b = c.get<A.Who>('target').one(c.source), t = towards(b.x, b.y + b.eyes, b.z, eye(c.get<A.Who>('facingEntity').one(c.source), c.has('anchor') && c.get<string>('anchor') === 'eyes'));
  b.moveTo(b.x, b.y, b.z, t.yaw, t.pitch);
  ok(c, lay`Rotated ${b.rich}`);
  return 1;
}
function tag(c: C, on: boolean): number {
  const t = c.get<A.Who>('targets').all(c.source), name = c.get<string>('name');
  let n = 0;
  for (const b of t) if (on ? !b.tags.has(name) && b.tags.size < 1024 : b.tags.has(name)) { if (on) b.tags.add(name); else b.tags.delete(name); n++; }
  if (!n) throw new CommandError(on ? 'Target either already has the tag or has too many tags' : 'Target does not have this tag');
  ok(c, on ? lay`Added tag '${name}' to ${whom(t, 'entities')}` : lay`Removed tag '${name}' from ${whom(t, 'entities')}`);
  return n;
}
