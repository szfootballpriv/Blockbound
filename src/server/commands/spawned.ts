import { getItem } from '../../inventory/items';
import { SPAWNER_KEYS, putSpawner } from './spawnerData';
import { CommandError, bare } from '../../commands/reader';
import type { Value } from '../../commands/rich';
import { cleanName } from '../../inventory/Inventory';
import type { EffectId } from '../../inventory/items';
import { POTION_IDS, potionItem, type PotionId } from '../../inventory/potions';
import { BODY_TYPES, EQUIP_SLOTS, MOBS, type EquipSlot, type MobType } from '../../mobs/defs';
import { EFFECT_IDS } from '../../mobs/effects';
import { AIR, SHEEP_WOOL_COLOURS, type SheepColour } from '../../world/blocks';
import { blockWith, defaultBlock } from '../../world/props';
import { hungAt, isHung, isProp } from '../../mobs/props';
import type { GameServer } from '../GameServer';
import { bornAt, type Mob, type SavedMob } from '../mobs/Mob';
import { FACES, LAYERS, MANNEQUIN_POSES, type Mannequin, type MannequinPose } from '../../mobs/mannequin';
import { plainText, slotsOf, stackOf, type Nbt } from './stackData';
export { slotsOf, stackOf, type Nbt };
import { Being, type SpawnedThing } from './beings';
import { propAt, putProp } from './propData';
import { ourPitch, ourYaw } from './source';

const isMap = (v: Value | undefined): v is Nbt => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (k: string, v: Value, min = -Infinity, max = Infinity): number => { if (typeof v !== 'number' || v < min || v > max) throw new CommandError(`Invalid value for ${k}: ${JSON.stringify(v)}`); return v; };
const flag = (v: Value): boolean => v === true || v === 1;
const three = (k: string, v: Value): [number, number, number] => { if (!Array.isArray(v) || v.length !== 3) throw new CommandError(`${k} takes three numbers`); return [num(k, v[0]), num(k, v[1]), num(k, v[2])]; };

/** What is kept of everything there is, and of an armor stand beside. */
const OF_PROPS: ReadonlySet<string> = new Set(['id', 'Pos', 'Motion', 'Rotation', 'CustomName', 'CustomNameVisible', 'Fire', 'Air', 'Invulnerable', 'Glowing', 'Tags', 'NoGravity']), OF_STANDS: ReadonlySet<string> = new Set(['Health', 'equipment', 'HandItems', 'ArmorItems']);
const SLOTS: Record<string, EquipSlot> = { mainhand: 'mainhand', head: 'head', chest: 'chest', legs: 'legs', feet: 'feet' };
const COLOURS = SHEEP_WOOL_COLOURS;
const colour = (v: Value): SheepColour => { const c = typeof v === 'number' ? COLOURS[v] : COLOURS.find((o) => o === v); if (!c) throw new CommandError(`Unknown colour: ${String(v)}`); return c; };

