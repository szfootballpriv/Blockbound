import * as B from '../world/blocks';
import { STATUE_POSES } from '../world/copperBlocks';
import { maxStack, sameItem, type ItemStack } from '../inventory/Inventory';
import { containerAt } from './containers';
import type { GameServer, ServerPlayer } from './GameServer';
import { OUT, UP_DOWN, type GolemWork, type Store } from './mobs/copperGolem';
import type { Mob } from './mobs/Mob';

/** The four ways, by how far they turn from south (vanilla Direction.fromYRot). */
const facingOf = (yaw: number): B.Horizontal => { const x = -Math.sin(yaw), z = -Math.cos(yaw); return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'south' : 'north'; };
const yawOf: Record<B.Horizontal, number> = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };

/** What copper golems do to the world: which chests there are, what goes in and out of them, and the statue they become. */
export function golemWork(s: GameServer): GolemWork {
  const w = s.world, box = (at: Store) => (B.CHEST_STATE[w.getBlockOr(at.x, at.y, at.z, 0)] ? containerAt(s, at.x, at.y, at.z) : null);
  return {
    stores: (m, copper) => {
      const found = new Map<string, Store & { d: number }>();
      for (const c of s.blockEntities.chests.values()) {
        if (Math.abs(c.x + 0.5 - m.x) > OUT || Math.abs(c.z + 0.5 - m.z) > OUT || Math.abs(c.y - m.y) > UP_DOWN) continue;
        const st = B.CHEST_STATE[w.getBlockOr(c.x, c.y, c.z, 0)];
        if (!st || (st.age !== undefined) !== copper) continue;
        const [x, z] = B.chestCells(w, c.x, c.y, c.z)[0], key = `${x},${c.y},${z}`, d = (c.x + 0.5 - m.x) ** 2 + (c.y - m.y) ** 2 + (c.z + 0.5 - m.z) ** 2;
        if (d < (found.get(key)?.d ?? Infinity)) found.set(key, { x: c.x, y: c.y, z: c.z, copper, key, d });
      }
      return [...found.values()].sort((a, b) => a.d - b.d);
    },
    has: (at) => { const c = box(at); if (c) for (let i = 0; i < c.size; i++) if (c.get(i)) return true; return false; },
    takes: (at, st) => {
      const c = box(at);
      if (!c) return false;
      // vanilla: an empty chest, or one with the same in it.
      let empty = true;
      for (let i = 0; i < c.size; i++) { const o = c.get(i); if (o) { empty = false; if (sameItem(o, st)) return true; } }
      return empty;
    },
    take: (at, count) => {
      const c = box(at);
      if (c) for (let i = 0; i < c.size; i++) {
        const o = c.get(i);
        if (!o) continue;
        const n = Math.min(count, o.count), out: ItemStack = { ...o, count: n };
        if (n === o.count) c.set(i, null); else o.count -= n;
        c.changed();
        return out;
      }
      return null;
    },
    put(at, st) {
      const c = box(at), left = { ...st };
      if (!c || !this.takes(at, st)) return left;
      const most = maxStack(st.item);
      for (const fresh of [false, true]) for (let i = 0; i < c.size && left.count > 0; i++) {
        const o = c.get(i);
        if (fresh ? o : !o || !sameItem(o, left)) continue;
        const n = Math.min(left.count, most - (o?.count ?? 0));
        if (n <= 0) continue;
        if (o) o.count += n; else c.set(i, { ...left, count: n });
        left.count -= n;
      }
      if (left.count !== st.count) c.changed();
      return left.count > 0 ? left : null;
    },
    lid: (at, open) => s.sound(`block.${chestVoice(w.getBlockOr(at.x, at.y, at.z, 0))}.${open ? 'open' : 'close'}`, at.x + 0.5, at.y + 0.5, at.z + 0.5, 0.5, 0.9 + Math.random() * 0.1),
    statue: (m) => {
      // vanilla CopperGolem.turnToStatue: what it held falls down, and it stands in one of its four poses.
      const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
      if (m.equipment.mainhand) s.dropBlock(x, y, z, m.equipment.mainhand);
      if (m.copper!.flower) s.dropBlock(x, y, z, { item: 'blockbound:poppy', count: 1 });
      w.setBlock(x, y, z, B.stBlock({ kind: 'statue', pose: STATUE_POSES[Math.floor(s.rand() * 4)], facing: facingOf(m.yaw), age: 3, waxed: false, wet: false }));
      const kept = m.customName ? s.blockEntities.keptAt(x, y, z) : undefined;
      if (kept?.data.kind === 'statue') { kept.data.name = m.customName!; s.blockEntities.changed(kept); }
      s.sound('entity.copper_golem.become_statue', x + 0.5, y + 0.5, z + 0.5);
      s.mobs.remove(m);
    },
  };
}

