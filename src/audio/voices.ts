import { MOBS, MOB_AGGRESSIVE, MOB_ANGRY, MOB_BABY, MOB_FACEPLANTED, MOB_ROLLED, MOB_SITTING, MOB_SLEEPING, MOB_TAME, MOB_DRAWING, familyOf, slimeSize, type MobType } from '../mobs/defs';
import type { MobEvent, MobExtra } from '../game/protocol';
import type { SoundCategory } from './SoundEngine';
import { hasSound } from './SoundEngine';
import type { SoundName } from './names';

/** What a mob is doing, as far as its voice depends on it. */
export interface Speaker { type: MobType; flags: number; extra?: MobExtra | null; wet?: boolean }
/** One sound: `pitch` is a fixed part; `spread` adds vanilla's (r - r) * spread. */
export interface Said { name: SoundName; volume: number; pitch: number; spread: number }

/** Mobs whose sounds go by another name than their own. */
const ALIAS: Partial<Record<MobType, string>> = { trader_llama: 'llama', pufferfish: 'puffer_fish', giant: 'hostile', mannequin: 'player' };
/** vanilla getSoundVolume. */
const LOUD: Partial<Record<MobType, number>> = {
  warden: 4, wither: 4, zombie_horse: 0.8, ghast: 5, cow: 0.4, horse: 0.8, donkey: 0.8, mule: 0.8, skeleton_horse: 0.8, llama: 0.8, trader_llama: 0.8, squid: 0.4, glow_squid: 0.4, cod: 0.4, salmon: 0.4, tropical_fish: 0.4, pufferfish: 0.4, tadpole: 0.4, bat: 0.1, bee: 0.6,
  happy_ghast: 2, elephant: 2, lion: 1.5, tiger: 1.3, hippo: 1.4, bear: 1.2, gorilla: 1.2, bison: 1.2, crocodile: 1.2, rhino: 1.3, jaguar: 1.2, orca: 2, eagle: 2.5, blue_whale: 5, elephant_seal: 1.8,
};
/** The young that have a voice of their own; other young speak half as high again (vanilla getVoicePitch). */
const YOUNG: Partial<Record<MobType, SoundName>> = {
  pig: 'entity.baby_pig.ambient', cow: 'entity.baby_cow.ambient', sheep: 'entity.baby_sheep.ambient', chicken: 'entity.baby_chicken.ambient', wolf: 'entity.baby_wolf.ambient', cat: 'entity.baby_cat.ambient',
  horse: 'entity.baby_horse.ambient', piglin: 'entity.baby_piglin.ambient', villager: 'entity.baby_villager.ambient', polar_bear: 'entity.polar_bear.ambient_baby', happy_ghast: 'entity.ghastling.ambient',
};
/** Those that say nothing of themselves (vanilla has no ambient sound for them; a bee hums, a slime slaps). */
export const QUIET: ReadonlySet<MobType> = new Set<MobType>(['giant', 'mannequin', 'iron_golem', 'copper_golem', 'allay', 'creeper', 'bee', 'slime', 'magma_cube', 'sulfur_cube', 'armadillo', 'frog', 'tadpole']);

const small = (s: Speaker) => slimeSize(s.extra?.variant) <= 1 ? '_small' : '';
export const mobKey = (type: MobType): string => ALIAS[type] ?? type;
export const mobCategory = (type: MobType): SoundCategory => {
  const c = MOBS[type].category;
  return c === 'monster' ? 'hostile' : 'friendly';
};
/** Something of this mob's own by that name, if there is one. */
export function mobSound(type: MobType, what: string): SoundName | null {
  const n = `entity.${mobKey(type)}.${what}`;
  return hasSound(n) ? n : null;
}

