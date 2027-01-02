import type { WorldKind } from '../world/gen/variants';
import type { ClientMessage, Difficulty, GameMode, ServerMessage } from '../game/protocol';
import type { Reach } from '../commands/names';
import type { MatchSetup } from '../pvp/kit';
import type { MccView } from '../mcc/view';
import type { TeamId } from '../mcc/games';
import { BLOCKS } from '../world/blocks';

/**
 * What goes over the WebSocket between a browser and the server process, on
 * top of the game's own messages (game/protocol.ts). Text frames are JSON of
 * the shapes below; binary frames start with one of the FRAME_* bytes.
 */
export const PROTOCOL_VERSION = 9;
export const FRAME_CHUNK = 1;
export const FRAME_MOVES = 2;
/** One player's step: which of their own ticks it was (32 bits), then where they are, packed as other moves. */
export const FRAME_STEP = 3;

/** Blocks travel as numbers, so both ends must number them alike: a fingerprint of the list of blocks. */
export function registryHash(): number {
  let h = 0x811c9dc5;
  for (const b of BLOCKS) for (const c of `${b.name};`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

export const LIMITS = {
  username: { min: 3, max: 16 }, tag: { min: 1, max: 20 }, password: { min: 8, max: 128 }, bio: 160,
  serverName: { min: 3, max: 32 }, serverDescription: 200, serverPassword: 64, worldName: 32,
  capacity: { min: 2, max: 20, usual: 8 },
  view: { min: 2, max: 13 },
  chat: 256, reason: 200,
  servers: 3, worlds: 5, friends: 200, party: 8,
  /** Messages kept of each pair of friends. */
  talk: 200,
} as const;

/** Colours to tell players apart by: their shirt. */
export const SHIRTS = ['teal', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white', 'grey', 'black', 'brown'] as const;
export type Shirt = (typeof SHIRTS)[number];
export const HAIRS = ['brown', 'black', 'blond', 'red', 'grey', 'white'] as const;
export type Hair = (typeof HAIRS)[number];
export const SKINS = ['light', 'fair', 'tan', 'brown', 'dark'] as const;
export type SkinTone = (typeof SKINS)[number];
export interface Outfit { shirt: Shirt; hair: Hair; skin: SkinTone; own?: OwnSkin }
/** A skin of one's own over all that: what it is asked for by (null: none), and when it was put on. */
export interface OwnSkin { id: string | null; at: number }
export const DEFAULT_OUTFIT: Outfit = { shirt: 'teal', hair: 'brown', skin: 'tan' };

/** What others may see of an account. */
export interface PublicProfile {
  username: string;
  tag: string;
  bio: string;
  outfit: Outfit;
  created: number;
  /** Missing when its owner keeps it to themselves. */
  lastPlayed?: number;
  stats?: PlayerTotals;
}

export interface PlayerTotals { playSeconds: number; joins: number; deaths: number; playerKills: number; mobKills: number; blocksBroken: number; blocksPlaced: number }
export const noTotals = (): PlayerTotals => ({ playSeconds: 0, joins: 0, deaths: 0, playerKills: 0, mobKills: 0, blocksBroken: 0, blocksPlaced: 0 });

/** Who may do what to a player: everyone, friends, or nobody. */
export type Audience = 'everyone' | 'friends' | 'nobody';
export interface Privacy {
  /** Who sees statistics and when they last played. */
  profile: Audience;
  /** Who sees which server they are on, and may follow. */
  presence: Audience;
  /** Who may send private messages and invitations. */
  messages: Audience;
}
export const DEFAULT_PRIVACY: Privacy = { profile: 'friends', presence: 'friends', messages: 'friends' };

/** One's own account. */
export interface OwnProfile extends PublicProfile { privacy: Privacy; filter: boolean }

export type Visibility = 'public' | 'private';
export type Role = 'owner' | 'admin' | 'member';
/** running: players can walk in; asleep: starts when someone joins; stopped: by its owner. */
export type ServerState = 'running' | 'asleep' | 'stopped';

/**
 * arena: fights with even kits, in an arena that is never saved. lifesteal:
 * survival where a kill takes a heart from the dead and gives it to the
 * killer. hardcore: survival on Hard with one life. mcc: a lobby and the
 * seven minigames, with a world that is never saved.
 */
export const SERVER_MODES = ['survival', 'lifesteal', 'hardcore', 'creative', 'arena', 'mcc'] as const;
/** Hearts on a lifesteal server: to begin with, and at most. */
export const HEARTS = 10, MAX_HEARTS = 20;
/** How long a hit between players keeps both of them from leaving, in seconds. */
export const COMBAT_SECONDS = 15;
/** Where elytra are not allowed in combat: for how long after it they stay shut. */
export const WINGS_SECONDS = 30;
/** How far from the middle a border can lie. */
export const BORDER = { min: 16, max: 1_000_000 } as const;
/** The most a mace limit can be. */
export const MOST_MACES = 999;
export type ServerMode = (typeof SERVER_MODES)[number];
export interface ServerRules {
  mode: ServerMode;
  difficulty: Difficulty;
  pvp: boolean;
  /** Items stay with the dead (vanilla keepInventory). */
  keepInventory: boolean;
  /** Nobody gets farther than this from the middle of the world, east, south, west or north, in any dimension or at any height. */
  border?: number;
  /** Whoever leaves within COMBAT_SECONDS of a fight with a player dies there. */
  combatLog?: boolean;
  /** False: nobody glides on an elytra in combat with a player, nor for WINGS_SECONDS after it. */
  elytraCombat?: boolean;
  /** After so many maces are crafted, no more can be (not there: as many as anyone likes). */
  maces?: number;
  /** Who may use a command, where the owner wants it another way than it comes. */
  commands?: Partial<Record<string, Reach>>;
  /** Off: command blocks do nothing here, and nobody may place or change one. */
  commandBlocks?: boolean;
  /** Arena servers: the arena and the kit. */
  arena?: MatchSetup;
}

export interface ServerInfo {
  id: string;
  name: string;
  description: string;
  owner: string;
  visibility: Visibility;
  password: boolean;
  online: number;
  capacity: number;
  world: string;
  rules: ServerRules;
  state: ServerState;
  created: number;
  /** Your part in it, if any. */
  role?: Role;
  /** When you were last on it. */
  visited?: number;
  /** Who is on, told only to its members. */
  players?: string[];
}

export interface WorldInfo { id: string; name: string; seed: string; /** Anything but the usual world (world/gen/variants.ts). */ kind?: WorldKind; created: number; lastPlayed: number; chunks: number; usedBy: string | null }
export interface MemberInfo { username: string; tag: string; role: Role | 'guest' | 'invited' | 'banned'; online: boolean; until?: number; reason?: string; muted?: boolean }

export interface FriendInfo { username: string; tag: string; online: boolean; status: 'friend' | 'asks' | 'asked'; lastPlayed?: number; server?: { id: string; name: string } }
export interface PartyInfo { leader: string; members: { username: string; tag: string; online: boolean; server?: { id: string; name: string } }[]; invited: string[] }
export interface InviteInfo { id: string; from: string; fromTag: string; kind: 'server' | 'party'; server?: { id: string; name: string }; at: number }
/** `unread`: by friend, how many of their messages have not been looked at. */
export interface SocialState { friends: FriendInfo[]; blocked: string[]; party: PartyInfo | null; invites: InviteInfo[]; unread?: Record<string, number> }
/** One message between friends. */
export interface TalkLine { id: string; mine: boolean; text: string; at: number }

/** What joining a server gives the client. */
export interface JoinInfo {
  playerId: string;
  server: ServerInfo;
  /** The dimension they are in. */
  dimension: string;
  x: number; y: number; z: number; yaw: number; pitch: number;
  mode: GameMode;
  /** Chunks each way that will be sent. */
  view: number;
  /** The most this host sends to anybody. */
  farthest: number;
  /** Where the player is dead and has yet to respawn. */
  dead: boolean;
}

export interface ArenaSide { id: string; name: string; health: number; absorption: number; score: number }
export interface ArenaView { a: ArenaSide; b: ArenaSide; phase: 'countdown' | 'fight' | 'over' | 'done'; round: number; rounds: number; ticks: number | null; winner: string | null; message: string; waiting: string[] }

/** `team`: one's own side in a match of the minigames, bots included. */
export type ChatScope = 'server' | 'party' | 'private' | 'team';
/** Things the server tells without being asked. */
export type Notice =
  | { n: 'chat'; scope: ChatScope; id: number; from: string; tag: string; text: string; to?: string; role?: Role; team?: TeamId; bot?: true; /** It can be answered with yes or no. */ asks?: true }
  | { n: 'system'; text: string; kind?: 'join' | 'leave' | 'death' | 'info' | 'warn' }
  | { n: 'social'; state: SocialState }
  | { n: 'invite'; invite: InviteInfo }
  /** You are no longer on the server you were on. */
  | { n: 'left'; reason: 'kicked' | 'banned' | 'stopped' | 'elsewhere' | 'error' | 'restart' | 'shutdown'; text: string; again?: boolean }
  | { n: 'role'; role: Role }
  | { n: 'rules'; rules: ServerRules }
  /** In a fight with a player: seconds until they may leave without dying for it (0: from now on). */
  | { n: 'combat'; seconds: number; foe?: string }
  /** No elytra for so long because of a fight (0: they open again). */
  | { n: 'wings'; seconds: number }
  /** The minigames, as this player sees them. */
  | { n: 'mcc'; view: MccView }
  /** How the fight in the arena stands; null when there is none. */
  | { n: 'match'; view: ArenaView | null }
  | { n: 'who'; players: { username: string; tag: string; role: Role; ping: number }[] };

export type ErrorCode = 'auth' | 'taken' | 'bad' | 'denied' | 'missing' | 'full' | 'password' | 'banned' | 'stopped' | 'slow' | 'limit' | 'version' | 'busy' | 'error';
export interface Request { r: number; op: string; d?: unknown }
export type Reply = { r: number; ok: true; d?: unknown } | { r: number; e: ErrorCode; msg: string };

/** A batch of what the player does. */
export interface ClientFrame { m: ClientMessage[] }
/** What only the network needs to say: the world as it changes, and how far the player's own actions were heard. */
export type NetMessage =
  /** [x, y, z, block number, ...] */
  | { t: 'blocks'; d: number[] }
  /** Chunks no longer kept up to date: [cx, cz, ...] */
  | { t: 'unload'; d: number[] }
  /** So many of the messages in COUNTED have been dealt with. */
  | { t: 'ack'; n: number };
/** What a player is told, in order; `k` is the server's tick. */
export interface ServerFrame { k: number; m: (ServerMessage | NetMessage)[] }
/**
 * What a client shows at once and the server confirms after: both count
 * these. The server says how many it has dealt with (`ack`), and with every
 * inventory and menu after how many of them it looked like that.
 */
export const COUNTED: ReadonlySet<ClientMessage['t']> = new Set<ClientMessage['t']>([
  'breakBlock', 'placeBlock', 'useItem', 'selectSlot', 'swapHands', 'extinguish', 'pickBlock', 'pickEntity', 'drop', 'startUse', 'stopUse', 'interact',
  'openInventory', 'closeInventory', 'inventoryClick', 'inventoryKey', 'bundlePick', 'menuButton', 'placeRecipe', 'creativeSetSlot', 'creativeSetCursor', 'anvilName',
]);
/** One of those that could not be read counts as well: nothing came of it. */
export interface Unread { t: 'unread' }
/** Positions are sent every so many ticks (vanilla tells of players every 2nd and of most mobs every 3rd). */
export const MOVE_TICKS = 2;

/** Close codes of the socket the client treats in its own way. */
export const CLOSE_REPLACED = 4001, CLOSE_FLOOD = 4002, CLOSE_SHUTDOWN = 4003;
