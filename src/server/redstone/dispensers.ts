import { copyStack, type ItemStack } from '../../inventory/Inventory';
import { ARMOR_SLOTS, getItem, wornOn } from '../../inventory/items';
import { potionItem } from '../../inventory/potions';
import { CRAFTS } from '../../mobs/crafts';
import { MOB_TYPES, type EquipSlot, type MobType } from '../../mobs/defs';
import { PLAYER_WIDTH, poseHeight } from '../../player/physics';
import { AIR, ANCHOR_CHARGE, FACING_OF, IS_REPLACEABLE, IS_SHULKER_BOX, CAMPFIRE_STATE, FLUID_KIND, FLUID_WATER, HIVE_STATE, IS_OPAQUE, IS_SOLID, RS_STATE, TNT } from '../../world/blocks';
import { climbs, IS_RAIL, railOf } from '../../world/rails';
import { DOWN, DX, DY, DZ, WAY_NAMES, wayOf } from '../../world/signals';
import type { Chest } from '../blockEntities';
import { box, insert } from '../containers';
import { fireStateAt } from '../fire';
import { buildCopperGolem } from '../copperWork';
import type { GameServer } from '../GameServer';
import { slotFor } from '../../mobs/propUse';
import { dispenseProp } from '../hangings';
import { hullFits, waterLevel } from '../mobs/craft';
import { dispenseRocket } from '../fireworks';
import { changed as gearChanged, wearsOn } from '../mobs/horse';
import type { Mob } from '../mobs/Mob';

/** Where a dispenser stands, which way it points, and the cell before it. */
interface Mouth { x: number; y: number; z: number; d: number; tx: number; ty: number; tz: number; chest: Chest }
/** What is left of the stack once it has done its thing; `false`: nothing came of it; `'stays'`: nor is it to come out. */
type Way = (s: GameServer, m: Mouth, st: ItemStack) => ItemStack | null | false | 'stays';

const less = (st: ItemStack, n = 1): ItemStack | null => (st.count > n ? { ...st, count: st.count - n } : null);
/** One use of a tool; null once it is worn out. */
const worn = (st: ItemStack, n: number): ItemStack | null => { const s = copyStack(st); s.damage = (s.damage ?? 0) + n; return s.damage >= (getItem(s.item)?.maxDamage ?? Infinity) ? null : s; };

/**
 * Dispensers and droppers (vanilla DispenserBlock, DropperBlock and the
 * DispenseItemBehavior of every item): four ticks after a signal reaches one
 * it picks a stack at random and does with one of it what that item does.
 */
export class Dispensers {
  constructor(private s: GameServer) {}

  /** One from the dispenser or dropper at a place. */
  fire(x: number, y: number, z: number, id: number): void {
    const { s } = this, st = RS_STATE[id], chest = s.blockEntities.chestAt(x, y, z);
    if ((st?.kind !== 'dispenser' && st?.kind !== 'dropper') || !chest) return;
    const d = wayOf(st.facing), at: Mouth = { x, y, z, d, tx: x + DX[d], ty: y + DY[d], tz: z + DZ[d], chest };
    let slot = -1, n = 1;
    chest.items.forEach((it, i) => { if (it && Math.floor(s.rand() * n++) === 0) slot = i; });
    if (slot < 0) { this.click(at, 'fail'); return; }
    const stack = chest.items[slot]!;
    let left: ItemStack | null;
    if (st.kind === 'dropper') {
      const to = s.containerNear(at.tx, at.ty, at.tz);
      if (to) {
        // vanilla: without a sound.
        if (insert(box([chest], () => undefined), to, copyStack(stack, 1), d ^ 1)) return;
        left = less(stack);
      } else left = this.throwOut(at, stack);
    } else left = this.dispense(at, stack);
    // (What it did may have changed the stack here, but never where it stands.)
    if (chest.removed) { if (left) s.entities.popResource(x, y, z, left); return; }
    chest.items[slot] = left;
    chest.version++;
    s.blockEntities.filled(chest);
  }

  private dispense(at: Mouth, stack: ItemStack): ItemStack | null {
    const { s } = this, own = behaviour(stack);
    // Nothing is known of what lies outside the world.
    if (!own || at.ty < s.world.minY || at.ty >= s.world.maxY || !s.world.within(at.tx, at.tz)) return this.throwOut(at, stack);
    const left = own.act(s, at, stack);
    if (left === false || left === 'stays') {
      if (own.elseDrops && !left) return this.throwOut(at, stack);
      this.click(at, 'fail'); this.puff(at);
      return stack;
    }
    if (own.sound !== 'none') this.click(at, own.sound ?? 'dispense');
    this.puff(at);
    return left;
  }