/** What it says when left alone (vanilla getAmbientSound). */
export function ambientOf(s: Speaker, r: () => number = Math.random): SoundName | null {
  const { type, flags } = s, baby = (flags & MOB_BABY) !== 0;
  if (baby && YOUNG[type]) return YOUNG[type]!;
  switch (type) {
    // (Vanilla's armadillo and frog do speak up now and then, when they are not busy.)
    case 'armadillo': return flags & MOB_ROLLED ? null : 'entity.armadillo.ambient';
    case 'frog': return 'entity.frog.ambient';
    case 'tadpole': return 'entity.tadpole.ambient';
    case 'bee': case 'slime': case 'magma_cube': case 'sulfur_cube': return null;
    case 'wolf':
      if (flags & MOB_ANGRY) return 'entity.wolf.growl';
      if (r() < 1 / 3) return flags & MOB_TAME && (s.extra?.health ?? 40) < 20 ? 'entity.wolf.whine' : 'entity.wolf.pant';
      return 'entity.wolf.ambient';
    case 'cat': return !(flags & MOB_TAME) ? 'entity.cat.stray_ambient' : r() < 1 / 4 ? 'entity.cat.purreow' : flags & MOB_SITTING && r() < 0.5 ? 'entity.cat.purr' : 'entity.cat.ambient';
    case 'fox': return flags & MOB_SLEEPING ? 'entity.fox.sleep' : flags & MOB_FACEPLANTED ? null : flags & MOB_AGGRESSIVE ? 'entity.fox.aggro' : r() < 0.1 ? 'entity.fox.screech' : 'entity.fox.ambient';
    case 'panda': return s.extra?.variant === 'aggressive' ? 'entity.panda.aggressive_ambient' : s.extra?.variant === 'worried' ? 'entity.panda.worried_ambient' : 'entity.panda.ambient';
    case 'axolotl': return s.wet ? 'entity.axolotl.idle_water' : 'entity.axolotl.idle_air';
    case 'dolphin': return s.wet ? 'entity.dolphin.ambient_water' : 'entity.dolphin.ambient';
    case 'drowned': return s.wet ? 'entity.drowned.ambient_water' : 'entity.drowned.ambient';
    case 'turtle': return s.wet ? null : 'entity.turtle.ambient_land';
    case 'horse': return r() < 0.35 ? 'entity.horse.breathe' : 'entity.horse.ambient';
    case 'piglin': return flags & MOB_AGGRESSIVE ? 'entity.piglin.angry' : s.extra?.offhand ? 'entity.piglin.admiring_item' : 'entity.piglin.ambient';
    case 'piglin_brute': return flags & MOB_AGGRESSIVE ? 'entity.piglin_brute.angry' : 'entity.piglin_brute.ambient';
    case 'zombified_piglin': return flags & (MOB_AGGRESSIVE | MOB_ANGRY) ? 'entity.zombified_piglin.angry' : 'entity.zombified_piglin.ambient';
    case 'hoglin': return flags & MOB_AGGRESSIVE ? 'entity.hoglin.angry' : 'entity.hoglin.ambient';
    case 'zoglin': return flags & MOB_AGGRESSIVE ? 'entity.zoglin.angry' : 'entity.zoglin.ambient';
    case 'enderman': return flags & (MOB_AGGRESSIVE | MOB_ANGRY) ? 'entity.enderman.scream' : 'entity.enderman.ambient';
    case 'villager': return 'entity.villager.ambient';
    case 'nautilus': case 'zombie_nautilus': return `entity.${s.type === 'nautilus' ? 'nautilus' : 'zombie_nautilus'}.ambient${s.wet ? '' : '_land'}` as const;
    case 'sniffer': return s.extra?.stage ? null : 'entity.sniffer.idle';
    // (Nothing is heard of one that is shut.)
    case 'shulker': return s.extra?.peek ? 'entity.shulker.ambient' : null;
    default: return mobSound(type, 'ambient');
  }
}

/**
 * What is heard of a mob event, at vanilla's volumes and pitches; empty for
 * those that are only seen. A mob speaks at pitch 1 give or take a fifth, its
 * young half as high again.
 */
