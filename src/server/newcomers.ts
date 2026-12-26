import './mobs/manager'; // (first: the creatures' goals need one another in that order)
import { saveEffects } from '../mobs/effects';
import type { GameServer } from './GameServer';
import type { MobHost } from './mobs/manager';
import type { Mob } from './mobs/Mob';
import * as B from '../world/blocks';
import { biomeById, isColdAt } from '../world/biomes';
import { STEPS, withFace } from '../world/growths';
import { HEART_REACH } from './mobs/creaking';
import { golemSpot } from './mobs/golem';
import { golemWork } from './copperWork';
import { WITHER_BLAST } from './mobs/wither';
import { wholeOf } from './explosions';
import { lootFor } from '../interaction/breaking';
import { canSurvive } from '../world/rules';

/** What the creatures of Stage 12 need of the server: creepers going off, snowballs, and the hearts that creakings hang on. */
export function newcomerHost(s: GameServer): Pick<MobHost, 'lob' | 'burst' | 'heartStruck' | 'heartBeats' | 'melts' | 'witherWorks' | 'witherRose' | 'golemWork' | 'music' | 'noteBlock' | 'glints'> {
  return {
    lob: (m, p, item, speed, spread) => {
      // vanilla SnowGolem.performRangedAttack: a little over the straight line, the farther the higher.
      const t = s.entities.spawnThrown(item, m.x, m.eyeY - 0.1, m.z), dx = p.x - m.x, dz = p.z - m.z;
      t.owner = m.id;
      t.shoot(dx, p.eyeY - 1.1 - t.y + Math.hypot(dx, dz) * 0.2, dz, speed, spread, () => s.rand());
    },
    burst: (m, power) => {
      s.explode({ x: m.x, y: m.y, z: m.z, power, breaks: s.mobs.griefing, cause: 'explosion', by: m });
      // What was in force on it hangs in the air where it stood (vanilla Creeper.spawnLingeringCloud).
      if (m.effects.size) s.entities.spawnLeft(saveEffects(m.effects), m.x, m.y, m.z);
    },
    heartStruck: (m) => bleed(s, m),
    witherWorks: {
      skull: (m, x, y, z, dx, dy, dz, blue) => {
        const t = s.entities.spawnThrown(blue ? 'blockbound:blue_wither_skull' : 'blockbound:wither_skull', x, y, z), d = Math.hypot(dx, dy, dz) || 1;
        t.fireball = blue ? 'blue' : 'skull';
        t.owner = m.id;
        t.vx = dx / d * 0.1; t.vy = dy / d * 0.1; t.vz = dz / d * 0.1;
      },
      wakes: (m) => {
        s.explode({ x: m.x, y: m.eyeY, z: m.z, power: WITHER_BLAST, breaks: s.mobs.griefing, cause: 'explosion', by: m });
        // vanilla level event 1023: everybody hears it, wherever they are.
        for (const p of s.players.values()) p.send({ t: 'sound', name: 'entity.wither.spawn', x: p.x, y: p.y + 1, z: p.z, volume: 1, pitch: 1 });
      },
      smash: (x, y, z) => {
        const id = s.world.getBlock(x, y, z), { whole, loot } = wholeOf(s, x, y, z, id);
        s.breakFx(x, y, z, id);
        s.clearQuietly(whole);
        for (const st of lootFor(loot, null, () => s.rand(), true)) s.dropBlock(x, y, z, st);
      },
    },
    golemWork: golemWork(s),
    glints: (m, colour) => s.fx('glints', m.x, m.y + m.height / 2, m.z, colour),
    music: (x, y, z, r) => { for (const k of s.blockEntities.kept.values()) if (k.data.kind === 'jukebox' && k.data.disc && k.since >= 0 && (k.x + 0.5 - x) ** 2 + (k.y + 0.5 - y) ** 2 + (k.z + 0.5 - z) ** 2 <= r * r) return true; return false; },
    noteBlock: (x, y, z) => B.RS_STATE[s.world.getBlockOr(x, y, z, 0)]?.kind === 'note',
    witherRose: (x, y, z) => witherRose(s, x, y, z),
    heartBeats: (m) => {
      const h = m.creaking!.heart!;
      if (!s.world.isLoadedAt(h.x, h.z)) return true;
      return B.stOf(s.world.getBlockOr(h.x, h.y, h.z, B.AIR), 'heart')?.state === 'awake' && (m.x - h.x - 0.5) ** 2 + (m.y - h.y) ** 2 + (m.z - h.z - 0.5) ** 2 <= HEART_REACH * HEART_REACH;
    },
    melts: (x, y, z) => {
      const c = s.world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
      if (!c) return false;
      const b = biomeById(c.getBiome(Math.floor(x) & 15, Math.floor(z) & 15));
      // vanilla #snow_golem_melts: where it never snows because it is hot (a temperature over 1).
      return b.temperature > 1 && !isColdAt(b, y);
    },
  };
}

