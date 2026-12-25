import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { OFFHAND_SLOT, type ItemStack } from '../../src/inventory/Inventory';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

/** Two players on a flat field, each with their own messages: what the tests of weapons and shields start from. */

export const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });

export function field() {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' });
  server.mobs.spawning = false;
  const make = (id: string, z: number, yaw: number) => {
    const msgs: ServerMessage[] = [];
    const p = createServerPlayer({ id, x: 0.5, y: 64, z, yaw, gameMode: 'survival', send: (m) => { msgs.push(structuredClone(m)); } });
    p.onGround = true;
    p.attackTicker = 100;
    p.name = id;
    server.addPlayer(p);
    const inv = p.inventory;
    return {
      p, msgs, inv,
      send: (m: ClientMessage) => server.handle(id, structuredClone(m)),
      of: <T extends ServerMessage['t']>(t: T) => msgs.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t),
      /** In hand, and for a while already: its speed and damage count (see `GameServer.blow`). */
      hold: (s: ItemStack | null) => { inv.slots[inv.selected] = s; p.lastHeld = s?.item ?? null; },
      off: (s: ItemStack | null) => { inv.offhand = s; },
      held: () => inv.selectedStack(),
      arrows: () => inv.slots.reduce((n, s) => n + (s?.item === 'blockbound:arrow' ? s.count : 0), 0) + (inv.offhand?.item === 'blockbound:arrow' ? inv.offhand.count : 0),
      fx: (kind: string) => msgs.filter((m) => m.t === 'fx' && m.kind === kind).length,
    };
  };
  // Eight blocks apart, facing each other: yaw 0 looks towards -z.
  const a = make('a', 8.5, 0), b = make('b', 0.5, Math.PI);
  const run = (n: number) => { for (let i = 0; i < n; i++) server.tick(); };
  run(2);
  /** Raise the offhand's shield and hold it long enough to count. */
  const guard = (who: typeof b = b) => { who.off(S('shield')); who.send({ t: 'startUse', hand: 'off' }); run(6); };
  /** An arrow on its way: from (x, z) along (dx, dz) at `speed`, chest high. */
  const shoot = (x: number, z: number, dx: number, dz: number, speed = 2, owner: ServerPlayer = a.p) => {
    const w = server.entities.spawnArrow(x, 65.2, z);
    w.owner = owner.id;
    w.ownerName = owner.name;
    w.shoot(dx, 0, dz, speed, 0, () => 0.5);
    return w;
  };
  return { world, server, a, b, run, guard, shoot, OFFHAND_SLOT };
}
