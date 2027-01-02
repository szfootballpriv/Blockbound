import { MOBS, MOB_TYPES, type MobType } from '../../mobs/defs';
import type { SavedSpawner, Settings } from '../mobSpawner';
import type { Nbt } from './stackData';
import { CommandError } from '../../commands/reader';
import type { Value } from '../../commands/rich';

/** What commands may say about a spawner, in the world or in a cart, by Java's names (vanilla BaseSpawner.load). */

const WORDS: Record<string, keyof Settings> = { SpawnCount: 'count', SpawnRange: 'range', MaxNearbyEntities: 'most', RequiredPlayerRange: 'near', MinSpawnDelay: 'min', MaxSpawnDelay: 'max' };
export const SPAWNER_KEYS = ['SpawnData', 'SpawnPotentials', 'Delay', ...Object.keys(WORDS)] as const;

const isMap = (v: unknown): v is Nbt => !!v && typeof v === 'object' && !Array.isArray(v);
/** The kind in `{entity: {id: "…"}}`. */
function kindOf(v: Value | undefined): MobType {
  const e = isMap(v) ? v.entity : undefined, id = String((isMap(e) ? e.id : undefined) ?? '').replace(/^(minecraft|blockbound):/, '');
  if (!(MOB_TYPES as readonly string[]).includes(id)) throw new CommandError(`Can't find element '${id}' of type 'entity_type'`);
  return id as MobType;
}
const whole = (k: string, v: Value): number => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new CommandError(`${k} takes a number`); return Math.floor(v); };

/** Note one of them down; false when it is none of a spawner's. */
export function putSpawner(s: Partial<SavedSpawner>, k: string, v: Value): boolean {
  if (k === 'SpawnData') s.mob = isMap(v) && Object.keys(v).length ? kindOf(v) : null;
  else if (k === 'Delay') s.delay = Math.max(0, whole(k, v));
  else if (k === 'SpawnPotentials') {
    if (!Array.isArray(v)) throw new CommandError('SpawnPotentials takes a list');
    s.of = v.map((o) => ({ mob: kindOf(isMap(o) ? o.data as Value : undefined), weight: isMap(o) && typeof o.weight === 'number' ? Math.max(1, Math.floor(o.weight)) : 1 }));
  } else if (WORDS[k]) s.set = { ...s.set, [WORDS[k]]: Math.max(0, whole(k, v)) };
  else return false;
  return true;
}
/** And the other way round. */
export function spawnerNbt(s: SavedSpawner): Nbt {
  const d = { SpawnCount: 4, SpawnRange: 4, MaxNearbyEntities: 6, RequiredPlayerRange: 16, MinSpawnDelay: 60, MaxSpawnDelay: 120 } as Record<string, number>, entity = (mob: MobType): Nbt => ({ entity: { id: `minecraft:${MOBS[mob].type}` } });
  for (const [k, o] of Object.entries(WORDS)) if (s.set?.[o] !== undefined) d[k] = s.set[o]!;
  return { ...d, Delay: s.delay, SpawnData: s.mob ? entity(s.mob) : {}, SpawnPotentials: (s.of ?? []).map((c) => ({ weight: c.weight, data: entity(c.mob) })) };
}
