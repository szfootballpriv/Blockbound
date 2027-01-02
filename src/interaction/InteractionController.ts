import { MCC } from '../world/dimensions';
import { IS_RAIL } from '../world/rails';
import { axeWorks, blockAnswers, cauldronTakes, itemWorks, turnedByHand } from '../world/uses';
import { acrossOf } from '../world/blockData';
import { IS_SHELF } from '../world/blocks';
import { enchantLevel } from '../inventory/enchantments';
import { ANCHOR_CHARGE, CAULDRON_LEVEL, IS_CAULDRON, COMPOST_LEVEL, CROP_KIND, HIVE_STATE, IS_FENCE, MAX_HONEY, FARMLAND_MOISTURE, FIRE_AGE, RS_STATE, getBlock, isWater, stOf } from '../world/blocks';
import { raycast, type RayHit } from './raycast';
import { breakTicks, reachFor } from './breaking';
import type { ClientMessage, GameMode, StatsSnapshot } from '../game/protocol';
import type { InputState } from '../input/InputState';
import type { World } from '../world/World';
import type { Hand, InventorySnapshot, ItemStack } from '../inventory/Inventory';
import { attackStrengthDelay, getItem, isAmmo } from '../inventory/items';
import { ROCKET } from '../player/glide';
import { mayHurl } from '../inventory/trident';
import { compostChance } from '../server/composting';
import { propActs } from '../mobs/propUse';
import { entityReach, itemActsOnMob, type MobInteractView, type MobType } from '../mobs/defs';

const FACE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export interface InteractionContext {
  world: World;
  send(msg: ClientMessage): void;
  mode(): GameMode;
  onGround(): boolean;
  /** Both hands are at the oars (vanilla isHandsBusy). */
  busy?(): boolean;
  /** Are the eyes under water (it slows digging down)? */
  eyesInWater(): boolean;
  inventory(): InventorySnapshot;
  stats(): StatsSnapshot;
  /** Play the arm swing (breaking, placing, punching). */
  swing(hand?: Hand): void;
  /** Is this item cooling down (a shield an axe knocked aside)? */
  coolingDown?(item: string): boolean;
  /** Sneaking: using a block with a menu while holding a block places it instead (vanilla). */
  sneaking?(): boolean;
  /** Is on open wings. */
  gliding?(): boolean;
  /** In water, or out in the rain? */
  wet?(): boolean;
  /** Levels of Haste. */
  haste?(): number;
  /** Levels of Mining Fatigue. */
  fatigue?(): number;
  /** A tick of mining the block at (x,y,z) on `face` (for hit particles). */
  hit?(x: number, y: number, z: number, block: number, face: number): void;
  /** The nearest entity along a ray within `reach` (unit direction), or null. */
  pickEntity?(ex: number, ey: number, ez: number, dx: number, dy: number, dz: number, reach: number): { id: number; distance: number; type?: MobType; view?: MobInteractView } | null;
  /** This player leads an animal; and this block is a fence with one tied to it. */
  leading?(): boolean;
  /** On a mob's back. */
  riding?(): boolean;
  knotAt?(x: number, y: number, z: number): boolean;
  /** An attack on an entity was sent, at this attack strength (for the sprint-hit slowdown). */
  attacked?(id: number, strength: number): void;
}

const BREAK_DELAY = 5; // ticks between consecutive breaks while holding
const PLACE_DELAY = 4; // ticks between repeated placements while holding (vanilla rightClickDelay)
/**
 * Ticks from a click to the first repeat. Vanilla waits 4 here too, 200 ms,
 * which a relaxed click easily takes: one click must place one block.
 */
const FIRST_REPEAT = 7;
/** Pictures the button must have been seen down in, so that a hitch right after a click (the letting go still waits to be told) is not taken for holding. */
const HELD_FRAMES = 3;