export function mobSays(s: Speaker, ev: MobEvent, r: () => number = Math.random): Said[] {
  const { type } = s, baby = (s.flags & MOB_BABY) !== 0;
  const volume = LOUD[type] ?? 1, own = 1 + (baby && !(ev === 'ambient' && YOUNG[type]) ? 0.5 : 0);
  const voice = (name: SoundName | null, v = volume): Said[] => (name ? [{ name, volume: v, pitch: own, spread: 0.2 }] : []);
  const plain = (name: SoundName | null, v = 1, pitch = 1, spread = 0): Said[] => (name ? [{ name, volume: v, pitch, spread }] : []);
  const mine = (what: string) => mobSound(type, what);
  switch (ev) {
    case 'ambient': return voice(ambientOf(s, r));
    case 'hurt': {
      if (type === 'happy_ghast' && baby) return voice('entity.ghastling.hurt');
      if (type === 'armadillo' && s.flags & MOB_ROLLED) return voice('entity.armadillo.hurt_reduced');
      if (type === 'shulker' && !s.extra?.peek) return voice('entity.shulker.hurt_closed');
      return voice(mine(`hurt${familyOf(type) === 'slime' ? small(s) : type === 'drowned' && s.wet ? '_water' : ''}`));
    }
    case 'death':
      if (type === 'happy_ghast' && baby) return voice('entity.ghastling.death');
      return voice(mine(`death${familyOf(type) === 'slime' ? small(s) : type === 'drowned' && s.wet ? '_water' : ''}`));
    case 'itemBreak': return plain('entity.item.break', 0.8, 0.8 + r() * 0.4);
    case 'converted': // It is its new self already.
      return plain(({ frostbite: 'entity.zombie.converted_to_frostbite', drowned: 'entity.zombie.converted_to_drowned', zombie: 'entity.husk.converted_to_zombie', stray: 'entity.skeleton.converted_to_stray', villager: 'entity.zombie_villager.converted', zombified_piglin: 'entity.piglin.converted_to_zombified', zoglin: 'entity.hoglin.converted_to_zombified', zombie_villager: 'entity.zombie.infect' } as Partial<Record<MobType, SoundName>>)[type] ?? null, 1, 0.9 + r() * 0.2);
    case 'shear': return plain(type === 'bogged' ? 'entity.bogged.shear' : 'entity.sheep.shear');
    case 'egg': return plain('entity.chicken.egg', 1, 1, 0.2);
    case 'shoot':
      if (type === 'piglin') return plain('item.crossbow.shoot', 1, 0.9 + r() * 0.1);
      return plain(type === 'drowned' ? 'entity.drowned.shoot' : 'entity.skeleton.shoot', 1, 1 / (r() * 0.4 + 0.8));
    case 'attack':
      if (MOBS[type].wild) return plain(mine('attack') ?? mine('warning'), 1, own, 0.2);
      if (familyOf(type) === 'slime') return plain('entity.slime.attack', 1, 1, 0.2);
      if (type === 'ghast') return plain('entity.ghast.shoot', 5, 1, 0.2);
      if (type === 'witch') return plain('entity.witch.throw', 1, 0.8 + r() * 0.4);
      if (type === 'goat') return plain('entity.goat.ram_impact', 1, own);
      if (type === 'cat') return plain('entity.cat.hiss', 1, own, 0.2);
      if (type === 'bee') return plain('entity.bee.sting', 1, 1, 0.2);
      if (type === 'horse' || type === 'donkey' || type === 'mule') return [];
      return plain(({ creaking: 'entity.creaking.attack', ravager: 'entity.ravager.attack', fox: 'entity.fox.bite', panda: 'entity.panda.bite', dolphin: 'entity.dolphin.attack', axolotl: 'entity.axolotl.attack', rabbit: 'entity.rabbit.attack', hoglin: 'entity.hoglin.attack', zoglin: 'entity.zoglin.attack', pufferfish: 'entity.puffer_fish.sting', phantom: 'entity.phantom.bite', iron_golem: 'entity.iron_golem.attack', warden: 'entity.warden.attack_impact' } as Partial<Record<MobType, SoundName>>)[type] ?? null, volume, own, 0.2);
    case 'spit':
      if (type === 'blaze') return plain('entity.blaze.shoot', 1, 1, 0.4);
      return plain('entity.llama.spit', 1, 1, 0.2);
    case 'special': return plain(mine('warning'), volume * 1.6, own * 1.12, 0.1);
    // A lion or an elephant carries for miles: heard from twice as far as its breathing.
    case 'warn': if (MOBS[type].wild) return plain(mine('warning'), volume * 1.5, own, 0.1); return plain(type === 'ghast' ? 'entity.ghast.warn' : mine('warning'), volume, own, 0.2);
    // A whale's breath, heard over the water; and tons of it falling back into the sea.
    case 'spout': return plain(mine('spout'), type === 'blue_whale' ? 4 : 2, own, 0.1);
    case 'breach': return [...plain('entity.player.splash.high_speed', type === 'blue_whale' ? 6 : 3, type === 'blue_whale' ? 0.42 : 0.6, 0.06), ...plain('entity.generic.splash', type === 'blue_whale' ? 5 : 2.5, 0.5, 0.1)];
    case 'swoop': return plain('entity.phantom.swoop', 10, 0.95 + r() * 0.1);
    case 'hop':
      if (MOBS[type].wild) return plain(mine('attack'), 0.7, own * 1.1, 0.1);
      if (type === 'rabbit') return plain('entity.rabbit.jump', 1, (own + (r() - r()) * 0.2) * 0.8);
      if (type === 'goat') return plain('entity.goat.long_jump', 1, own, 0.2);
      if (type === 'frog') return plain('entity.frog.long_jump', 1, 1, 0.2);
      if (type === 'sulfur_cube') return plain('entity.sulfur_cube.jump', 0.5, 1, 0.2);
      if (type === 'slime' || type === 'magma_cube') return plain((type === 'slime' ? `entity.slime.jump${small(s)}` : 'entity.magma_cube.jump') as SoundName, 0.4 * slimeSize(s.extra?.variant), (1 + (r() - r()) * 0.2) * (small(s) ? 1.4 : 0.8));
      return [];
    case 'croak': return plain('entity.frog.ambient', 1, 0.85, 0.1);
    case 'tongue': return plain('entity.frog.tongue', 2, 1);
    case 'ink': return plain(type === 'glow_squid' ? 'entity.glow_squid.squirt' : 'entity.squid.squirt', 0.4, 1, 0.2);
    case 'sneeze': return plain('entity.panda.pre_sneeze', 1, own);
    case 'sulk': return plain('entity.panda.cant_breed', 1, own);
    case 'shake': return plain('entity.wolf.shake', 1, own, 0.2);
    case 'blink': return type === 'shulker' ? [] : plain('entity.enderman.teleport'); // (a shulker's comes from the server)
    case 'totem': return plain('item.totem.use');
    case 'cure': return plain('entity.zombie_villager.cure', 1 + r(), r() * 0.7 + 0.3);
    case 'fed': return plain(mine('eat') ?? 'entity.generic.eat', type === 'llama' || familyOf(type) === 'camel' ? 1 : 0.8, own, 0.2);
    case 'eatItem': if (type === 'blue_whale') return []; return plain(mine('eat') ?? 'entity.generic.eat', 1, own, 0.2);
    case 'tameFail': return plain(mine('angry'), volume, own, 0.2);
    // Traders: the hum of a bargain struck (a villager's comes from the server), the grunt of one refused, and each trade at its own bench.
    case 'happy': return type === 'wandering_trader' ? plain('entity.wandering_trader.yes', 1, 1, 0.2) : [];
    case 'no': return plain(mine('no'), 1, own, 0.2);
    case 'angry': return type === 'villager' ? plain('entity.villager.no', 1, own, 0.2) : [];
    case 'work': {
      const p = s.extra?.variant?.split(':').find((v) => hasSound(`entity.villager.work_${v}`));
      return plain(p ? `entity.villager.work_${p}` as SoundName : null, 1, 1);
    }
    default: return [];
  }
}