  /** One of a stack comes out of the mouth and falls (vanilla DefaultDispenseItemBehavior). */
  private throwOut(at: Mouth, stack: ItemStack): ItemStack | null {
    const { s } = this, { d } = at, r = s.rand, wide = () => (r() - r()) * 0.0172275 * 6, push = r() * 0.1 + 0.2;
    s.entities.spawnItem(at.x + 0.5 + DX[d] * 0.7, at.y + 0.5 + DY[d] * 0.7 - (DY[d] ? 0.125 : 0.15625), at.z + 0.5 + DZ[d] * 0.7, copyStack(stack, 1), [DX[d] * push + wide(), 0.2 + wide(), DZ[d] * push + wide()], 0);
    this.click(at, 'dispense');
    this.puff(at);
    return less(stack);
  }

  /** What a container keeps beside the rest, or what comes out when it is full (vanilla addToInventoryOrDispense). */
  give(at: Mouth, stack: ItemStack): void {
    const left = insert(null, box([at.chest], () => undefined), stack, -1);
    if (left) this.throwOut(at, left);
  }

  private click(at: Mouth, how: 'dispense' | 'fail' | 'launch'): void { this.s.sound(`block.dispenser.${how}`, at.x + 0.5, at.y + 0.5, at.z + 0.5, 1, how === 'dispense' ? 1 : 1.2); }
  private puff(at: Mouth): void { this.s.fxAt('dispensed', at.x + 0.5, at.y + 0.5, at.z + 0.5, at.d); }
}

interface Behaviour { act: Way; /** Where it can do nothing it is thrown out like anything else; without this it stays in there. */ elseDrops?: boolean; sound?: 'dispense' | 'launch' | 'none' }

/** Out of the mouth in a straight line (vanilla ProjectileDispenseBehavior): how fast, and how far off. */
const launched = (at: Mouth, up = 0.1, out = 0.7): [number, number, number] => [at.x + 0.5 + DX[at.d] * out, at.y + 0.5 + DY[at.d] * out + up, at.z + 0.5 + DZ[at.d] * out];

const arrow: Behaviour = {
  sound: 'launch',
  act: (s, at, st) => {
    const a = s.entities.spawnArrow(...launched(at));
    a.as(st.item);
    a.pickup = 'allowed';
    a.shoot(DX[at.d], DY[at.d], DZ[at.d], 1.1, 6, s.rand);
    return less(st);
  },
};
const thrown = (speed: number, spread: number): Behaviour => ({
  sound: 'launch',
  act: (s, at, st) => { s.entities.spawnThrown(st.item, ...launched(at)).shoot(DX[at.d], DY[at.d], DZ[at.d], speed, spread, s.rand); return less(st); },
});
const egg = thrown(1.1, 6), bottle = thrown(1.375, 3);

const fireball: Behaviour = {
  sound: 'none',
  act: (s, at, st) => {
    const t = s.entities.spawnThrown(st.item, ...launched(at, 0, 1)), wide = () => (s.rand() - s.rand()) * 0.11485;
    const v = [DX[at.d] + wide(), DY[at.d] + wide(), DZ[at.d] + wide()], l = Math.hypot(...v) || 1;
    t.fireball = 'small';
    t.vx = v[0] / l * 0.1; t.vy = v[1] / l * 0.1; t.vz = v[2] / l * 0.1;
    s.sound('entity.blaze.shoot', at.x + 0.5, at.y + 0.5, at.z + 0.5, 2, 1 + (s.rand() - s.rand()) * 0.2);
    return less(st);
  },
};

/** vanilla WindChargeItem.asProjectile: thrown at full pace, a little astray, and as strong as from a hand. */
const gust: Behaviour = {
  sound: 'none',
  act: (s, at, st) => {
    const t = s.entities.spawnThrown(st.item, ...launched(at, 0, 1));
    t.fireball = 'wind'; t.strong = true;
    t.shoot(DX[at.d], DY[at.d], DZ[at.d], 1, 6.6666665, s.rand);
    s.sound('entity.wind_charge.throw', at.x + 0.5, at.y + 0.5, at.z + 0.5, 0.5, 0.4 / (s.rand() * 0.4 + 0.8));
    return less(st);
  },
};