/**
 * Client side of block interaction: keeps the crosshair target, accumulates
 * survival breaking progress (with the held tool's speed), eats food while
 * "use" is held and turns input into protocol messages. The server
 * re-validates everything it receives.
 */
/** Gates, trapdoors and buttons do something of their own when used. */

export class InteractionController {
  target: RayHit | null = null;
  /** The entity under the crosshair when it is nearer than any block (vanilla EntityHitResult). */
  entityTarget: { id: number; distance: number; type?: MobType; view?: MobInteractView; high?: number } | null = null;
  breaking: { x: number; y: number; z: number; progress: number } | null = null;
  /** Ticks spent using an item (eating, drawing a bow, holding up a shield), or null. */
  eating: number | null = null;
  /** The hand that does it. */
  usingHand: Hand = 'main';
  private attackCooldown = 0;
  private useCooldown = 0;
  /** Pictures since the click; Infinity once it counts as holding. */
  private heldFrames = Infinity;
  /**
   * Ticks since the attack strength was last reset (vanilla
   * Player.attackStrengthTicker): swinging at air or at an entity, or
   * switching to a different item, resets it; the held item and the
   * first-person hand height are driven by it.
   */
  private attackStrengthTicker = 0;
  private lastHeld: string | null = null;
  /** Ticks a missed swing blocks attacking and mining while the button stays down; letting go ends it (vanilla Minecraft.missTime). */
  private missTime = 0;

  constructor(private ctx: InteractionContext) {}

  private lastRay: [number, number, number, number, number, number] | null = null;

  updateTarget(ex: number, ey: number, ez: number, dx: number, dy: number, dz: number): void {
    this.lastRay = [ex, ey, ez, dx, dy, dz];
    this.target = raycast(this.ctx.world, ex, ey, ez, dx, dy, dz, reachFor(this.ctx.mode()), false, this.held());
    // Vanilla GameRenderer.pick: an entity within entity reach wins when it is nearer than the block hit.
    const reach = Math.min(entityReach(this.ctx.mode() === 'creative'), this.target?.distance ?? Infinity);
    const e = this.ctx.pickEntity?.(ex, ey, ez, dx, dy, dz, reach) ?? null;
    this.entityTarget = e;
    if (e) this.target = null;
  }

  /** Crack overlay stage 0-9, or -1. */
  crackStage(): number {
    const b = this.breaking;
    if (!b || b.progress <= 0) return -1;
    return Math.min(9, Math.floor(b.progress * 10));
  }

  private held(hand: Hand = 'main'): string | null { return this.stack(hand)?.item ?? null; }

  private useOf(hand: Hand = 'main'): string | null { return getItem(this.held(hand) ?? '')?.use ?? null; }

  private stack(hand: Hand): ItemStack | null {
    const inv = this.ctx.inventory();
    return (hand === 'off' ? inv.offhand : inv.slots[inv.selected]) ?? null;
  }

  /** A crossbow with its arrow in: using it shoots. */
  loadedHeld(hand: Hand = 'main'): boolean { return !!this.stack(hand)?.loaded; }

  /** The item being used, or null. */
  get usingItem(): string | null {
    return this.eating === null ? null : this.held(this.usingHand);
  }

  /** Does the held item do something when used on a block (place it, light a fire)? */
  private selectedPlacesBlock(hand: Hand = 'main'): boolean {
    const h = this.held(hand);
    const item = h ? getItem(h) : undefined;
    if (h === 'blockbound:ender_eye' || (h && this.toolOfGame(h))) return true;
    if (h === ROCKET) return !!this.target || !!this.ctx.gliding?.();
    return !!item && (item.block !== null || (item.use !== null && item.use !== 'block' && item.use !== 'spear' && item.use !== 'hurl' && (item.use !== 'lure' || !!this.ctx.riding?.())));
  }

