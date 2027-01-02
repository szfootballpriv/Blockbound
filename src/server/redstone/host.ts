import { leafReading } from '../../inventory/books';
import { STEP, frameSignal, isFrame } from '../../mobs/props';
import { heartSignal } from '../newcomers';
import * as B from '../../world/blocks';
import { BLOCKS, SHAPE_STATE, type Way } from '../../world/blocks';
import { STATUE_POSES } from '../../world/copperBlocks';
import { BUTTON, DX, DZ, KIND, wayOf } from '../../world/signals';
import { skyDarken, timeOfDay } from '../../world/daytime';
import { discOf } from '../../inventory/discs';
import { PLAYER_WIDTH, poseHeight } from '../../player/physics';
import type { SoundName } from '../../audio/names';
import type { GameServer } from '../GameServer';
import { openPot } from '../blockEntities';
import { crafterFull } from '../restUses';
import type { ChestMenu } from '../menus';
import type { Pushed, RedstoneHost, Weight } from './engine';
import { canSurvive } from '../../world/rules';
import { fullness } from '../../inventory/fullness';
import { IS_RAIL, railOf } from '../../world/rails';
import type { Mob } from '../mobs/Mob';

/** What a comparator reads from each disc (vanilla's jukebox songs). */
const DISC_OUTPUT: Record<string, number> = { music_disc_pigstep: 13, music_disc_tears: 10, music_disc_lava_chicken: 9, music_disc_13: 1, music_disc_cat: 2, music_disc_otherside: 14, music_disc_relic: 14, music_disc_5: 15, music_disc_precipice: 13, music_disc_creator: 12, music_disc_creator_music_box: 11, music_disc_bounce: 3, music_disc_flurry: 4 };

/** vanilla: what a note block plays by what it stands on. */
export type Instrument = { sound: SoundName; tuned: boolean };
const PLAYS: Record<string, string> = {};
for (const b of BLOCKS) {
  const n = b.name.slice(11);
  PLAYS[b.id] = n === 'gold_block' ? 'bell' : n === 'clay' ? 'flute' : n === 'packed_ice' ? 'chime' : /_wool$|^wool/.test(n) ? 'guitar' : /^bone_block/.test(n) ? 'xylophone' : n === 'iron_block' ? 'iron_xylophone' : n === 'soul_sand' ? 'cow_bell'
    : n === 'pumpkin' ? 'didgeridoo' : n === 'emerald_block' ? 'bit' : /^hay_block/.test(n) ? 'banjo' : n === 'glowstone' ? 'pling' : /^copper_block|cut_copper/.test(n) ? 'trumpet'
      : /^(sand|red_sand|gravel)$|concrete_powder$/.test(n) ? 'snare' : /glass|^sea_lantern|^beacon/.test(n) ? 'hat'
        : b.solid && b.tool === 'pickaxe' && !/^(iron|gold|diamond|lapis|redstone|netherite|raw)_|anvil|hopper|cauldron|rail|chain|lantern|bars|piston|spawner|brewing|shulker|hanging/.test(n) ? 'basedrum'
          : n === 'bedrock' || n === 'obsidian' ? 'basedrum' : b.tool === 'axe' && !/pumpkin|melon|mushroom|jack_o|cocoa|vine|_bed$/.test(n) ? 'bass' : 'harp';
}
/** A head on a note block has a voice of its own. */
const VOICES: readonly [RegExp, SoundName][] = [[/^wither_skeleton/, 'entity.wither_skeleton.ambient'], [/^skeleton/, 'entity.skeleton.ambient'], [/^zombie/, 'entity.zombie.ambient'], [/^piglin/, 'entity.piglin.ambient'], [/^creeper/, 'entity.creeper.primed'], [/^dragon/, 'entity.ender_dragon.ambient']];