type Put = (s: SavedMob, v: Value, k: string) => void;
/** What may be said of a mob, by the name Java saves it under. */
const MOB_DATA: Record<string, Put> = {
  id: () => undefined,
  Pos: (s, v, k) => { [s.x, s.y, s.z] = three(k, v); },
  Motion: (s, v, k) => { [s.vx, s.vy, s.vz] = three(k, v); },
  Rotation: (s, v, k) => { if (!Array.isArray(v) || v.length < 1) throw new CommandError('Rotation takes two numbers'); s.yaw = ourYaw(num(k, v[0])); if (v.length > 1) ourPitch(num(k, v[1])); },
  CustomName: (s, v) => { const n = cleanName(plainText(v)); if (n) { s.name = n; s.persistent = true; } },
  CustomNameVisible: () => undefined,
  Health: (s, v, k) => { s.health = num(k, v, 0, 1e6); },
  Fire: (s, v, k) => { s.fire = num(k, v, -1, 1e6); },
  Air: (s, v, k) => { s.air = num(k, v, 0, 6000); },
  NoAI: (s, v) => { s.noAi = flag(v); },
  NoGravity: (s, v) => { s.weightless = flag(v); },
  Invulnerable: (s, v) => { s.invulnerable = flag(v); },
  Glowing: (s, v) => { s.glowing = flag(v); },
  PersistenceRequired: (s, v) => { s.persistent = flag(v); },
  CanPickUpLoot: (s, v) => { s.canPickUpLoot = flag(v); },
  Tags: (s, v) => { if (!Array.isArray(v)) throw new CommandError('Tags takes a list'); s.tags = v.map(String); },
  Age: (s, v, k) => { s.growAge = num(k, v, -1e6, 1e6); s.baby = s.growAge < 0; },
  IsBaby: (s, v) => { s.baby = flag(v); if (s.baby && MOBS[s.mob].category === 'creature') s.growAge = bornAt(s.mob); },
  InLove: (s, v, k) => { s.inLove = num(k, v, 0, 1e6); },
  Color: (s, v) => { s.colour = colour(v); },
  Sheared: (s, v) => { s.sheared = flag(v); },
  Size: (s, v, k) => { s.variant = String(2 ** Math.round(Math.log2(num(k, v, 0, 7) + 1))); },
  variant: (s, v) => { s.variant = bare(String(v)); },
  Variant: (s, v) => { s.variant = bare(String(v)); },
  Type: (s, v) => { s.variant = bare(String(v)); },
  CollarColor: (s, v) => { s.collar = colour(v); },
  Sitting: (s, v) => { s.sitting = flag(v); },
  Tame: (s, v) => { if (flag(v)) s.owner ??= 'nobody'; },
  equipment: (s, v) => { if (!isMap(v)) throw new CommandError('equipment takes a list of slots'); for (const [k, o] of Object.entries(v)) wear(s, k, o); },
  drop_chances: (s, v) => { if (isMap(v)) for (const [k, o] of Object.entries(v)) { if (!SLOTS[k]) throw new CommandError(`Unknown slot '${k}'`); (s.dropChances ??= {})[SLOTS[k]] = num(k, o, 0, 2); } },
  HandItems: (s, v) => { if (Array.isArray(v)) v.forEach((o, i) => { if (isMap(o) && o.id) wear(s, i ? 'offhand' : 'mainhand', o); }); },
  ArmorItems: (s, v) => { if (Array.isArray(v)) v.forEach((o, i) => { if (isMap(o) && o.id) wear(s, ['feet', 'legs', 'chest', 'head'][i], o); }); },
  active_effects: (s, v) => {
    if (!Array.isArray(v)) throw new CommandError('active_effects takes a list');
    s.effects = v.map((e) => {
      const id = isMap(e) ? bare(String(e.id)) : '';
      if (!isMap(e) || !(EFFECT_IDS as string[]).includes(id)) throw new CommandError(`Can't find element '${id}' of type 'mob_effect'`);
      return { id: id as EffectId, duration: num('duration', e.duration ?? 1, -1, 1e6), amplifier: num('amplifier', e.amplifier ?? 0, 0, 255) };
    });
  },
  Items: (s, v) => { const size = s.cart?.hold?.length ?? s.craft?.hold?.length ?? HOLDS[s.mob] ?? 0; if (!size) throw new CommandError(`${MOBS[s.mob].displayName} holds nothing`); const hold = slotsOf(v, size); if (MOBS[s.mob].cart) s.cart = { ...s.cart, hold }; else s.craft = { ...s.craft, hold } as SavedMob['craft']; },
  Fuel: (s, v, k) => { s.cart = { ...s.cart, fuel: num(k, v, 0, 32000), push: s.cart?.push ?? [0, 0] }; },
  fuse: (s, v, k) => { s.cart = { ...s.cart, fuse: num(k, v, -1, 32000) }; },
  Command: (s, v) => { s.cart = { ...s.cart, cell: { ...s.cart?.cell, command: String(v) } }; },
  ...Object.fromEntries(SPAWNER_KEYS.map((k) => [k, (s: SavedMob, v: Value) => { const cage = { ...s.cart?.cage }; putSpawner(cage, k, v); s.cart = { ...s.cart, cage }; }])),
  profile: (s, v) => { s.man = { ...s.man, ...profileOf(v) }; },
  pose: (s, v) => { const p = bare(String(v)) as MannequinPose; if (!MANNEQUIN_POSES.includes(p)) throw new CommandError(`Invalid value for pose: ${JSON.stringify(v)}`); s.man = { ...s.man, pose: p }; },
  immovable: (s, v) => { s.man = { ...s.man, still: flag(v) || undefined }; },
  description: (s, v) => { s.man = { ...s.man, says: s.man?.says === null ? null : plainText(v) }; },
  hide_description: (s, v) => { if (flag(v)) s.man = { ...s.man, says: null }; },
  main_hand: (s, v) => { if (v !== 'left' && v !== 'right') throw new CommandError(`Invalid value for main_hand: ${JSON.stringify(v)}`); s.lefty = v === 'left'; },
  hidden_layers: (s, v) => {
    if (!Array.isArray(v)) throw new CommandError('hidden_layers takes a list');
    s.man = { ...s.man, bare: v.reduce<number>((n, o) => { const i = (LAYERS as readonly string[]).indexOf(bare(String(o))); if (i < 0) throw new CommandError(`Unknown layer '${String(o)}'`); return n | (1 << i); }, 0) };
  },
  TrackOutput: (s, v) => { const { mute: _, ...cell } = s.cart?.cell ?? {}; s.cart = { ...s.cart, cell: v ? cell : { ...cell, mute: 1 } }; },
};
/** Whose clothes: a name, one of Java's nine faces by its texture, or (here) the clothes themselves. */
function profileOf(v: Value): Partial<Mannequin> {
  if (typeof v === 'string') return { of: v, outfit: undefined };
  if (!isMap(v)) throw new CommandError('profile takes a name or a list of fields');
  const face = typeof v.texture === 'string' ? FACES[v.texture.split('/').pop()!] : undefined;
  if (v.texture !== undefined && !face) throw new CommandError(`There is no face '${String(v.texture)}'`);
  return { ...(typeof v.name === 'string' ? { of: v.name } : {}), ...(face ? { outfit: face } : {}) };
}
const HOLDS: Partial<Record<MobType, number>> = { chest_minecart: 27, hopper_minecart: 5 };
/** What only some have. */
const ONLY: Record<string, (t: MobType) => boolean> = {
  ...Object.fromEntries(['profile', 'pose', 'immovable', 'description', 'hide_description', 'main_hand', 'hidden_layers'].map((k) => [k, (t: MobType) => t === 'mannequin'])),
  Color: (t) => t === 'sheep', Sheared: (t) => t === 'sheep' || t === 'bogged', Size: (t) => t === 'slime' || t === 'magma_cube' || t === 'phantom', CollarColor: (t) => t === 'wolf' || t === 'cat', Fuel: (t) => t === 'furnace_minecart',
  fuse: (t) => t === 'tnt_minecart', Command: (t) => t === 'command_block_minecart', TrackOutput: (t) => t === 'command_block_minecart', ...Object.fromEntries(SPAWNER_KEYS.map((k) => [k, (t: MobType) => t === 'spawner_minecart'])),
};
function wear(s: SavedMob, slot: string, v: Value): void {
  const at = SLOTS[slot], st = stackOf(v);
  if (slot === 'offhand') { if (st) s.offhand = st; return; }
  if (!at || !(EQUIP_SLOTS as readonly string[]).includes(at)) throw new CommandError(`Unknown slot '${slot}'`);
  if (st) (s.equipment ??= {})[at] = st;
}