  /**
   * Items that act on the mob they are used on (shears on a sheep, a bucket
   * on a cow, dye on a sheep, breeding food, a spawn egg of the same animal):
   * using them there does not also eat or throw them.
   */
  private usesOnMob(hand: Hand = 'main'): boolean {
    const e = this.entityTarget;
    if (!e?.type) return false;
    const inv = this.ctx.inventory();
    if (e.view?.prop && !(e.type === 'armor_stand' && this.held(hand) === 'blockbound:name_tag')) return propActs(e.type, e.view.prop, e.view.has ?? (() => false), this.held(hand), (hand === 'off' ? inv.offhand : inv.slots[inv.selected])?.count ?? 0, e.high ?? 0, !!this.ctx.sneaking?.()) && !(e.type === 'cushion' && e.view.full);
    const view = { ...e.view, sneaking: !!this.ctx.sneaking?.(), tying: !!(this.ctx.sneaking?.() && this.ctx.leading?.()), tagged: !!(hand === 'off' ? inv.offhand : inv.slots[inv.selected])?.name };
    return itemActsOnMob(this.held(hand), e.type, view);
  }

  /** Is the held item food the player can eat now (or milk, which can always be drunk)? */
  canEatHeld(hand: Hand = 'main'): boolean {
    const h = this.held(hand);
    if (h && getItem(h)?.use === 'drink') return true;
    if (!h || !getItem(h)?.food) return false;
    return this.ctx.mode() === 'creative' || !!getItem(h)?.food?.alwaysEdible || this.ctx.stats().food < 20;
  }

  /** A bow, or a crossbow not loaded yet, can be drawn with an arrow in the inventory, or always in creative (vanilla BowItem.use, CrossbowItem.use). */
  canDrawHeld(hand: Hand = 'main'): boolean {
    const s = this.stack(hand);
    if (!s || s.loaded || (s.item !== 'blockbound:bow' && !getItem(s.item)?.loads)) return false;
    const inv = this.ctx.inventory();
    if (getItem(s.item)?.loads && this.held(hand === 'main' ? 'off' : 'main') === ROCKET) return true;
    return this.ctx.mode() === 'creative' || isAmmo(inv.offhand?.item) || inv.slots.some((s) => isAmmo(s?.item));
  }

  /** A trident can be thrown, one with Riptide only by somebody who is wet (vanilla TridentItem.use). */
  canHurlHeld(hand: Hand = 'main'): boolean { return mayHurl(this.stack(hand), () => !!this.ctx.wet?.()); }

  /** A shield can be raised (and a spear lowered) unless an axe has just knocked it aside. */
  canBlockHeld(hand: Hand = 'main'): boolean {
    const h = this.held(hand);
    return !!h && (getItem(h)?.use === 'block' || getItem(h)?.use === 'spear') && !this.ctx.coolingDown?.(h);
  }

  /** Held up or held open for as long as the button is down: a spyglass, a horn, a bundle. */
  canHoldHeld(hand: Hand = 'main'): boolean { const u = getItem(this.held(hand) ?? '')?.use; return u === 'scope' || u === 'pouch' || (u === 'toot' && !this.ctx.coolingDown?.(this.held(hand)!)); }

  /** In the minigames some things in the hand do what the game says (back to the checkpoint), though they are good for nothing elsewhere. */
  private toolOfGame(item: string): boolean { return this.ctx.world.dimension.id === MCC.id && (item === 'blockbound:feather' || item === 'blockbound:paper'); }
  /** An egg, a snowball or a potion to throw: a tap throws it too, but hits whoever stands in front. */
  private throwsHeld(hand: Hand): boolean { const h = this.held(hand); return !!h && (this.toolOfGame(h) || getItem(h)?.use === 'throw' || h === 'blockbound:ender_eye' || (h === ROCKET && !!this.ctx.gliding?.())); }

  /** The hand whose item "use" would act with: eat, drink, draw, shoot, throw or block; null when neither has one. */
  holdingHand(): Hand | null {
    for (const hand of ['main', 'off'] as const) if (this.canEatHeld(hand) || this.canDrawHeld(hand) || this.canHurlHeld(hand) || this.loadedHeld(hand) || this.throwsHeld(hand) || this.canBlockHeld(hand) || this.canHoldHeld(hand)) return hand;
    return null;
  }

