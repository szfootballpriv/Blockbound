import type { BotLevel } from '../pvp/kit';

/**
 * What sets the four levels apart: how soon the bot notices, how well it
 * aims and judges distance, and which of a good player's habits it has and
 * how reliably. Nothing here touches health, damage, reach, speed or
 * cooldowns: those are the game's, and the same for everyone.
 */
export interface Skill {
  /** Ticks before something seen is acted on (a quick human: 4, 200 ms). */
  reaction: number;
  /** How well the rival's movement is read ahead over that delay, 0-1. */
  foresight: number;
  /** Fastest turn of the view, in degrees a tick, and how much of the way it goes each tick. */
  turn: number;
  settle: number;
  /** Size of the aim's slow wander, in degrees. */
  wander: number;
  /** Attack strength it waits for before hitting (1 = always a full hit), and how often it hits early. */
  patience: number;
  impatience: number;
  /** Judges its reach this far short of the true three blocks. */
  reachShort: number;
  /** Extra ticks between lining up a hit and clicking. */
  clickDelay: number;
  /** Ticks between second thoughts about tactics. */
  think: number;
  /** Chances of doing the right thing when it is called for. */
  strafe: number;
  sprintHit: number;
  wTap: number;
  sTap: number;
  crit: number;
  jumpReset: number;
  dodge: number;
  shield: number;
  /** Notices that a rival's axe makes a raised shield a liability. */
  axeWary: number;
  /** Ticks the rival's shield must stay up before the axe comes out (Infinity: never thinks of it). */
  axeSwap: number;
  /** Chance of charging with a spear when there is room for it. */
  spear: number;
  /** Chance of going up on a wind charge to come down with a mace, when there is room for it. */
  mace: number;
  /** Chance of thinking of an ender pearl when there is a use for it: to catch up, to get away, out of a web. */
  pearls: number;
  /** Chance of changing weapons in the very moment of a blow, so that one's speed and damage go with the other's enchantments. */
  swap: number;
  /** Eats at or below this much health, and wants this much room for it. */
  healAt: number;
  healRoom: number;
  /** Tops up on golden apples before trouble starts. */
  prepares: boolean;
  bow: number;
  /** Ticks a bow is drawn before loosing. */
  draw: number;
  /** Chance at each opportunity to use a web, lava, water, flint or a snowball well. */
  tricks: number;
  /** Chance of thinking of a potion when there is a use for it. */
  potions: number;
  /** Minds what lies behind itself and behind the rival (lava, fire, webs), and keeps low when out of sight. */
  footwork: number;
  /** Steps out of the way of what it sees flying at it. */
  sidestep: number;
}

export const SKILLS: Record<BotLevel, Skill> = {
  easy: {
    reaction: 10, foresight: 0.1, turn: 11, settle: 0.24, wander: 6.5, patience: 0.75, impatience: 0.35, reachShort: 0.75, clickDelay: 4, think: 14,
    strafe: 0.15, sprintHit: 0.35, wTap: 0, sTap: 0, crit: 0.12, jumpReset: 0, dodge: 0, shield: 0.12, axeWary: 0, axeSwap: Infinity, spear: 0.2, mace: 0.12, pearls: 0.12, swap: 0,
    healAt: 6, healRoom: 2.5, prepares: false, bow: 0.4, draw: 14, tricks: 0.1, potions: 0.3, footwork: 0, sidestep: 0,
  },
  normal: {
    reaction: 7, foresight: 0.5, turn: 20, settle: 0.38, wander: 3.2, patience: 0.9, impatience: 0.12, reachShort: 0.35, clickDelay: 2, think: 9,
    strafe: 0.55, sprintHit: 0.7, wTap: 0.35, sTap: 0.15, crit: 0.65, jumpReset: 0.1, dodge: 0.2, shield: 0.4, axeWary: 0.4, axeSwap: 30, spear: 0.55, mace: 0.4, pearls: 0.45, swap: 0.08,
    healAt: 8, healRoom: 4, prepares: false, bow: 0.65, draw: 18, tricks: 0.35, potions: 0.65, footwork: 0.25, sidestep: 0.15,
  },
  hard: {
    reaction: 5, foresight: 0.8, turn: 32, settle: 0.52, wander: 1.6, patience: 0.96, impatience: 0.03, reachShort: 0.14, clickDelay: 1, think: 6,
    strafe: 0.85, sprintHit: 0.92, wTap: 0.75, sTap: 0.5, crit: 0.85, jumpReset: 0.35, dodge: 0.55, shield: 0.7, axeWary: 0.8, axeSwap: 12, spear: 0.8, mace: 0.7, pearls: 0.75, swap: 0.5,
    healAt: 10, healRoom: 5, prepares: true, bow: 0.85, draw: 20, tricks: 0.65, potions: 0.9, footwork: 0.65, sidestep: 0.5,
  },
  expert: {
    reaction: 4, foresight: 0.95, turn: 42, settle: 0.62, wander: 0.8, patience: 1, impatience: 0, reachShort: 0.05, clickDelay: 0, think: 4,
    strafe: 1, sprintHit: 1, wTap: 0.96, sTap: 0.85, crit: 0.97, jumpReset: 0.65, dodge: 0.85, shield: 0.92, axeWary: 1, axeSwap: 5, spear: 0.95, mace: 0.92, pearls: 0.95, swap: 0.9,
    healAt: 11, healRoom: 5.5, prepares: true, bow: 0.95, draw: 20, tricks: 0.9, potions: 1, footwork: 0.95, sidestep: 0.85,
  },
};
