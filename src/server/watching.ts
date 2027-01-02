import type { GameServer, ServerPlayer } from './GameServer';

/**
 * Seeing the world through somebody else's eyes as a spectator (vanilla
 * ServerPlayer.setCamera): a click on a creature or a player, and sneaking
 * ends it. Whoever watches is carried along.
 */
type Seen = { x: number; y: number; z: number; yaw: number; pitch: number };

function seen(s: GameServer, p: ServerPlayer): Seen | null {
  const id = p.watching!, m = s.mobs.mobs.get(id);
  if (m) return m.alive ? { x: m.x, y: m.y, z: m.z, yaw: m.headYaw, pitch: m.pitch } : null;
  const o = s.playerSync.byEntity(id);
  return o && !o.stats.dead && o.gameMode !== 'spectator' ? o : null;
}

/** Look out of the eyes of this one from now on, or out of one's own again (null). */
export function watch(s: GameServer, p: ServerPlayer, id: number | null): boolean {
  if (id === null) {
    if (p.watching === null) return false;
    const at = seen(s, p) ?? p;
    p.watching = null;
    p.send({ t: 'camera', id: null });
    s.teleport(p, at.x, at.y, at.z);
    return true;
  }
  if (p.gameMode !== 'spectator' || p.stats.dead || id === p.entityId) return false;
  const was = p.watching;
  p.watching = id;
  const at = seen(s, p);
  if (!at) { p.watching = was; return false; }
  Object.assign(p, { x: at.x, y: at.y, z: at.z });
  p.send({ t: 'camera', id });
  return true;
}

export function watchTick(s: GameServer, p: ServerPlayer): void {
  if (p.watching === null) return;
  const at = p.gameMode === 'spectator' ? seen(s, p) : null;
  if (!at) { watch(s, p, null); return; }
  p.x = at.x; p.y = at.y; p.z = at.z; p.yaw = at.yaw; p.pitch = at.pitch;
}

/** Those a spectator can go to (vanilla's spectator menu), by name. */
export function tellPlayers(s: GameServer, p: ServerPlayer): void {
  const players = [...s.commands.everyone()].filter((o) => o !== p && o.gameMode !== 'spectator').map((o) => ({ id: o.id, name: o.name })).sort((a, b) => a.name.localeCompare(b.name));
  p.send({ t: 'spectators', players: players.slice(0, 200) });
}
export function goTo(s: GameServer, p: ServerPlayer, id: string): void {
  for (const o of s.commands.everyone()) if (o.id === id && o !== p && o.gameMode !== 'spectator') {
    watch(s, p, null);
    const home = s.dimensions?.of(o.id)?.server ?? s;
    if (home === s) s.teleport(p, o.x, o.y, o.z);
    else s.dimensions!.travel(p, { to: home.world.dimension.id, x: o.x, y: o.y, z: o.z, reach: 1, arrive: () => ({ x: o.x, y: o.y, z: o.z }) });
    return;
  }
}
