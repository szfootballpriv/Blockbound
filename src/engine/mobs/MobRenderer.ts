import { WITHER, WITHER_ARMOUR, WitherLook, poseWither, witherModel } from './wither';
import { CREEPER, CREEPER_CHARGE, FROSTBITE, PARCHED, RAVAGER, SNOW_GOLEM, creakingModel, mooshroomModel, poseCreaking, poseCreeper, poseRavager, poseSnowGolem } from './newcomers';
import { markGlow } from '../glow';
import * as THREE from 'three';
import type { MobEvent, MobExtra, MobState } from '../../game/protocol';
import type { ArrowTarget } from '../../server/arrows';
import {
  FARM_ANIMALS, isFarmVariant, type FarmVariant, MOBS, MOB_DRAWING, MOB_INVISIBLE, MOB_AGGRESSIVE, MOB_ANGRY, MOB_BABY, MOB_CONVERTING, MOB_INTERESTED, MOB_ON_FIRE, MOB_SHEARED, MOB_SITTING, MOB_TAME, MOB_WET, MOB_CROUCHING, MOB_SLEEPING, MOB_FACEPLANTED, MOB_POUNCING, MOB_SPRINTING, MOB_LYING, MOB_FLYING, MOB_STANDING, MOB_ROLLED, MOB_EATING, MOB_SCARED, MOB_SWIMMING, MOB_DANCING, FROG_VARIANTS, CAT_VARIANTS, PARROT_VARIANTS, RABBIT_VARIANTS, WOLF_VARIANTS,
  familyOf, horseCoat, seatOffset, KNEEL_DROP, LLAMA_COLOURS, type LlamaColour, type MobInteractView, type MobType, type RabbitVariant, type FoxVariant, type PandaGene, type FrogVariant, type ParrotVariant, type WolfVariant,
} from '../../mobs/defs';
import { FOIL_GLSL, FOIL_TIME, GAMMA_GLSL } from '../materials';
import { ATLAS_GLSL, type ChunkUniforms } from '../materials';
import type { LightProbe } from '../ItemEntities';
import type { Struck } from '../../net/blows';
import { buildModel, Pose, poseMatrices, type BuiltModel, type ModelDef } from './model';
import { SHEEP, WOOL_TINTS } from './animals';
import { chickenModel, cowModel, pigModel } from './farm';
import { SLIME, SLIME_JELLY } from './slime';
import { SULFUR_CUBE, SULFUR_JELLY } from './sulfurCube';
import { PHANTOM, posePhantom } from './phantom';
import { ENDERMITE, poseEndermite } from './endermite';
import { SILVERFISH, poseSilverfish } from './silverfish';
import { WITCH, poseWitch } from './witch';
import { WANDERING_TRADER, poseVillager, villagerModel } from './villager';
import { BOGGED, CAVE_SPIDER, DROWNED, HUSK, SKELETON, SPIDER, STRAY, WITHER_SKELETON, ZOMBIE } from './monsters';
import { piglinModel, posePiglin } from './piglin';
import { ENDERMAN, poseEnderman } from './enderman';
import { HAPPY_GHAST, harnessModel, poseHappyGhast } from './happyGhast';
import { ghastModel, poseGhast } from './ghast';
import { BLAZE, poseBlaze } from './blaze';
import { MAGMA_CUBE, poseMagmaCube } from './magmaCube';
import { hoglinModel, poseHoglin } from './hoglin';
import { poseStrider, striderModel } from './strider';
import { wolfModel } from './wolf';
import { rabbitModel } from './rabbit';
import { foxModel } from './fox';
import { catModel, type FelineCoat } from './cat';
import { parrotModel } from './parrot';
import { goatModel } from './goat';
import { BEAR, BISON, HYENA, gorillaModel } from './wild/beasts';
import { CHEETAH, LEOPARD, SNOW_LEOPARD, TIGER, jaguarModel, lionModel } from './wild/cats';
import { ANACONDA, BLUE_WHALE, ORCA, RHINO, eagleModel } from './wild/wilder';
import { GIRAFFE, HIPPO, elephantModel } from './wild/giants';
import { sealModel } from './wild/seal';
import { CROCODILE, SHARK } from './wild/swimmers';
import { CART_MODEL } from './cart';
import { CRAFT_MODELS, CRAFT_WELLS } from './craft/models';
import { newSway, poseCraft, tickOars, tickSway, type Sway } from './craft/pose';
import { BOAT_TYPES, CRAFTS, craftOf, hullSpots, type BoatType, type CraftType } from '../../mobs/crafts';
import { cartOf, type CartDef } from '../../mobs/carts';
import { alongTrack, onTrack } from '../../world/rails';
import { STRIKE_TICKS, beginSpecial, rollOf, newMotion, poseWild, tickWild, type Motion } from './wild/pose';
import { HealthPlates } from './healthPlates';
import { poseSniffer, SNIFFER } from './sniffer';
import { NAUTILUS, nautilusArmorModel, poseNautilus, zombieNautilus } from './nautilus';
import { ALLAY, copperGolemModel, poseAllay, poseCopperGolem } from './keepers';
import { captainBanner, illagerModel, poseIllager, poseVex, vexModel, type Outlaw } from './illagers';
import { ironGolemModel, poseIronGolem } from './ironGolem';
import { guardianModel, poseGuardian } from './guardian';
import { WARDEN, poseWarden, type WardenAct } from './warden';
import { BREEZE, poseBreeze, type BreezeAct } from './breeze';
import { GuardianBeams } from './eldritch';
import { CrystalBeams, DeathRays, DragonLook, END_CRYSTAL, ENDER_DRAGON, SHULKER, SHULKER_BULLET, SHULKER_TURNS, crystalBob, poseBullet, poseCrystal, poseDragon, poseShulker } from './endBeings';
import { SITS, dragonHit, dragonParts } from '../../mobs/dragon';
import { LeadRenderer, NameLabels } from './leads';
import { beeModel, poseBee } from './bee';
import { TURTLE, axolotlModel, poseAxolotl, poseTurtle } from './turtle';
import { COD, DOLPHIN, PUFFERFISH, SALMON, poseDolphin, posePufferfish, poseSquid, squidModel, tropicalFishModel } from './water';
import { horseArmorModel, horseModel, poseHorse } from './horse';
import { llamaDecorModel, llamaModel, poseLlama } from './llama';
import { camelModel, poseCamel } from './camel';
import { POLAR_BEAR } from './polarBear';
import { pandaModel } from './panda';
import { frogModel, TADPOLE } from './frog';
import { BAT } from './bat';
import { ARMADILLO, wolfArmorModel } from './armadillo';
import { tileIndex } from '../tiles';
import { wornModel } from '../player/playerModel';
import { blockModel, createItemMaterial, iconModel, itemModel, lightPerObject } from '../itemModels';
import { mannequinBox } from '../../mobs/mannequin';
import { ARMOR_EQUIP_SLOTS, AXOLOTL_VARIANTS, WILD_TYPES, WILD_VARIANTS, sizeFactor, stretches, slimeSize, tropicalFish, type AxolotlVariant, type WildType } from '../../mobs/defs';
import { PROP_TYPES, isHung, propBox, type PropType } from '../../mobs/props';
import { armorStandModel, poseStand } from './armorStand';
import { PropRenderer } from './PropRenderer';
import { getItem } from '../../inventory/items';
import { parseLook, villagerLook } from '../../mobs/trades';
import { AIR, BLOCKS, FLUID_KIND, FLUID_WATER, COLLISION, BEDROCK, SPAWNER, ST_STATE, type DyeColour } from '../../world/blocks';
import type { BlockSource } from '../../player/physics';

export const MAX_BONES = 24;
const DEG = Math.PI / 180;

/** Vanilla shadow radius per renderer (EntityRenderer.shadowRadius). */
const SHADOW_RADIUS: Record<MobType, number> = {
  mannequin: 0.5, ender_dragon: 2, end_crystal: 0.5, shulker: 0, shulker_bullet: 0.15,
  ...(Object.fromEntries(PROP_TYPES.map((t) => [t, 0])) as Record<PropType, number>),
  ...(Object.fromEntries(BOAT_TYPES.map((t) => [t, 0.8])) as Record<BoatType, number>),
  motor_boat: 1.1, expedition_boat: 1.7, submarine: 1.3, minecart: 0.7, chest_minecart: 0.7, furnace_minecart: 0.7, tnt_minecart: 0.7, hopper_minecart: 0.7, command_block_minecart: 0.7, spawner_minecart: 0.7,
  lion: 0.75, tiger: 0.8, leopard: 0.6, cheetah: 0.6, bear: 1.05, elephant: 2, giraffe: 1.15, gorilla: 0.8, hyena: 0.5, bison: 1.1, hippo: 1.3, crocodile: 1, shark: 1, rhino: 1.3, jaguar: 0.7, anaconda: 0.9, orca: 1.3, eagle: 0.55, blue_whale: 3.4, snow_leopard: 0.65, elephant_seal: 1.25,
  phantom: 0.75, endermite: 0.3, ghast: 1.5, happy_ghast: 1.5, blaze: 0.5, wither_skeleton: 0.5, magma_cube: 0.25, zombified_piglin: 0.5, piglin: 0.5, piglin_brute: 0.5, hoglin: 0.7, zoglin: 0.7, strider: 0.5, enderman: 0.5,
  camel_husk: 0.7, zombie_horse: 0.7, illusioner: 0.5, giant: 3,
  iron_golem: 0.7, pillager: 0.5, vindicator: 0.5, evoker: 0.5, vex: 0.3, guardian: 0.5, elder_guardian: 0.51, warden: 0.9, breeze: 0.5,
  creeper: 0.5, mooshroom: 0.7, parched: 0.5, frostbite: 0.5, snow_golem: 0.5, ravager: 1.1, creaking: 0.6, wither: 0.5, copper_golem: 0.35, allay: 0.4, sniffer: 1.1, nautilus: 0.6, zombie_nautilus: 0.6, sulfur_cube: 0.55,
  villager: 0.5, zombie_villager: 0.5, wandering_trader: 0.5, pig: 0.7, cow: 0.7, sheep: 0.7, chicken: 0.3, zombie: 0.5, spider: 0.8, skeleton: 0.5, husk: 0.5, drowned: 0.5, stray: 0.5, cave_spider: 0.7, wolf: 0.5, rabbit: 0.3, fox: 0.4, cat: 0.4, ocelot: 0.4, parrot: 0.3, goat: 0.7, polar_bear: 0.9, armadillo: 0.4, panda: 0.9, frog: 0.3, tadpole: 0.14, bat: 0.25, horse: 0.75, donkey: 0.75, mule: 0.75, skeleton_horse: 0.75, llama: 0.7, trader_llama: 0.7, camel: 0.7, cod: 0.3, salmon: 0.4, tropical_fish: 0.15, pufferfish: 0.2, squid: 0.7, glow_squid: 0.7, dolphin: 0.7, turtle: 0.7, axolotl: 0.5, bee: 0.4, slime: 0.25, silverfish: 0.3, bogged: 0.5, witch: 0.5 };

export const MOB_VERT = /* glsl */ `
uniform mat4 uBones[${MAX_BONES}];
uniform float uHideWool;
uniform float uHideHeld; // bits: all of them, then those on each bone
in float bone;
in float wool;
out vec2 vUv;
out float vWool;
out float vShade;
out float vFogDepth;
void main() {
  // 'wool' marks wool (1, tinted, hidden when sheared) and baked held items (2, hidden when not held).
  if ((wool > 0.5 && wool < 1.5 && uHideWool > 0.5) || (wool > 1.5 && (int(uHideHeld + 0.5) & (1 | (2 << int(bone + 0.5)))) != 0)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  mat4 b = uBones[int(bone + 0.5)];
  vec4 mv = viewMatrix * modelMatrix * (b * vec4(position, 1.0));
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vWool = wool;
  // Vanilla entity lighting: two fixed lights from above plus ambient.
  vec3 n = normalize(mat3(modelMatrix) * (mat3(b) * normal));
  vec3 l0 = normalize(vec3(0.2, 1.0, -0.7));
  vec3 l1 = normalize(vec3(-0.2, 1.0, 0.7));
  vShade = min(1.0, 0.4 + 0.6 * (max(dot(n, l0), 0.0) + max(dot(n, l1), 0.0)));
  vFogDepth = length(mv.xyz);
}`;

export const MOB_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSkin;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
uniform vec2 uLight;
uniform vec3 uTint;
uniform float uHurt;
uniform float uShade;
uniform float uFlash; // a creeper about to go off
uniform float uShine;
#ifdef FADES
uniform float uGone; // how much of a dying dragon is gone
float bit(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
#endif
${FOIL_GLSL}
in vec2 vUv;
in float vWool;
in float vShade;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uSkin, vUv);
#ifdef CLEAR
  if (c.a < 0.02) discard;
#else
  if (c.a < 0.5) discard;
#endif
#ifdef FADES
  float left = 1.0;
  if (uGone > 0.0) {
    vec2 at = vUv * vec2(textureSize(uSkin, 0));
    left = bit(floor(at / 3.0)) * 0.6 + bit(floor(at)) * 0.4 - uGone * 1.08 + 0.04;
    if (left < 0.0) discard;
  }
#endif
  if (vWool > 0.5 && vWool < 1.5) c.rgb *= uTint;
  c.rgb *= uShade; // a wet coat
  // Hurt and dying: a red overlay mixed in before lighting (vanilla OverlayTexture, 30% red).
  c.rgb = mix(c.rgb, vec3(1.0, 0.0, 0.0), uHurt * 0.3);
  c.rgb = mix(c.rgb, vec3(1.0), uFlash);
  vec2 l = vec2(uLight.x * uDaylight, uLight.y);
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
  vec3 lightCol = max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82));
  vec3 col = c.rgb * vShade * mix(vec3(0.06), vec3(1.0), lightCol);
  // Enchanted: 1 all of it, 2 only what it holds.
  if (uShine > 0.5 && (uShine < 1.5 || vWool > 1.5)) col += foil(vUv * 2.5, col);
  // Glowing texels (spider eyes) ignore the light, like vanilla's emissive eye layer.
#ifdef CLEAR
  float alpha = c.a;
#else
  float alpha = 1.0;
  if (c.a < 0.8) col = c.rgb;
#endif
#ifdef FADES
  if (uGone > 0.0 && left < 0.07) col = mix(vec3(1.0, 0.9, 1.0), vec3(0.75, 0.2, 1.0), left / 0.07);
#endif
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(col, uFogColor, fog), alpha);
}`;

const SHADOW_VERT = /* glsl */ `
in vec4 iShadow; // x, y, z, radius
in float iAlpha;
out vec2 vP;
out float vA;
out float vFogDepth;
void main() {
  vP = position.xz;
  vA = iAlpha;
  vec3 w = iShadow.xyz + vec3(position.x * iShadow.w, 0.0, position.z * iShadow.w);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  vFogDepth = length(mv.xyz);
}`;

const SHADOW_FRAG = /* glsl */ `
precision highp float;
uniform float uFogNear;
uniform float uFogFar;
in vec2 vP;
in float vA;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  float d = length(vP);
  if (d > 1.0) discard;
  // A soft disc, darkest in the middle, faded in fog.
  float a = vA * (1.0 - smoothstep(0.45, 1.0, d)) * (1.0 - smoothstep(uFogNear, uFogFar, vFogDepth));
  outColor = vec4(0.0, 0.0, 0.0, a);
}`;

const FIRE_VERT = /* glsl */ `
in vec3 uvl;
out vec3 vUv;
out float vFogDepth;
void main() {
  vUv = uvl;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vFogDepth = length(mv.xyz);
}`;

const FIRE_FRAG = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
${ATLAS_GLSL}
uniform float uTime;
uniform float uFire0;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
in vec3 vUv;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  float frame = mod(floor(uTime * 20.0) + vUv.z, 32.0);
  vec4 c = atlasTexture(uAtlas, vec3(vUv.xy, uFire0 + frame));
  if (c.a < 0.5) discard;
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(c.rgb, uFogColor, fog), 1.0);
}`;

/** Writes depth and no colour. */
const WELL = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide });

/** Fire quads drawn per burning mob, at most (vanilla stacks one every 0.45 of the scaled height). */
const FIRE_MAX_QUADS = 256;

export interface Replica {
  id: number;
  type: MobType;
  /** Server positions at the previous and the latest tick. */
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  pyaw: number; yaw: number;
  phead: number; head: number;
  ppitch: number; pitch: number;
  flags: number;
  colour: number;
  /** Equipment, vehicle and effect colour (protocol MobExtra). */
  extra: MobExtra | null;
  hurtTime: number;
  /** Ticks into the death animation (0 = alive). */
  deathTime: number;
  dying: boolean;
  /** Vanilla WalkAnimationState: position along the cycle and swing amount. */
  walkPos: number;
  walkSpeed: number;
  walkSpeedOld: number;
  /** Sheep grazing animation (vanilla eatAnimationTick, 40 down to 0). */
  eat: number;
  /** Arm swing of an attacking monster (ticks). */
  attack: number;
  /** Chicken wing flapping (vanilla flap, flapSpeed, flapping). */
  flap: number; oFlap: number; flapSpeed: number; oFlapSpeed: number; flapping: number;
  onGround: boolean;
  age: number;
  light: [number, number];
  /** Footstep tracking (vanilla moveDist / nextStep). */
  moveDist: number;
  nextStep: number;
  /** Stands or swims in water; and how far it has fallen. */
  wet: boolean;
  fell: number;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  pose: Pose;
  bones: Float32Array;
  /** Frogs: ticks into a croak (-1 = none). */
  croak: number;
  /** Pandas: how far it sits and lies on its back (0-1, with last tick's), and ticks into a somersault, sneeze and sulk (-1 = none). */
  sit: number; oSit: number; back: number; oBack: number; roll: number; sneeze: number; sulk: number;
  /** Worn armor (head, chest, legs, feet): a mesh per piece on the mob's bones, and what it shows. */
  armor: (THREE.Mesh | null)[];
  armorKey: (string | null)[];
  /** The item in the right hand, drawn on the arm (null when empty or baked into the model). */
  held: THREE.Mesh | null;
  heldId: string | null;
  /** Ticks left of a rabbit's leap (vanilla jumpTicks to jumpDuration 10). */
  hop: number;
  /** Which skin it wears (a wolf's coat and mood). */
  skin: string;
  /** Begging head tilt, 0 to 1 (vanilla Wolf.interestedAngle), and the wet shake in seconds, or -1. */
  beg: number; oBeg: number;
  shake: number; oShake: number;
  /** How far a fox has crouched, in pixels (vanilla crouchAmount). */
  crouch: number; oCrouch: number;
  /** The item in the left hand (a piglin's gold), or the block an enderman carries. */
  off: THREE.Mesh | null;
  offId: string | null;
  /** Equipment changed since the meshes were last made. */
  equipDirty: boolean;
  /** How one of the wildlife carries itself (see wild/pose.ts). */
  motion: Motion | null;
  /** How a boat lies and leans (see craft/pose.ts), and whether all of it is under water. */
  sway: Sway | null;
  /** A minecart, and how long its fuse is lit. */
  cart: CartDef | null;
  fuse: number;
  under: boolean;
  /** What a warden or a breeze is at. */
  act: string;
  dragon: DragonLook | null;
  /** Withers: how the two smaller heads turn. */
  wither: WitherLook | null;
}