  /** What the held "use" is doing: eating, drawing a bow, holding up a shield, or nothing. */
  get useKind(): 'eat' | 'drink' | 'bow' | 'crossbow' | 'block' | 'spear' | 'trident' | 'scope' | 'pouch' | 'toot' | null {
    const h = this.usingItem;
    if (this.eating === null) return null;
    const use = h ? getItem(h)?.use : null;
    if (h && getItem(h)?.loads) return 'crossbow';
    return h === 'blockbound:bow' ? 'bow' : use === 'drink' ? 'drink' : use === 'block' ? 'block' : use === 'spear' ? 'spear' : use === 'hurl' ? 'trident' : use === 'scope' || use === 'pouch' || use === 'toot' ? use : 'eat';
  }

  /**
   * Does using the target do something by itself (open a crafting table or
   * furnace, sleep in a bed)? Not while sneaking with something in hand:
   * then the item is used instead (vanilla).
   */
  targetHasMenu(hand: Hand = 'main'): boolean {
    if (!this.target) return false;
    const at = this.target;
    /** Sneaking with anything in either hand uses that instead (vanilla isSecondaryUseActive). */
    const passes = !!this.ctx.sneaking?.() && (this.held() !== null || this.held('off') !== null);
    // A fence takes what the player leads, and gives back what is tied to it.
    if (IS_FENCE[at.block] && (this.ctx.leading?.() || this.ctx.knotAt?.(at.x, at.y, at.z))) return !passes;
    // Shears and bottles take the honey from a full hive.
    if (HIVE_STATE[at.block]?.honey === MAX_HONEY && (this.held(hand) === 'blockbound:shears' || this.held(hand) === 'blockbound:glass_bottle')) return !this.ctx.sneaking?.();
    const def = getBlock(this.target.block), held = this.held(hand);
    if (blockAnswers(at.block, held, at.face)) return !passes && !(hand === 'off' && IS_SHELF[at.block]);
    // Composters take what rots and give the meal when ready; cauldrons fill and empty buckets.
    const level = COMPOST_LEVEL[at.block];
    if (level >= 0) return (level === 8 || (held !== null && compostChance(held) > 0)) && !passes;
    if (CAULDRON_LEVEL[at.block] >= 0 || IS_CAULDRON[at.block]) { const inv = this.ctx.inventory(); return cauldronTakes(at.block, (hand === 'off' ? inv.offhand : inv.slots[inv.selected]) ?? null) && !passes; }
    // A respawn anchor takes glowstone until it is full; with any charge in it, it is there to be used.
    const charge = ANCHOR_CHARGE[at.block];
    if (charge >= 0) return ((held === 'blockbound:glowstone' && charge < 4) || (charge > 0 && !(hand === 'main' && charge < 4 && this.held('off') === 'blockbound:glowstone'))) && !passes;
    if (def.menu === null && def.renderType !== 'bed') {
      // (A head goes on top of a note block, instead of tuning it.)
      if (RS_STATE[at.block]?.kind === 'note' && at.face === 2 && /_(skull|head)$/.test(held ?? '')) return false;
      if (!turnedByHand(this.ctx.world, at.x, at.y, at.z)) return false;
    }
    return !passes;
  }

  /** What a held (not tapped) touch does: eat when holding edible food, else break. */
  holdAction(): 'attack' | 'use' {
    return (this.canEatHeld() || this.canDrawHeld() || this.canHurlHeld() || this.loadedHeld() || this.canBlockHeld() || (this.canHoldHeld() && (this.useOf() !== 'pouch' || !this.target))) && !this.targetHasMenu() ? 'use' : 'attack';
  }