/** Where a wither killed somebody a black rose grows, or lies there when it cannot (vanilla LivingEntity.createWitherRose). */
export function witherRose(s: GameServer, x: number, y: number, z: number): void {
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  if (s.mobs.griefing && s.world.getBlock(bx, by, bz) === B.AIR && canSurvive(s.world, bx, by, bz, B.WITHER_ROSE)) s.world.setBlock(bx, by, bz, B.WITHER_ROSE);
  else s.dropBlock(bx, by, bz, { item: 'blockbound:wither_rose', count: 1 });
}

/** Its creaking, if one hangs on the heart at (x, y, z). */
const kept = (s: GameServer, x: number, y: number, z: number): Mob | null => {
  for (const m of s.mobs.mobs.values()) { const h = m.creaking?.heart; if (h && m.alive && h.x === x && h.y === y && h.z === z) return m; }
  return null;
};

/** A heart that is awake, once a second (vanilla CreakingHeartBlockEntity.serverTick): with somebody within 32 blocks it sends its creaking. */
export function heartBeat(s: GameServer, x: number, y: number, z: number): void {
  if (s.difficulty === 'peaceful' || !s.mobs.spawning || kept(s, x, y, z)) return;
  if (![...s.players.values()].some((p) => !p.stats.dead && p.gameMode !== 'spectator' && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < 32 * 32)) return;
  const at = golemSpot(s.world, x, y, z, 16, () => s.rand());
  if (!at) return;
  const m = s.mobs.spawnFinalized('creaking', at[0] + 0.5, at[1], at[2] + 0.5, s.rand() * Math.PI * 2, 'reinforcement');
  m.creaking!.heart = { x, y, z };
  m.persistent = true;
  m.extraVersion++;
  s.sound('entity.creaking.spawn', m.x, m.y + 1, m.z);
  s.sound('block.creaking_heart.spawn', x + 0.5, y + 0.5, z + 0.5);
}

/** Comparators read how near the creaking is (vanilla CreakingHeartBlockEntity.computeAnalogOutputSignal). */
export function heartSignal(s: GameServer, x: number, y: number, z: number): number {
  const m = kept(s, x, y, z);
  if (!m) return 0;
  return 15 - Math.floor(Math.min(1, Math.hypot(m.x - x - 0.5, m.y - y - 0.5, m.z - z - 0.5) / 32) * 15);
}

/** Its creaking was struck: two or three clumps of resin come out of the wood about the heart (vanilla spreadResin). */
function bleed(s: GameServer, m: Mob): void {
  const h = m.creaking!.heart!, w = s.world;
  s.sound('block.creaking_heart.hurt', h.x + 0.5, h.y + 0.5, h.z + 0.5);
  const seen = new Set<string>(), queue: [number, number, number, number][] = [[h.x, h.y, h.z, 0]];
  const pale = (id: number) => /pale_oak_(log|wood)/.test(B.BLOCKS[id].name) || !!B.stOf(id, 'heart');
  let left = 2 + Math.floor(s.rand() * 2);
  for (let i = 0; i < queue.length && i < 64 && left > 0; i++) {
    const [x, y, z, far] = queue[i];
    for (const f of [0, 1, 2, 3, 4, 5].sort(() => s.rand() - 0.5)) {
      const [dx, dy, dz] = STEPS[f], a = x + dx, b = y + dy, c = z + dz, key = `${a},${b},${c}`, id = w.getBlockOr(a, b, c, B.STONE);
      if (pale(id)) { if (!seen.has(key) && far < 2) { seen.add(key); queue.push([a, b, c, far + 1]); } continue; }
      const here = B.stOf(id, 'growth');
      if (id !== B.AIR && !(here?.of === 'resin_clump' && !(here.faces >> (f ^ 1) & 1))) continue;
      if (left <= 0) break;
      w.setBlock(a, b, c, withFace(id, f ^ 1, 'resin_clump'));
      s.sound('block.resin.place', a + 0.5, b + 0.5, c + 0.5);
      left--;
    }
  }
}