/** Which way a mob faces that comes out in a direction (yaw 0 looks north, turning to the west). */
const yawOf = (d: number, rand: () => number): number => (d < 2 ? rand() * Math.PI * 2 : Math.atan2(-DX[d], -DZ[d]));

const hatch: Behaviour = {
  act: (s, at, st) => {
    const type = getItem(st.item)!.spawns as MobType, w = s.world;
    // On top of what is there, unless it comes out upwards.
    let y = at.ty;
    if (at.d !== 1 && IS_SOLID[w.getBlock(at.tx, y, at.tz)] && !IS_SOLID[w.getBlock(at.tx, y + 1, at.tz)]) y++;
    const m = s.mobs.spawnFinalized(type, at.tx + 0.5, y, at.tz + 0.5, yawOf(at.d, s.rand), 'egg');
    if (st.name) { m.customName = st.name; m.persistent = true; }
    return less(st);
  },
};

const pour: Behaviour = {
  elseDrops: true,
  act: (s, at, st) => {
    if (getItem(st.item)!.fluid === '') {
      const filled = s.scoop(at.tx, at.ty, at.tz);
      if (!filled) return false;
      return rest(s, at, st, { item: filled, count: 1 });
    }
    return s.pour(st, at.tx, at.ty, at.tz, yawOf(at.d, s.rand)) ? rest(s, at, st, { item: 'blockbound:bucket', count: 1 }) : false;
  },
};
/** One of a stack has become something else (vanilla consumeWithRemainder). */
function rest(s: GameServer, at: Mouth, st: ItemStack, to: ItemStack): ItemStack | null {
  const left = less(st);
  if (!left) return to;
  // (It goes into another place; the stack itself is put back afterwards.)
  s.dispensers.give(at, to);
  return left;
}

const strike: Behaviour = {
  act: (s, at, st) => {
    const { tx, ty, tz } = at, w = s.world, id = w.getBlock(tx, ty, tz), hiss = () => s.fx('ignite', tx + 0.5, ty + 0.5, tz + 0.5);
    if (id === AIR) {
      const fire = fireStateAt(w, tx, ty, tz, 0), portal = s.portals.light(tx, ty, tz);
      if (fire < 0 && !portal) return false;
      if (!portal) w.setBlock(tx, ty, tz, fire);
      else s.sound('block.portal.light', tx + 0.5, ty + 0.5, tz + 0.5, 0.8);
    } else if (id === TNT) { if (!s.detonate(tx, ty, tz, null)) return false; }
    else if (CAMPFIRE_STATE[id]?.lit !== false || !s.uses.kindle(tx, ty, tz)) return false;
    hiss();
    return worn(st, 1);
  },
};

const feedPlants: Behaviour = { act: (s, { tx, ty, tz }, st) => (s.fertilizeAt(tx, ty, tz) || (IS_OPAQUE[s.world.getBlock(tx, ty - 1, tz)] === 1 && s.fertilizeWaterAt(tx, ty, tz)) ? less(st) : false) };
const tnt: Behaviour = { act: (s, at, st) => { if (!s.gamerules.get('tnt_explodes')) return false; s.lightTnt(at.tx, at.ty, at.tz); return less(st); } };

const cut: Behaviour = {
  act: (s, at, st) => {
    const { tx, ty, tz } = at, hive = HIVE_STATE[s.world.getBlock(tx, ty, tz)];
    if (hive && hive.honey >= 5) { s.robHive(tx, ty, tz, true, null); return worn(st, 1); }
    for (const m of inCell(s, at)) if (s.mobs.shear(m) || s.mobs.shearBogged(m) || s.mobs.shearCube(m)) return worn(st, 1);
    return false;
  },
};
const dip: Behaviour = {
  elseDrops: true,
  act: (s, at, st) => {
    const { tx, ty, tz } = at, id = s.world.getBlock(tx, ty, tz), hive = HIVE_STATE[id];
    if (hive && hive.honey >= 5) { s.robHive(tx, ty, tz, false, null); return rest(s, at, st, { item: 'blockbound:honey_bottle', count: 1 }); }
    if (FLUID_KIND[id] !== FLUID_WATER) return false;
    s.fx('fillBottle', tx + 0.5, ty + 0.5, tz + 0.5);
    return rest(s, at, st, { item: potionItem('water'), count: 1 });
  },
};
const charge: Behaviour = {
  elseDrops: true,
  act: (s, { tx, ty, tz }, st) => {
    const n = ANCHOR_CHARGE[s.world.getBlock(tx, ty, tz)];
    if (n < 0) return false;
    if (n >= 4) return 'stays';
    s.chargeAnchor(tx, ty, tz);
    return less(st);
  },
};
const groom: Behaviour = { elseDrops: true, act: (s, at, st) => { for (const m of inCell(s, at)) if (s.mobs.brush(m)) return worn(st, 16); return false; } };