  private ticksFor(block: number): number {
    return breakTicks(block, this.ctx.mode(), this.ctx.onGround(), this.ctx.eyesInWater(), this.ctx.inventory().slots[this.ctx.inventory().selected], { aqua: enchantLevel(this.ctx.inventory().armor?.[0], 'aqua_affinity') > 0, haste: this.ctx.haste?.(), fatigue: this.ctx.fatigue?.() });
  }

  /** Edge-triggered actions, handled every frame for minimum latency. */
  frame(input: InputState): void {
    if (input.use) this.heldFrames++;
    if (this.ctx.busy?.()) { for (const k of ['tap', 'attack', 'use'] as const) while (input.consume(k)); return; }
    const whole = input.consume('pickAll');
    if (whole || input.consume('pick')) {
      const t = this.target, e = this.entityTarget;
      if (e) this.ctx.send({ t: 'pickEntity', id: e.id });
      else if (t) this.ctx.send({ t: 'pickBlock', x: t.x, y: t.y, z: t.z, ...(whole ? { whole } : {}) });
    }
    if (input.consume('tap')) {
      // Touch: a tap on a mob hits it, unless the held item does something to it (shears on a sheep).
      // A loaded crossbow is for shooting, whoever is in front of it.
      if (this.loadedHeld() && !this.usesOnMob()) this.use();
      else if (this.entityTarget) { if (this.usesOnMob()) this.use(); else this.attackPress(true); }
      else if (this.targetHasMenu() || this.selectedPlacesBlock() || (this.target && itemWorks(this.target.block, this.held()))) this.use();
      else this.attackPress(true);
    }
    while (input.consume('attack')) this.attackPress(); // every click counts, however slow the frames (vanilla)
    // F: the hands trade what they hold (vanilla keySwapOffhand); whatever was in use is let go.
    if (input.consume('swapHands')) { this.eating = null; this.ctx.send({ t: 'swapHands' }); }
    if (input.consume('use')) this.use();
  }

  /**
   * Clicking the face of a block with fire in front of it puts the fire out
   * instead of mining (vanilla). Returns true when it did.
   */
  private punchFire(t: RayHit): boolean {
    const n = FACE_NORMALS[t.face];
    if (!n) return false;
    const fx = t.x + n[0], fy = t.y + n[1], fz = t.z + n[2];
    if (FIRE_AGE[this.ctx.world.getBlock(fx, fy, fz)] < 0) return false;
    this.ctx.send({ t: 'extinguish', x: fx, y: fy, z: fz });
    this.ctx.swing();
    if (this.breaking) { this.ctx.send({ t: 'abortBreak' }); this.breaking = null; }
    this.attackCooldown = BREAK_DELAY;
    return true;
  }

  /**
   * Attack strength 0-1 (vanilla getAttackStrengthScale): `a` is added to the
   * tick count (the hand uses 1, the crosshair indicator 0). Its speed is that
   * of what was held at the last tick, as in vanilla (see GameServer.blow).
   */
  attackStrength(a = 0): number {
    return Math.max(0, Math.min(1, (this.attackStrengthTicker + a) / attackStrengthDelay(this.lastHeld, this.ctx.haste?.(), this.ctx.fatigue?.())));
  }

  /** Someone in reach and a weapon slow enough to wait for (vanilla: a delay over 5 ticks) fully recharged. */
  fullHitReady(): boolean {
    return !!this.entityTarget && this.attackStrength(0) >= 1 && attackStrengthDelay(this.held(), this.ctx.haste?.(), this.ctx.fatigue?.()) > 5;
  }