/** The game's side of redstone: what it hears, sees and sets off. */
export function redstoneHost(s: GameServer): RedstoneHost {
  const w = s.world;
  return {
    rand: s.rand,
    weights: () => weightsOf(s),
    sound: (name, x, y, z, volume, pitch) => s.sound(name, x, y, z, volume, pitch),
    fx: (kind, x, y, z, block) => { if (kind === 'fizz') { s.fxAt('fizz', x, y, z); s.sound('block.redstone_torch.burnout', x, y, z, 0.5, 2.6 + (s.rand() - s.rand()) * 0.8); } else s.fx(kind, x, y, z, block); },
    output: (x, y, z, id, side) => reading(s, x, y, z, id, side),
    framed: (x, y, z, d) => {
      let found: Mob | null = null, n = 0;
      for (const m of s.mobs.touching(x, y, z, x + 1, y + 1, z + 1)) if (isFrame(m.type) && m.prop && STEP[m.prop.face!][0] === DX[d] && STEP[m.prop.face!][1] === 0 && STEP[m.prop.face!][2] === DZ[d]) { found = m; n++; }
      return found && n === 1 ? frameSignal(found.prop!) : 0;
    },
    gives: (x, y, z, id) => {
      if (B.CHEST_STATE[id]) { let n = 0; for (const p of s.players.values()) if (p.gameMode !== 'spectator' && p.menu?.kind === 'chest' && (p.menu as ChestMenu).shows(x, y, z)) n++; return Math.min(15, n); }
      const k = s.blockEntities.keptAt(x, y, z);
      return k?.data.kind === 'jukebox' && k.data.disc && k.since >= 0 ? 15 : 0;
    },
    time: () => s.sim.time.game,
    skyDarken: () => Math.floor(skyDarken(timeOfDay(s.sim.time.day), s.sim.weather.raining ? 1 : 0, s.sim.weather.thundering ? 1 : 0)),
    sunAngle: () => timeOfDay(s.sim.time.day) * Math.PI * 2,
    note: (x, y, z, note) => {
      s.mobs.heardNote(x, y, z);
      const above = BLOCKS[w.getBlock(x, y + 1, z)].name.slice(11), voice = /(_skull|_head)/.test(above) ? VOICES.find(([rx]) => rx.test(above)) : undefined;
      if (voice) { s.sound(voice[1], x + 0.5, y + 0.5, z + 0.5, 3); return; }
      const plays = PLAYS[w.getBlockOr(x, y - 1, z, 0)], drum = plays === 'basedrum' || plays === 'snare' || plays === 'hat';
      s.sound(`block.note_block.${plays}` as SoundName, x + 0.5, y + 0.5, z + 0.5, 3, drum ? 1 : 2 ** ((note - 12) / 12));
      s.fxAt('note', x + 0.5, y + 1.2, z + 0.5, note);
    },
    prime: (x, y, z) => s.lightTnt(x, y, z),
    damp: () => !s.gamerules.get('tnt_explodes'),
    dispense: (x, y, z, id) => s.dispensers.fire(x, y, z, id),
    craft: (x, y, z, id) => s.uses.rest.craft(x, y, z, id),
    wreck: (x, y, z) => s.wreck(x, y, z),
    quietly: (cells, f) => s.quietly(cells, f),
    holds: (x, y, z, id) => canSurvive(s.sim.reader, x, y, z, id),
    moving: (all) => s.setOff(all),
    bodies: () => bodiesOf(s),
  };
}

/** Whoever and whatever has weight (bats and spectators do not count: vanilla isIgnoringBlockTriggers). */
function* weightsOf(s: GameServer): Iterable<Weight> {
  for (const p of s.players.values()) if (!p.stats.dead && p.gameMode !== 'spectator' && !p.unsettled) yield { x: p.x, y: p.y, z: p.z, width: PLAYER_WIDTH, height: poseHeight(p.sneaking, p.prone), sneaking: p.sneaking };
  for (const m of s.mobs.mobs.values()) if (m.alive && m.type !== 'bat' && !(m.prop && (m.type === 'armor_stand' ? m.prop.unseen || m.prop.stand!.spot : m.type !== 'cushion'))) yield m.lifeless && m.type !== 'armor_stand' ? { x: m.x, y: m.y, z: m.z, width: m.width, height: m.height, thing: true, ...(m.cart ? { cart: m } : {}) } : m;
  const e = s.entities;
  for (const i of e.items.values()) yield { x: i.x, y: i.y, z: i.z, width: 0.25, height: 0.25, thing: true };
  for (const o of e.orbs.values()) yield { x: o.x, y: o.y, z: o.z, width: 0.5, height: 0.5, thing: true };
  for (const f of e.falling.values()) yield { x: f.x, y: f.y, z: f.z, width: 0.98, height: 0.98, thing: true };
  for (const a of e.arrows.values()) yield { x: a.x, y: a.y, z: a.z, width: 0.5, height: 0.5, thing: true, arrow: true };
  for (const t of e.thrown.values()) yield { x: t.x, y: t.y, z: t.z, width: 0.25, height: 0.25, thing: true };
}