/** What a chest sounds like (vanilla CopperChestBlock: bright and dull, weathered, green). */
export function chestVoice(id: number): 'chest' | 'copper_chest' | 'copper_chest_weathered' | 'copper_chest_oxidized' {
  const age = B.CHEST_STATE[id]?.age;
  return age === undefined ? 'chest' : age === 2 ? 'copper_chest_weathered' : age === 3 ? 'copper_chest_oxidized' : 'copper_chest';
}

/** A hand on a statue: it strikes another pose; an axe wakes one that is bright and has no wax on it (vanilla CopperGolemStatueBlock). Null: the axe scrapes it. */
export function useStatue(s: GameServer, p: ServerPlayer, x: number, y: number, z: number, st: Extract<B.StState, { kind: 'statue' }>): boolean | null {
  const held = p.inventory.selectedStack()?.item ?? '';
  if (held.endsWith('_axe')) {
    if (st.age !== 0 || st.waxed) return null;
    const kept = s.blockEntities.keptAt(x, y, z)?.data, name = kept?.kind === 'statue' ? kept.name : undefined;
    s.world.setBlock(x, y, z, st.wet ? B.WATER : B.AIR);
    const m = s.mobs.spawn('copper_golem', x + 0.5, y, z + 0.5, yawOf[st.facing]);
    m.persistent = true;
    if (name) m.customName = name;
    s.sound('entity.copper_golem.spawn', x + 0.5, y + 0.5, z + 0.5);
    s.damageHeldItem(p, 1);
    return true;
  }
  if (held === 'blockbound:honeycomb') return null;
  s.world.setBlock(x, y, z, B.stBlock({ ...st, pose: STATUE_POSES[(STATUE_POSES.indexOf(st.pose) + 1) % 4] }));
  s.sound('entity.copper_golem.become_statue', x + 0.5, y + 0.5, z + 0.5);
  return true;
}

const COPPER = /^blockbound:(waxed_)?(?:copper_block|(exposed|weathered|oxidized)_copper)$/;
/** Somebody set a pumpkin on a block of copper: a golem as old as the copper stands on what is now a chest of the same age (vanilla CarvedPumpkinBlock). */
export function buildCopperGolem(s: GameServer, x: number, y: number, z: number): Mob | null {
  const w = s.world, below = COPPER.exec(B.BLOCKS[w.getBlockOr(x, y - 1, z, 0)].name);
  if (!below) return null;
  const age = below[2] ? ['', 'exposed', 'weathered', 'oxidized'].indexOf(below[2]) : 0, pumpkin = w.getBlock(x, y, z), facing = B.BLOCKS[pumpkin].facing ?? 'south';
  s.breakFx(x, y, z, pumpkin);
  w.setBlock(x, y, z, B.AIR);
  w.setBlock(x, y - 1, z, B.chestBlock(facing, 'single', `${below[2] ? `${below[2]}_` : ''}copper_chest`));
  const m = s.mobs.spawn('copper_golem', x + 0.5, y, z + 0.5, yawOf[facing]);
  m.copper!.age = age;
  m.persistent = true;
  s.sound('entity.copper_golem.spawn', x + 0.5, y + 0.5, z + 0.5);
  return m;
}