  /**
   * Vanilla Minecraft.startAttack. After a miss nothing happens for 10 ticks
   * unless the button is let go, so fast clicking is never stopped; touch
   * taps have no button to let go and skip it.
   */
  private attackPress(touch = false): void {
    if (this.eating !== null || (this.missTime > 0 && !touch)) return;
    if (this.spearHeld) { this.jab(); return; }
    this.ctx.swing();
    const e = this.entityTarget;
    if (e) {
      // Vanilla Player.attack: the server judges the hit with its own attack-strength clock; both restart now.
      if (this.breaking) { this.ctx.send({ t: 'abortBreak' }); this.breaking = null; }
      this.ctx.send({ t: 'attack', id: e.id });
      this.ctx.attacked?.(e.id, this.attackStrength(0.5));
      this.attackStrengthTicker = 0;
      return;
    }
    const t = this.target;
    if (!t) {
      // A swing at the air: a button held down does nothing for 10 ticks.
      if (this.ctx.mode() !== 'creative' && !touch) this.missTime = 10;
      this.attackStrengthTicker = 0;
      this.ctx.send({ t: 'swing' });
      return;
    }
    if (this.punchFire(t)) return;
    const ticks = this.ticksFor(t.block);
    if (ticks === 0) {
      this.ctx.send({ t: 'breakBlock', x: t.x, y: t.y, z: t.z });
      this.attackCooldown = BREAK_DELAY;
      this.breaking = null;
    } else if (!this.breaking || this.breaking.x !== t.x || this.breaking.y !== t.y || this.breaking.z !== t.z) {
      this.breaking = { x: t.x, y: t.y, z: t.z, progress: 0 };
      this.ctx.send({ t: 'startBreak', x: t.x, y: t.y, z: t.z });
    }
  }

  private get spearHeld(): boolean { const h = this.held(); return !!h && getItem(h)?.use === 'spear'; }
  /** A spear jabs, whatever is in front of it, and breaks no blocks; before the arm has recovered nothing happens (vanilla piercingAttack). */
  private jab(): void {
    if (this.attackStrength(0) < 1) return;
    if (this.breaking) { this.ctx.send({ t: 'abortBreak' }); this.breaking = null; }
    this.ctx.swing();
    this.ctx.send({ t: 'stab' });
    this.attackStrengthTicker = 0;
  }

  /**
   * Right click / tap (vanilla Minecraft.startUseItem): the main hand first -
   * open a menu block, place its block, start eating - and when it has
   * nothing to do here, the other hand.
   */
  private use(clicked = true): void {
    if (this.eating !== null) return;
    this.useCooldown = clicked ? FIRST_REPEAT : PLACE_DELAY;
    this.heldFrames = clicked ? 0 : Infinity;
    if (!this.useHand('main')) this.useHand('off');
  }