/** Whatever a piston can push, as it is on the server. (Players are pushed by their own game: it says where they are.) */
function* bodiesOf(s: GameServer): Iterable<Pushed> {
  for (const m of s.mobs.mobs.values()) if (!m.removed && !m.vehicle && !(m.prop && m.type !== 'cushion' && (m.type !== 'armor_stand' || m.prop.stand!.spot))) yield { at: m, half: m.width / 2, height: m.height };
  const e = s.entities;
  for (const i of e.items.values()) yield { at: i, half: 0.125, height: 0.25 };
  for (const o of e.orbs.values()) yield { at: o, half: 0.25, height: 0.5 };
  for (const f of e.falling.values()) yield { at: f, half: 0.49, height: 0.98 };
}

/** What a comparator reads from a block (vanilla getAnalogOutputSignal). */
export function reading(s: GameServer, x: number, y: number, z: number, id: number, side: number): number {
  const be = s.blockEntities, menu = BLOCKS[id].menu;
  if (B.CHEST_STATE[id]) { const parts = s.chestParts(x, y, z); return parts ? fullness(parts.flatMap((c) => c.items)) : 0; }
  if (B.IS_BARREL[id]) return fullness(be.chestAt(x, y, z)!.items);
  if (menu === 'dispenser' || menu === 'hopper' || menu === 'shulker') return fullness(be.chestAt(x, y, z)!.items);
  if (menu === 'furnace') return fullness(be.furnaceAt(x, y, z)?.items ?? []);
  if (B.STAND_BOTTLES[id] >= 0) return fullness(be.standAt(x, y, z)!.items);
  if (B.CAULDRON_LEVEL[id] >= 0) return B.CAULDRON_LEVEL[id];
  if (B.COMPOST_LEVEL[id] >= 0) return B.COMPOST_LEVEL[id];
  if (B.HIVE_STATE[id]) return B.HIVE_STATE[id]!.honey;
  if (B.ANCHOR_CHARGE[id] >= 0) return Math.floor(15 * B.ANCHOR_CHARGE[id] / 4);
  if (IS_RAIL[id]) { const c = railOf(id)!.powered ? s.redstone.cartOn(x, y, z) as Mob | null : null; return !c ? 0 : c.hold ? fullness(c.hold.items) : c.cart!.out; }
  if (menu === 'command') return Math.min(15, be.commandAt(x, y, z)!.wins);
  const bulb = B.stOf(id, 'bulb');
  if (bulb) return bulb.lit ? 15 : 0;
  if (B.stOf(id, 'frame')) return B.stOf(id, 'frame')!.eye ? 15 : 0;
  const statue = B.stOf(id, 'statue');
  if (statue) return STATUE_POSES.indexOf(statue.pose) + 1;
  if (B.stOf(id, 'heart')) return heartSignal(s, x, y, z);
  const st = B.ST_STATE[id];
  if (st?.kind === 'cake') return 14 - 2 * st.bites;
  if (st?.kind === 'candle_cake') return 14;
  if (st?.kind === 'full_cauldron') return st.level;
  const k = be.keptAt(x, y, z)?.data;
  if (k?.kind === 'books') return k.last + 1;
  if (k?.kind === 'lectern') return leafReading(k);
  if (k?.kind === 'crafter') return crafterFull(k);
  if (k?.kind === 'sculk') return k.heard;
  if (k?.kind === 'pot') { openPot(k); return fullness([k.item]); }
  if (k?.kind === 'jukebox') return k.disc ? DISC_OUTPUT[k.disc.item.slice(11)] ?? (discOf(k.disc.item) ? 15 : 0) : 0;
  // (Of a shelf only from behind: which of its places are taken.)
  if (k?.kind === 'shelf') return side !== (wayOf(BLOCKS[id].facing as Way) ^ 1) ? 0 : k.items.reduce((n, it, i) => n | (it ? 1 << i : 0), 0);
  return 0;
}

/** Can someone who opens doors by hand open the one here? */
export const byHand = (id: number): boolean => B.DOOR_STATE[id] ? B.DOOR_STATE[id]!.kind !== 'iron' : KIND[id] === BUTTON || (SHAPE_STATE[id] as { base?: string } | undefined)?.base !== 'iron';