/** Bring something into the world, and say who it is (a bolt of lightning is nobody). */
export function summon(server: GameServer, type: MobType | SpawnedThing, x: number, y: number, z: number, nbt: Nbt = {}, yaw = 0): Being | null {
  if (!server.world.isLoadedAt(x, z)) throw new CommandError('That position is not loaded');
  if (!(BODY_TYPES as readonly string[]).includes(type)) return thing(server, type as SpawnedThing, x, y, z, nbt);
  const t = type as MobType, def = MOBS[t];
  // (Java's nought is south; what moves by itself turns as it likes anyway.)
  if (isProp(t) || t === 'mannequin') yaw = Math.PI;
  if (def.category === 'monster' && server.difficulty === 'peaceful' && !server.mobs.staysOnPeaceful(t)) throw new CommandError(`Monsters cannot be summoned in Peaceful difficulty`);
  const { Passengers, ...own } = nbt;
  let m: Mob;
  if (isProp(t) && !Object.keys(own).length) { const p = propAt(t, x, y, z), at = p.at ? hungAt(t, p) : { x, y, z }; m = server.mobs.place(t, at.x, at.y, at.z, isHung(t) ? 0 : yaw, p); }
  else if (!Object.keys(own).length) m = def.cart || def.craft ? server.mobs.spawn(t, x, y, z, yaw) : server.mobs.spawnFinalized(t, x, y, z, yaw, 'command');
  else {
    const first = isProp(t) ? server.mobs.place(t, x, y, z, isHung(t) ? 0 : yaw, propAt(t, x, y, z)) : server.mobs.spawn(t, x, y, z, yaw), s = first.save();
    server.mobs.remove(first);
    for (const [k, v] of Object.entries(own)) {
      if (isProp(t) && putProp(s, k, v)) continue;
      const put = MOB_DATA[k];
      if (!put || (isProp(t) && !OF_PROPS.has(k) && !(t === 'armor_stand' && OF_STANDS.has(k))) || (ONLY[k] && !ONLY[k](t))) throw new CommandError(`Nothing is known of '${k}' for ${def.displayName}`);
      put(s, v, k);
    }
    // (Somebody who is here lends it what they wear; else it is dressed by the sound of the name.)
    if (s.man?.of && !s.man.outfit) { const o = [...server.players.values()].find((p) => p.name.toLowerCase() === s.man!.of!.toLowerCase())?.outfit; if (o) s.man.outfit = o; }
    const got = server.mobs.load(s);
    if (!got) throw new CommandError('Unable to summon entity');
    if (!isProp(t) && (own.variant ?? own.Variant ?? own.Type) !== undefined && got.variant !== s.variant) { server.mobs.remove(got); throw new CommandError(`${def.displayName} does not come as '${s.variant}'`); }
    m = got;
  }
  if (Passengers !== undefined) {
    if (!Array.isArray(Passengers)) throw new CommandError('Passengers takes a list');
    for (const p of Passengers) {
      const id = isMap(p) ? bare(String(p.id ?? '')) : '';
      if (!isMap(p) || !(BODY_TYPES as readonly string[]).includes(id)) throw new CommandError(`Can't find element '${id}' of type 'entity_type'`);
      const rider = summon(server, id as MobType, x, y, z, p, yaw)!.mob!;
      rider.mount(m);
      rider.positionOnVehicle();
    }
  }
  return new Being(server, m);
}