function* inCell(s: GameServer, { tx, ty, tz }: Mouth): Iterable<Mob> { yield* s.mobs.touching(tx, ty, tz, tx + 1, ty + 1, tz + 1); }

/** Put something on whoever stands before it (vanilla EquipmentDispenseItemBehavior). */
const dress: Behaviour = {
  elseDrops: true,
  act: (s, at, st) => {
    const { tx, ty, tz } = at, slotOf = wornOn(st.item), one = copyStack(st, 1), shield = st.item === 'blockbound:shield';
    if (slotOf || shield) for (const p of s.players.values()) {
      if (p.stats.dead || p.gameMode === 'spectator') continue;
      const h = PLAYER_WIDTH / 2;
      if (p.x + h <= tx || p.x - h >= tx + 1 || p.z + h <= tz || p.z - h >= tz + 1 || p.y >= ty + 1 || p.y + poseHeight(p.sneaking, p.prone) <= ty) continue;
      if (slotOf) {
        const i = ARMOR_SLOTS.indexOf(slotOf);
        if (p.inventory.armor[i]) continue;
        p.inventory.armor[i] = one;
        s.equipFx(p, st.item);
      } else {
        if (p.inventory.offhand) continue;
        p.inventory.offhand = one;
      }
      s.markInv(p);
      return less(st);
    }
    for (const m of inCell(s, at)) {
      // vanilla: an armor stand wears what it is given, where it may be given anything.
      if (m.prop?.stand) { const slot = slotFor(st.item), bars = m.prop.stand.barred ?? 0; if (slot === 'mainhand' || (slot === 'offhand' ? m.offhand : m.equipment[slot]) || bars) continue; if (slot === 'offhand') m.setOffhand(one); else m.setEquip(slot, one); return less(st); }
      const gear = m.steed, d = m.def.mount;
      if (gear && d && m.broken && !m.baby) {
        if (st.item === 'blockbound:saddle' && d.saddle && !gear.saddle) gear.saddle = one;
        else if (!gear.body && wearsOn(d, st.item)) gear.body = one;
        else if (st.item === 'blockbound:chest' && d.chest && !gear.chest) { s.mobs.loadUp(m); return less(st); } else continue;
        gearChanged(m);
        return less(st);
      }
      if (!m.canPickUpLoot || !slotOf) continue;
      const slot = slotOf as EquipSlot;
      if (m.equipment[slot]) continue;
      m.setEquip(slot, one);
      m.dropChances[slot] = 2;
      m.persistent = true;
      return less(st);
    }
    return false;
  },
};

/** A boat of any kind, on the water before it or above it (vanilla BoatDispenseItemBehavior), as far out as it is long. */
const launch: Behaviour = {
  elseDrops: true,
  act: (s, at, st) => {
    const type = getItem(st.item)!.craft!, c = CRAFTS[type], w = s.world, wet = (y: number) => FLUID_KIND[w.getBlock(at.tx, y, at.tz)] === FLUID_WATER;
    const y = wet(at.ty) ? at.ty : w.getBlock(at.tx, at.ty, at.tz) === AIR && wet(at.ty - 1) ? at.ty - 1 : null;
    if (y === null) return false;
    const flat = at.d >= 2, out = flat ? 0.5625 + c.length / 2 : 0, x = at.x + 0.5 + DX[at.d] * out, z = at.z + 0.5 + DZ[at.d] * out, top = waterLevel(w, x, y, z);
    if (top === null || !w.isLoadedAt(x, z)) return false;
    const yaw = flat ? yawOf(at.d, s.rand) : 0, keel = top - c.draft, half = (c.length + c.beam) / 4;
    if (!hullFits(w, c, x, keel, z, yaw) || [...s.mobs.touching(x - half, keel, z - half, x + half, keel + c.height, z + half)].some((m) => m.craft)) return false;
    const m = s.mobs.spawn(type, x, keel, z, yaw);
    if (st.name) m.customName = st.name;
    return less(st);
  },
};