  /** Use one hand; true when that did something. */
  private useHand(hand: Hand): boolean {
    const off = hand === 'off' ? { hand } : {};
    const held = this.held(hand);
    if (hand === 'off' && !held) return false;
    let t = this.target;
    const e = this.entityTarget;
    if (e) {
      // Vanilla interactAt/interact first; shears on a sheep shear it. Anything else falls through to using the item.
      // Asked first: the answer may change what is in the hand at once (a bucket fills), which must not be used as well.
      const acts = this.usesOnMob(hand);
      if (hand === 'main') this.ctx.send({ t: 'interact', id: e.id, ...(e.view?.prop ? { h: Math.round(Math.max(0, Math.min(64, e.high ?? 0)) * 256) / 256 } : {}) });
      if (acts && hand === 'main') { this.ctx.swing(); return true; }
    }
    /** Use the item on the block at `at`. */
    const place = (at: RayHit): true => {
      this.ctx.send({ t: 'placeBlock', x: at.x, y: at.y, z: at.z, face: at.face, height: Math.round(Math.max(0, Math.min(1, at.at[1])) * 256) / 256, ...(IS_SHELF[at.block] || stOf(at.block, 'books') ? { across: Math.max(0, Math.min(1, acrossOf(at.face, at.at[0], at.at[2]))) } : {}), ...off });
      this.ctx.swing(hand);
      return true;
    };
    /** Use the item along the look direction (or, for armor, on oneself). */
    const useItem = (along: boolean, swings = true): boolean => {
      if (along && !this.lastRay) return false;
      const [, , , dx, dy, dz] = along ? this.lastRay! : [0, 0, 0, 0, 0, -1];
      this.ctx.send({ t: 'useItem', yaw: Math.atan2(-dx, -dz), pitch: Math.asin(Math.max(-1, Math.min(1, dy))), ...off });
      if (swings) this.ctx.swing(hand);
      return true;
    };
    if (t && this.targetHasMenu(hand)) return place(t);
    // Rockets: in the air they push whoever glides, otherwise they are set off on a block.
    if (held === ROCKET) return this.ctx.gliding?.() ? useItem(true) : !!t && place(t);
    if (held && this.toolOfGame(held)) return useItem(true);
    // An eye fills a frame, and everywhere else is thrown (vanilla EnderEyeItem.use: not at a frame that has one).
    if (held === 'blockbound:ender_eye') return !!t && itemWorks(t.block, held) ? place(t) : !(t && stOf(t.block, 'frame')) && useItem(true);
    // An axe strips the log rather than raising the shield, unless there is a shield to raise (vanilla AxeItem.playerHasBlockingItemUseIntent).
    if (t && itemWorks(t.block, held) && held !== 'blockbound:water_bucket' && !(axeWorks(t.block) && hand === 'main' && this.held('off') === 'blockbound:shield' && !this.ctx.sneaking?.())) return place(t);
    // A carrot or potato on the top of farmland is planted, not eaten (vanilla ItemNameBlockItem.useOn comes first).
    if (t && this.plantsOnTarget(hand)) return place(t);
    // A loaded crossbow shoots at once (and is drawn back again if the button stays down).
    if (this.loadedHeld(hand)) return useItem(true, false);
    if (this.canEatHeld(hand) || this.canDrawHeld(hand) || this.canHurlHeld(hand) || this.canBlockHeld(hand) || this.canHoldHeld(hand)) {
      this.eating = 0;
      this.usingHand = hand;
      this.ctx.send({ t: 'startUse', ...off });
      return true;
    }
    const use = held ? getItem(held)?.use : null;
    // Armor goes on (or swaps with what is worn) from the hand (vanilla Equipable.swapWithEquipmentSlot).
    if (use === 'equip' || use === 'write' || use === 'read') return useItem(false);
    // Dangled before a strider that is ridden, it hurries it on (the server knows whether one is).
    if (use === 'lure' && this.ctx.riding?.()) return useItem(false);
    // Eggs are thrown along the look direction (vanilla EggItem.use), whatever is targeted.
    // Buckets are used along it too; the server traces the ray (fluid sources included).
    if (use === 'throw' || use === 'map' || use === 'bucket' || use === 'fish' || use === 'craft') return useItem(true);
    // A minecart goes onto a rail only.
    if (use === 'cart' && this.lastRay) { const [ex, ey, ez, dx, dy, dz] = this.lastRay, w = raycast(this.ctx.world, ex, ey, ez, dx, dy, dz, reachFor(this.ctx.mode())); return !!w && IS_RAIL[w.block] === 1 && useItem(true); }
    // An empty bottle is filled at any water it is dipped in.
    if (use === 'bottle' && this.lastRay) {
      const [ex, ey, ez, dx, dy, dz] = this.lastRay;
      const w = raycast(this.ctx.world, ex, ey, ez, dx, dy, dz, reachFor(this.ctx.mode()), true);
      return !!w && isWater(w.block) && useItem(true);
    }
    // Lily pads and frogspawn target the water surface (vanilla uses a fluid-aware ray for them).
    if ((held === 'blockbound:lily_pad' || held === 'blockbound:frogspawn') && this.lastRay) {
      const [ex, ey, ez, dx, dy, dz] = this.lastRay;
      const w = raycast(this.ctx.world, ex, ey, ez, dx, dy, dz, reachFor(this.ctx.mode()), true);
      if (w && isWater(w.block) && (!t || w.distance < t.distance)) t = w;
    }
    if (!t || !this.selectedPlacesBlock(hand)) return false;
    return place(t);
  }