function thing(server: GameServer, type: SpawnedThing, x: number, y: number, z: number, nbt: Nbt): Being | null {
  const { entities } = server, known = (...keys: string[]) => { for (const k of Object.keys(nbt)) if (!['id', 'Tags', 'Motion', ...keys].includes(k)) throw new CommandError(`Nothing is known of '${k}' for ${type}`); };
  const done = (e: Being['body'] & { vx?: number; vy?: number; vz?: number }): Being => {
    if (nbt.Motion !== undefined) { const v = three('Motion', nbt.Motion); try { [e.vx, e.vy, e.vz] = v; } catch { /* a cloud hangs still */ } }
    const b = new Being(server, e);
    if (Array.isArray(nbt.Tags)) for (const t of nbt.Tags) b.tags.add(String(t));
    return b;
  };
  switch (type) {
    case 'item': {
      known('Item', 'PickupDelay', 'Age');
      const s = stackOf(nbt.Item);
      if (!s) throw new CommandError('An item needs to know what it is: {Item:{id:"stone"}}');
      const e = entities.spawnItem(x, y, z, s, [0, 0, 0], nbt.PickupDelay === undefined ? 0 : num('PickupDelay', nbt.PickupDelay, 0, 32767))!;
      if (nbt.Age !== undefined) e.age = num('Age', nbt.Age, -32768, 6000);
      return done(e);
    }
    case 'experience_orb': { known('Value'); return done(entities.spawnOrb(x, y, z, nbt.Value === undefined ? 1 : num('Value', nbt.Value, 1, 32767))); }
    case 'tnt': {
      known('fuse', 'Fuse');
      const e = entities.spawnFalling(defaultBlock('tnt')!, x, y, z);
      e.fuse = num('fuse', nbt.fuse ?? nbt.Fuse ?? 80, 0, 32767);
      return done(e);
    }
    case 'falling_block': {
      known('BlockState', 'block_state', 'Time');
      const v = nbt.BlockState ?? nbt.block_state, name = isMap(v) ? bare(String(v.Name ?? '')) : v === undefined ? 'sand' : bare(String(v)), props = isMap(v) && isMap(v.Properties) ? Object.fromEntries(Object.entries(v.Properties).map(([k, w]) => [k, String(w)])) : {};
      const id = blockWith(name, props);
      if (id === undefined || id === AIR) throw new CommandError(`Unknown block type '${name}'`);
      const e = entities.spawnFalling(id, x, y, z);
      e.time = nbt.Time === undefined ? 1 : num('Time', nbt.Time, 0, 600);
      return done(e);
    }
    case 'arrow': case 'spectral_arrow': { known('pickup', 'crit', 'damage'); const a = entities.spawnArrow(x, y, z); a.spectral = type === 'spectral_arrow'; if (nbt.pickup === 1) a.pickup = 'allowed'; if (nbt.crit) a.crit = true; if (nbt.damage !== undefined) a.damage = num('damage', nbt.damage, 0, 1000); return done(a); }
    case 'trident': { known('pickup', 'item'); const a = entities.spawnArrow(x, y, z), it = nbt.item === undefined ? null : stackOf(nbt.item); a.trident = it && getItem(it.item)?.use === 'hurl' ? { ...it, count: 1 } : { item: 'blockbound:trident', count: 1 }; if (nbt.pickup === 1) a.pickup = 'allowed'; return done(a); }
    case 'area_effect_cloud': { known('Potion', 'potion_contents'); return done(entities.spawnCloud(potion(nbt, 'lingering'), x, y, z, null)); }
    case 'splash_potion': case 'lingering_potion': { known('Item', 'Potion', 'potion_contents'); const it = stackOf(nbt.Item)?.item ?? potion(nbt, type === 'splash_potion' ? 'splash' : 'lingering'); return done(entities.spawnThrown(it, x, y, z)); }
    case 'lightning_bolt': { known(); server.lightning(Math.floor(x), Math.floor(y), Math.floor(z)); return null; }
    default: {
      known('ExplosionPower');
      const t = entities.spawnThrown(type === 'fireball' || type === 'small_fireball' ? 'blockbound:fire_charge' : `blockbound:${type}`, x, y, z);
      if (type === 'wither_skull') t.fireball = 'skull';
      if (type === 'fireball' || type === 'small_fireball') t.fireball = type === 'fireball' ? 'big' : 'small';
      return done(t);
    }
  }
}
function potion(nbt: Nbt, form: 'splash' | 'lingering'): string {
  const v = nbt.Potion ?? nbt.potion_contents, id = bare(String(isMap(v) ? v.potion ?? 'water' : v ?? 'water'));
  if (!(POTION_IDS as string[]).includes(id)) throw new CommandError(`Can't find element '${id}' of type 'potion'`);
  return potionItem(id as PotionId, form);
}