/** A minecart, onto the rails before it or a block below them (vanilla MinecartDispenseItemBehavior). */
const setOff: Behaviour = {
  elseDrops: true,
  act: (s, at, st) => {
    const w = s.world, here = w.getBlock(at.tx, at.ty, at.tz), below = w.getBlock(at.tx, at.ty - 1, at.tz), r = railOf(here) ?? (here === AIR ? railOf(below) : null);
    if (!r) return false;
    const up = climbs(r.shape), lift = IS_RAIL[here] ? (up ? 0.6 : 0.1) : up && at.d !== DOWN ? -0.4 : -0.9;
    s.addCart(getItem(st.item)!.cart!, at.x + 0.5 + DX[at.d] * 1.125, at.y + DY[at.d] + lift, at.z + 0.5 + DZ[at.d] * 1.125, st);
    return less(st);
  },
};

/** A shulker box, with all that is in it: its lid the way it came out over nothing, and up on top of something (vanilla ShulkerBoxDispenseBehavior). */
const stand: Behaviour = {
  act: (s, at, st) => {
    const { tx, ty, tz } = at, w = s.world, was = w.getBlock(tx, ty, tz);
    if ((was !== AIR && !IS_REPLACEABLE[was]) || [...inCell(s, at)].length) return false;
    for (const p of s.players.values()) if (!p.stats.dead && p.gameMode !== 'spectator' && Math.abs(p.x - tx - 0.5) < 0.5 + PLAYER_WIDTH / 2 && Math.abs(p.z - tz - 0.5) < 0.5 + PLAYER_WIDTH / 2 && p.y < ty + 1 && p.y + poseHeight(p.sneaking, p.prone) > ty) return false;
    const id = FACING_OF[getItem(st.item)!.block!]![w.getBlockOr(tx, ty - 1, tz, AIR) === AIR ? WAY_NAMES[at.d] : 'up']!;
    s.setQuietly(tx, ty, tz, id);
    s.blockEntities.unpack(tx, ty, tz, st);
    return less(st);
  },
};

/** A pumpkin or a wither skeleton's skull where it makes a creature whole; else on somebody's head (vanilla: both can). */
const crown: Behaviour = {
  elseDrops: true,
  act: (s, at, st, ...rest) => {
    const { tx, ty, tz } = at, w = s.world, id = getItem(st.item)!.block!;
    if (w.getBlock(tx, ty, tz) === AIR) {
      s.setQuietly(tx, ty, tz, id);
      if (st.item.endsWith('_skull') ? s.mobs.buildWither(tx, ty, tz) : s.mobs.buildGolem(tx, ty, tz) ?? s.mobs.buildSnowGolem(tx, ty, tz) ?? buildCopperGolem(s, tx, ty, tz)) return less(st);
      s.setQuietly(tx, ty, tz, AIR);
    }
    return dress.act(s, at, st, ...rest);
  },
};

/** An armor stand before it, looking the way it does; a cushion likewise. */
const putDown: Behaviour = { act: (s, at, st) => (dispenseProp(s, getItem(st.item)!.hangs!, at.tx, at.ty, at.tz, at.d >= 2 ? Math.atan2(-DX[at.d], -DZ[at.d]) : 0, st) ? less(st) : false) };

const OWN: Record<string, Behaviour> = {
  armor_stand: putDown,
  carved_pumpkin: crown, wither_skeleton_skull: crown,
  arrow, spectral_arrow: arrow, egg, snowball: egg, ice_ball: egg, experience_bottle: bottle, fire_charge: fireball, wind_charge: gust, flint_and_steel: strike, bone_meal: feedPlants, tnt, shears: cut, glass_bottle: dip,
  firework_rocket: { sound: 'launch', act: (s, at, st) => { dispenseRocket(s, at, st); return less(st); } },
  glowstone: charge, brush: groom, saddle: dress, shield: dress, chest: dress,
};

function behaviour(st: ItemStack): Behaviour | null {
  const item = getItem(st.item)!, own = OWN[st.item.slice(11)];
  if (own) return own;
  if (item.block !== null && IS_SHULKER_BOX[item.block]) return stand;
  if (item.splash) return bottle;
  if (item.armor || item.hat || item.horseArmor || item.nautilusArmor || /_(harness|carpet)$/.test(st.item)) return dress;
  if (item.hangs === 'cushion') return { ...putDown, elseDrops: true };
  if (item.use === 'bucket') return pour;
  if (item.use === 'craft') return launch;
  if (item.use === 'cart') return setOff;
  if (item.use === 'spawn' && (MOB_TYPES as readonly string[]).includes(item.spawns ?? '')) return hatch;
  return null;
}
