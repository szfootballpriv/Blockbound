import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { RS_STATE, blockIdByName, rsBlock, type Horizontal, type RsKind, type RsOf } from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

/** A flat world (grass at 63, stone below) with a server, to lay circuits out in. */
export function rig(radius = 2, options: Partial<ConstructorParameters<typeof GameServer>[1]> = {}) {
  const world = flatWorld(radius, 64), server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 }, ...options }), r = server.redstone;
  const id = (b: number | string): number => (typeof b === 'number' ? b : blockIdByName(`blockbound:${b}`));
  const set = (x: number, y: number, z: number, b: number | string): void => { world.setBlock(x, y, z, id(b)); };
  const get = (x: number, y: number, z: number): number => world.getBlock(x, y, z);
  const name = (x: number, y: number, z: number): string => B.BLOCKS[get(x, y, z)].name.slice(11);
  /** The state of what stands there, which has to be of that kind. */
  const st = <K extends RsKind>(kind: K, x: number, y: number, z: number): RsOf<K> => {
    const s = RS_STATE[get(x, y, z)];
    if (s?.kind !== kind) throw new Error(`${name(x, y, z)} at ${x} ${y} ${z}, not a ${kind}`);
    return s as RsOf<K>;
  };
  const run = (n: number): void => { for (let i = 0; i < n; i++) server.tick(); };
  const power = (x: number, y: number, z: number): number => st('wire', x, y, z).power;
  const lit = (x: number, y: number, z: number): boolean => st('lamp', x, y, z).lit;
  /** Flip a lever, press a button, change a repeater. */
  const use = (x: number, y: number, z: number, look: Horizontal = 'north'): boolean => r.use(x, y, z, look);
  const wire = (x: number, y: number, z: number): void => set(x, y, z, B.WIRE[0]);
  const lever = (x: number, y: number, z: number): void => set(x, y, z, 'lever');
  const lamp = (x: number, y: number, z: number): void => set(x, y, z, 'redstone_lamp');
  /** `to`: which way its signal goes out. */
  const repeater = (x: number, y: number, z: number, to: Horizontal, delay = 1): void => set(x, y, z, rsBlock({ kind: 'repeater', facing: BACK[to], delay, locked: false, powered: false }));
  const comparator = (x: number, y: number, z: number, to: Horizontal, subtract = false): void => set(x, y, z, rsBlock({ kind: 'comparator', facing: BACK[to], subtract, power: 0 }));
  /** Stand someone in the world. */
  const player = (x: number, y: number, z: number, gameMode: 'survival' | 'creative' = 'survival', named = 'p') => {
    const got: ServerMessage[] = [], p: ServerPlayer = createServerPlayer({ id: named, x, y, z, gameMode, send: (m) => { got.push(structuredClone(m)); } });
    p.onGround = true;
    server.addPlayer(p);
    return { p, got, send: (m: ClientMessage) => server.handle(named, structuredClone(m)), hold: (item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.select(0); } };
  };
  return { world, server, r, id, set, get, name, st, run, power, lit, use, wire, lever, lamp, repeater, comparator, player };
}
export const BACK: Record<Horizontal, Horizontal> = { north: 'south', south: 'north', east: 'west', west: 'east' };
export type Rig = ReturnType<typeof rig>;
