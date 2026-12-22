import { resolve } from 'node:path';
import { startApp, type App, type AppOptions } from '../../server/app';
import { ChunkWorkers } from '../../server/workers';
import type { Room } from '../../server/room';
import type { ServerPlayer } from '../../src/server/GameServer';
import type { NetPlayer } from './player';

/** A server on a free port of this computer, with everything but its database real. */
export async function testApp(more: Partial<AppOptions> = {}): Promise<App & { url: string; room(id: string): Room; body(n: NetPlayer): ServerPlayer }> {
  const app = await startApp({ port: 0, host: '127.0.0.1', database: ':memory:', workers: new ChunkWorkers(2, resolve('dist-server/chunkWorker.js')), signupsPerHour: 1000, connectionsPerIp: 100, ...more });
  return {
    ...app, url: `ws://127.0.0.1:${app.port}/ws`, room: (id) => app.hub.rooms.get(id)!,
    body: (n) => { for (const r of app.hub.rooms.values()) { const p = r.server.players.get(n.info.playerId); if (p) return p; } throw new Error('not on a server'); },
  };
}

/** What asking is refused with, or null. */
export async function refusal(p: Promise<unknown>): Promise<string | null> {
  try { await p; return null; } catch (e) { return (e as { code: string }).code; }
}