/** Steps of its own (vanilla playStepSound); others walk on whatever they walk on. */
export function mobStep(s: Speaker, onWood: boolean): Said | null {
  const { type, flags } = s, baby = (flags & MOB_BABY) !== 0;
  if (type === 'copper_golem') return { name: 'entity.copper_golem.step', volume: 0.5, pitch: 1, spread: 0.1 };
  if (type === 'vex' || type === 'allay' || type === 'breeze' || type === 'happy_ghast' || type === 'phantom' || type === 'ghast' || type === 'blaze' || type === 'bat' || type === 'bee') return null;
  if (type === 'turtle') return { name: 'entity.turtle.shamble', volume: 0.15, pitch: baby ? 1.5 : 1, spread: 0.1 };
  if (type === 'strider') return { name: 'entity.strider.step', volume: 0.6, pitch: baby ? 1.4 : 1, spread: 0.1 };
  if (type === 'horse' || type === 'donkey' || type === 'mule') return { name: onWood ? 'entity.horse.step_wood' : 'entity.horse.step', volume: 0.3, pitch: baby ? 1.4 : type === 'horse' ? 1 : 1.12, spread: 0.1 };
  const name = mobSound(type, 'step');
  return name ? { name, volume: type === 'elephant' ? 0.5 : type === 'iron_golem' ? 1 : type === 'warden' ? 1.6 : type === 'hippo' || type === 'bison' || type === 'giraffe' || type === 'rhino' || type === 'elephant_seal' ? 0.28 : 0.15, pitch: baby ? 1.4 : 1, spread: 0.1 } : null;
}

/** Stroke by stroke through the water (vanilla getSwimSound). */
export const mobSwim = (type: MobType): SoundName | null => (familyOf(type) === 'slime' || type === 'strider' || type === 'cod' || type === 'salmon' || type === 'tropical_fish' || type === 'pufferfish' || type === 'squid' || type === 'glow_squid' || type === 'tadpole' ? null : mobSound(type, 'swim') ?? 'entity.generic.swim');

/** What a change in how it stands or looks sounds like: an armadillo shutting, a camel kneeling, a pufferfish filling. */
export function mobTurns(type: MobType, was: number, is: number, puffWas = 0, puffIs = 0): SoundName | null {
  const on = (f: number) => !(was & f) && (is & f) !== 0, off = (f: number) => (was & f) !== 0 && !(is & f);
  if (type === 'armadillo') return on(MOB_ROLLED) ? 'entity.armadillo.roll' : off(MOB_ROLLED) ? 'entity.armadillo.unroll_finish' : null;
  if (familyOf(type) === 'camel') { const v = mobKey(type) as 'camel'; return on(MOB_SITTING) ? `entity.${v}.sit` : off(MOB_SITTING) ? `entity.${v}.stand` : null; }
  if (type === 'pufferfish') return puffIs > puffWas ? 'entity.puffer_fish.blow_up' : puffIs < puffWas ? 'entity.puffer_fish.blow_out' : null;
  if (type === 'goat') return null;
  if (type === 'piglin') return on(MOB_DRAWING) ? 'item.crossbow.loading_start' : null;
  if (type === 'polar_bear') return null;
  return null;
}