  /** Is the held item a crop's seed (wheat seeds, a carrot, a potato) aimed at the top of farmland? */
  private plantsOnTarget(hand: Hand): boolean {
    const t = this.target, h = this.held(hand);
    const block = h ? getItem(h)?.block ?? null : null;
    return !!t && block !== null && CROP_KIND[block] > 0 && t.face === 2 && FARMLAND_MOISTURE[t.block] >= 0;
  }

  /** The server finished (or refused) eating. */
  useFinished(): void {
    this.eating = null;
    this.useCooldown = PLACE_DELAY;
  }

  /**
   * Held actions, advanced at 20 ticks per second. A button whose click is
   * still waiting for `frame` is not held yet: else one click would count
   * twice, for the tick and for itself.
   */
  tick(input: InputState): void {
    const busy = !!this.ctx.busy?.(), attack = input.attack && !busy && !input.waiting?.('attack'), use = input.use && !busy && !input.waiting?.('use');
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (!input.attack) this.missTime = 0; // vanilla continueAttack: a click of its own is never held up
    else if (this.missTime > 0) this.missTime--;
    // Vanilla Player.tick: the ticker counts up and restarts when a different item is taken in hand.
    this.attackStrengthTicker++;
    const held = this.held();
    if (held !== this.lastHeld) { this.attackStrengthTicker = 0; this.lastHeld = held; }
    if (this.eating !== null) {
      // Eating continues while "use" is held; letting go cancels it.
      if (!input.use) { this.ctx.send({ t: 'stopUse' }); this.eating = null; }
      else this.eating++;
    }
    if (attack && this.eating === null && this.spearHeld) this.jab();
    else if (attack && this.eating === null && this.missTime <= 0) {
      const t = this.target;
      if (!t) {
        if (this.breaking) { this.ctx.send({ t: 'abortBreak' }); this.breaking = null; }
      } else if (this.attackCooldown === 0 && !this.punchFire(t)) {
        const ticks = this.ticksFor(t.block);
        if (!Number.isFinite(ticks)) {
          this.breaking = null;
        } else if (ticks === 0) {
          this.ctx.send({ t: 'breakBlock', x: t.x, y: t.y, z: t.z });
          this.ctx.swing();
          this.attackCooldown = BREAK_DELAY;
          this.breaking = null;
        } else {
          const b = this.breaking;
          if (!b || b.x !== t.x || b.y !== t.y || b.z !== t.z) {
            this.breaking = { x: t.x, y: t.y, z: t.z, progress: 0 };
            this.ctx.send({ t: 'startBreak', x: t.x, y: t.y, z: t.z });
          }
          // Conditions (tool, ground, water) are re-evaluated every tick, like vanilla.
          this.breaking!.progress += 1 / ticks;
          this.ctx.swing();
          this.ctx.hit?.(t.x, t.y, t.z, t.block, t.face);
          if (this.breaking!.progress >= 1) {
            this.ctx.send({ t: 'breakBlock', x: t.x, y: t.y, z: t.z });
            this.breaking = null;
            this.attackCooldown = BREAK_DELAY;
          }
        }
      }
    } else if (this.breaking) {
      this.ctx.send({ t: 'abortBreak' });
      this.breaking = null;
    }
    if (use && this.eating === null) {
      if (this.useCooldown > 0) this.useCooldown--;
      if (this.useCooldown === 0 && this.heldFrames >= HELD_FRAMES) this.use(false);
    } else if (!input.use) this.useCooldown = 0;
  }

  reset(): void {
    if (this.eating !== null) this.ctx.send({ t: 'stopUse' });
    this.eating = null;
    this.breaking = null;
    this.attackCooldown = 0;
    this.useCooldown = 0;
  }
}