/** Skins of one mob differ only in their paint: the same boxes pack the same way, so geometry built for one fits all. */
export function skinOf(type: MobType, flags: number, extra: MobExtra | null): string {
  if (type === 'villager' || type === 'zombie_villager') { const l = parseLook(extra?.variant); return villagerLook(l.job, l.face, l.level) + (type === 'villager' && flags & MOB_SLEEPING ? ':asleep' : ''); }
  if (type === 'horse') return horseCoat(extra?.variant).join(':');
  if (type === 'armor_stand') { const s = extra?.prop?.stand; return `${s?.arms ? 'a' : ''}${s?.noBase ? 'n' : ''}`; }
  if (type === 'zombie_nautilus') return extra?.variant === 'warm' ? 'warm' : '';
  if (type === 'mooshroom') return extra?.variant === 'brown' ? 'brown' : 'red';
  if (type === 'wither') { const t = extra?.peek ?? 0; return t > 80 || (t > 0 && Math.floor(t / 10) % 2 === 0) ? 'blue' : ''; } // vanilla: blue while it gathers strength, flickering at the last
  if (type === 'copper_golem') return String((extra?.stage ?? 0) & 3);
  if (type === 'creaking') return (extra?.stage ?? 0) & 1 ? 'awake' : '';
  if (type === 'iron_golem') { const k = (extra?.health ?? 100) / (extra?.maxHealth ?? 100); return k < 0.25 ? '3' : k < 0.5 ? '2' : k < 0.75 ? '1' : ''; }
  if (type === 'vex') return flags & MOB_AGGRESSIVE ? 'charging' : '';
  if (familyOf(type) === 'llama') return (LLAMA_COLOURS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'creamy';
  if (type === 'tropical_fish') { const t = tropicalFish(extra?.variant); return `${t.pattern}:${t.base}:${t.colour}`; }
  if (type === 'glow_squid') return extra?.variant === 'dark' ? 'dark' : '';
  if (type === 'rabbit') return (RABBIT_VARIANTS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'brown';
  if (type === 'fox') return `${extra?.variant === 'snow' ? 'snow' : 'red'}${flags & MOB_SLEEPING ? ':asleep' : ''}`;
  if (type === 'cat') return `${(CAT_VARIANTS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'tabby'}${flags & MOB_LYING ? ':asleep' : ''}`;
  if (flags & MOB_BABY && (type === 'lion' || type === 'elephant' || type === 'elephant_seal')) return type === 'lion' ? 'cub' : type === 'elephant' ? 'calf' : 'pup'; // no mane, no tusks yet
  if (flags & MOB_BABY && type === 'gorilla') return 'black';
  if (type === 'eagle') return flags & MOB_BABY ? 'young' : '';

  if (WILD_VARIANTS[type]) return WILD_VARIANTS[type]!.includes(extra?.variant ?? '') ? extra!.variant! : WILD_VARIANTS[type]![1];
  if (type === 'ocelot') return 'ocelot';
  if (type === 'panda') return extra?.variant ?? 'normal';
  if (FARM_ANIMALS.has(type)) return isFarmVariant(extra?.variant) ? extra.variant : 'temperate';
  if (type === 'frog') return (FROG_VARIANTS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'temperate';
  if (type === 'axolotl') return (AXOLOTL_VARIANTS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'lucy';
  if (type === 'bee') return `${flags & MOB_ANGRY ? 'angry' : ''}${(extra?.stage ?? 0) & 1 ? 'nectar' : ''}${(extra?.stage ?? 0) & 2 ? 'stung' : ''}`;
  if (type === 'goat') return `horns${extra?.horns ?? 3}`;
  if (type === 'parrot') return (PARROT_VARIANTS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'red_blue';
  if (type === 'ghast') return flags & MOB_DRAWING ? 'shooting' : '';
  if (type === 'strider') return flags & MOB_SCARED ? 'cold' : '';
  if (type !== 'wolf') return '';
  const coat = (WOLF_VARIANTS as readonly string[]).includes(extra?.variant ?? '') ? extra!.variant! : 'pale';
  // vanilla Wolf.getTexture: a pet never bares its teeth.
  return flags & MOB_ANGRY && !(flags & MOB_TAME) ? `${coat}:angry` : coat;
}

/** The model a mob of `type` with `skin` (see skinOf) is drawn with. */
export function modelFor(type: MobType, skin = ''): ModelDef {
  return type === 'horse' ? horseModel('horse', ...horseCoat(skin))
  : type === 'armor_stand' ? armorStandModel(skin.includes('a'), !skin.includes('n'))
  : type === 'villager' || type === 'zombie_villager' ? villagerModel(skin, type === 'zombie_villager')
  : familyOf(type) === 'llama' ? llamaModel((skin || 'creamy') as LlamaColour)
  : type === 'wolf' ? wolfModel(skin.split(':')[0] as WolfVariant, skin.endsWith(':angry'))
    : type === 'rabbit' ? rabbitModel(skin as RabbitVariant)
      : type === 'fox' ? foxModel(skin.split(':')[0] as FoxVariant, skin.endsWith(':asleep'))
        : type === 'cat' || type === 'ocelot' ? catModel(skin.split(':')[0] as FelineCoat, skin.endsWith(':asleep'))
          : type === 'parrot' ? parrotModel(skin as ParrotVariant)
            : type === 'panda' ? pandaModel(skin as PandaGene)
            : type === 'tropical_fish' ? tropicalFishModel(skin)
            : type === 'glow_squid' ? squidModel(true, skin === 'dark')
            : type === 'pig' ? pigModel((skin || 'temperate') as FarmVariant) : type === 'cow' ? cowModel((skin || 'temperate') as FarmVariant) : type === 'chicken' ? chickenModel((skin || 'temperate') as FarmVariant)
            : type === 'frog' ? frogModel(skin as FrogVariant)
            : type === 'axolotl' ? axolotlModel(skin as AxolotlVariant)
            : type === 'bee' ? beeModel(skin.includes('angry'), skin.includes('nectar'), skin.includes('stung'))
            : type === 'ghast' ? ghastModel(skin === 'shooting')
            : type === 'strider' ? striderModel(skin === 'cold')
            : type === 'lion' ? lionModel(skin) : type === 'gorilla' ? gorillaModel(skin) : type === 'elephant' ? elephantModel(skin)
            : type === 'jaguar' ? jaguarModel(skin) : type === 'elephant_seal' ? sealModel(skin) : type === 'eagle' ? eagleModel(skin)
            : type === 'zombie_nautilus' ? zombieNautilus(skin === 'warm') : type === 'mooshroom' ? mooshroomModel(skin === 'brown') : type === 'copper_golem' ? copperGolemModel(Number(skin) || 0) : type === 'creaking' ? creakingModel(skin === 'awake') : type === 'wither' ? witherModel(skin === 'blue')
            : type === 'iron_golem' ? ironGolemModel(Number(skin || 0)) : type === 'vex' ? vexModel(skin === 'charging')
            : type === 'goat' ? goatModel(Number(skin.slice(5))) : MODELS[type];
}

interface TypeAssets {
  model: BuiltModel;
  material: THREE.ShaderMaterial;
}

/** What draws the bodies of players that nobody is in (see player/Mannequins.ts). */
export interface DummyBody { readonly id: number; readonly x: number; readonly y: number; readonly z: number; readonly head: number; readonly pitch: number; readonly flags: number; readonly extra: MobExtra | null; readonly dying: boolean }
export interface Dummies {
  readonly group: THREE.Object3D;
  put(r: DummyBody): void;
  remove(id: number): void;
  event(id: number, ev: MobEvent): void;
  tick(): void;
  update(a: number, camX: number, camY: number, camZ: number, unseen: number | null): void;
}
/** The size of its kind, or of the pose a mannequin has. */
const bulkOf = (r: { type: MobType; extra: MobExtra | null }): { width: number; height: number } => { if (r.type !== 'mannequin') return MOBS[r.type]; const [width, height] = mannequinBox(r.extra?.man); return { width, height }; };

/** (Mannequins have their bodies drawn elsewhere.) */
const NOBODY: ModelDef = { parts: [{ name: 'body', pivot: [0, 0, 0], cubes: [{ from: [0, 0, 0], size: [1, 1, 1] }] }], paint: () => [0, 0, 0] };
const MODELS: Record<MobType, ModelDef> = {
  mannequin: NOBODY,
  ender_dragon: ENDER_DRAGON, end_crystal: END_CRYSTAL, shulker: SHULKER, shulker_bullet: SHULKER_BULLET,
  // (All but the armor stand are drawn by PropRenderer.)
  ...(Object.fromEntries(PROP_TYPES.map((t) => [t, armorStandModel(false, true)])) as Record<PropType, ModelDef>),
  ...(Object.fromEntries(BOAT_TYPES.map((t) => [t, CRAFT_MODELS[t].model])) as Record<BoatType, ModelDef>),
  motor_boat: CRAFT_MODELS.motor_boat.model, expedition_boat: CRAFT_MODELS.expedition_boat.model, submarine: CRAFT_MODELS.submarine.model,
  minecart: CART_MODEL, chest_minecart: CART_MODEL, furnace_minecart: CART_MODEL, tnt_minecart: CART_MODEL, hopper_minecart: CART_MODEL, command_block_minecart: CART_MODEL, spawner_minecart: CART_MODEL,
  lion: lionModel('female'), tiger: TIGER, leopard: LEOPARD, cheetah: CHEETAH, bear: BEAR, elephant: elephantModel('cow'), giraffe: GIRAFFE, gorilla: gorillaModel('black'), crocodile: CROCODILE, shark: SHARK, hyena: HYENA, bison: BISON, rhino: RHINO, jaguar: jaguarModel('spotted'), anaconda: ANACONDA, orca: ORCA, eagle: eagleModel(''), blue_whale: BLUE_WHALE, hippo: HIPPO, snow_leopard: SNOW_LEOPARD, elephant_seal: sealModel('cow'),
  phantom: PHANTOM, endermite: ENDERMITE, happy_ghast: HAPPY_GHAST, ghast: ghastModel(false), blaze: BLAZE, wither_skeleton: WITHER_SKELETON, magma_cube: MAGMA_CUBE, enderman: ENDERMAN, strider: striderModel(false),
  piglin: piglinModel('piglin'), piglin_brute: piglinModel('piglin_brute'), zombified_piglin: piglinModel('zombified_piglin'), hoglin: hoglinModel(false), zoglin: hoglinModel(true),
  pig: pigModel('temperate'), cow: cowModel('temperate'), sheep: SHEEP, chicken: chickenModel('temperate'), zombie: ZOMBIE, skeleton: SKELETON, spider: SPIDER,
  husk: HUSK, drowned: DROWNED, stray: STRAY, cave_spider: CAVE_SPIDER,
  wolf: wolfModel('pale', false), rabbit: rabbitModel('brown'), fox: foxModel('red', false),
  cat: catModel('tabby', false), ocelot: catModel('ocelot', false), parrot: parrotModel('red_blue'), goat: goatModel(3), polar_bear: POLAR_BEAR, armadillo: ARMADILLO, panda: pandaModel('normal'),
  frog: frogModel('temperate'), tadpole: TADPOLE, bat: BAT,
  horse: horseModel('horse'), donkey: horseModel('donkey'), mule: horseModel('mule'), skeleton_horse: horseModel('skeleton_horse'),
  camel_husk: camelModel(true), zombie_horse: horseModel('zombie_horse'), illusioner: illagerModel('illusioner'), giant: ZOMBIE,
  llama: llamaModel(), trader_llama: llamaModel(), camel: camelModel(),
  slime: SLIME, silverfish: SILVERFISH, bogged: BOGGED, witch: WITCH, villager: villagerModel('none:0:1'), zombie_villager: villagerModel('none:0:1', true), wandering_trader: WANDERING_TRADER,
  iron_golem: ironGolemModel(0), pillager: illagerModel('pillager'), vindicator: illagerModel('vindicator'), evoker: illagerModel('evoker'), vex: vexModel(false), guardian: guardianModel(false), elder_guardian: guardianModel(true), warden: WARDEN, breeze: BREEZE,
  creeper: CREEPER, mooshroom: mooshroomModel(false), parched: PARCHED, frostbite: FROSTBITE, snow_golem: SNOW_GOLEM, ravager: RAVAGER, creaking: creakingModel(false), copper_golem: copperGolemModel(0), allay: ALLAY, sniffer: SNIFFER, nautilus: NAUTILUS, zombie_nautilus: zombieNautilus(false), sulfur_cube: SULFUR_CUBE, wither: WITHER,
  cod: COD, salmon: SALMON, tropical_fish: tropicalFishModel(''), pufferfish: PUFFERFISH, squid: squidModel(false), glow_squid: squidModel(true), dolphin: DOLPHIN, turtle: TURTLE, axolotl: axolotlModel('lucy'), bee: beeModel(false, false, false),
};
/** Baby animals' head offsets in pixels, down and back (vanilla babyYHeadOffset, babyZHeadOffset), and head size next to the body's when not double. */
const BABY_HEAD: Partial<Record<string, [number, number, number?]>> = { hoglin: [8, 6, 1.58], pig: [4, 4], cow: [10, 4], sheep: [8, 4], chicken: [5, 2], wolf: [5, 4], rabbit: [1.7, 2, 1.5], fox: [3.5, 2, 1.5], cat: [3.5, 4.2, 1.5], ocelot: [3.5, 4.2, 1.5], goat: [5, 4, 1.6], polar_bear: [6, 6, 1.6], armadillo: [0.8, 1, 1.4], panda: [4, 6, 1.5], horse: [9.5, 6, 1.35], llama: [5, 3, 1.35], camel: [6, 2, 1.25] };
/** Animals with coats of their own. */
/** The wildlife, which wild/pose.ts moves. (A polar bear is one of them, but stands and walks as in Java Edition.) */
const POSED: ReadonlySet<string> = new Set(WILD_TYPES);
const SKINNED: ReadonlySet<MobType> = new Set<MobType>(['armor_stand', 'pig', 'cow', 'chicken', 'mooshroom', 'zombie_nautilus', 'creaking', 'copper_golem', 'wither', 'iron_golem', 'vex', 'lion', 'gorilla', 'elephant', 'elephant_seal', 'jaguar', 'eagle', 'ghast', 'strider', 'villager', 'zombie_villager', 'wolf', 'rabbit', 'fox', 'cat', 'ocelot', 'parrot', 'goat', 'panda', 'frog', 'horse', 'llama', 'trader_llama', 'tropical_fish', 'glow_squid', 'axolotl', 'bee']);
/** Humanoids swing an arm for 6 ticks (vanilla swingDuration). */
const SWING_TICKS = 6;
/** A hoglin throws its head up for ten (vanilla attackAnimationRemainingTicks). */
const TUSK_TICKS = 10;
/** Armor grown by a hair. */
const roomy = (m: ModelDef): ModelDef => ({ ...m, parts: m.parts.map((p) => ({ ...p, cubes: p.cubes.map((c) => ({ ...c, inflate: (c.inflate ?? 0) + 0.12 })) })) });

const _scale = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _hand = new THREE.Matrix4();

/** Vanilla model space (y down, the right arm at -x) to ours (y up, the right arm at +x) turns a half turn about z. */
const HALF_TURN_Z = new THREE.Matrix4().makeRotationZ(Math.PI);

/** How each kind of item sits in a mob's right hand (vanilla thirdperson_righthand display transforms). */
export type HeldKind = 'block' | 'generated' | 'handheld' | 'rod' | 'bow' | 'crossbow' | 'shield' | 'shieldUp' | 'spear' | 'spearDown' | 'trident' | 'tridentUp' | 'tube' | 'tubeUp' | 'horn' | 'hornUp';
type Display = { r: [number, number, number]; t: [number, number, number]; s: number };
const HELD_TRANSFORMS: Record<HeldKind, Display> = {
  block: { r: [75, 45, 0], t: [0, 2.5, 0], s: 0.375 },
  generated: { r: [0, 0, 0], t: [0, 3, 1], s: 0.55 },
  handheld: { r: [0, -90, 55], t: [0, 4, 0.5], s: 0.85 },
  rod: { r: [0, 90, 55], t: [0, 4, 2.5], s: 0.85 },
  bow: { r: [-80, 260, -40], t: [-1, -2, 2.5], s: 0.9 },
  crossbow: { r: [-90, 0, -60], t: [2, 0.1, -3], s: 0.9 },
  shield: { r: [0, 90, 0], t: [10, 6, -4], s: 1 },
  shieldUp: { r: [45, 155, 0], t: [-3.49, 11, -2], s: 1 },
  // (Twice as big as it is drawn, with the fist a third of the way up; lowered, it lies along the look.)
  spear: { r: [0, -90, 50], t: [0, 9, 1.2], s: 1.75 },
  spearDown: { r: [0, -90, 0], t: [0, 7, -6.5], s: 1.75 },
  trident: { r: [0, 60, 0], t: [11, 17, -2], s: 1 },
  tridentUp: { r: [0, 90, 180], t: [8, -17, 9], s: 1 },
  tube: { r: [0, 0, 0], t: [0, -2, 0], s: 1 },
  // (At the eye: see PlayerRenderer.placeHeld.)
  tubeUp: { r: [0, 0, 0], t: [0, -2, 0], s: 1 },
  horn: { r: [0, 180, 0], t: [0, 3, 1], s: 0.55 },
  hornUp: { r: [0, -125, 0], t: [-1, 2, 2], s: 0.5 },
};
/** And in the left hand (vanilla thirdperson_lefthand, where a model has one; mirrored when it is applied). */
const LEFT_TRANSFORMS: Partial<Record<HeldKind, Display>> = {
  handheld: { r: [0, 90, -55], t: [0, 4, 0.5], s: 0.85 },
  rod: { r: [0, -90, -55], t: [0, 4, 2.5], s: 0.85 },
  bow: { r: [-80, -280, 40], t: [-1, -2, 2.5], s: 0.9 },
  crossbow: { r: [-90, 0, 30], t: [2, 0.1, -3], s: 0.9 },
  shield: { r: [0, 90, 0], t: [10, 6, 12], s: 1 },
  shieldUp: { r: [45, 155, 0], t: [11.51, 7, 2.5], s: 1 },
  trident: { r: [0, 60, 0], t: [3, 17, 12], s: 1 },
  tridentUp: { r: [0, 90, 180], t: [8, -17, -7], s: 1 },
};
/** Items drawn like tools (vanilla item/handheld): tools, weapons and sticks. */
const HANDHELD = new Set(['blockbound:stick', 'blockbound:bone', 'blockbound:blaze_rod']);

export function heldKind(id: string): HeldKind {
  if (id === 'blockbound:bow') return 'bow';
  if (getItem(id)?.use === 'spear') return 'spear';
  if (getItem(id)?.use === 'hurl') return 'trident';
  if (getItem(id)?.loads) return 'crossbow';
  if (getItem(id)?.use === 'block') return 'shield';
  const item = getItem(id);
  if (item?.use === 'scope') return 'tube';
  if (item?.use === 'toot') return 'horn';
  if (itemModel(id).cube) return 'block';
  if (item?.use === 'fish' || item?.use === 'lure') return 'rod';
  return item?.tool || HANDHELD.has(id) ? 'handheld' : 'generated';
}

/**
 * The held item's matrix relative to the right arm's bone (vanilla
 * ItemInHandLayer then ItemTransform.apply). Vanilla works in the arm's own
 * frame, at its pivot: turn it to point the item forward, move to the fist
 * and apply the item's display transform. Our bones carry vanilla's over
 * (B = S Bv S^-1, S the half turn about z and the 24-pixel drop), so the
 * same chain in our space starts at our pivot and adds the half turn.
 * `pivot` is the arm's pivot in pixels; `left` mirrors it all for the left arm.
 */
export function heldMatrix(kind: HeldKind, pivot: readonly number[], out: THREE.Matrix4, left = false): THREE.Matrix4 {
  const d = (left ? LEFT_TRANSFORMS[kind] : undefined) ?? HELD_TRANSFORMS[kind], i = left ? -1 : 1;
  out.makeTranslation(pivot[0] / 16, pivot[1] / 16, pivot[2] / 16);
  out.multiply(HALF_TURN_Z);
  out.multiply(_t.makeRotationX(-Math.PI / 2));
  out.multiply(_t.makeRotationY(Math.PI));
  out.multiply(_t.makeTranslation(i / 16, 0.125, -0.625));
  out.multiply(_t.makeTranslation(i * d.t[0] / 16, d.t[1] / 16, d.t[2] / 16));
  out.multiply(_t.makeRotationFromEuler(new THREE.Euler(d.r[0] * DEG, i * d.r[1] * DEG, i * d.r[2] * DEG, 'XYZ')));
  return out.multiply(_t.makeScale(d.s, d.s, d.s));
}
const HELD_MATRICES = new Map<string, THREE.Matrix4>();

/** A mob under the crosshair. */
export interface PickedMob { id: number; distance: number; type: MobType; view: MobInteractView; /** How far above its foot it is met. */ high?: number }

/** Linear interpolation of angles the short way round. */
/** The block that stands in a cart. */
function contentsOf(shows: string, lit: boolean): number {
  const id = getItem(`blockbound:${shows}`)!.block!, twin = lit && BLOCKS[id].litTwin;
  return twin ? BLOCKS.findIndex((b) => b.name === twin) : id;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Zombies and skeletons that hold what they have in the left hand. */
const lefty = (r: Replica): boolean => !!r.extra?.lefty && (familyOf(r.type) === 'zombie' || familyOf(r.type) === 'skeleton');

/** What a mount wears on its body, as a layer over its bones (null: nothing). */
export function bodyArmorOf(type: MobType, extra: MobExtra | null): { key: string; make: () => ModelDef } | null {
  if (familyOf(type) === 'llama') {
    const c = extra?.body?.match(/:(\w+)_carpet$/)?.[1] ?? (type === 'trader_llama' ? 'trader' : null);
    return c ? { key: `llama:${c}`, make: () => llamaDecorModel(c as DyeColour | 'trader') } : null;
  }
  if (type === 'happy_ghast') {
    const c = extra?.body?.match(/:(\w+)_harness$/)?.[1];
    return c ? { key: `harness:${c}`, make: () => harnessModel(c as DyeColour) } : null;
  }
  const n = extra?.body ? getItem(extra.body)?.nautilusArmor?.material : undefined;
  if (n && familyOf(type) === 'nautilus') return { key: `nautilus:${n}`, make: () => nautilusArmorModel(n) };
  const m = extra?.body ? getItem(extra.body)?.horseArmor?.material : undefined;
  const dye = m === 'leather' ? extra?.dyes?.body : undefined;
  return m && type === 'horse' ? { key: `horse:${m}#${dye ?? ''}`, make: () => horseArmorModel(m, dye) } : null;
}

/** A mount standing about (its inventory screen). */
export function poseMount(p: Pose, type: MobType, s: { time: number; headYaw: number; pitch: number; extra: MobExtra | null }): void {
  if (familyOf(type) === 'horse') {
    poseHorse(p, {
      pos: 0, amt: 0, headYaw: s.headYaw, pitch: s.pitch, rear: 0, graze: 0, time: s.time, swimming: false, flick: s.time % 90,
      saddle: !!s.extra?.saddle, ridden: false, chest: !!s.extra?.chest,
    });
  } else if (familyOf(type) === 'llama') poseLlama(p, { pos: 0, amt: 0, headYaw: s.headYaw, pitch: s.pitch, time: s.time, chest: !!s.extra?.chest, spat: -1 });
  else if (familyOf(type) === 'nautilus') poseNautilus(p, { age: s.time, moving: 0, headYaw: s.headYaw, pitch: s.pitch, dash: 0, saddle: !!s.extra?.saddle, ridden: false, baby: false });
  else if (familyOf(type) === 'camel') poseCamel(p, { pos: 0, amt: 0, headYaw: s.headYaw, pitch: s.pitch, time: s.time, kneel: 0, dash: 0, saddle: !!s.extra?.saddle, ridden: false });
}

/**
 * Client replica of the mobs the server tracks for this player: positions
 * and head turns interpolated between ticks, the vanilla walk cycle from
 * the distance moved, head look, grazing, wing flapping, the red hurt flash
 * and the fall-over death, plus round shadows on the ground beneath them.
 * Each mob is one draw call (its parts are posed in the vertex shader).
 */
export class MobRenderer {
  readonly group = new THREE.Group();
  private mobs = new Map<number, Replica>();
  private assets = new Map<string, TypeAssets>();
  private shadowMesh: THREE.Mesh;
  private shadowGeo: THREE.InstancedBufferGeometry;
  private aShadow: THREE.InstancedBufferAttribute;
  private aAlpha: THREE.InstancedBufferAttribute;
  private shadowCap = 64;
  /** Sounds and particles the renderer leaves to the game. */
  /** Ropes and names, drawn over all mobs (see leads.ts). */
  private leads: LeadRenderer;
  private names: NameLabels;
  readonly plates: HealthPlates;
  /** The mob under the crosshair shows its name. */
  lookedAt: number | null = null;
  /** Where a player holds the leads they carry: the local one's id, and a point by its hand each frame. */
  leadHand: { id: string; x: number; y: number; z: number } | null = null;
  /** Its body does something that is heard: a step, a stroke, a fall into water, a landing, a wingbeat; and how hard. */
  onMove: ((m: Readonly<Replica>, what: 'step' | 'swim' | 'splash' | 'land' | 'flap' | 'burn', force: number) => void) | null = null;
  /** How it stands or looks changed: its flags (and how puffed up it was) before. */
  onTurn: ((m: Readonly<Replica>, was: number, puffWas: number) => void) | null = null;
  onPoof: ((x: number, y: number, z: number, width: number, height: number) => void) | null = null;
  /** A status-effect swirl in a colour (0xRRGGBB). */
  /** Drops flying off a wolf shaking itself dry. */
  onShake: ((x: number, y: number, z: number, width: number) => void) | null = null;
  /** A drop of nectar falling from a bee. */
  /** A slime of a size lands. */
  onSplat: ((x: number, y: number, z: number, size: number, fire: boolean) => void) | null = null;
  onNectar: ((x: number, y: number, z: number) => void) | null = null;
  onEffect: ((x: number, y: number, z: number, colour: number) => void) | null = null;
  onMote: ((kind: 'smoke' | 'wisp' | 'spark' | 'portal' | 'flame' | 'soulFlame', x: number, y: number, z: number) => void) | null = null;
  /** Shadows on/off (vanilla "Entity Shadows"). */
  shadows = true;
  /** Other bodies this frame that want a shadow, and flames when they burn: players. */
  readonly guests: { id: number; x: number; y: number; z: number; width: number; height: number; radius: number; burning: boolean }[] = [];
  private fireMesh: THREE.Mesh;
  /** Armor pieces by slot and material, built on first sight. */
  private armorAssets = new Map<string, { model: BuiltModel; material: THREE.ShaderMaterial }>();
  /** Items in mobs' hands share one material; each mesh sets its light before drawing. */
  private itemMaterial: THREE.ShaderMaterial;
  private firePos: THREE.BufferAttribute;
  private fireUv: THREE.BufferAttribute;

  constructor(private uniforms: ChunkUniforms, private light: LightProbe, public world: BlockSource) {
    this.leads = new LeadRenderer(uniforms, light);
    this.names = new NameLabels();
    this.plates = new HealthPlates();
    this.group.add(this.leads.group, this.names.group, this.plates.group, this.beams.mesh, this.healing.mesh, this.rays.mesh);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.aShadow = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap * 4), 4);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap), 1);
    this.aShadow.setUsage(THREE.DynamicDrawUsage);
    this.aAlpha.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iShadow', this.aShadow);
    g.setAttribute('iAlpha', this.aAlpha);
    g.instanceCount = 0;
    this.shadowGeo = g;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar },
      vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    this.shadowMesh = new THREE.Mesh(g, mat);
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = 1;
    this.group.add(this.shadowMesh);
    // Burning mobs: stacked camera-facing sheets of the animated fire texture (vanilla renderFlame).
    const fg = new THREE.BufferGeometry();
    this.firePos = new THREE.BufferAttribute(new Float32Array(FIRE_MAX_QUADS * 4 * 3), 3);
    this.fireUv = new THREE.BufferAttribute(new Float32Array(FIRE_MAX_QUADS * 4 * 3), 3);
    this.firePos.setUsage(THREE.DynamicDrawUsage);
    this.fireUv.setUsage(THREE.DynamicDrawUsage);
    fg.setAttribute('position', this.firePos);
    fg.setAttribute('uvl', this.fireUv);
    const fi: number[] = [];
    for (let q = 0; q < FIRE_MAX_QUADS; q++) fi.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    fg.setIndex(fi);
    fg.setDrawRange(0, 0);
    const fm = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uAtlas: uniforms.uAtlas, uAtlasPack: uniforms.uAtlasPack, uTime: uniforms.uTime, uFire0: { value: tileIndex('fire_0') },
        uFogColor: uniforms.uFogColor, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar,
      },
      vertexShader: FIRE_VERT, fragmentShader: FIRE_FRAG, side: THREE.DoubleSide,
    });
    this.fireMesh = new THREE.Mesh(fg, fm);
    this.fireMesh.frustumCulled = false;
    this.fireMesh.visible = false;
    this.group.add(this.fireMesh);
    this.itemMaterial = createItemMaterial(uniforms);
    this.props = new PropRenderer(uniforms, light);
    this.group.add(this.props.group);
  }
  /** Who draws the mannequins. */
  private dolls: Dummies | null = null;
  get dummies(): Dummies | null { return this.dolls; }
  set dummies(d: Dummies | null) { if (this.dolls) this.group.remove(this.dolls.group); this.dolls = d; if (d) this.group.add(d.group); }
  /** What hangs, lies and is shown. */
  readonly props: PropRenderer;

  get count(): number {
    return this.mobs.size + this.props.count;
  }

  private assetsFor(type: MobType, skin = ''): TypeAssets | null {
    const id = `${type}:${skin}`;
    const hit = this.assets.get(id);
    if (hit) return hit;
    const def = modelFor(type, skin);
    const model = buildModel(def);
    // Room for poses and the death roll beyond the rest shape.
    model.geometry.boundingSphere!.radius += type === 'ender_dragon' ? 8 : 0.75;
    const bones = Math.max(MAX_BONES, model.parts.length);
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: type === 'ender_dragon' || type === 'end_crystal' || type === 'shulker' ? THREE.DoubleSide : THREE.FrontSide,
      defines: type === 'ender_dragon' ? { FADES: 1 } : {},
      uniforms: {
        uGone: { value: 0 },
        uSkin: { value: model.texture },
        uFogColor: this.uniforms.uFogColor, uFogNear: this.uniforms.uFogNear, uFogFar: this.uniforms.uFogFar,
        uDaylight: this.uniforms.uDaylight, uGamma: this.uniforms.uGamma,
        uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uFlash: { value: 0 }, uShine: { value: 0 }, uFoil: FOIL_TIME,
        uHideWool: { value: 0 }, uHideHeld: { value: 0 }, uBones: { value: new Float32Array(bones * 16) },
      },
      vertexShader: bones > MAX_BONES ? MOB_VERT.replace(`uBones[${MAX_BONES}]`, `uBones[${bones}]`) : MOB_VERT, fragmentShader: MOB_FRAG,
    });
    const a = { model, material };
    this.assets.set(id, a);
    return a;
  }

  add(s: MobState): void {
    if (PropRenderer.draws(s.mob)) { this.props.add(s); return; }
    const old = this.mobs.get(s.id), r = this.make(s);
    if (old) { this.drop(old); }
    if (!r) return;
    this.mobs.set(s.id, r);
    this.applyLook(r);
    this.group.add(r.mesh);
    if (r.type === 'mannequin') this.dolls?.put(r);
  }
  private make(s: MobState): Replica | null {
    const skin = skinOf(s.mob, s.flags, s.extra ?? null);
    const a = this.assetsFor(s.mob, skin);
    if (!a) return null;
    // Each mob gets its own uniforms (bones, light, flash) on a clone sharing the program and skin.
    const material = a.material.clone();
    material.uniforms.uSkin = a.material.uniforms.uSkin;
    for (const k of ['uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uGamma'] as const) material.uniforms[k] = a.material.uniforms[k];
    material.uniforms.uBones = { value: new Float32Array((a.material.uniforms.uBones.value as Float32Array).length) };
    const mesh = new THREE.Mesh(a.model.geometry, material);
    mesh.matrixAutoUpdate = false;
    const r: Replica = {
      id: s.id, type: s.mob, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z,
      pyaw: s.yaw, yaw: s.yaw, phead: s.headYaw, head: s.headYaw, ppitch: s.pitch, pitch: s.pitch,
      flags: s.flags, colour: s.colour ?? 0, extra: s.extra ?? null, hurtTime: 0, deathTime: s.deathTime, dying: s.deathTime > 0,
      walkPos: 0, walkSpeed: 0, walkSpeedOld: 0, eat: 0, attack: 0,
      flap: 0, oFlap: 0, flapSpeed: 0, oFlapSpeed: 0, flapping: 1, onGround: true, age: 0, light: this.light(s.x, s.y + 0.5, s.z),
      moveDist: 0, nextStep: 1, wet: false, fell: 0, mesh, material, pose: new Pose(a.model), bones: material.uniforms.uBones.value as Float32Array,
      armor: [null, null, null, null], armorKey: [null, null, null, null], held: null, heldId: null, off: null, offId: null, equipDirty: true,
      hop: 0, skin, beg: 0, oBeg: 0, shake: -1, oShake: -1, crouch: 0, oCrouch: 0,
      sit: familyOf(s.mob) === 'camel' && s.flags & MOB_SITTING ? 1 : 0, oSit: familyOf(s.mob) === 'camel' && s.flags & MOB_SITTING ? 1 : 0, back: 0, oBack: 0, roll: -1, sneeze: -1, sulk: -1, croak: -1, motion: POSED.has(s.mob) ? newMotion(s.flags) : null,
      sway: MOBS[s.mob].craft ? newSway() : null, under: false, act: '', dragon: s.mob === 'ender_dragon' ? new DragonLook() : null, wither: s.mob === 'wither' ? new WitherLook() : null, cart: cartOf(s.mob), fuse: s.extra?.lit ?? -1,
    };
    const tint = WOOL_TINTS[r.colour] ?? WOOL_TINTS[0];
    (material.uniforms.uTint.value as THREE.Color).setRGB(tint[0] / 255, tint[1] / 255, tint[2] / 255);
    return r;
  }

  /** What turns in the spawners about, by the place of their block. */
  private readonly caged = new Map<string, { x: number; y: number; z: number; delay: number; spin: number; oSpin: number; near: boolean; r: Replica }>();
  /** The server says what is in one, and how long until more of it comes. */
  cage(x: number, y: number, z: number, mob: MobType, delay: number): void {
    const k = `${x},${y},${z}`, old = this.caged.get(k);
    if (old?.r.type === mob) { old.delay = delay; return; }
    if (old) this.uncage(k);
    const r = this.make({ id: -1, mob, x: x + 0.5, y, z: z + 0.5, yaw: 0, headYaw: 0, pitch: 0, flags: 0, health: 1, deathTime: 0 });
    if (!r) return;
    this.applyLook(r);
    this.group.add(r.mesh);
    this.caged.set(k, { x, y, z, delay, spin: 0, oSpin: 0, near: false, r });
  }
  get spawners(): number { return this.caged.size; }
  private uncage(k: string): void {
    const c = this.caged.get(k)!;
    this.group.remove(c.r.mesh);
    c.r.material.dispose();
    this.caged.delete(k);
  }
  /** vanilla BaseSpawner.clientTick: with a player near it burns and turns, faster as the time comes. */
  private tickCages(who: { x: number; y: number; z: number }): void {
    for (const [k, c] of this.caged) {
      const here = this.world.getBlockOr(c.x, c.y, c.z, SPAWNER), d2 = (who.x - c.x - 0.5) ** 2 + (who.y - c.y - 0.5) ** 2 + (who.z - c.z - 0.5) ** 2;
      const trial = ST_STATE[here];
      if ((here !== SPAWNER && trial?.kind !== 'trial_spawner') || d2 > 128 * 128) { this.uncage(k); continue; }
      if (trial?.kind === 'trial_spawner') {
        // vanilla TrialSpawnerState: it turns while it waits and faster while it fights, and is still and empty when it is done.
        c.r.mesh.visible = trial.mode === 'waiting' || trial.mode === 'active';
        c.oSpin = c.spin;
        if (!c.r.mesh.visible || d2 > 48 * 48) continue;
        c.spin += trial.mode === 'active' ? 5 : 1;
        if (c.spin > 360) { c.spin -= 360; c.oSpin -= 360; }
        const r = Math.random, at = [c.x + r(), c.y + r(), c.z + r()] as const;
        if (r() < (trial.mode === 'active' ? 0.8 : 0.25)) this.onMote?.(trial.ominous ? 'soulFlame' : 'flame', ...at);
        if (trial.mode === 'active' && r() < 0.5) this.onMote?.('wisp', ...at);
        this.animate(c.r, 0, 0, 0);
        continue;
      }
      c.near = d2 < 16 * 16;
      c.oSpin = c.spin;
      if (!c.near) continue;
      const at = [c.x + Math.random(), c.y + Math.random(), c.z + Math.random()] as const;
      this.onMote?.('wisp', ...at);
      this.onMote?.('flame', ...at);
      if (c.delay > 0) c.delay--;
      c.spin += 1000 / (c.delay + 200);
      if (c.spin > 360) { c.spin -= 360; c.oSpin -= 360; }
      if ((this.age++ & 15) === 0) c.r.light = this.light(c.x + 0.5, c.y + 0.5, c.z + 0.5);
    }
  }
  private age = 0;
  private eye = { x: 0, y: 0, z: 0 };
  private drawCages(a: number): void {
    for (const c of this.caged.values()) {
      const { r } = c, d = MOBS[r.type];
      this.animate(r, 0, 0, 0);
      poseMatrices(r.pose, r.bones);
      // vanilla SpawnerRenderer: small enough for the cage, tilted 30 degrees.
      const size = Math.max(d.width, d.height), k = 0.53125 / Math.max(1, size) * d.scale, m = r.mesh.matrix;
      m.makeTranslation(c.x + 0.5, c.y + 0.4, c.z + 0.5);
      m.multiply(_scale.makeRotationY((c.oSpin + (c.spin - c.oSpin) * a) * 10 * DEG));
      m.multiply(_scale.makeTranslation(0, -0.2, 0));
      m.multiply(_scale.makeRotationX(30 * DEG));
      m.multiply(_scale.makeScale(k, k, k));
      r.mesh.matrixWorldNeedsUpdate = true;
      (r.material.uniforms.uLight.value as THREE.Vector2).set(r.light[0], r.type === 'blaze' || r.type === 'magma_cube' ? 1 : r.light[1]);
      r.material.uniforms.uHideWool.value = d.tameable ? 1 : 0;
    }
  }

  /** Apply a server move batch: [id, x, y, z, yaw, headYaw, pitch, ...]. */
  moves(data: number[]): void {
    for (let i = 0; i + 6 < data.length; i += 7) {
      const r = this.mobs.get(data[i]);
      if (!r) { this.props.move(data[i], data[i + 1], data[i + 2], data[i + 3], data[i + 4], data[i + 6]); continue; }
      r.x = data[i + 1]; r.y = data[i + 2]; r.z = data[i + 3];
      r.yaw = data[i + 4]; r.head = data[i + 5]; r.pitch = data[i + 6];
      if (r.type === 'mannequin') this.dolls?.put(r);
    }
  }

  setFlags(id: number, flags: number): void {
    const r = this.mobs.get(id);
    if (r) { const was = r.flags; r.flags = flags; this.applyLook(r); if (r.type === 'mannequin') this.dolls?.put(r); if (was !== flags) this.onTurn?.(r, was, r.extra?.puff ?? 0); }
  }

  /** Coat, mood and collar colour, after its flags or extras changed. */
  private applyLook(r: Replica): void {
    if (!SKINNED.has(r.type)) return;
    const skin = skinOf(r.type, r.flags, r.extra);
    if (skin !== r.skin) {
      const a = this.assetsFor(r.type, skin)!;
      r.skin = skin; r.material.uniforms.uSkin = a.material.uniforms.uSkin;
      // Grown up, a lion has a mane and an elephant tusks: another shape, not only another coat.
      if ((MOBS[r.type].wild || r.type === 'armor_stand') && r.pose.model !== a.model) { r.mesh.geometry = a.model.geometry; r.pose = new Pose(a.model); }
    }
    if (!MOBS[r.type].tameable) return;
    const t = WOOL_TINTS[r.extra?.collar ?? 0] ?? WOOL_TINTS[0];
    (r.material.uniforms.uTint.value as THREE.Color).setRGB(t[0] / 255, t[1] / 255, t[2] / 255);
  }

  /** A sheep was dyed: retint its wool. */
  setColour(id: number, colour: number): void {
    const r = this.mobs.get(id);
    if (!r) return;
    r.colour = colour;
    const tint = WOOL_TINTS[colour] ?? WOOL_TINTS[0];
    (r.material.uniforms.uTint.value as THREE.Color).setRGB(tint[0] / 255, tint[1] / 255, tint[2] / 255);
  }

  /** The mob the local player rides; while they steer it, it faces where they look at once. */
  mount: { id: number; steer: boolean; yaw: number; pitch: number } | null = null;
  /** Which oars of the boat they sit in they pull just now, as MobExtra.oars. */
  pull: number | null = null;

  /** Where the seat of a mount is at tick fraction `a` (1 = now), as the server works it out (Mob.seatAt); null when it is not here. */
  seatOf(id: number, seat: number, a = 1): { x: number; y: number; z: number } | null {
    const r = this.mobs.get(id);
    if (!r) return this.props.seatOf(id);
    if (r.cart) { const c = this.lay(r, a); return { x: c.x, y: c.y + MOBS[r.type].seatHeight, z: c.z }; }
    const o = seatOffset(r.type, seat, r.oCrouch + (r.crouch - r.oCrouch) * a, r.oSit + (r.sit - r.oSit) * a, craftOf(r.type)?.rows ? (r.extra?.riders?.length ?? 0) + this.crewOf(id) : 1), yaw = lerpAngle(r.pyaw, r.yaw, a);
    return { x: r.px + (r.x - r.px) * a + Math.sin(yaw) * o.back + Math.cos(yaw) * (o.side ?? 0), y: r.py + (r.y - r.py) * a + o.up, z: r.pz + (r.z - r.pz) * a + Math.cos(yaw) * o.back - Math.sin(yaw) * (o.side ?? 0) };
  }

  /** How many mobs sit in a boat. */
  crewOf(id: number): number { let n = 0; for (const r of this.mobs.values()) if (r.extra?.vehicle === id) n++; return n; }

  /** Which way a mob lies at tick fraction `a`. */
  layOf(id: number, a: number): number | null { const r = this.mobs.get(id); return r ? lerpAngle(r.pyaw, r.yaw, a) : null; }

  /** What a player sits on, and whether they steer it. */
  seatedOn(player: string): { boat: boolean; yaw: number; helm: boolean } | null {
    for (const r of this.mobs.values()) {
      const i = r.extra?.riders?.indexOf(player) ?? -1;
      if (i >= 0) return { boat: craftOf(r.type) !== null, yaw: r.yaw, helm: i === 0 && craftOf(r.type) !== null };
    }
    for (const r of this.props.values()) if (r.extra?.riders?.includes(player)) return { boat: false, yaw: r.yaw, helm: false };
    return null;
  }
  /** What another mob sits in. */
  seatedIn(id: number): { boat: boolean; yaw: number; helm: boolean } | null {
    const v = this.mobs.get(id)?.extra?.vehicle, on = v === undefined ? undefined : this.mobs.get(v);
    return on ? { boat: craftOf(on.type) !== null, yaw: on.yaw, helm: false } : null;
  }

  /** Whose eyes the player looks out of: that one is not drawn. */
  unseen: number | null = null;
  /** Those eyes: where they are and where they look (vanilla Camera.setup with a creature). */
  eyesOf(id: number, a: number): { x: number; y: number; z: number; yaw: number; pitch: number; type: MobType } | null {
    const r = this.mobs.get(id);
    if (!r) return null;
    const d = MOBS[r.type], k = ((r.flags & MOB_BABY) !== 0 ? d.babyScale : 1) * sizeFactor(r.type, r.extra?.variant, r.extra?.puff);
    return { x: r.px + (r.x - r.px) * a, y: r.py + (r.y - r.py) * a + d.eyeHeight * k, z: r.pz + (r.z - r.pz) * a, yaw: lerpAngle(r.phead, r.head, a), pitch: r.ppitch + (r.pitch - r.ppitch) * a, type: r.type };
  }

  /** What a mob looks like, for drawing it elsewhere. */
  lookOf(id: number): { type: MobType; flags: number; extra: MobExtra | null } | null {
    const r = this.mobs.get(id) ?? this.props.get(id);
    return r ? { type: r.type, flags: 'flags' in r ? r.flags : 0, extra: r.extra } : null;
  }

  setExtra(id: number, extra: MobExtra | null): void {
    if (this.props.setExtra(id, extra)) return;
    const r = this.mobs.get(id);
    if (r) { const puff = r.extra?.puff ?? 0; r.extra = extra; r.equipDirty = true; if (r.type === 'mannequin') this.dolls?.put(r); this.applyLook(r); if ((extra?.puff ?? 0) !== puff) this.onTurn?.(r, r.flags, puff); }
  }

  /**
   * Make the meshes for what a humanoid wears and holds (vanilla
   * HumanoidArmorLayer and ItemInHandLayer). Armor pieces share the mob's
   * bones and light, so they move and darken with it; like vanilla's armor
   * layer they do not flash red when it is hurt. A skeleton's bow is carved
   * into its model and shown only while it holds one.
   */
  private syncEquip(r: Replica): void {
    r.equipDirty = false;
    const fam = familyOf(r.type);
    const equip = r.extra?.equip ?? {};
    if (fam === 'wolf') {
      const crack = r.extra?.armorCrack ?? 0;
      this.wear(r, 1, equip.chest === 'blockbound:wolf_armor' ? `wolf:${crack}#${r.extra?.dyes?.chest ?? ''}` : null, () => wolfArmorModel(crack, r.extra?.dyes?.chest));
      return;
    }
    if (r.type === 'slime') { this.wear(r, 1, 'slime:jelly', () => SLIME_JELLY, true); return; }
    if (r.type === 'sulfur_cube') { this.wear(r, 1, 'sulfur:jelly', () => SULFUR_JELLY, true); if (r.extra?.lit === undefined) r.fuse = -1; else if (r.fuse < 0) r.fuse = r.extra.lit; this.syncOff(r); return; }
    if (r.sway) {
      const type = r.type as CraftType;
      if (CRAFT_MODELS[type].glass) {
        this.wear(r, 1, `${type}:glass`, () => CRAFT_MODELS[type].glass!, true);
        // Seen through from both sides of what is behind it: the water, and whoever sits within.
        const glass = r.armor[1]!;
        (glass.material as THREE.Material).depthWrite = false;
        glass.renderOrder = 2;
      }
      if (!r.off && CRAFT_WELLS[type].length) { r.off = this.well(type); r.mesh.add(r.off); }
      return;
    }
    if (r.cart) {
      // What stands in it.
      const lit = r.extra?.lit !== undefined;
      if (lit && r.fuse < 0) r.fuse = r.extra!.lit!; else if (!lit) r.fuse = -1;
      const shows = r.cart.shows && `${r.cart.shows}${lit && r.cart.shows === 'furnace' ? ':lit' : ''}`;
      if (shows === r.offId) return;
      r.offId = shows;
      if (r.off) { r.mesh.remove(r.off); r.off = null; }
      if (!shows) return;
      r.off = new THREE.Mesh(blockModel(contentsOf(r.cart.shows!, lit)).geometry, this.itemMaterial);
      r.off.matrixAutoUpdate = false;
      // (TNT about to go off flashes white.)
      lightPerObject(r.off, () => (r.type === 'tnt_minecart' && r.fuse >= 0 && Math.floor(r.fuse / 5) % 2 === 0 ? [1.27, 1.27] : r.light));
      r.mesh.add(r.off);
      return;
    }
    if (fam === 'piglin' || r.type === 'enderman' || r.type === 'armor_stand') this.syncOff(r);
    if (MOBS[r.type].mount) {
      const worn = bodyArmorOf(r.type, r.extra);
      this.wear(r, 1, worn?.key ?? null, worn?.make ?? (() => MODELS[r.type]));
      return;
    }
    const clothed = fam === 'zombie' || fam === 'skeleton' || fam === 'piglin' || fam === 'armor_stand';
    if (!clothed && fam !== 'fox' && fam !== 'panda' && fam !== 'dolphin' && fam !== 'witch' && fam !== 'pillager' && fam !== 'illusioner' && fam !== 'vindicator' && fam !== 'vex' && fam !== 'iron_golem' && fam !== 'copper_golem' && fam !== 'allay' && fam !== 'villager' && fam !== 'wandering_trader') return;
    if (fam === 'pillager' || fam === 'vindicator') this.wear(r, 0, equip.head?.endsWith('_banner') ? `captain:${r.type}` : null, () => captainBanner(r.type as 'pillager' | 'vindicator'));
    if (clothed) ARMOR_EQUIP_SLOTS.forEach((slot, i) => {
      const worn = wornModel(slot, equip[slot], r.extra?.trims?.[slot], r.extra?.dyes?.[slot]);
      // A piglin's head is broader than most (vanilla's helmet for it is a hair larger, so the two do not flicker).
      const broad = fam === 'piglin' && slot === 'head';
      this.wear(r, i, worn && `${worn.key}${broad ? ':broad' : ''}`, () => (broad ? roomy(worn!.make()) : worn!.make()));
    });
    const shine = r.extra?.glint ?? 0;
    r.armor.forEach((a, i) => { if (a && clothed) (a.material as THREE.ShaderMaterial).uniforms.uShine.value = shine >> (2 + i) & 1; });
    let held = equip.mainhand ?? null;
    const baked = fam === 'skeleton' && held === 'blockbound:bow' && !r.extra?.lefty;
    r.material.uniforms.uHideHeld.value = baked ? 0 : 1;
    r.material.uniforms.uShine.value = baked && shine & 1 ? 2 : 0;
    if (baked) held = null;
    if (held === r.heldId) return;
    r.heldId = held;
    if (r.held) { r.mesh.remove(r.held); r.held = null; }
    if (!held) return;
    const mesh = new THREE.Mesh((['hurl', 'scope'].includes(getItem(held)?.use ?? '') ? iconModel(`${held.slice(11)}_held`) : itemModel(held)).geometry, this.itemMaterial);
    mesh.matrixAutoUpdate = false;
    lightPerObject(mesh, () => r.light, () => ((r.extra?.glint ?? 0) & 1) !== 0);
    r.held = mesh;
    r.mesh.add(mesh);
  }

  /**
   * Keeps the sea out of a hull (vanilla's boat water mask): a lid over the
   * well that shows nothing itself, but hides the water's surface behind it.
   * Drawn after everything solid and before the water.
   */
  private well(type: CraftType): THREE.Mesh {
    let g = this.wells.get(type);
    if (!g) {
      const pos: number[] = [];
      for (const [x0, z0, x1, z1, y] of CRAFT_WELLS[type]) for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) pos.push(x / 16, y / 16, z / 16);
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      this.wells.set(type, g);
    }
    const mesh = new THREE.Mesh(g, WELL);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
  private readonly wells = new Map<CraftType, THREE.BufferGeometry>();

  /** Gold a piglin looks over, or the block an enderman carries off. */
  private syncOff(r: Replica): void {
    const id = r.extra?.offhand ?? null;
    if (id === r.offId) return;
    r.offId = id;
    if (r.off) { r.mesh.remove(r.off); r.off = null; }
    if (!id || !getItem(id)) return;
    r.off = new THREE.Mesh(itemModel(id).geometry, this.itemMaterial);
    r.off.matrixAutoUpdate = false;
    // (A block full of TNT that is lit flashes white.)
    lightPerObject(r.off, () => (r.type === 'sulfur_cube' && r.fuse >= 0 && Math.floor(r.fuse / 5) % 2 === 0 ? [1.27, 1.27] : r.light), () => false);
    r.mesh.add(r.off);
  }

  /** Put the armor `key` stands for on slot `i` of a mob, or take it off (null). `clear`: seen through, and part of the body (a slime's jelly). */
  /**
   * vanilla IllusionerRenderer: while it cannot be seen, four of it stand
   * about, and jump to other places whenever it is struck.
   */
  private readonly mirrors = new WeakMap<Replica, { ghosts: THREE.Mesh[]; bows: THREE.Mesh[]; from: number[][]; to: number[][]; since: number; hurt: number }>();
  private mirror(r: Replica, on: boolean, a: number): void {
    let s = this.mirrors.get(r);
    if (r.held) r.held.visible = !on;
    if (!on) { if (s) { for (const g of s.ghosts) r.mesh.remove(g); this.mirrors.delete(r); } return; }
    if (!s) {
      const material = r.material.clone();
      material.uniforms = r.material.uniforms;
      material.visible = true;
      const ghosts = Array.from({ length: 4 }, () => { const g = new THREE.Mesh(r.mesh.geometry, material); g.matrixAutoUpdate = false; g.frustumCulled = false; r.mesh.add(g); return g; });
      s = { ghosts, bows: [], from: ghosts.map(() => [0, 0, 0]), to: ghosts.map(() => [0, 0, 0]), since: -1, hurt: 0 };
      this.mirrors.set(r, s);
    }
    if (s.since < 0 || (r.hurtTime > 0 && s.hurt === 0) || r.age - s.since >= 1200) {
      const moved = s.since >= 0;
      s.from = s.to;
      s.to = s.to.map((_, i) => { const w = Math.PI * 2 * (i + Math.random() * 0.8) / 4, d = 2 + Math.random() * 2; return [Math.cos(w) * d, Math.max(0, Math.floor(Math.random() * 6) - 4), Math.sin(w) * d]; });
      s.since = r.age;
      if (moved) {
        for (let i = 0; i < 16; i++) this.onEffect?.(r.x + (Math.random() - 0.5) * 0.6, r.y + Math.random() * 2, r.z + (Math.random() - 0.5) * 0.6, 0xe8e8f0);
        this.onMirror?.(r.x, r.y, r.z);
      }
    }
    s.hurt = r.hurtTime;
    const t = Math.min(1, (r.age + a - s.since) / 3), e = r.mesh.matrix.elements, k2 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
    s.ghosts.forEach((g, i) => {
      const o = s!.from[i].map((v, n) => v + (s!.to[i][n] - v) * t), time = r.age + a;
      // vanilla: they waver about where they stand.
      const x = o[0] + Math.cos(i + time * 0.5) * 0.025, y = o[1] + Math.cos(i + time * 0.75) * 0.0125, z = o[2] + Math.cos(i + time * 0.7) * 0.025;
      g.matrix.makeTranslation((e[0] * x + e[1] * y + e[2] * z) / k2, (e[4] * x + e[5] * y + e[6] * z) / k2, (e[8] * x + e[9] * y + e[10] * z) / k2);
      g.matrixWorldNeedsUpdate = true;
      if (!r.held) return;
      let b = s!.bows[i];
      if (!b || b.geometry !== r.held.geometry) { if (b) g.remove(b); b = s!.bows[i] = new THREE.Mesh(r.held.geometry, r.held.material); b.matrixAutoUpdate = false; b.frustumCulled = false; g.add(b); }
      b.matrix.copy(r.held.matrix); b.matrixWorldNeedsUpdate = true;
    });
  }
  /** An illusioner's likenesses jump elsewhere. */
  onMirror: ((x: number, y: number, z: number) => void) | null = null;

  private wear(r: Replica, i: number, key: string | null, make: () => ModelDef, clear = false): void {
    if (key === r.armorKey[i]) return;
    r.armorKey[i] = key;
    const old = r.armor[i];
    if (old) { r.mesh.remove(old); (old.material as THREE.Material).dispose(); r.armor[i] = null; }
    if (!key) return;
    const asset = this.armorAsset(key, make);
    const material = asset.material.clone();
    material.uniforms.uSkin = asset.material.uniforms.uSkin;
    for (const k of ['uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uGamma', 'uFoil', 'uLight', 'uBones'] as const) material.uniforms[k] = r.material.uniforms[k];
    if (clear) { material.transparent = true; material.defines = { CLEAR: 1 }; material.uniforms.uHurt = r.material.uniforms.uHurt; }
    const mesh = new THREE.Mesh(asset.model.geometry, material);
    mesh.matrixAutoUpdate = false;
    r.armor[i] = mesh;
    r.mesh.add(mesh);
  }

  private armorAsset(key: string, make: () => ModelDef): { model: BuiltModel; material: THREE.ShaderMaterial } {
    let a = this.armorAssets.get(key);
    if (!a) {
      const model = buildModel(make());
      model.geometry.boundingSphere!.radius += 0.75;
      const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: {
          uSkin: { value: model.texture },
          uFogColor: this.uniforms.uFogColor, uFogNear: this.uniforms.uFogNear, uFogFar: this.uniforms.uFogFar,
          uDaylight: this.uniforms.uDaylight, uGamma: this.uniforms.uGamma,
          uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uFlash: { value: 0 }, uShine: { value: 0 }, uFoil: FOIL_TIME,
          uHideWool: { value: 0 }, uHideHeld: { value: 0 }, uBones: { value: new Float32Array(MAX_BONES * 16) },
        },
        vertexShader: MOB_VERT, fragmentShader: MOB_FRAG,
      });
      a = { model, material };
      this.armorAssets.set(key, a);
    }
    return a;
  }

  /** What a blow would meet; null for what cannot be hurt just now, or is for the server to say. */
  struck(id: number): Omit<Struck, 'onGround'> | null {
    const r = this.mobs.get(id);
    if (!r || r.dying || r.hurtTime > 0 || r.dragon || MOBS[r.type].thing || r.sway || r.cart || r.extra?.vehicle !== undefined) return null;
    const d = MOBS[r.type], k = ((r.flags & MOB_BABY) !== 0 ? d.babyScale : 1) * sizeFactor(r.type, r.extra?.variant, r.extra?.puff);
    return { mob: true, x: r.x, y: r.y, z: r.z, halfWidth: bulkOf(r).width * k / 2, height: bulkOf(r).height * k, steady: d.steady };
  }

  /** Everyone a shot or a throw can strike. */
  *targets(): Generator<ArrowTarget> {
    for (const r of this.mobs.values()) {
      if (r.dying || r.id === this.mount?.id) continue;
      if (r.dragon) { for (const p of this.partsOf(r)) yield { kind: 'mob', id: r.id, x: p.x, y: p.y, z: p.z, halfWidth: p.width / 2, height: p.height }; continue; }
      const prop = r.extra?.prop;
      if (prop?.unseen || prop?.stand?.spot) continue;
      const d = MOBS[r.type], k = ((r.flags & MOB_BABY) !== 0 ? d.babyScale : prop?.stand?.small ? 0.5 : 1) * sizeFactor(r.type, r.extra?.variant, r.extra?.puff), width = bulkOf(r).width * k, height = bulkOf(r).height * k;
      yield { kind: 'mob', id: r.id, x: r.x, y: r.y, z: r.z, halfWidth: width / 2, height };
      // (The head of a long one sticks out of its box: see GameServer.arrowTargets.)
      if (d.nose) for (const s of stretches(d, k)) yield { kind: 'mob', id: r.id, x: r.x - Math.sin(r.yaw) * s.ahead, y: r.y, z: r.z - Math.cos(r.yaw) * s.ahead, halfWidth: s.half, height };
    }
    for (const r of this.props.values()) if (isHung(r.type) || r.type === 'cushion') { const b = propBox(r.type, r.prop); yield { kind: 'mob', id: r.id, x: r.x, y: r.y, z: r.z, halfWidth: b.hx, halfDepth: b.hz, height: b.height }; }
  }

  /**
   * Living mobs' boxes at their latest server position, for pushing the
   * local player out of them (vanilla LocalPlayer pushEntities). Riders
   * move with their vehicle and are left out.
   */
  *bodies(): Generator<{ x: number; y: number; z: number; halfWidth: number; height: number; /** It can be stood on. */ back?: boolean }> {
    for (const r of this.mobs.values()) {
      if (r.dying || r.extra?.vehicle !== undefined || r.id === this.mount?.id) continue;
      const d = MOBS[r.type], baby = (r.flags & MOB_BABY) !== 0;
      if (d.cart || d.thing || r.dragon) continue; // it gives way to whoever walks into it
      if (d.craft) {
        for (const s of hullSpots(d.craft)) yield { x: r.x - Math.sin(r.yaw) * s, y: r.y, z: r.z - Math.cos(r.yaw) * s, halfWidth: d.craft.beam / 2, height: d.craft.deck, back: true };
        continue;
      }
      const k = (baby ? d.babyScale : 1) * sizeFactor(r.type, r.extra?.variant, r.extra?.puff);
      yield { x: r.x, y: r.y, z: r.z, halfWidth: bulkOf(r).width * k / 2, height: bulkOf(r).height * k, back: (!baby && r.type === 'happy_ghast') || r.type === 'shulker' };
    }
  }

  event(id: number, ev: MobEvent): void {
    const r = this.mobs.get(id);
    if (!r) return;
    if (r.type === 'mannequin') this.dolls?.event(id, ev);
    if (r.motion) {
      if (ev === 'attack') { r.motion.strike = STRIKE_TICKS; r.motion.paw ^= 1; return; }
      if (ev === 'special') { beginSpecial(r.motion, r.type as WildType); return; }
      if (ev === 'warn') { r.motion.warn = 0; return; }
      if (ev === 'eatItem') { r.eat = Math.max(r.eat, 20); return; }
    }
    switch (ev) {
      case 'hurt': r.hurtTime = 10; break;
      case 'death': r.dying = true; r.deathTime = 0; r.hurtTime = 10; break;
      case 'poof': this.onPoof?.(r.x, r.y, r.z, MOBS[r.type].width, MOBS[r.type].height); break;
      case 'eatGrass': r.eat = 40; break;
      case 'attack': r.attack = familyOf(r.type) === 'hoglin' || r.type === 'iron_golem' || r.type === 'ravager' || r.type === 'warden' ? TUSK_TICKS : SWING_TICKS; break;
      case 'hop': r.hop = 10; break;
      case 'shake': r.shake = r.oShake = 0; break;
      case 'roll': r.roll = 0; break;
      case 'sneeze': r.sneeze = 0; break;
      case 'sulk': r.sulk = 0; break;
      case 'croak': r.croak = 0; break;
      case 'pulse': r.sit = 0; break;
      case 'spit': r.croak = 0; break;
      case 'work': r.attack = SWING_TICKS; break;
      case 'warn': r.croak = 0; break;
      // Somewhere else at once: no sliding across.
      case 'blink': r.px = r.x; r.py = r.y; r.pz = r.z; r.walkSpeed = r.walkSpeedOld = 0; break;
      case 'no': r.sulk = 0; break;
      case 'tongue': r.roll = 0; break;
    }
  }

  /** What a fox carries and where its mouth is, for crumbs; null when it has nothing. */
  mouthOf(id: number): { item: string; x: number; y: number; z: number; yaw: number } | null {
    const r = this.mobs.get(id);
    const item = r?.extra?.equip?.mainhand;
    if (!r || !item) return null;
    const k = r.flags & MOB_BABY ? 0.5 : 1;
    if (r.type === 'panda') return { item, x: r.x - Math.sin(r.yaw) * 0.55, y: r.y + 1.45, z: r.z - Math.cos(r.yaw) * 0.55, yaw: r.yaw };
    return { item, x: r.x - Math.sin(r.head) * 0.6 * k, y: r.y + 0.35 * k, z: r.z - Math.cos(r.head) * 0.6 * k, yaw: r.head };
  }

  /** The nearest few of a kind within a distance. */
  nearest(type: MobType, most: number, x: number, y: number, z: number, within: number): Readonly<Replica>[] {
    const d = (r: Replica) => (r.x - x) ** 2 + (r.y - y) ** 2 + (r.z - z) ** 2;
    const out: Replica[] = [];
    for (const r of this.mobs.values()) if (r.type === type && !r.dying && d(r) < within * within) out.push(r);
    return out.length > 1 ? out.sort((a, b) => d(a) - d(b)).slice(0, most) : out;
  }

  /** The nearest of each kind there is within a distance. */
  kinds(x: number, y: number, z: number, within: number): Iterable<Readonly<Replica>> {
    const out = new Map<MobType, [number, Replica]>();
    for (const r of this.mobs.values()) {
      const d = (r.x - x) ** 2 + (r.y - y) ** 2 + (r.z - z) ** 2, had = out.get(r.type);
      if (d < within * within && (!had || d < had[0])) out.set(r.type, [d, r]);
    }
    return [...out.values()].map((o) => o[1]);
  }

  /** Where one stands, and how tall it is. */
  bulk(id: number): { x: number; y: number; z: number; height: number } | null {
    const r = this.mobs.get(id);
    return r ? { x: r.x, y: r.y, z: r.z, height: bulkOf(r).height * ((r.flags & MOB_BABY) !== 0 ? MOBS[r.type].babyScale : 1) * sizeFactor(r.type, r.extra?.variant, r.extra?.puff) } : null;
  }
  /** Where a mob is now (for sounds and particles), or null. */
  positionOf(id: number): { id: number; x: number; y: number; z: number; type: MobType; baby: boolean; yaw: number; flags: number; extra: MobExtra | null; wet: boolean } | null {
    const r = this.mobs.get(id), o = r ? null : this.props.get(id);
    if (o) return { id, x: o.x, y: o.y, z: o.z, type: o.type, baby: false, yaw: o.yaw, flags: 0, extra: o.extra, wet: false };
    return r ? { id, x: r.x, y: r.y, z: r.z, type: r.type, baby: (r.flags & MOB_BABY) !== 0, yaw: r.yaw, flags: r.flags, extra: r.extra, wet: r.wet } : null;
  }

  remove(ids: number[]): void {
    for (const id of ids) {
      if (this.props.remove(id)) continue;
      const r = this.mobs.get(id);
      if (!r) continue;
      // A body that finished dying vanishes in a puff of smoke (vanilla entity event 60).
      const k = familyOf(r.type) === 'slime' ? slimeSize(r.extra?.variant) : 1;
      if (r.dragon) { if (r.dying && r.deathTime > 150) this.onDragon?.('gone', r.x, r.y, r.z); } else if (r.dying) this.onPoof?.(r.x, r.y, r.z, MOBS[r.type].width * k, MOBS[r.type].height * k);
      this.drop(r);
    }
  }

  private drop(r: Replica): void {
    this.onGone?.(r.id);
    if (r.type === 'mannequin') this.dolls?.remove(r.id);
    this.group.remove(r.mesh);
    r.material.dispose();
    for (const m of r.armor) if (m) (m.material as THREE.Material).dispose();
    this.mobs.delete(r.id);
  }

  /**
   * The mob the ray from (ox, oy, oz) along (dx, dy, dz) hits first within
   * `reach` (vanilla ProjectileUtil.getEntityHitResult on the boxes), or null.
   */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number, me = ''): PickedMob | null {
    let best: PickedMob | null = null;
    for (const r of this.mobs.values()) {
      if (r.dying || r.id === this.mount?.id) continue;
      const d = MOBS[r.type], stand = r.extra?.prop?.stand;
      if (stand?.spot) continue;
      const k = (r.flags & MOB_BABY ? d.babyScale : 1) * (stand?.small ? 0.5 : 1) * sizeFactor(r.type, r.extra?.variant, r.extra?.puff);
      const h = bulkOf(r).width / 2 * k;
      // A boat is as long as it is: the ray against its hull, turned with it.
      const part = r.dragon ? dragonHit(this.partsOf(r), (x0, y0, z0, x1, y1, z1) => rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1)) : null;
      const c = d.craft, sy = Math.sin(r.yaw), cy = Math.cos(r.yaw), rx = ox - r.x, rz = oz - r.z;
      const t = r.dragon ? part?.t ?? null : c ? rayBox(rx * cy - rz * sy, oy, rx * sy + rz * cy, dx * cy - dz * sy, dy, dx * sy + dz * cy, -c.beam / 2, r.y, -c.length / 2, c.beam / 2, r.y + c.height, c.length / 2)
        : rayBox(ox, oy, oz, dx, dy, dz, r.x - h, r.y, r.z - h, r.x + h, r.y + (bulkOf(r).height - (familyOf(r.type) === 'camel' && r.flags & MOB_SITTING ? KNEEL_DROP : 0)) * k, r.z + h)
          // The neck and head of a long animal, out ahead of its box.
          ?? (d.nose > 0 ? rayBox(rx * cy - rz * sy, oy, rx * sy + rz * cy, dx * cy - dz * sy, dy, dx * sy + dz * cy, -h * 0.7, r.y, -d.nose * k, h * 0.7, r.y + d.height * k, d.tail * k) : null);
      if (t !== null && t <= reach && (!best || t < best.distance)) {
        const tame = (r.flags & MOB_TAME) !== 0;
        const leash = r.extra?.leash;
        best = { id: r.id, distance: t, type: r.type, high: oy + dy * t - r.y, view: { prop: r.extra?.prop, has: (slot) => (slot === 'offhand' ? !!r.extra?.offhand : !!r.extra?.equip?.[slot]), leash: leash ? (leash === me ? 'mine' : 'other') : undefined, holding: this.tiedTo(`mob:${r.id}`), sheared: (r.flags & MOB_SHEARED) !== 0, leashable: d.leashable && !(r.type === 'wolf' && r.flags & MOB_ANGRY) && (!leash || /^(mob|knot):/.test(leash)), tame, ownedByMe: tame && r.extra?.owner === me, angry: (r.flags & MOB_ANGRY) !== 0, baby: (r.flags & MOB_BABY) !== 0, health: r.extra?.health, maxHealth: r.extra?.maxHealth, full: (r.extra?.riders?.length ?? 0) >= (d.mount?.seats ?? 1), saddled: !!r.extra?.saddle, dances: r.type === 'allay' && r.extra?.stage === 1, flowered: r.type === 'copper_golem' && !!((r.extra?.stage ?? 0) & 32), waxed: !!((r.extra?.stage ?? 0) & 64), aged: !!((r.extra?.stage ?? 0) & 3), busy: ((r.type === 'allay' || r.type === 'copper_golem') && !!r.extra?.equip?.mainhand) || !!r.extra?.offhand || (r.flags & (MOB_ANGRY | MOB_AGGRESSIVE)) !== 0 } };
      }
    }
    const p = this.props.pick((x0, y0, z0, x1, y1, z1) => rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1), best ? Math.min(best.distance, reach) : reach);
    if (p && p.id !== this.mount?.id) best = { ...p, high: 0, view: { prop: this.props.get(p.id)!.prop, full: !!this.props.get(p.id)!.extra?.riders?.length } };
    return best;
  }

  /** Once per client tick: previous positions, walk cycle, timers and footsteps. */
  tick(who: { x: number; y: number; z: number } = this.eye): void {
    this.tickCages(who);
    this.props.tick();
    this.dolls?.tick();
    for (const r of this.mobs.values()) {
      const dx = r.x - r.px, dy = r.y - r.py, dz = r.z - r.pz;
      const turned = r.sway ? lerpAngle(0, r.yaw - r.pyaw, 1) : 0;
      r.px = r.x; r.py = r.y; r.pz = r.z;
      r.pyaw = r.yaw; r.phead = r.head; r.ppitch = r.pitch;
      r.age++;
      // vanilla LivingEntity.calculateEntityAnimation: speed eases towards min(distance * 4, 1).
      const dist = Math.hypot(dx, dz);
      r.walkSpeedOld = r.walkSpeed;
      r.walkSpeed += (Math.min(dist * 4, 1) - r.walkSpeed) * 0.4;
      r.walkPos += r.walkSpeed;
      r.onGround = Math.abs(dy) < 1e-3 || (dy < 0 && Math.abs(dy) < 0.02);
      if (r.type === 'parrot') r.onGround = !(r.flags & MOB_FLYING);
      if (r.hurtTime > 0) r.hurtTime--;
      if (r.dying) r.deathTime++;
      if (r.eat > 0) r.eat--;
      if (r.attack > 0) r.attack--;
      if (r.hop > 0) r.hop--;
      if (r.wither) {
        const at = [0, 1].map((i) => { const id = r.extra?.heads?.[i]; return id ? this.whereIs(id, 1) : null; });
        r.wither.tick(r.x, r.y, r.z, r.yaw, at, r.dying ? undefined : r.extra?.peek);
        // vanilla WitherBoss.aiStep: smoke about its heads, and what it gathers its strength from.
        if (!r.dying) for (let i = 0; i < 3; i++) if (Math.random() < 0.6) { const s = [0, 1.3, -1.3][i]; this.onMote?.('smoke', r.x + Math.cos(r.yaw) * s + (Math.random() - 0.5) * 0.6, r.y + (i ? 2.2 : 3) + (Math.random() - 0.5) * 0.6, r.z - Math.sin(r.yaw) * s + (Math.random() - 0.5) * 0.6); }
        if (r.wither.charge > 0 || ((r.extra?.stage ?? 0) & 2 && Math.random() < 0.25)) for (let i = 0; i < 3; i++) this.onMote?.('spark', r.x + (Math.random() - 0.5) * 2.2, r.y + Math.random() * 3.3, r.z + (Math.random() - 0.5) * 2.2);
      }
      if (r.dragon) { this.tickDragon(r, dx, dy, dz, turned); continue; }
      if (r.type === 'shulker') { r.oCrouch = r.crouch; const to = r.dying ? r.crouch : (r.extra?.peek ?? 0) / 100; r.crouch += Math.max(-0.05, Math.min(0.05, to - r.crouch)); }
      if (MOBS[r.type].thing) {
        if (r.type === 'shulker_bullet') this.onMote?.('spark', r.x + (Math.random() - 0.5) * 0.2, r.y + 0.15 + (Math.random() - 0.5) * 0.2, r.z + (Math.random() - 0.5) * 0.2);
        if ((r.age + r.id) % 8 === 0) r.light = this.light(r.x, r.y + 0.5, r.z);
        continue;
      }
      if (r.motion) tickWild(r.motion, r.type as WildType, { flags: r.flags, dist: r.dying ? 0 : dist, yaw: r.yaw, ground: r.onGround, wet: r.wet, eat: r.eat, angry: (r.flags & (MOB_AGGRESSIVE | MOB_ANGRY)) !== 0, size: MOBS[r.type].scale * (r.flags & MOB_BABY ? 0.5 : 1), climb: dy });
      if (r.type === 'fox') {
        // vanilla Fox.tick: the head tilts as it sizes up its prey, and it sinks into the crouch over 15 ticks.
        r.oBeg = r.beg; r.oCrouch = r.crouch;
        r.beg += ((r.flags & MOB_INTERESTED ? 1 : 0) - r.beg) * 0.4;
        r.crouch = r.flags & MOB_CROUCHING ? Math.min(3, r.crouch + 0.2) : 0;
      }
      if (r.type === 'goat') {
        // vanilla Goat.aiStep: the head goes down over a second and up again twice as fast.
        r.oCrouch = r.crouch;
        r.crouch = r.flags & MOB_CROUCHING ? Math.min(20, r.crouch + 1) : Math.max(0, r.crouch - 2);
      }
      if (r.type === 'squid' || r.type === 'glow_squid') {
        // vanilla Squid.aiStep on the client: the arms swing open and shut, once for each beat the server tells of.
        r.oCrouch = r.crouch; r.oFlap = r.flap;
        r.sit = Math.min(Math.PI * 2, r.sit + 0.15);
        const f = r.sit / Math.PI;
        if (r.flags & MOB_SWIMMING) {
          r.crouch = f < 1 ? Math.sin(f * f * Math.PI) * Math.PI * 0.25 : 0;
          r.flapSpeed = f < 1 ? (f > 0.75 ? 1 : r.flapSpeed * 0.8) : r.flapSpeed * 0.99;
          r.flap += Math.PI * r.flapSpeed * 1.5 * DEG;
        } else { r.crouch = Math.abs(Math.sin(r.sit)) * Math.PI * 0.25; if (r.sit >= Math.PI * 2) r.sit = 0; }
        if (r.type === 'glow_squid' && !r.dying && r.extra?.variant !== 'dark' && Math.random() < 0.12) this.onEffect?.(r.x + (Math.random() - 0.5) * 1.2, r.y + Math.random() * 0.8, r.z + (Math.random() - 0.5) * 1.2, 0x7ff5dc);
      }
      if (r.croak >= 0 && ++r.croak > 60) r.croak = -1;
      if (r.type === 'frog' && r.roll >= 0 && ++r.roll > 10) r.roll = -1;
      if (r.type === 'sulfur_cube') {
        // Like a slime, but one with a block in it keeps its shape, and gives a little when it bounces.
        r.oCrouch = r.crouch;
        r.crouch += (r.sit - r.crouch) * 0.5;
        const down = r.back > 0, k = r.extra?.offhand ? 0.4 : 1;
        if (r.onGround && !down) r.sit = -0.5 * k; else if (!r.onGround && down) r.sit = k;
        r.back = r.onGround ? 1 : 0;
        r.sit *= 0.6;
        if (r.fuse > 0) r.fuse--;
      }
      if (familyOf(r.type) === 'slime') {
        // vanilla Slime.tick: it stretches as it leaves the ground and flattens as it lands, splashing bits of itself about.
        r.oCrouch = r.crouch;
        r.crouch += (r.sit - r.crouch) * 0.5;
        const down = r.back > 0;
        if (r.onGround && !down) { r.sit = -0.5; this.onSplat?.(r.x, r.y, r.z, slimeSize(r.extra?.variant), r.type === 'magma_cube'); } else if (!r.onGround && down) r.sit = 1;
        r.back = r.onGround ? 1 : 0;
        r.sit *= 0.6;
      }
      if (r.type === 'guardian' || r.type === 'elder_guardian') {
        // vanilla Guardian.aiStep on the client: still, it bristles and idles its tail; under way the spikes lie flat.
        r.oCrouch = r.crouch; r.oFlap = r.flap; r.oSit = r.sit;
        const moving = dist > 0.03;
        if (r.flags & MOB_SWIMMING) { r.flapSpeed = moving ? (r.flapSpeed < 0.5 ? 4 : r.flapSpeed + (0.5 - r.flapSpeed) * 0.1) : r.flapSpeed + (0.125 - r.flapSpeed) * 0.2; r.crouch += ((moving ? 0 : 1) - r.crouch) * (moving ? 0.25 : 0.06); }
        else { r.flapSpeed = 2; r.crouch = Math.random(); }
        r.flap += r.flapSpeed;
        r.sit = r.extra?.beam && !r.dying ? r.sit + 1 : 0;
      }
      if (r.type === 'warden' || r.type === 'breeze') {
        // How long it has been at what it does.
        const act = r.extra?.variant ?? '';
        if (act !== r.act) { r.act = act; r.sit = 0; } else r.sit++;
        r.back = Math.max(0, r.back - 0.1);
      }
      if (r.type === 'illusioner') { r.oCrouch = r.crouch; r.crouch = r.flags & MOB_DRAWING ? Math.min(20, r.crouch + 1) : 0; }
      if (r.type === 'pillager') { r.oCrouch = r.crouch; r.crouch = r.flags & MOB_DRAWING ? Math.min(25, r.crouch + 1) : 0; }
      if ((r.type === 'evoker' || r.type === 'illusioner') && r.extra?.variant && !r.dying) {
        // vanilla SpellcasterIllager: sparks from both hands, in the colour of the spell.
        const c = ({ fangs: 0x664d59, summon: 0xb3b3cc, wololo: 0xb3804d, mirror: 0x4d4dcc, blindness: 0x1a1a33 } as Record<string, number>)[r.extra.variant], s = Math.sin(r.yaw + r.age * 0.6662) * 0.1;
        if (c) for (const k of [0.6, -0.6]) this.onEffect?.(r.x + Math.cos(r.yaw) * k + s, r.y + 1.8, r.z - Math.sin(r.yaw) * k, c);
      }
      if (r.type === 'blaze') { r.oCrouch = r.crouch; r.crouch += ((r.flags & MOB_ON_FIRE ? 1 : 0) - r.crouch) * 0.15; }
      if (r.type === 'creeper') { r.oCrouch = r.crouch; r.crouch = Math.max(0, Math.min(30, r.crouch + ((r.extra?.stage ?? 0) & 1 ? 1 : -1))); }
      if (familyOf(r.type) === 'nautilus') { r.oCrouch = r.crouch; r.crouch += ((Math.hypot(r.x - r.px, r.y - r.py, r.z - r.pz) > 0.35 ? 1 : 0) - r.crouch) * 0.4; }
      if (r.type === 'copper_golem' || r.type === 'sniffer') { const doing = r.type === 'sniffer' ? r.extra?.stage ?? 0 : (r.extra?.stage ?? 0) >> 2 & 7; r.oCrouch = r.crouch; if (doing !== r.beg) { r.beg = doing; r.crouch = r.oCrouch = 0; } else if (doing) r.crouch = Math.min(600, r.crouch + 1); }
      if (r.type === 'creaking') { r.oCrouch = r.crouch; r.crouch = (r.extra?.stage ?? 0) & 4 ? Math.min(45, r.crouch + 1) : 0; }
      if (r.type === 'ghast') { r.oCrouch = r.crouch; r.crouch = Math.max(0, Math.min(1, r.crouch + (r.flags & MOB_DRAWING ? 0.1 : -0.2))); }
      if (familyOf(r.type) === 'piglin') { r.oCrouch = r.crouch; r.crouch = r.flags & MOB_DRAWING ? Math.min(25, r.crouch + 1) : 0; }
      if (!r.dying && !(r.flags & MOB_INVISIBLE)) this.motes(r);
      if (r.type === 'witch' && !r.dying && Math.random() < 0.00075) {
        // vanilla Witch entity event 15: now and then a gust of violet sparks round her head.
        for (let i = 10 + Math.floor(Math.random() * 35); i > 0; i--) this.onEffect?.(r.x + (Math.random() - 0.5) * 0.4, r.y + 2.2 + Math.random() * 0.4, r.z + (Math.random() - 0.5) * 0.4, 0x9a3fd0);
      }
      if (r.type === 'villager' && r.sulk >= 0 && ++r.sulk > 40) r.sulk = -1;
      if (r.type === 'panda') {
        // vanilla updateSitAmount and updateOnBackAnimation: up 0.15 a tick, down 0.19.
        r.oSit = r.sit; r.oBack = r.back;
        r.sit = r.flags & MOB_SITTING ? Math.min(1, r.sit + 0.15) : Math.max(0, r.sit - 0.19);
        r.back = r.flags & MOB_LYING ? Math.min(1, r.back + 0.15) : Math.max(0, r.back - 0.19);
        if (r.roll >= 0 && ++r.roll > 32) r.roll = -1;
        if (r.sneeze >= 0 && ++r.sneeze > 20) r.sneeze = -1;
        if (r.sulk >= 0 && ++r.sulk > 32) r.sulk = -1;
      }
      if (r.type === 'armadillo') {
        // vanilla: it shuts in half a second and takes three times as long to open.
        r.oCrouch = r.crouch;
        r.crouch = r.flags & MOB_ROLLED ? Math.min(10, r.crouch + 1) : Math.max(0, r.crouch - 1 / 3);
      }
      if (familyOf(r.type) === 'horse') {
        // vanilla AbstractHorse.tick: it rears up fast and drops back slowly at first; the head goes down to graze likewise.
        r.oCrouch = r.crouch; r.oSit = r.sit;
        r.crouch = r.flags & MOB_STANDING ? Math.min(1, r.crouch + (1 - r.crouch) * 0.4 + 0.05) : Math.max(0, r.crouch + (0.8 * r.crouch ** 3 - r.crouch) * 0.6 - 0.05);
        r.sit = r.flags & MOB_EATING && !(r.flags & MOB_STANDING) ? Math.min(1, r.sit + (1 - r.sit) * 0.4 + 0.05) : Math.max(0, r.sit - r.sit * 0.4 - 0.05);
        // vanilla moveTail: one tick in 200 it flicks its tail.
        if (r.croak < 0 && Math.random() < 0.005) r.croak = 0;
        else if (r.croak > 12) r.croak = -1;
      }
      if (familyOf(r.type) === 'camel') {
        // Kneeling and rising as the server counts them (see server/mobs/camel.ts), and stretching out in a dash.
        r.oSit = r.sit; r.oCrouch = r.crouch;
        r.sit = r.flags & MOB_SITTING ? Math.min(1, r.sit + 1 / 40) : Math.max(0, r.sit - 1 / 52);
        r.crouch += ((r.extra?.dashWait && !r.onGround ? 1 : 0) - r.crouch) * 0.35;
      }
      if (r.type === 'bee') {
        // vanilla Bee.updateRollAmount, and nectar falling off one that carries it.
        r.onGround = !(r.flags & MOB_FLYING);
        r.oCrouch = r.crouch;
        r.crouch = r.flags & MOB_STANDING ? Math.min(1, r.crouch + 0.2) : Math.max(0, r.crouch - 0.24);
        if ((r.extra?.stage ?? 0) & 1 && !r.dying && Math.random() < 0.05) this.onNectar?.(r.x + (Math.random() * 0.6 - 0.3), r.y + 0.25, r.z + (Math.random() * 0.6 - 0.3));
      }
      if (r.type === 'polar_bear') {
        r.oCrouch = r.crouch;
        r.crouch = Math.max(0, Math.min(6, r.crouch + (r.flags & MOB_STANDING ? 1 : -1)));
      }
      if (r.type === 'wolf') {
        r.oBeg = r.beg;
        r.beg += ((r.flags & MOB_INTERESTED ? 1 : 0) - r.beg) * 0.4;
        r.oShake = r.shake;
        if (r.shake >= 0) {
          r.shake += 0.05;
          if (r.shake >= 2 || r.dying) r.shake = r.oShake = -1;
          else if (r.shake > 0.4) this.onShake?.(r.x, r.y + MOBS.wolf.height * 0.8, r.z, MOBS.wolf.width);
        }
      }
      if (r.type === 'chicken' || r.type === 'parrot') {
        // vanilla Chicken.aiStep wing flapping.
        r.oFlap = r.flap; r.oFlapSpeed = r.flapSpeed;
        r.flapSpeed = Math.max(0, Math.min(1, r.flapSpeed + (r.onGround ? -1 : 4) * 0.3));
        if (!r.onGround && r.flapping < 1) r.flapping = 1;
        r.flapping *= 0.9;
        r.flap += r.flapping * 2;
        if (r.type === 'parrot' && !r.onGround && (r.age + r.id) % 6 === 0) this.onMove?.(r, 'flap', 0);
      }
      if (r.cart) {
        if (r.fuse > 0) r.fuse--;
        if (r.extra?.lit !== undefined) { const at = this.lay(r, 1); if (r.type === 'tnt_minecart') this.onMote?.('smoke', at.x, at.y + 0.9, at.z); else if (Math.random() < 0.25) this.onMote?.('smoke', at.x, at.y + 0.95, at.z); }
        // (One with a spawner burns like the block: vanilla MinecartSpawner.tick.)
        if (r.type === 'spawner_minecart' && (r.x - this.eye.x) ** 2 + (r.y - this.eye.y) ** 2 + (r.z - this.eye.z) ** 2 < 256) for (const mote of ['wisp', 'flame'] as const) this.onMote?.(mote, Math.floor(r.x) + Math.random(), Math.floor(r.y) + Math.random(), Math.floor(r.z) + Math.random());
        if ((r.age + r.id) % 4 === 0) r.light = this.light(r.x, r.y + 0.6, r.z);
        continue;
      }
      if (r.sway) {
        this.sail(r, dx, dy, dz, turned);
        if ((r.age + r.id) % 4 === 0) r.light = this.light(r.x, r.y + MOBS[r.type].height * 0.7, r.z);
        continue;
      }
      // Footsteps: one every block-and-a-bit walked on the ground (vanilla moveDist * 0.6).
      if (!r.dying && r.onGround && dist > 0.01) {
        r.moveDist += dist * 0.6;
        if (r.moveDist > r.nextStep) { r.nextStep = r.moveDist + 1; this.onMove?.(r, r.wet ? 'swim' : 'step', dist); }
      }
      if (!r.dying) this.listen(r, dist, dy);
      if ((r.age + r.id) % 4 === 0) r.light = this.light(r.x, r.y + MOBS[r.type].height * 0.5, r.z);
      // vanilla LivingEntity.tickEffects: a swirl one tick in four somewhere in its box.
      const fx = r.extra?.effectColour;
      if (fx !== undefined && !r.dying && Math.random() < 0.25) {
        const d = MOBS[r.type], k = (r.flags & MOB_BABY ? d.babyScale : 1);
        this.onEffect?.(r.x + (Math.random() * 2 - 1) * d.width * k * 0.5, r.y + Math.random() * d.height * k, r.z + (Math.random() * 2 - 1) * d.width * k * 0.5, fx);
      }
    }
  }

  /** In and out of water, off the ground and back: what its body can be heard doing. */
  private listen(r: Replica, dist: number, rise: number): void {
    const wet = FLUID_KIND[this.world.getBlockOr(Math.floor(r.x), Math.floor(r.y + 0.3), Math.floor(r.z), AIR)] === FLUID_WATER;
    if (wet !== r.wet) { r.wet = wet; if (wet && r.age > 2 && (rise < -0.12 || r.type === 'dolphin')) this.onMove?.(r, 'splash', Math.hypot(rise, dist * 0.45)); }
    if (wet && !r.onGround && (r.moveDist += Math.hypot(dist, rise) * 0.6) > r.nextStep) { r.nextStep = r.moveDist + 1; this.onMove?.(r, 'swim', Math.hypot(dist * 0.45, rise)); }
    if (r.onGround || wet) { if (r.fell > 0.3 && !wet) this.onMove?.(r, 'land', r.fell); r.fell = 0; } else if (rise < 0) r.fell -= rise; else r.fell = 0;
    // vanilla Phantom.tick: once each time the wings come down.
    if (r.type === 'eagle' && r.motion && r.flags & MOB_FLYING && r.motion.now.run > 0.35 && Math.floor(r.motion.now.gait + 0.25) !== Math.floor(r.motion.was.gait + 0.25)) this.onMove?.(r, 'flap', 0);
    if (r.type === 'phantom') { const beat = (t: number) => Math.cos((r.id * 3 + t) * 7.448451 * DEG + Math.PI); if (beat(r.age) > 0 && beat(r.age + 1) <= 0) this.onMove?.(r, 'flap', 0); }
    else if (r.type === 'blaze' && Math.random() < 1 / 24) this.onMove?.(r, 'burn', 0);
  }

  private placeWell(r: Replica): void {
    // It lies and leans as the hull does (the first bone).
    if (r.off) { r.off.matrix.fromArray(r.bones, 0); r.off.matrixWorldNeedsUpdate = true; }
  }

  /** A boat's tick: its way through the water, and what it stirs up. */
  private sail(r: Replica, dx: number, dy: number, dz: number, turned: number): void {
    const d = CRAFTS[r.type as CraftType], ahead = -dx * Math.sin(r.yaw) - dz * Math.cos(r.yaw);
    const wet = (y: number) => FLUID_KIND[this.world.getBlockOr(Math.floor(r.x), Math.floor(y), Math.floor(r.z), AIR)] === FLUID_WATER;
    if (d.rows) { tickOars(r.sway!, r.id === this.mount?.id && this.pull !== null ? this.pull : r.extra?.oars ?? 0, (side) => this.onOar?.(r, side)); r.wet = wet(r.y + 0.05); r.under = false; return; }
    const was = r.under;
    r.wet = wet(r.y + 0.05); r.under = r.wet && wet(r.y + d.height + 0.1);
    tickSway(r.sway!, d, { ahead, spin: turned, rise: dy, wet: r.wet, crewed: !!r.extra?.riders?.length });
    this.onSail?.(r, { ahead, rise: dy, spin: turned, dived: r.under && !was && r.age > 2 });
  }
  /** An oar of a boat comes down: 0 the left one, 1 the right. */
  onOar: ((r: Readonly<Replica>, side: 0 | 1) => void) | null = null;
  onSail: ((r: Readonly<Replica>, at: { ahead: number; rise: number; spin: number; dived: boolean }) => void) | null = null;

  onGone: ((id: number) => void) | null = null;

  /** Boats of any kind with someone aboard. */
  *crewed(): Generator<Readonly<Replica>> { for (const r of this.mobs.values()) if (r.sway && !craftOf(r.type)!.rows && r.extra?.riders?.length) yield r; }

  /** The carts that roll, for the ear. */
  *rolling(): Generator<Readonly<Replica>> { for (const r of this.mobs.values()) if (r.cart) yield r; }

  /** How a cart lies at tick fraction `a`: on the middle of the track, turned and tilted with it (vanilla AbstractMinecartRenderer). */
  private lay(r: Replica, a: number): { x: number; y: number; z: number; yaw: number; tilt: number } {
    const x = r.px + (r.x - r.px) * a, y = r.py + (r.y - r.py) * a, z = r.pz + (r.z - r.pz) * a, yaw = lerpAngle(r.pyaw, r.yaw, a), w = this.world;
    const at = onTrack(w, x, y, z);
    if (!at) return { x, y, z, yaw, tilt: 0 };
    const f = alongTrack(w, x, y, z, 0.3) ?? at, b = alongTrack(w, x, y, z, -0.3) ?? at, dx = f.x - b.x, dz = f.z - b.z, run = Math.hypot(dx, dz);
    if (run < 1e-6) return { ...at, yaw, tilt: 0 };
    let to = Math.atan2(-dx, -dz), rise = Math.atan2(f.y - b.y, run);
    if (Math.abs(lerpAngle(0, to - yaw, 1)) > Math.PI / 2) { to += Math.PI; rise = -rise; }
    return { x: at.x, y: (f.y + b.y) / 2, z: at.z, yaw: to, tilt: rise };
  }

  /** What some mobs shed as they go: smoke off a blaze, violet motes about an enderman, a cold strider's breath. */
  private motes(r: Replica): void {
    const at = (w: number, h: number) => [r.x + (Math.random() - 0.5) * w, r.y + Math.random() * h, r.z + (Math.random() - 0.5) * w] as const;
    if (r.type === 'blaze') { if (Math.random() < 0.5) this.onMote?.('smoke', ...at(0.9, 1.6)); }
    else if (r.type === 'endermite') { if (Math.random() < 0.8) this.onMote?.('portal', ...at(0.4, 0.3)); }
    else if (r.type === 'phantom') { if (Math.random() < 0.5) this.onMote?.('smoke', r.x + Math.cos(r.yaw) * (Math.random() < 0.5 ? 1.2 : -1.2), r.y + 0.3, r.z - Math.sin(r.yaw) * (Math.random() < 0.5 ? 1.2 : -1.2)); }
    else if (r.type === 'enderman') for (let i = 0; i < 2; i++) this.onMote?.('portal', ...at(0.6, 2.9));
    else if (r.type === 'magma_cube' && Math.random() < 0.06 * slimeSize(r.extra?.variant)) this.onMote?.('flame', ...at(0.5 * slimeSize(r.extra?.variant), 0.5 * slimeSize(r.extra?.variant)));
  }

  /** Per frame: pose and place every mob, and lay their shadows. `a` is the tick fraction. */
  update(a: number, camX: number, camY: number, camZ: number): void {
    let shadows = 0;
    let fireQuads = 0;
    this.props.update(a, camX, camY, camZ);
    this.dolls?.update(a, camX, camY, camZ, this.unseen);
    for (const s of this.props.shades()) this.guests.push({ id: 0, ...s, width: 0, height: 0, burning: false });
    const bodies = this.mobs.size + this.guests.length;
    if (bodies > this.shadowCap) this.growShadows(bodies);
    const sh = this.aShadow.array as Float32Array, al = this.aAlpha.array as Float32Array;
    for (const r of this.mobs.values()) {
      let x = r.px + (r.x - r.px) * a, y = r.py + (r.y - r.py) * a, z = r.pz + (r.z - r.pz) * a;
      let yaw = lerpAngle(r.pyaw, r.yaw, a), tilt = 0;
      if (r.cart) ({ x, y, z, yaw, tilt } = this.lay(r, a));
      // vanilla isShaking (a zombie turning into a drowned): the body trembles about its axis.
      if (r.flags & MOB_CONVERTING) yaw += Math.cos((r.age + a) * 3.25) * Math.PI * 0.4 * DEG;
      let head = lerpAngle(r.phead, r.head, a);
      let pitch = r.ppitch + (r.pitch - r.ppitch) * a;
      if (this.mount?.steer && r.id === this.mount.id) { yaw = head = this.mount.yaw; pitch = this.mount.pitch * 0.5; }
      this.animate(r, a, head - yaw, pitch);
      if (r.equipDirty) { this.syncEquip(r); markGlow(r.mesh, !!r.extra?.glowing); }
      poseMatrices(r.pose, r.bones);
      if (r.held) this.placeHeld(r);
      if (r.sway) this.placeWell(r); else if (r.off) this.placeOff(r);
      const m = r.mesh.matrix;
      if (r.dragon || r.type === 'end_crystal' || r.type === 'shulker' || r.type === 'shulker_bullet') this.lieInTheEnd(r, a, m, x, y, z); else {
      m.makeRotationY(yaw);
      m.setPosition(x, y, z); }
      // vanilla ArmorStandRenderer.setupRotations: a blow makes it waver for a quarter of a second.
      if (r.type === 'armor_stand' && r.hurtTime > 5) m.multiply(_scale.makeRotationY(Math.sin((10 - r.hurtTime + a) / 1.5 * Math.PI) * 3 * DEG));
      if (r.cart) {
        // It tilts about its middle, and rattles when it is struck.
        const hurt = r.hurtTime - a;
        m.multiply(_scale.makeTranslation(0, 0.375, 0));
        if (tilt) m.multiply(_scale.makeRotationX(tilt));
        if (hurt > 0) m.multiply(_scale.makeRotationZ(Math.sin(hurt) * hurt * 2.4 * DEG));
        m.multiply(_scale.makeTranslation(0, -0.375, 0));
      }
      const baby = (r.flags & MOB_BABY) !== 0;
      // Variants share their family's model at their own size (a cave spider is 0.7 of a spider).
      const k = (r.extra?.prop?.stand?.small ? 0.5 : baby ? (r.type === 'turtle' ? 0.24 : r.type === 'happy_ghast' ? MOBS.happy_ghast.babyScale : 0.5) : 1) * MOBS[r.type].scale * (r.type === 'salmon' || familyOf(r.type) === 'slime' ? sizeFactor(r.type, r.extra?.variant, 0) : 1);
      if (k !== 1) m.multiply(_scale.makeScale(k, k, k));
      if (familyOf(r.type) === 'slime' || r.type === 'sulfur_cube') {
        // vanilla SlimeRenderer.scale: what it loses in width it gains in height; small ones wobble most.
        const s = (r.oCrouch + (r.crouch - r.oCrouch) * a) / (k * 0.5 + 1), f = 1 / (s + 1);
        m.multiply(_scale.makeScale(f, 1 / f, f));
      }
      if (r.wither) {
        // vanilla WitherBossRenderer.scale: three quarters of its size at first, and whole when its time is up.
        const s = 2 - Math.max(0, r.wither.charge - (r.wither.charge > 0 ? a : 0)) / 220 * 0.5;
        m.multiply(_scale.makeScale(s, s, s));
      }
      if (r.type === 'creeper') {
        // vanilla CreeperRenderer.scale: it trembles wider and wider, and white comes and goes in it.
        const g = Math.max(0, Math.min(1, (r.oCrouch + (r.crouch - r.oCrouch) * a) / 28)), f = 1 + Math.sin(g * 100) * g * 0.01, k4 = g ** 4;
        m.multiply(_scale.makeScale((1 + k4 * 0.4) * f, (1 + k4 * 0.1) / f, (1 + k4 * 0.4) * f));
        r.material.uniforms.uFlash.value = Math.floor(g * 10) % 2 === 0 ? 0 : Math.max(0.5, Math.min(1, g));
      }
      // vanilla FoxRenderer.setupRotations: a pouncing fox points along its flight, and one stuck in the snow stands on its nose.
      if (!r.dying && r.type !== 'dolphin' && r.type !== 'shark' && r.type !== 'phantom' && r.type !== 'orca' && r.type !== 'blue_whale' && r.type !== 'eagle' && r.flags & (MOB_POUNCING | MOB_FACEPLANTED)) m.multiply(_scale.makeRotationX(-pitch));
      if (r.type === 'phantom') m.multiply(_scale.makeRotationX(-pitch)); // vanilla PhantomRenderer.setupRotations
      if (r.type === 'panda' && !r.dying) this.tumble(r, a, m);
      if (r.motion && r.motion.special > 0 && !r.dying) {
        const roll = rollOf(r.motion, r.type as WildType, a);
        if (roll) { m.multiply(_scale.makeTranslation(0, 0.42, 0)); m.multiply(_scale.makeRotationZ(roll)); m.multiply(_scale.makeTranslation(0, -0.42, 0)); }
      }
      if (MOBS[r.type].swimmer === 'fish' && r.type !== 'tadpole' && r.type !== 'guardian' && r.type !== 'elder_guardian') this.swim(r, a, m, pitch);
      // A villager in bed lies on its back, head on the pillow.
      if (r.type === 'villager' && r.flags & MOB_SLEEPING && !r.dying) {
        m.multiply(_scale.makeRotationY(Math.PI));
        m.multiply(_scale.makeRotationX(Math.PI / 2));
        m.multiply(_scale.makeTranslation(0, (baby ? -2.4 : -1.58), -0.17 / k));
      }
      // A roosting bat hangs by its feet from the top of its box.
      if (r.type === 'bat' && r.flags & MOB_SLEEPING) m.multiply(_scale.makeRotationZ(Math.PI).setPosition(0, MOBS.bat.height, 0));
      if (r.dying && !r.dragon && r.type !== 'shulker') {
        // vanilla setupRotations: fall onto its side over the first ~13 ticks of dying (spiders flip right over).
        const f = Math.min(1, Math.sqrt(Math.max(0, (r.deathTime + a - 1) / 20 * 1.6)));
        m.multiply(_scale.makeRotationZ(f * (familyOf(r.type) === 'spider' ? 180 : 90) * DEG));
      }
      r.mesh.matrixWorldNeedsUpdate = true;
      const u = r.material.uniforms;
      // Under an invisibility effect only what it wears and holds shows.
      const hidden = ((r.flags & MOB_INVISIBLE) !== 0 || !!r.extra?.prop?.unseen) && !r.dying;
      r.material.visible = !hidden;
      if (!r.dragon) r.mesh.visible = r.id !== this.unseen && r.type !== 'mannequin';
      if (r.type === 'illusioner') this.mirror(r, hidden, a);
      // Blazes and magma cubes shine of themselves (vanilla getBlockLightLevel 15).
      (u.uLight.value as THREE.Vector2).set(r.light[0], r.type === 'blaze' || r.type === 'magma_cube' ? 1 : r.light[1]);
      u.uHurt.value = !r.sway && !r.cart && !MOBS[r.type].thing && (r.hurtTime > 0 || (r.dying && !r.dragon)) ? 1 : 0;
      if (r.dragon) u.uGone.value = r.dying ? Math.min(1, (r.deathTime + a) / 200) : 0;
      // A wolf's collar is drawn like wool: tinted, and hidden until it is tamed.
      u.uHideWool.value = (MOBS[r.type].tameable || r.type === 'ocelot' ? !(r.flags & MOB_TAME) : r.flags & MOB_SHEARED) ? 1 : 0;
      // vanilla Wolf.getWetShade: 0.75 when soaked, back to 1 as it shakes.
      if (r.wither) this.wear(r, 0, (r.extra?.stage ?? 0) & 2 && !r.dying ? 'armour' : null, () => WITHER_ARMOUR, true);
      if (r.type === 'creeper') this.wear(r, 0, (r.extra?.stage ?? 0) & 2 ? 'charge' : null, () => CREEPER_CHARGE, true);
      u.uShade.value = r.flags & MOB_WET ? Math.min(1, 0.75 + Math.max(0, r.shake) / 2 * 0.25) : 1;
      if (r.flags & MOB_ON_FIRE) fireQuads = this.flame(fireQuads, r.id, MOBS[r.type].width * k / MOBS[r.type].scale, MOBS[r.type].height * k / MOBS[r.type].scale, x, y, z, camX, camZ);
      if (this.shadows && !r.dying && !hidden) {
        const s = this.shadowFor(x, y, z, camX, camY, camZ);
        if (s) {
          sh[shadows * 4] = x; sh[shadows * 4 + 1] = s.y; sh[shadows * 4 + 2] = z; sh[shadows * 4 + 3] = SHADOW_RADIUS[r.type] * (baby ? MOBS[r.type].babyScale : familyOf(r.type) === 'slime' ? k : 1);
          al[shadows] = s.alpha;
          shadows++;
        }
      }
    }
    for (const g of this.guests) {
      if (g.burning) fireQuads = this.flame(fireQuads, g.id, g.width, g.height, g.x, g.y, g.z, camX, camZ);
      const s = this.shadows ? this.shadowFor(g.x, g.y, g.z, camX, camY, camZ) : null;
      if (!s) continue;
      sh[shadows * 4] = g.x; sh[shadows * 4 + 1] = s.y; sh[shadows * 4 + 2] = g.z; sh[shadows * 4 + 3] = g.radius;
      al[shadows++] = s.alpha * ((g as { strength?: number }).strength ?? 1);
    }
    this.drawBeams(a);
    this.drawCages(a);
    this.eye = { x: camX, y: camY, z: camZ };
    this.drawLeads(a);
    this.fireMesh.visible = fireQuads > 0;
    if (fireQuads > 0) {
      this.fireMesh.geometry.setDrawRange(0, fireQuads * 6);
      this.firePos.clearUpdateRanges(); this.firePos.addUpdateRange(0, fireQuads * 12); this.firePos.needsUpdate = true;
      this.fireUv.clearUpdateRanges(); this.fireUv.addUpdateRange(0, fireQuads * 12); this.fireUv.needsUpdate = true;
    }
    this.shadowGeo.instanceCount = shadows;
    this.shadowMesh.visible = shadows > 0;
    if (shadows > 0) {
      this.aShadow.clearUpdateRanges(); this.aShadow.addUpdateRange(0, shadows * 4); this.aShadow.needsUpdate = true;
      this.aAlpha.clearUpdateRanges(); this.aAlpha.addUpdateRange(0, shadows); this.aAlpha.needsUpdate = true;
    }
  }

  /** Where another player's body is (the game knows; the local one is `leadHand`). */
  playerAt: ((id: string, a: number) => { x: number; y: number; z: number } | null) | null = null;
  readonly beams = new GuardianBeams();
  readonly healing = new CrystalBeams();
  private readonly rays = new DeathRays();
  /** What a dragon can be heard or seen at: its wings beating, a growl, bits of it bursting as it dies. */
  onDragon: ((what: 'flap' | 'growl' | 'burst' | 'gone', x: number, y: number, z: number) => void) | null = null;
  private partsOf(r: Replica) { return dragonParts(r, r.dragon!.trail, 0, SITS.has(r.extra?.variant ?? '')); }
  private tickDragon(r: Replica, dx: number, dy: number, dz: number, _turned: number): void {
    const d = r.dragon!, phase = r.extra?.variant ?? '', sits = SITS.has(phase);
    if (d.tick(r, dx, dy, dz, sits, r.dying)) this.onDragon?.('flap', r.x, r.y, r.z);
    if (!r.dying && !sits && --d.growl < 0) { d.growl = 200 + Math.floor(Math.random() * 200); this.onDragon?.('growl', r.x, r.y, r.z); }
    if (r.dying && (r.deathTime >= 180 || r.deathTime % 4 === 0)) this.onDragon?.('burst', r.x + (Math.random() - 0.5) * 8, r.y + 2 + (Math.random() - 0.5) * 4, r.z + (Math.random() - 0.5) * 8);
    if ((r.age + r.id) % 4 === 0) r.light = this.light(r.x, r.y + 4, r.z);
  }
  /** How what lives in the End lies in the world. */
  private lieInTheEnd(r: Replica, a: number, m: THREE.Matrix4, x: number, y: number, z: number): void {
    if (r.dragon) {
      const l = r.dragon.lie(a);
      m.makeRotationY(l.yaw).multiply(_scale.makeRotationX(l.tilt)).multiply(_scale.makeTranslation(0, 0, 1));
    } else if (r.type === 'end_crystal') m.makeScale(2, 2, 2);
    else if (r.type === 'shulker_bullet') m.makeScale(0.5, 0.5, 0.5).multiply(_scale.makeTranslation(0, 0.3125, 0));
    else {
      const [tilt, turn] = SHULKER_TURNS[r.extra?.face ?? 0], k = r.dying ? Math.max(0.05, 1 - (r.deathTime + a) / 20) : 0.9999;
      m.makeTranslation(0, 0.5, 0).multiply(_scale.makeRotationY(turn * DEG)).multiply(_scale.makeRotationX(tilt * DEG)).multiply(_scale.makeTranslation(0, -0.5, 0)).multiply(_scale.makeScale(k, k, k));
    }
    m.elements[12] += x; m.elements[13] += y; m.elements[14] += z;
  }
  /** The middle of whom a beam is on. */
  private whereIs(who: string, a: number): [number, number, number] | null {
    if (who.startsWith('at:')) { const [x, y, z] = who.slice(3).split(',').map(Number); return [x + 0.5, y + 0.5, z + 0.5]; }
    if (who.startsWith('mob:')) {
      const o = this.mobs.get(Number(who.slice(4)));
      return o ? [o.px + (o.x - o.px) * a, o.py + (o.y - o.py) * a + MOBS[o.type].height / 2, o.pz + (o.z - o.pz) * a] : null;
    }
    if (who === this.leadHand?.id) return [this.eye.x, this.eye.y - 0.7, this.eye.z];
    const q = this.playerAt?.(who, a);
    return q ? [q.x, q.y + 0.9, q.z] : null;
  }
  private drawBeams(a: number): void {
    this.beams.begin(); this.healing.begin();
    this.rays.hide();
    for (const r of this.mobs.values()) {
      if (r.dragon && r.dying) { const l = r.dragon.lie(a); this.rays.show(r.px + (r.x - r.px) * a + Math.sin(l.yaw), r.py + (r.y - r.py) * a + 1.5, r.pz + (r.z - r.pz) * a + Math.cos(l.yaw), r.deathTime + a); }
      if (!r.extra?.beam || r.dying) continue;
      if (r.dragon || r.type === 'end_crystal') {
        // To the dragon from its crystal, or from a crystal to where it calls one.
        const c = r.dragon ? this.mobs.get(Number(r.extra.beam.slice(4))) : r, end = r.dragon ? [r.px + (r.x - r.px) * a, r.py + (r.y - r.py) * a + 2, r.pz + (r.z - r.pz) * a] as const : this.whereIs(r.extra.beam, a);
        if (c && end) this.healing.add(end[0], end[1], end[2], c.x, c.y + 1 + crystalBob(c.age + a + c.id * 7), c.z, r.age + a);
        continue;
      }
      const to = this.whereIs(r.extra.beam, a);
      if (to) this.beams.add(r.px + (r.x - r.px) * a, r.py + (r.y - r.py) * a + MOBS[r.type].eyeHeight, r.pz + (r.z - r.pz) * a, ...to, Math.min(1, (r.sit + a) / (r.type === 'guardian' ? 80 : 60)), (r.age + a) % 2400);
    }
    this.beams.end(); this.healing.end();
  }

  /** Is a mob tied to the fence at (x, y, z)? Does player `id` lead one? */
  tiedTo(holder: string): boolean {
    for (const r of this.mobs.values()) if (r.extra?.leash === holder && !r.dying) return true;
    return false;
  }

  /** Ropes from each leashed mob to whoever holds it, the knots they end in, and the name of the one looked at. */
  private drawLeads(a: number): void {
    this.leads.begin();
    this.names.begin();
    this.plates.begin(this.eye);
    const ease = (p: number, q: number) => p + (q - p) * a;
    /** Where a rope is tied to a mob: its neck, in front of its middle (vanilla getLeashOffset). */
    const neck = (r: Replica): [number, number, number] => {
      const d = MOBS[r.type], k = r.flags & MOB_BABY ? d.babyScale : 1, yaw = lerpAngle(r.pyaw, r.yaw, a), f = d.width * 0.4 * k;
      return [ease(r.px, r.x) - Math.sin(yaw) * f, ease(r.py, r.y) + (d.eyeHeight - (familyOf(r.type) === 'camel' ? KNEEL_DROP * ease(r.oSit, r.sit) : 0)) * k * 0.86, ease(r.pz, r.z) - Math.cos(yaw) * f];
    };
    for (const r of this.mobs.values()) {
      const x = r.extra;
      if (!x) continue;
      const d = MOBS[r.type];
      // Every one of the wildlife shows its health over its head; what it has lost is seen to go as it falls.
      if (d.wild && x.health !== undefined && !(r.flags & MOB_INVISIBLE) && !(r.dying && r.deathTime > 12)) {
        const k = r.flags & MOB_BABY ? d.babyScale : 1, yaw = lerpAngle(r.pyaw, r.yaw, a), f = d.nose * 0.55 * k;
        this.plates.show(r.id, r.dying ? 0 : x.health, x.maxHealth ?? d.maxHealth, ease(r.px, r.x) - Math.sin(yaw) * f, ease(r.py, r.y) + d.height * k * (r.flags & MOB_LYING ? 0.75 : 1) + 0.35 + d.nose * 0.06 * k + (x.name && r.id === this.lookedAt ? 0.35 : 0), ease(r.pz, r.z) - Math.cos(yaw) * f, d.height * k, (r.flags & MOB_BABY) !== 0);
      }
      if (r.dying) continue;
      if (x.name && r.id === this.lookedAt && r.type !== 'mannequin') this.names.show(x.name, ease(r.px, r.x), ease(r.py, r.y) + MOBS[r.type].height * (r.flags & MOB_BABY ? MOBS[r.type].babyScale : 1) + 0.5, ease(r.pz, r.z));
      if (!x.leash) continue;
      const [nx, ny, nz] = neck(r);
      let end: [number, number, number] | null = null;
      if (x.leash.startsWith('knot:')) {
        const [kx, ky, kz] = x.leash.slice(5).split(',').map(Number);
        end = [kx + 0.5, ky + 0.7, kz + 0.5];
        this.leads.knot(kx, ky, kz);
      } else if (x.leash.startsWith('mob:')) {
        const o = this.mobs.get(Number(x.leash.slice(4)));
        if (o) end = neck(o);
      } else if (this.leadHand && x.leash === this.leadHand.id) end = [this.leadHand.x, this.leadHand.y, this.leadHand.z];
      if (end) this.leads.rope(nx, ny, nz, ...end);
    }
    this.leads.end();
    // (vanilla ItemFrameRenderer: what hangs in a frame and has a name shows it to whoever looks at it.)
    const seen = this.lookedAt === null ? undefined : this.props.get(this.lookedAt), word = seen?.prop.item?.name;
    if (word) this.names.show(word, seen!.x, seen!.y + (seen!.prop.face === 2 ? 0.3 : 0.9), seen!.z);
    this.names.end();
    this.plates.end();
  }

  /**
   * How a swimmer lies in the water as a whole (vanilla CodRenderer and its
   * kin, SquidRenderer, DolphinModel): fish wag from side to side and fall
   * over on land, squid point where they go and spin, dolphins tilt.
   */
  private swim(r: Replica, a: number, m: THREE.Matrix4, pitch: number): void {
    const wet = (r.flags & MOB_SWIMMING) !== 0, t = r.age + a + r.id * 7;
    if (MOBS[r.type].drifts) {
      m.multiply(_scale.makeTranslation(0, 0.5, 0));
      m.multiply(_scale.makeRotationX(pitch));
      m.multiply(_scale.makeRotationY(r.oFlap + (r.flap - r.oFlap) * a));
      m.multiply(_scale.makeTranslation(0, -1.2, 0));
      return;
    }
    if (r.type === 'orca' || r.type === 'blue_whale') {
      if (r.dying) return;
      // (Ashore they lie on their bellies.)
      const h = r.type === 'orca' ? 0.55 : 0.62;
      m.multiply(_scale.makeTranslation(0, h, 0)); m.multiply(_scale.makeRotationX(-pitch)); m.multiply(_scale.makeTranslation(0, -h, 0));
      return;
    }
    if (r.type === 'dolphin' || r.type === 'shark') {
      if (r.dying) return;
      if (r.type === 'shark' && !wet) { m.multiply(_scale.makeTranslation(0, 0.5, 0)); m.multiply(_scale.makeRotationZ(80 * DEG)); m.multiply(_scale.makeTranslation(0, -0.55, 0)); return; }
      m.multiply(_scale.makeTranslation(0, 0.3, 0));
      m.multiply(_scale.makeRotationX(-pitch));
      m.multiply(_scale.makeTranslation(0, -0.3, 0));
      return;
    }
    if (familyOf(r.type) === 'nautilus') {
      if (r.dying) return;
      m.multiply(_scale.makeTranslation(0, 0.5, 0)); m.multiply(_scale.makeRotationX(wet ? -pitch : 0)); if (!wet) m.multiply(_scale.makeRotationZ(20 * DEG)); m.multiply(_scale.makeTranslation(0, -0.5, 0));
      return;
    }
    if (r.type === 'pufferfish') { m.multiply(_scale.makeTranslation(0, Math.cos(t * 0.05) * 0.08, 0)); return; }
    const salmon = r.type === 'salmon', wide = salmon && !wet ? 1.3 : 1, fast = salmon && !wet ? 1.7 : 1;
    m.multiply(_scale.makeRotationY(wide * 4.3 * DEG * Math.sin(fast * 0.6 * t)));
    if (salmon) m.multiply(_scale.makeTranslation(0, 0, -0.4));
    if (!wet && !r.dying) { m.multiply(_scale.makeTranslation(salmon ? 0.2 : 0.1, 0.1, 0)); m.multiply(_scale.makeRotationZ(90 * DEG)); }
  }

  /**
   * A panda sitting up, on its back or in a somersault turns as a whole
   * (vanilla PandaRenderer.setupRotations), about the middle of its body.
   */
  private tumble(r: Replica, a: number, m: THREE.Matrix4): void {
    const sit = r.oSit + (r.sit - r.oSit) * a, back = r.oBack + (r.back - r.oBack) * a;
    if (sit <= 0 && back <= 0 && r.roll < 0 && !(r.flags & MOB_SCARED)) return;
    let h = 14, rx = 0, rz = 0;
    if (r.roll >= 0) {
      // Four quarter turns, each done just before the next hop.
      const q = Math.min(32, r.roll + a) / 8, n = Math.floor(q);
      const t = (n + Math.min(1, (q - n) * 1.15)) * Math.PI / 2;
      const nose = Math.sin(t), s = Math.abs(nose), c = Math.cos(t);
      rx = -t;
      // It rolls over its tucked-in head, then down along its back.
      h = Math.max((nose > 0 ? 17.5 : 13) * s + 6.5 * Math.abs(c), c > 0 ? 14 * c + 9 * s : 0);
    } else if (back > 0) { rz = back * Math.PI; h = 14 - 7.5 * back; }
    else { rx = sit * Math.PI / 2; h = 14 - sit; }
    if (r.flags & MOB_SCARED) m.multiply(_scale.makeRotationY(Math.cos((r.age + a) * 1.25) * Math.PI * 0.02));
    m.multiply(_scale.makeTranslation(0, h / 16, 0));
    m.multiply(rz ? _scale.makeRotationZ(rz) : _scale.makeRotationX(rx));
    m.multiply(_scale.makeTranslation(0, -14 / 16, 0));
  }

  /** Put the held item in the right fist for this frame's pose. */
  private placeHeld(r: Replica): void {
    if (r.type === 'panda') {
      // vanilla PandaHoldsItemLayer: between the paws, before its face; only while it sits.
      const k = r.sit > 0.5 && !(r.flags & MOB_SCARED) ? 0.75 : 0;
      _hand.makeTranslation(-2.5 / 16, 0.5 / 16, -12.5 / 16);
      _hand.multiply(_t.makeRotationX(-Math.PI / 2));
      _hand.multiply(_t.makeRotationZ(20 * DEG));
      _hand.multiply(_t.makeScale(k, k, k));
      r.held!.matrix.multiplyMatrices(r.pose.world[r.pose.model.index.get('legFR')!], _hand);
      r.held!.matrixWorldNeedsUpdate = true;
      return;
    }
    if (r.type === 'dolphin') {
      // vanilla DolphinCarryingItemLayer: across the tip of the beak.
      _hand.makeTranslation(0, 1.6 / 16, -15.5 / 16);
      _hand.multiply(_t.makeRotationX(-Math.PI / 2));
      _hand.multiply(_t.makeScale(0.5, 0.5, 0.5));
      r.held!.matrix.multiplyMatrices(r.pose.world[r.pose.model.index.get('head')!], _hand);
      r.held!.matrixWorldNeedsUpdate = true;
      return;
    }
    if (r.type === 'fox') {
      // vanilla FoxHeldItemLayer: laid flat across the jaws, turned a little.
      const block = heldKind(r.heldId!) === 'block';
      _hand.makeTranslation(0, (block ? 4 : 4.6) / 16, -11.5 / 16);
      _hand.multiply(_t.makeRotationX(-Math.PI / 2));
      _hand.multiply(_t.makeRotationZ(35 * DEG));
      const k = block ? 0.25 : 0.5;
      _hand.multiply(_t.makeScale(k, k, k));
      r.held!.matrix.multiplyMatrices(r.pose.world[r.pose.model.index.get('head')!], _hand);
      r.held!.matrixWorldNeedsUpdate = true;
      return;
    }
    const lowered = heldKind(r.heldId!), kind = lowered === 'spear' && r.flags & MOB_DRAWING && !r.dying ? 'spearDown' : lowered === 'trident' && r.flags & MOB_DRAWING && !r.dying ? 'tridentUp' : lowered;
    const thin = familyOf(r.type) === 'skeleton';
    const own = r.type === 'vex' || r.type === 'iron_golem' || r.type === 'copper_golem' || r.type === 'allay' ? r.type : '';
    const left = lefty(r), arm_ = left ? 'armL' : 'armR', key = `${kind}:${thin}:${own}${left ? ':lefty' : ''}`;
    let hand = HELD_MATRICES.get(key);
    if (!hand) {
      const arm = r.pose.model.parts[r.pose.model.index.get(arm_)!];
      // vanilla SkeletonModel.translateToHand: the thin arm's hand sits a pixel further in.
      const pivot = thin ? [arm.pivot[0] + (left ? 1 : -1), arm.pivot[1], arm.pivot[2]] : arm.pivot;
      hand = heldMatrix(kind, pivot as [number, number, number], new THREE.Matrix4(), left);
      if (own) {
        // A vex's little fist, and a golem's at the end of its long arm.
        const [px, py, pz] = pivot.map((v) => v / 16), small = own === 'vex' || own === 'allay', k = own === 'allay' ? 0.42 : small ? 0.55 : own === 'copper_golem' ? 0.75 : 1, up = own === 'allay' ? -1.5 / 16 : small ? 2.5 / 16 : own === 'copper_golem' ? -1.5 / 16 : -17 / 16;
        hand.premultiply(_t.makeTranslation(-px, -py, -pz)).premultiply(_t.makeScale(k, k, k)).premultiply(_t.makeTranslation(px, py + up, pz));
      }
      HELD_MATRICES.set(key, hand);
    }
    r.held!.matrix.multiplyMatrices(r.pose.world[r.pose.model.index.get(arm_)!], hand);
    r.held!.matrixWorldNeedsUpdate = true;
  }

  /** A piglin's gold in its left fist, or the block an enderman holds before it (vanilla CarriedBlockLayer). */
  private placeOff(r: Replica): void {
    if (r.cart) {
      // (TNT swells just before it goes off: vanilla TntMinecartRenderer.)
      const k = r.fuse >= 0 && r.fuse < 10 && r.type === 'tnt_minecart' ? 1 + (1 - r.fuse / 10) ** 4 * 0.3 : 1;
      r.off!.matrix.makeScale(0.75 * k, 0.75 * k, 0.75 * k).setPosition(0, 0.375 + 0.75 * ((r.cart.lift - 8) / 16 + 0.5), 0);
    } else if (r.type === 'sulfur_cube') {
      const k = 0.62 * (r.fuse >= 0 && r.fuse < 10 ? 1 + (1 - r.fuse / 10) ** 4 * 0.3 : 1);
      r.off!.matrix.makeScale(k, k, k).setPosition(0, 0.49, 0);
    } else if (r.type === 'enderman') {
      _hand.makeTranslation(0, 0.85, -0.78);
      _hand.multiply(_t.makeRotationX(-20 * DEG));
      _hand.multiply(_t.makeRotationY(45 * DEG));
      _hand.multiply(_t.makeScale(0.5, 0.5, 0.5));
      r.off!.matrix.copy(_hand);
    } else {
      const kind = heldKind(r.offId!), key = `${kind}:left`;
      let hand = HELD_MATRICES.get(key);
      if (!hand) { hand = heldMatrix(kind, r.pose.model.parts[r.pose.model.index.get('armL')!].pivot, new THREE.Matrix4(), true); HELD_MATRICES.set(key, hand); }
      r.off!.matrix.multiplyMatrices(r.pose.world[r.pose.model.index.get('armL')!], hand);
    }
    r.off!.matrixWorldNeedsUpdate = true;
  }

  /**
   * Lay the fire sheets of one burning mob (vanilla EntityRenderDispatcher.renderFlame):
   * sheets 1.4 x the mob's width, each 0.45 higher, 10% narrower and a little
   * further back than the last, until they pass its height; alternate sheets
   * are mirrored and start at a different frame.
   */
  private flame(q: number, id: number, width: number, height: number, x: number, y: number, z: number, camX: number, camZ: number): number {
    const f = width * 1.4;
    let dx = x - camX, dz = z - camZ;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    // Sheet axes: right across the view, depth towards the camera.
    const rx = -dz, rz = dx;
    let half = 0.5, rise = 0, depth = -0.3 + Math.floor(height / f) * 0.02;
    let left = height / f;
    const pos = this.firePos.array as Float32Array, uv = this.fireUv.array as Float32Array;
    for (let i = 0; left > 0 && q < FIRE_MAX_QUADS; i++, q++) {
      const cx = x + dx * depth * f, cz = z + dz * depth * f;
      const y0 = y + rise * f, y1 = y + (rise + 1.4) * f;
      const hw = half * f;
      const mirror = Math.floor(i / 2) % 2 === 0;
      const u0 = mirror ? 1 : 0, u1 = 1 - u0;
      const frame = (i * 11 + id * 7) % 32;
      const o = q * 12;
      pos[o] = cx - rx * hw; pos[o + 1] = y0; pos[o + 2] = cz - rz * hw;
      pos[o + 3] = cx + rx * hw; pos[o + 4] = y0; pos[o + 5] = cz + rz * hw;
      pos[o + 6] = cx + rx * hw; pos[o + 7] = y1; pos[o + 8] = cz + rz * hw;
      pos[o + 9] = cx - rx * hw; pos[o + 10] = y1; pos[o + 11] = cz - rz * hw;
      uv[o] = u0; uv[o + 1] = 1; uv[o + 2] = frame;
      uv[o + 3] = u1; uv[o + 4] = 1; uv[o + 5] = frame;
      uv[o + 6] = u1; uv[o + 7] = 0; uv[o + 8] = frame;
      uv[o + 9] = u0; uv[o + 10] = 0; uv[o + 11] = frame;
      left -= 0.45; rise += 0.45; half *= 0.9; depth += 0.03;
    }
    return q;
  }

  private growShadows(n: number): void {
    this.shadowCap = Math.max(n, this.shadowCap * 2);
    this.aShadow = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap * 4), 4);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap), 1);
    this.aShadow.setUsage(THREE.DynamicDrawUsage);
    this.aAlpha.setUsage(THREE.DynamicDrawUsage);
    this.shadowGeo.setAttribute('iShadow', this.aShadow);
    this.shadowGeo.setAttribute('iAlpha', this.aAlpha);
  }

  /**
   * Where the shadow lies and how dark (vanilla EntityRenderer.renderShadow):
   * on the first surface within 2 blocks below, fading with the height above
   * it, with distance from the camera and in the dark.
   */
  private shadowFor(x: number, y: number, z: number, cx: number, cy: number, cz: number): { y: number; alpha: number } | null {
    const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
    if (d2 > 256) return null;
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let by = Math.floor(y + 0.01); by >= Math.floor(y) - 2; by--) {
      const o = this.world.getBlockOr(bx, by, bz, BEDROCK) * 6;
      if (Number.isNaN(COLLISION[o])) continue;
      const top = by + COLLISION[o + 4];
      if (top > y + 0.01) continue;
      const fall = y - top;
      const [sky, block] = this.light(x, top + 0.5, z);
      // vanilla: strength (1 - distance^2 / 256) * 0.5 * brightness, less the height above the ground / 2.
      const lightF = Math.max(sky * Math.max(0.2, this.uniforms.uDaylight.value as number), block);
      const alpha = 0.6 * Math.max(0, 1 - fall / 2) * (1 - d2 / 256) * (0.35 + 0.65 * Math.sqrt(lightF));
      return alpha > 0.01 ? { y: top + 0.002, alpha } : null;
    }
    return null;
  }

  /** Pose the parts for this frame (vanilla model setupAnim for each mob). */
  private animate(r: Replica, a: number, headYaw: number, pitch: number): void {
    const p = r.pose;
    p.reset();
    if (r.sway) { poseCraft(p, r.type as CraftType, r.sway, { a, age: r.age, id: r.id, hurt: Math.max(0, r.hurtTime - a), wet: r.wet, under: r.under }); return; }
    if (r.cart || r.type === 'mannequin') return;
    if (r.type === 'armor_stand') { poseStand(p, r.extra?.prop?.stand, r.yaw); return; }
    if (r.dragon) { poseDragon(p, r.dragon, a, r.dying ? 'dying' : r.extra?.variant ?? '', Math.hypot(r.x, r.y - 64, r.z)); return; }
    if (r.type === 'end_crystal') { poseCrystal(p, r.age + a + r.id * 7, r.extra?.variant === 'based'); return; }
    if (r.type === 'shulker') { poseShulker(p, r.oCrouch + (r.crouch - r.oCrouch) * a, r.age + a, r.extra?.face ? 0 : headYaw, r.extra?.face ? 0 : pitch); return; }
    if (r.type === 'shulker_bullet') { poseBullet(p, r.age + a); return; }
    if (r.motion) { poseWild(p, r.type as WildType, r.motion, { a, age: r.age, id: r.id, flags: r.flags, dying: r.dying, headYaw, pitch, hurt: r.hurtTime }); return; }
    // vanilla LivingEntityRenderer: a rider sits still, its legs do not walk.
    const riding = r.extra?.vehicle !== undefined;
    const pos = r.dying || riding ? 0 : r.walkPos - r.walkSpeed * (1 - a);
    const amt = r.dying || riding ? 0 : Math.min(1, r.walkSpeedOld + (r.walkSpeed - r.walkSpeedOld) * a);
    const head = p.get('head');
    head.rx = -pitch;
    head.ry = headYaw;
    const swing = (phase: number) => Math.cos(pos * 0.6662 + phase) * 1.4 * amt;
    const fam = familyOf(r.type);
    switch (fam) {
      case 'pig': case 'cow': case 'sheep': {
        p.get('legBR').rx = swing(0);
        p.get('legBL').rx = swing(Math.PI);
        p.get('legFR').rx = swing(Math.PI);
        p.get('legFL').rx = swing(0);
        if (r.type === 'cow') p.get('tail').rz = Math.sin(r.age * 0.1 + r.id) * 0.08 + swing(0) * 0.1;
        if (r.type === 'pig') p.get('saddle').scale = p.get('bridle').scale = r.extra?.saddle ? 1 : 0;
        if (r.type === 'pig') p.get('tail').ry = Math.sin((r.age + a) * 0.3 + r.id) * 0.4 * (0.3 + amt);
        if (r.type === 'sheep' && r.eat > 0) {
          // vanilla Sheep getHeadEatPositionScale / getHeadEatAngleScale.
          const t = r.eat - a;
          const posScale = t <= 0 ? 0 : t >= 4 && t <= 36 ? 1 : t < 4 ? t / 4 : -(t - 40) / 4;
          let ang: number;
          if (t > 4 && t <= 36) { const f = (t - 4) / 32; ang = Math.PI / 5 + 0.21991149 * Math.sin(f * 28.7); }
          else ang = t > 0 ? Math.PI / 5 : 0;
          head.oy = -9 * posScale;
          head.rx = -ang;
        }
        break;
      }
      case 'rabbit': {
        // vanilla RabbitModel.setupAnim: the hind legs kick out and the front legs reach forward through the leap.
        const j = r.hop > 0 && !r.dying ? Math.sin((10 - r.hop + a) / 11 * Math.PI) : 0;
        p.get('haunchR').rx = p.get('haunchL').rx = -j * 50 * DEG;
        p.get('footR').rx = p.get('footL').rx = -j * 40 * DEG;
        p.get('legFR').rx = p.get('legFL').rx = j * 45 * DEG;
        p.get('body').rx = j * 10 * DEG;
        // The ears stream back in the air and twitch now and then at rest.
        const t = (r.age + a + r.id * 37) % 160;
        const twitch = t < 6 ? Math.sin(t / 6 * Math.PI * 2) * 0.25 : 0;
        p.get('earR').rx = p.get('earL').rx = j * 30 * DEG;
        p.get('earR').rz = twitch;
        break;
      }
      case 'fox': {
        const body = p.get('body'), tail = p.get('tail');
        const legs = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
        const [fr, fl, br, bl] = legs;
        const f = r.dying ? 0 : r.flags;
        tail.rx = 0.12;
        if (f & MOB_SLEEPING) {
          // Curled up on the ground: legs tucked under, nose to the tail wrapped round its side, breathing slowly.
          const breath = Math.sin((r.age + a) * 0.08 + r.id) * 0.12;
          body.oy = -5 + breath;
          for (const l of legs) { l.oy = -2.5; l.rx = l === fr || l === fl ? -Math.PI / 2 : Math.PI / 2; }
          fr.ox = br.ox = -0.6; fl.ox = bl.ox = 0.6;
          head.oy = -4.9; head.ox = 1.5; head.oz = 0.5;
          head.rx = 0; head.ry = -115 * DEG;
          tail.oy = -6; tail.ox = 1.5; tail.oz = -1.5;
          tail.rx = 0; tail.ry = 118 * DEG;
          break;
        }
        if (f & MOB_SITTING) {
          body.rx = 38 * DEG; body.oy = -2.2; body.oz = 0.5;
          head.oy = 1.4; head.oz = 1.6;
          br.rx = bl.rx = Math.PI / 2; br.oy = bl.oy = -5; br.oz = bl.oz = -0.5;
          br.ox = 0.4; bl.ox = -0.4;
          fr.rx = fl.rx = -4 * DEG; fr.oz = fl.oz = 0.6;
          tail.oy = -7.2; tail.oz = -1.5; tail.rx = 0.05;
          tail.ry = 28 * DEG + Math.sin((r.age + a) * 0.12 + r.id) * 0.12;
          break;
        }
        if (f & MOB_FACEPLANTED) {
          // Stuck head first in the snow, kicking.
          const t = (r.age + a) * 0.67;
          head.rx = head.ry = 0;
          legs.forEach((l, i) => { l.rx = Math.cos(t + i * Math.PI / 2) * 0.4; });
          tail.rz = Math.sin(t * 0.7) * 0.3;
          break;
        }
        if (f & MOB_POUNCING) {
          head.rx = head.ry = 0;
          fr.rx = fl.rx = 55 * DEG; br.rx = bl.rx = -55 * DEG;
          tail.rx = -0.1;
          break;
        }
        br.rx = swing(0); bl.rx = swing(Math.PI);
        fr.rx = swing(Math.PI); fl.rx = swing(0);
        tail.ry = swing(0) * 0.12 + Math.sin((r.age + a) * 0.07 + r.id) * 0.08;
        const crouch = r.oCrouch + (r.crouch - r.oCrouch) * a;
        if (crouch > 0) {
          // Down on its elbows with the rump up, trembling before the leap (vanilla isCrouching).
          const t = crouch / 3;
          body.rx = -0.18 * t; body.oy = -crouch * 0.8;
          head.oy = -crouch * 1.25;
          fr.rx = fl.rx = 0.9 * t; fr.oy = fl.oy = -crouch * 0.6;
          br.oy = bl.oy = -crouch * 0.1; br.rx = bl.rx = -0.25 * t;
          tail.oy = -crouch * 0.4; tail.rx = -0.25 * t;
          const wiggle = Math.cos((r.age + a) * 1.9) * 0.05 * t;
          body.ry = wiggle; tail.ry = -wiggle * 5;
        }
        head.rz = (r.oBeg + (r.beg - r.oBeg) * a) * 0.11 * Math.PI;
        break;
      }
      case 'cat': case 'ocelot': {
        const body = p.get('body'), tail = p.get('tail'), tail2 = p.get('tail2');
        const [fr, fl, br, bl] = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
        const f = r.dying ? 0 : r.flags, time = r.age + a + r.id * 13;
        const sway = Math.sin(time * 0.09);
        if (f & MOB_LYING) {
          // A loaf: belly down, paws out in front, chin low, tail curled round.
          const breath = Math.sin(time * 0.08) * 0.1;
          body.oy = -6 + breath;
          fr.rx = fl.rx = Math.PI / 2; fr.oy = fl.oy = -6; fr.oz = fl.oz = 1;
          br.rx = bl.rx = Math.PI / 2; br.oy = bl.oy = -5.5; br.oz = bl.oz = 1;
          head.oy = -6.5; head.rx = -0.05; head.ry = 0.3; head.rz = 0.12;
          tail.oy = -9.3; tail.ry = 1.1; tail2.ry = 1.5;
          break;
        }
        if (f & MOB_SITTING) {
          body.rx = 35 * DEG; body.oy = -2.6;
          head.oy = 0.6; head.oz = 1.2;
          br.rx = bl.rx = Math.PI / 2; br.oy = bl.oy = -6; br.oz = bl.oz = 1.5;
          br.ox = 0.6; bl.ox = -0.6;
          tail.oy = -9.2; tail.ry = 0.5 + sway * 0.15; tail2.ry = 0.8 + sway * 0.4;
          break;
        }
        if (f & MOB_SPRINTING) {
          // A gallop: the pairs of legs reach and gather together (vanilla OcelotModel sprint).
          br.rx = swing(0); bl.rx = swing(0.3);
          fr.rx = swing(Math.PI + 0.3); fl.rx = swing(Math.PI);
          tail.rx = 0; tail2.rx = 0.1 * swing(0);
          break;
        }
        br.rx = swing(0); bl.rx = swing(Math.PI);
        fr.rx = swing(Math.PI); fl.rx = swing(0);
        if (f & MOB_CROUCHING) {
          body.oy = -1.6; head.oy = -2.6; tail.oy = -1.6;
          tail.rx = 0.1; tail2.rx = -0.1 + sway * 0.08; tail2.ry = Math.sin(time * 0.35) * 0.3;
          break;
        }
        // At ease the tail hangs and lifts its end; walking, it rises behind.
        tail.rx = 0.75 - amt * 0.6; tail2.rx = -0.55 - amt * 0.35;
        tail.ry = sway * 0.12; tail2.ry = Math.sin(time * 0.09 - 0.8) * 0.3;
        break;
      }
      case 'wolf': {
        const sitting = (r.flags & MOB_SITTING) !== 0;
        const tail = p.get('tail'), body = p.get('body'), mane = p.get('mane');
        const angry = (r.flags & MOB_ANGRY) !== 0;
        // vanilla Wolf.getTailAngle: straight out when angry; a pet's tail droops as its health falls.
        const max = r.extra?.maxHealth ?? 8, hp = r.extra?.health ?? max;
        const tailUp = angry ? 1.5393804 : r.flags & MOB_TAME ? (0.55 - (max - hp) * 0.02) * Math.PI : Math.PI / 5;
        tail.rx = -tailUp;
        // It wags with the stride, and a content sitting pet's tail sweeps slowly.
        tail.rz = angry ? 0 : swing(0) * 0.5 + (sitting ? Math.sin((r.age + a) * 0.25 + r.id) * 0.18 : 0);
        if (sitting) {
          body.rx = Math.PI / 4; body.oy = -4.5;
          mane.rx = 18 * DEG; mane.oy = -2; mane.oz = 0.5;
          head.oz = 1.2;
          for (const n of ['legBR', 'legBL']) { const l = p.get(n); l.rx = Math.PI / 2; l.oy = -7; l.oz = -2.5; }
          for (const n of ['legFR', 'legFL']) { const l = p.get(n); l.rx = 0.4712389; l.oy = -0.8; l.oz = 0.5; }
          tail.oy = -10; tail.oz = -0.5;
        } else {
          p.get('legBR').rx = swing(0);
          p.get('legBL').rx = swing(Math.PI);
          p.get('legFR').rx = swing(Math.PI);
          p.get('legFL').rx = swing(0);
        }
        // Begging tilts the head; shaking rolls a wave from the head to the tail (vanilla getBodyRollAngle).
        const beg = (r.oBeg + (r.beg - r.oBeg) * a) * 0.15 * Math.PI;
        const t = r.shake >= 0 ? r.oShake + (r.shake - r.oShake) * a : -1;
        const roll = (lag: number) => {
          if (t < 0) return 0;
          const f = Math.max(0, Math.min(1, (t + lag) / 1.8));
          return Math.sin(f * Math.PI) * Math.sin(f * Math.PI * 11) * 0.15 * Math.PI;
        };
        head.rz = beg + roll(0);
        mane.rz = roll(-0.08);
        body.rz = roll(-0.16);
        tail.rz += roll(-0.2);
        break;
      }
      case 'horse':
        poseHorse(p, {
          pos, amt, headYaw, pitch, time: r.age + a + r.id * 17,
          rear: r.oCrouch + (r.crouch - r.oCrouch) * a, graze: r.dying ? 0 : r.oSit + (r.sit - r.oSit) * a,
          swimming: false, flick: r.croak < 0 ? -1 : r.croak + a,
          saddle: !!r.extra?.saddle, ridden: !!r.extra?.riders?.length, chest: !!r.extra?.chest, baby: (r.flags & MOB_BABY) !== 0,
        });
        break;
      case 'llama':
        poseLlama(p, { pos, amt, headYaw, pitch, time: r.age + a + r.id * 17, chest: !!r.extra?.chest, spat: r.croak < 0 ? -1 : r.croak + a });
        break;
      case 'camel':
        poseCamel(p, {
          pos, amt, headYaw, pitch, time: r.age + a + r.id * 17, kneel: r.oSit + (r.sit - r.oSit) * a, dash: r.oCrouch + (r.crouch - r.oCrouch) * a,
          saddle: !!r.extra?.saddle, ridden: !!r.extra?.riders?.length,
        });
        break;
      case 'goat': {
        const [fr, fl, br, bl] = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
        const time = r.age + a + r.id * 13;
        const t = time % 110;
        p.get('earR').rz = -0.12 - (t < 8 ? Math.sin(t / 8 * Math.PI * 2) * 0.3 : 0);
        p.get('earL').rz = 0.12 + (t > 50 && t < 58 ? Math.sin((t - 50) / 8 * Math.PI * 2) * 0.3 : 0);
        if (r.flags & MOB_POUNCING && !r.dying) {
          // Stretched out in the leap: forelegs tucked, hind legs trailing.
          fr.rx = 0.9; fl.rx = 0.7; br.rx = -0.7; bl.rx = -0.9;
          p.get('body').rx = 0.1; head.rx += 0.15;
          break;
        }
        br.rx = swing(0); bl.rx = swing(Math.PI);
        fr.rx = swing(Math.PI); fl.rx = swing(0);
        const low = (r.oCrouch + (r.crouch - r.oCrouch) * a) / 20;
        if (low > 0) { head.rx = head.rx * (1 - low) - low * 38 * DEG; head.ry *= 1 - low; head.oy = -low * 2; head.oz = -low; }
        break;
      }
      case 'frog': {
        const [body, sac, ar, al, lr, ll] = ['body', 'throat', 'armR', 'armL', 'legR', 'legL'].map((n) => p.get(n));
        const t = r.age + a;
        // vanilla FROG_CROAK: the throat swells and sinks in time with the call.
        const c = r.croak < 0 || r.dying ? -1 : r.croak + a;
        sac.scale = c < 6 || c > 56 ? 0 : 1 + 0.22 + 0.3 * Math.sin((c - 6) * 0.75);
        if (sac.scale > 0) { sac.oz = -0.8; sac.oy = 0.5; body.rx = 0.06; }
        // vanilla FROG_TONGUE: the mouth snaps open and the tongue is out and back within half a second.
        const lick = r.roll < 0 || r.dying ? 0 : Math.sin(Math.min(1, (r.roll + a) / 10) * Math.PI);
        for (let i = 0; i < 3; i++) { const q = p.get(`tongue${i}`); q.scale = lick > 0 ? 1 : 0; q.oz = -6.6 * (i + 1) * lick; }
        if (lick > 0) head.rx = 0.75 * Math.min(1, lick * 1.6);
        if (r.flags & MOB_POUNCING) {
          // Stretched out in the leap: nose up, arms back, legs trailing.
          body.rx = 0.35; body.oy = 1;
          ar.rx = al.rx = -0.9; ar.rz = 0.3; al.rz = -0.3;
          lr.rx = ll.rx = -1.1; lr.oz = ll.oz = 2; lr.oy = ll.oy = 1.5;
          break;
        }
        if (r.flags & MOB_SWIMMING) {
          // vanilla FROG_SWIM: both legs draw up and kick out together, the arms sweep back.
          const k = Math.max(0.25, Math.min(1, amt * 2)), s = Math.sin(t * (amt > 0.05 ? 0.42 : 0.12)), kick = (s + 1) / 2;
          body.rx = -0.05; body.oy = s * 0.4 * k;
          lr.rx = ll.rx = -0.35 - 0.75 * kick * k; lr.oz = ll.oz = 2.5 * kick * k; lr.oy = ll.oy = 1;
          lr.ry = 0.7 * (1 - kick) * k; ll.ry = -lr.ry;
          ar.ry = -(0.3 + 0.8 * kick) * k; al.ry = -ar.ry;
          ar.rx = al.rx = -0.25;
          break;
        }
        // vanilla FROG_WALK: it creeps, limbs reaching out in turn, swaying from side to side.
        const w = pos * 1.4, k = Math.min(1, amt * 1.6);
        for (const [q, phase, side] of [[ar, 0, 1], [ll, 0, -1], [al, Math.PI, -1], [lr, Math.PI, 1]] as const) {
          const s = Math.sin(w + phase);
          q.oz = -s * 2.2 * k;
          q.oy = Math.max(0, Math.cos(w + phase)) * 1.3 * k;
          q.ry = s * 0.3 * k * side;
        }
        body.ry = Math.sin(w) * 0.1 * k;
        body.oy = Math.abs(Math.cos(w)) * 0.4 * k + (1 + Math.sin(t * 0.12)) * 0.06;
        break;
      }
      case 'sulfur_cube': head.rx = head.ry = 0; head.scale = r.extra?.offhand ? 0 : 1; break;
      case 'slime': head.rx = head.ry = 0; if (r.type === 'magma_cube') poseMagmaCube(p, r.oCrouch + (r.crouch - r.oCrouch) * a); break;
      case 'happy_ghast': poseHappyGhast(p, { age: r.age + a + r.id * 7, ridden: !!r.extra?.riders?.length }); break;
      case 'ghast': poseGhast(p, { age: r.age + a + r.id * 7, charge: r.oCrouch + (r.crouch - r.oCrouch) * a }); break;
      case 'blaze': poseBlaze(p, { age: r.age + a + r.id * 7, blazing: r.oCrouch + (r.crouch - r.oCrouch) * a }); break;
      case 'enderman':
        poseEnderman(p, { age: r.age + a, pos, amt, angry: (r.flags & MOB_ANGRY) !== 0 && !r.dying, carrying: r.off !== null, swing: r.attack > 0 ? Math.min(1, (SWING_TICKS - r.attack + a) / SWING_TICKS) : 0 });
        break;
      case 'hoglin':
        poseHoglin(p, { age: r.age + a, pos, amt, headYaw, id: r.id, butt: r.attack > 0 ? (r.attack - a) / TUSK_TICKS : 0 });
        break;
      case 'strider':
        poseStrider(p, { age: r.age + a, pos, amt, headYaw, pitch, id: r.id, ridden: !!r.extra?.riders?.length, saddle: !!r.extra?.saddle, cold: (r.flags & MOB_SCARED) !== 0 });
        break;
      case 'piglin': {
        const bow = getItem(r.heldId ?? '')?.loads !== undefined;
        posePiglin(p, {
          age: r.age + a, pos, amt, id: r.id, headYaw, pitch, riding, baby: (r.flags & MOB_BABY) !== 0, dead: r.type === 'zombified_piglin' && !r.dying, dancing: (r.flags & MOB_DANCING) !== 0,
          aggressive: (r.flags & MOB_AGGRESSIVE) !== 0 && !r.dying, admiring: !!r.off && (r.flags & MOB_INTERESTED) !== 0, armed: !!r.held && !bow,
          draw: bow && r.flags & MOB_DRAWING ? Math.min(1, (r.crouch + a) / 25) : -1, aim: bow && (r.flags & MOB_AGGRESSIVE) !== 0 && !(r.flags & MOB_DRAWING),
          swing: r.attack > 0 ? Math.min(1, (SWING_TICKS - r.attack + a) / SWING_TICKS) : 0,
        });
        break;
      }
      case 'phantom': posePhantom(p, r.age + a, r.id); break;
      case 'endermite': poseEndermite(p, r.age + a); break;
      case 'silverfish': poseSilverfish(p, r.age + a); break;
      case 'pillager': case 'vindicator': case 'evoker': case 'illusioner': {
        const busy = (r.flags & MOB_AGGRESSIVE) !== 0 && !r.dying, bow = (fam === 'pillager' || fam === 'illusioner') && !!r.heldId;
        poseIllager(p, fam as Outlaw, {
          age: r.age + a, pos, amt, id: r.id, headYaw, pitch, riding, roused: fam === 'vindicator' && busy, casting: (fam === 'evoker' || fam === 'illusioner') && !!r.extra?.variant && !r.dying, party: false,
          draw: bow && r.flags & MOB_DRAWING ? Math.min(1, (r.crouch + a) / (fam === 'illusioner' ? 20 : 25)) : -1, aim: bow && busy && !(r.flags & MOB_DRAWING),
          swing: r.attack > 0 ? Math.min(1, (SWING_TICKS - r.attack + a) / SWING_TICKS) : 0,
        });
        if (r.held) r.held.visible = p.get('armR').scale > 0;
        break;
      }
      case 'wither': poseWither(p, { age: r.age + a + r.id * 7, headYaw, pitch: -pitch, body: lerpAngle(r.pyaw, r.yaw, a), look: r.wither!, a }); break;
      case 'creeper': poseCreeper(p, pos, amt); break;
      case 'copper_golem': poseCopperGolem(p, { age: r.age + a + r.id * 5, pos, amt, headYaw, pitch: -pitch, doing: r.beg, t: r.oCrouch + (r.crouch - r.oCrouch) * a, held: !!r.held, flower: ((r.extra?.stage ?? 0) & 32) !== 0 }); break;
      case 'nautilus': poseNautilus(p, { age: r.age + a + r.id * 7, moving: Math.min(1, Math.hypot(r.x - r.px, r.y - r.py, r.z - r.pz) * 5), headYaw, pitch, dash: r.oCrouch + (r.crouch - r.oCrouch) * a, saddle: !!r.extra?.saddle, ridden: !!r.extra?.riders?.length, baby: (r.flags & MOB_BABY) !== 0 }); break;
      case 'sniffer': poseSniffer(p, { pos, amt, age: r.age + a + r.id * 9, headYaw, pitch: -pitch, does: r.beg, t: r.oCrouch + (r.crouch - r.oCrouch) * a, baby: (r.flags & MOB_BABY) !== 0 }); break;
      case 'allay': poseAllay(p, { age: r.age + a + r.id * 7, speed: Math.min(1, Math.hypot(r.x - r.px, r.z - r.pz) * 4), headYaw, pitch: -pitch, held: !!r.held, dancing: r.extra?.stage === 1 }); break;
      case 'snow_golem': poseSnowGolem(p, r.age + a, headYaw, r.attack > 0 ? Math.sin((r.attack - a) / SWING_TICKS * Math.PI) : 0); break;
      case 'ravager': poseRavager(p, { age: r.age + a, pos, amt, headYaw, pitch, bite: r.attack > 0 ? (r.attack - a) / TUSK_TICKS : 0, stunned: r.extra?.stage === 1, roar: r.extra?.stage === 2 }); break;
      case 'creaking': {
        const how = r.extra?.stage ?? 0;
        poseCreaking(p, { age: r.age + a, pos, amt, headYaw, pitch, blow: r.attack > 0 ? (r.attack - a) / SWING_TICKS : 0, awake: (how & 1) !== 0, still: (how & 2) !== 0, tearing: Math.min(1, (r.oCrouch + (r.crouch - r.oCrouch) * a) / 45), shudder: (how & 8) !== 0 });
        break;
      }
      case 'vex': poseVex(p, { age: r.age + a + r.id * 11, charging: (r.flags & MOB_AGGRESSIVE) !== 0, tilt: Math.min(1, Math.hypot(r.x - r.px, r.z - r.pz) * 4) }); break;
      case 'iron_golem': poseIronGolem(p, { age: r.age + a, pos, amt, blow: r.attack > 0 ? r.attack - a : 0, flower: r.heldId === 'blockbound:poppy', headYaw, pitch: -pitch }); break;
      case 'guardian': case 'elder_guardian': {
        // Its eye follows what it holds in its beam, or whoever looks on.
        const to = r.extra?.beam ? this.whereIs(r.extra.beam, a) : null, at = to ?? [this.eye.x, this.eye.y, this.eye.z];
        const s = Math.sin(r.head), c = Math.cos(r.head), dx = at[0] - r.x, dz = at[2] - r.z, d = Math.hypot(dx, dz) || 1;
        poseGuardian(p, { age: r.age + a, tail: r.oFlap + (r.flap - r.oFlap) * a, out: r.oCrouch + (r.crouch - r.oCrouch) * a, lookX: (dx * c - dz * s) / d * 1.2, lookY: Math.sign(at[1] - r.y) * 0.5, headYaw, pitch: -pitch });
        break;
      }
      case 'warden':
        poseWarden(p, { age: r.age + a, pos, amt, headYaw, pitch: -pitch, blow: r.attack > 0 ? r.attack - a : 0, act: (r.extra?.variant || null) as WardenAct, t: r.sit + a, tremble: r.croak < 0 ? 0 : Math.max(0, 1 - (r.croak + a) / 10) });
        break;
      case 'breeze': poseBreeze(p, { age: r.age + a + r.id * 7, act: (r.extra?.variant || null) as BreezeAct, t: r.sit + a, headYaw, pitch: -pitch }); break;
      case 'witch':
        poseWitch(p, { age: r.age + a, pos, amt, id: r.id, drinking: (r.flags & MOB_EATING) !== 0, swing: r.attack > 0 ? Math.min(1, (SWING_TICKS - r.attack + a) / SWING_TICKS) : 0 });
        break;
      case 'villager': case 'wandering_trader':
        poseVillager(p, {
          age: r.age + a, pos, amt, id: r.id, holding: !!r.heldId, drinking: (r.flags & MOB_EATING) !== 0, asleep: (r.flags & MOB_SLEEPING) !== 0 && !r.dying,
          swing: r.attack > 0 ? Math.min(1, (SWING_TICKS - r.attack + a) / SWING_TICKS) : 0, no: r.sulk < 0 ? -1 : r.sulk + a,
        });
        if (r.flags & MOB_BABY) head.scale = 1.5;
        break;
      case 'cod': case 'tropical_fish':
        // vanilla CodModel: the tail sweeps, half as wide again out of water.
        head.rx = head.ry = 0;
        p.get('tail').ry = -(r.flags & MOB_SWIMMING ? 1 : 1.5) * 0.45 * Math.sin(0.6 * (r.age + a + r.id * 7));
        break;
      case 'salmon': {
        head.rx = head.ry = 0;
        const wet = r.flags & MOB_SWIMMING;
        p.get('back').ry = -(wet ? 1 : 1.3) * 0.25 * Math.sin((wet ? 1 : 1.7) * 0.6 * (r.age + a + r.id * 7));
        break;
      }
      case 'pufferfish': head.rx = head.ry = 0; posePufferfish(p, { puff: r.extra?.puff ?? 0, time: r.age + a + r.id * 7 }); break;
      case 'squid': case 'glow_squid': head.rx = head.ry = 0; poseSquid(p, r.oCrouch + (r.crouch - r.oCrouch) * a); break;
      case 'dolphin': head.rx = head.ry = 0; poseDolphin(p, { time: r.age + a + r.id * 7, moving: Math.hypot(r.x - r.px, r.z - r.pz) > 0.003, headYaw: r.flags & MOB_POUNCING ? 0 : headYaw }); break;
      case 'turtle':
        head.rx *= 0.6; head.ry *= 0.6;
        poseTurtle(p, { pos, amt, swimming: (r.flags & MOB_SWIMMING) !== 0, stage: r.extra?.stage ?? 0, age: r.age + a + r.id * 7 });
        break;
      case 'axolotl': {
        const wet = r.flags & MOB_SWIMMING, moving = Math.hypot(r.x - r.px, r.y - r.py, r.z - r.pz) > 0.01;
        poseAxolotl(p, { age: r.age + a + r.id * 7, mode: r.extra?.stage ? 'dead' : wet ? (moving ? 'swim' : 'hover') : moving ? 'crawl' : 'lie', pitch: -pitch, headYaw });
        if (r.flags & MOB_BABY) p.get('head').scale = 1.35;
        break;
      }
      case 'bee':
        head.rx = head.ry = 0;
        poseBee(p, { age: r.age + a + r.id * 7, flying: !!(r.flags & MOB_FLYING), angry: !!(r.flags & MOB_ANGRY), flip: r.oCrouch + (r.crouch - r.oCrouch) * a });
        break;
      case 'tadpole': {
        // vanilla TadpoleModel.setupAnim: the tail wags, wider out of water.
        head.rx = head.ry = 0;
        p.get('tail').ry = -(r.flags & MOB_SWIMMING ? 1 : 1.5) * 0.25 * Math.sin(0.3 * (r.age + a)) * (1 + amt);
        break;
      }
      case 'bat': {
        const [body, wr, wl, tr, tl, feet, er, el] = ['body', 'wingR', 'wingL', 'tipR', 'tipL', 'feet', 'earR', 'earL'].map((n) => p.get(n));
        if (r.flags & MOB_SLEEPING) {
          // vanilla BAT_RESTING: wrapped in its wings.
          wr.ry = 0.35; wl.ry = -0.35; tr.ry = 2.2; tl.ry = -2.2;
          break;
        }
        // vanilla BAT_FLYING, half a second a beat: the body leans forward and bobs against the wings.
        const t = (r.age + a + (r.id % 10)) * Math.PI / 5, s = Math.sin(t), tip = Math.sin(t - 0.9);
        body.rx = -0.75 - 0.12 * s; body.oy = head.oy = 1.2 * Math.cos(t);
        head.rx += -0.1 + 0.06 * s;
        wr.ry = 0.15 + 0.95 * s; wl.ry = -wr.ry;
        tr.ry = 0.2 + 0.85 * tip; tl.ry = -tr.ry;
        feet.rx = -0.5 + 0.2 * s;
        er.rx = el.rx = 0.08 * s;
        break;
      }
      case 'panda': {
        const [fr, fl, br, bl] = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
        br.rx = swing(0); bl.rx = swing(Math.PI);
        fr.rx = swing(Math.PI); fl.rx = swing(0);
        if (r.dying) break;
        const sit = r.oSit + (r.sit - r.oSit) * a, back = r.oBack + (r.back - r.oBack) * a, t = r.age + a + r.id * 7;
        if (r.sulk >= 0) {
          // vanilla unhappyCounter: it shakes its head and stamps.
          head.ry = head.rz = 0.35 * Math.sin(0.6 * t);
          fr.rx = 0.75 * Math.sin(0.3 * t); fl.rx = -fr.rx;
        }
        if (r.sneeze >= 0) {
          // Head back for the run-up, then down with a jerk (vanilla sneezeCounter).
          const s = r.sneeze + a;
          head.rx += s < 15 ? (s / 14) * 45 * DEG : (1 - Math.min(1, (s - 15) / 2) * 1.6) * 45 * DEG;
        }
        if (r.roll >= 0) {
          // Tucked up.
          const tuck = Math.min(1, (r.roll + a) / 4, (32 - r.roll - a) / 4);
          head.rx = -85 * DEG * tuck; head.ry = 0; head.oz = 5 * tuck; head.oy = -2 * tuck;
          fr.rx = fl.rx = 0.7; br.rx = bl.rx = -0.4;
        } else if (back > 0) {
          // Paws in the air, waving lazily.
          br.rx = 0.6 * Math.sin(t * 0.15) * back; bl.rx = -br.rx;
          fr.rx = 0.3 * Math.sin(t * 0.15 + 1) * back; fl.rx = -fr.rx;
          head.rx = 0.25 * back; head.ry = Math.sin(t * 0.04) * 0.3 * back;
        } else if (sit > 0) {
          // The whole body is tipped up (see tumble), so the head bends forward to look ahead.
          const eating = (r.flags & MOB_EATING) !== 0;
          head.rx += (-90 * DEG + (eating ? Math.sin(t * 0.6) * 0.12 - 0.1 : 0)) * sit;
          head.oz = 1.5 * sit; head.oy = -1.5 * sit;
          const reach = r.held ? -0.08 + (eating ? 0.08 + Math.sin(t * 0.6) * 0.1 : 0) : -0.15;
          fr.rx = fl.rx = reach * sit;
          fr.rz = -0.32 * sit; fl.rz = 0.32 * sit;
          br.rx = bl.rx = 0; br.rz = 0.4 * sit; bl.rz = -0.4 * sit;
        }
        break;
      }
      case 'armadillo': {
        const legs = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
        const body = p.get('body'), tail = p.get('tail'), ball = p.get('ball');
        const [fr, fl, br, bl] = legs;
        br.rx = swing(0); bl.rx = swing(Math.PI);
        fr.rx = swing(Math.PI); fl.rx = swing(0);
        const k = (r.oCrouch + (r.crouch - r.oCrouch) * a) / 10, time = r.age + a + r.id * 53;
        tail.rx = Math.sin(time * 0.09) * 0.08;
        tail.ry = Math.sin(pos * 0.6662) * 0.3 * amt;
        ball.scale = 0;
        if (k <= 0) break;
        if (k < 0.65) {
          // Tucking in: it sinks onto its belly, legs and head drawn under the shell.
          const t = k / 0.65;
          for (const l of legs) { l.rx *= 1 - t; l.scale = 1 - t * 0.6; l.oy = -t * 1.2; }
          body.oy = -1.6 * t; body.rx = -0.12 * t;
          head.oy = -1.5 * t; head.oz = 3.5 * t; head.rx -= t * 0.9; head.ry *= 1 - t;
          tail.rx -= t * 0.9;
          break;
        }
        // Shut; now and then the nose comes out for a look round (vanilla armadillo peek).
        const q = time % 260;
        const peek = k >= 1 && q < 60 ? Math.sin(q / 60 * Math.PI) ** 0.5 : 0;
        body.scale = tail.scale = 0;
        for (const l of legs) l.scale = 0;
        ball.scale = 1 + Math.sin(Math.min(1, (k - 0.65) / 0.35) * Math.PI) * 0.06;
        ball.rx = -peek * 0.1;
        head.scale = peek > 0 ? 1 : 0;
        head.ry = peek * Math.sin(q * 0.2) * 0.4; head.rx = 0;
        head.oz = 3 - peek * 2.2; head.oy = -1;
        break;
      }
      case 'polar_bear': {
        // vanilla PolarBearModel.setupAnim: rearing up on its hind legs.
        const [fr, fl, br, bl] = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
        br.rx = swing(0); bl.rx = swing(Math.PI);
        fr.rx = swing(Math.PI); fl.rx = swing(0);
        const k = ((r.oCrouch + (r.crouch - r.oCrouch) * a) / 6) ** 2;
        if (k > 0) {
          const body = p.get('body');
          body.rx = k * 63 * DEG; body.oy = -2 * k;
          for (const l of [fr, fl]) { l.oy = 20 * k; l.oz = 4 * k; l.rx += 81 * DEG * k; }
          head.oy = 24 * k; head.oz = 13 * k; head.rx -= 27 * DEG * k;
        }
        break;
      }
      case 'parrot': {
        // vanilla ParrotModel.setupAnim: standing, sitting or flying, bobbing with each beat of the wings.
        const [body, tail, wr, wl, lr, ll] = ['body', 'tail', 'wingR', 'wingL', 'legR', 'legL'].map((n) => p.get(n));
        const flap = r.oFlap + (r.flap - r.oFlap) * a;
        const beat = (Math.sin(flap) + 1) * (r.oFlapSpeed + (r.flapSpeed - r.oFlapSpeed) * a);
        const all = [body, tail, wr, wl, lr, ll, head];
        if (!r.dying && r.flags & MOB_SITTING) {
          for (const q of all) q.oy = -1.9;
          tail.rx = -0.524;
          wr.rz = 0.0873; wl.rz = -0.0873;
          lr.oy = ll.oy = -1; lr.rx = ll.rx = -1;
          break;
        }
        for (const q of all) q.oy = -beat * 0.3;
        wr.rz = 0.0873 + beat; wl.rz = -0.0873 - beat;
        tail.rx = -Math.cos(pos * 0.6662) * 0.3 * amt;
        if (r.onGround) { lr.rx = swing(0); ll.rx = swing(Math.PI); } else lr.rx = ll.rx = -0.6981;
        break;
      }
      case 'chicken': {
        p.get('legR').rx = swing(0);
        p.get('legL').rx = swing(Math.PI);
        const flap = r.oFlap + (r.flap - r.oFlap) * a;
        const speed = r.oFlapSpeed + (r.flapSpeed - r.oFlapSpeed) * a;
        const bob = (Math.sin(flap) + 1) * speed;
        p.get('wingR').rz = bob;
        p.get('wingL').rz = -bob;
        break;
      }
      case 'zombie': case 'skeleton': case 'giant': {
        // vanilla HumanoidModel.setupAnim: legs and arms swing opposite, arms bob gently.
        const legR = p.get('legR'), legL = p.get('legL'), armR = p.get('armR'), armL = p.get('armL');
        legR.rx = -Math.cos(pos * 0.6662) * 1.4 * amt;
        legL.rx = -Math.cos(pos * 0.6662 + Math.PI) * 1.4 * amt;
        armR.rx = -Math.cos(pos * 0.6662 + Math.PI) * amt;
        armL.rx = -Math.cos(pos * 0.6662) * amt;
        if (riding) {
          // vanilla HumanoidModel riding pose: legs forward and splayed astride the mount, arms raised a little.
          armR.rx += Math.PI / 5; armL.rx += Math.PI / 5;
          legR.rx = 1.4137167; legR.ry = -Math.PI / 10; legR.rz = 0.07853982;
          legL.rx = 1.4137167; legL.ry = Math.PI / 10; legL.rz = -0.07853982;
        }
        const age = r.age + a;
        const swingT = r.attack > 0 ? Math.min(1, (SWING_TICKS - r.attack + a) / SWING_TICKS) : 0;
        const aggressive = (r.flags & MOB_AGGRESSIVE) !== 0;
        if ((fam === 'zombie' || fam === 'giant') && !r.dying) {
          // vanilla AnimationUtils.animateZombieArms: reaching forward, higher when about to strike.
          const f = Math.sin(swingT * Math.PI);
          const f1 = Math.sin((1 - (1 - swingT) * (1 - swingT)) * Math.PI);
          const reach = -Math.PI / (aggressive ? 1.5 : 2.25);
          armR.rz = 0; armL.rz = 0;
          armR.ry = 0.1 - f * 0.6;
          armL.ry = -(0.1 - f * 0.6);
          armR.rx = -(reach + f * 1.2 - f1 * 0.4);
          armL.rx = -(reach + f * 1.2 - f1 * 0.4);
          // A spear lowered at whom it rides or runs at.
          // (vanilla THROW_TRIDENT: the arm straight up, half of its swing left.)
          if (r.flags & MOB_DRAWING && r.type === 'drowned') { const up = lefty(r) ? armL : armR; up.rx = Math.PI - armR.rx * 0.5; up.ry = 0; }
          else if (r.flags & MOB_DRAWING) { armR.rx = 0.9 - pitch; armR.ry = headYaw * 0.8 + 0.15; armR.rz = 0; armL.rx = 0.5; }
        } else if (r.type === 'wither_skeleton' && aggressive && !r.dying) {
          // vanilla SkeletonModel.setupAnim without a bow: both arms out, the sword striking down.
          const f = Math.sin(swingT * Math.PI), f1 = Math.sin((1 - (1 - swingT) * (1 - swingT)) * Math.PI);
          armR.rz = armL.rz = 0; armR.ry = 0.1 - f * 0.6; armL.ry = -armR.ry;
          armR.rx = armL.rx = Math.PI / 2 - f * 1.2 + f1 * 0.4;
        } else if (fam === 'skeleton' && aggressive && !r.dying) {
          // vanilla HumanoidModel BOW_AND_ARROW: both arms up along the aim, the bow arm a little out.
          armR.ry = headYaw + 0.1;
          armL.ry = headYaw - 0.5;
          armR.rx = Math.PI / 2 - pitch;
          armL.rx = Math.PI / 2 - pitch;
        } else if (swingT > 0) {
          // vanilla HumanoidModel.setupAttackAnimation: the right arm chops down.
          const f = 1 - swingT;
          const s1 = Math.sin((1 - f * f * f * f) * Math.PI);
          armR.rx += s1 * 1.2 + Math.sin(swingT * Math.PI) * 0.75;
        }
        // vanilla AnimationUtils.bobArms.
        armR.rz += Math.cos(age * 0.09) * 0.05 + 0.05;
        armL.rz -= Math.cos(age * 0.09) * 0.05 + 0.05;
        armR.rx += Math.sin(age * 0.067) * 0.05;
        armL.rx -= Math.sin(age * 0.067) * 0.05;
        if (lefty(r)) {
          const { rx, ry, rz } = armR;
          armR.rx = armL.rx; armR.ry = -armL.ry; armR.rz = -armL.rz;
          armL.rx = rx; armL.ry = -ry; armL.rz = -rz;
        }
        if (r.flags & MOB_BABY) head.scale = 1.5;
        break;
      }
      case 'spider': {
        // vanilla SpiderModel.setupAnim: legs swing fore and aft and lift in a four-phase gait.
        const w = pos * 0.6662 * 2;
        const phase = [Math.PI * 1.5, Math.PI * 0.5, Math.PI, 0];
        for (let i = 0; i < 4; i++) {
          const yawSwing = -Math.cos(w + phase[i]) * 0.4 * amt;
          const lift = Math.abs(Math.sin(pos * 0.6662 + phase[i])) * 0.4 * amt;
          const R = p.get(`legR${i}`), L = p.get(`legL${i}`);
          R.ry = -yawSwing; L.ry = yawSwing;
          R.rz = lift; L.rz = -lift;
        }
        break;
      }
    }
    const babyHead = BABY_HEAD[fam];
    if (babyHead && r.flags & MOB_BABY) {
      // vanilla BabyModelTransform: a baby animal's body is half size but its head stays
      // full size, a few pixels lower and further back. The whole model is drawn at half
      // size here, so the head is doubled about a pivot moved to match.
      const pv = p.model.parts[p.model.index.get('head')!].pivot;
      head.scale = babyHead[2] ?? 2;
      head.ox = pv[0] + head.ox * 2;
      head.oy = pv[1] - babyHead[0] * 2 + head.oy * 2;
      head.oz = pv[2] + babyHead[1] * 2 + head.oz * 2;
    }
  }

  clear(): void {
    this.props.clear();
    for (const r of [...this.mobs.values()]) this.drop(r);
    for (const k of [...this.caged.keys()]) this.uncage(k);
  }

  dispose(): void {
    this.clear();
    this.props.dispose();
    for (const a of this.assets.values()) { a.model.geometry.dispose(); a.model.texture.dispose(); a.material.dispose(); }
    this.assets.clear();
    for (const a of this.armorAssets.values()) { a.model.geometry.dispose(); a.model.texture.dispose(); a.material.dispose(); }
    this.armorAssets.clear();
    this.itemMaterial.dispose();
    this.shadowGeo.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.fireMesh.geometry.dispose();
    (this.fireMesh.material as THREE.Material).dispose();
  }
}

/** Ray vs box: distance along the (unit) ray to the entry point, or null. */
function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number | null {
  let tmin = 0, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
