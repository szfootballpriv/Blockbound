import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { openDb } from './db';
import { Gateway } from './gateway';
import { ChunkWorkers } from './workers';
import { Hub, type HubOptions } from './hub';
import { pages } from './web';

export interface AppOptions extends HubOptions {
  port: number;
  host?: string;
  /** `postgres://...` or a file. */
  database: string;
  /** The built game, to serve along with it. */
  site?: string;
  proxies?: number;
  /** Threads that make terrain; as many as the computer has to spare if not given. */
  threads?: number;
  origins?: string[];
  connectionsPerIp?: number;
  compress?: boolean;
  /** Let anyone read the measurements at /stats (for tests on one's own computer). */
  stats?: boolean;
}

export interface App { port: number; hub: Hub; gateway: Gateway; stop(): Promise<void> }

/** The whole server process: web pages, WebSocket and database. */
export async function startApp(o: AppOptions): Promise<App> {
  if (!/^postgres(ql)?:/.test(o.database) && o.database !== ':memory:') mkdirSync(dirname(resolve(o.database)), { recursive: true });
  const db = await openDb(o.database), hub = new Hub(db, { ...o, workers: o.workers ?? new ChunkWorkers(o.threads) }), site = o.site ? pages(resolve(o.site)) : null, since = Date.now();
  const http = createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];
    const json = (v: unknown) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }).end(JSON.stringify(v)); };
    if (path === '/health') return json({ ok: true, game: 'blockbound', online: hub.sessions.size, saves: db.kind === 'postgres' ? 'database' : 'file' });
    if (path === '/stats' && o.stats) return json(measurements());
    if (!site) { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('The BLOCKBOUND multiplayer server is running.'); return; }
    site(req, res).catch((e) => { console.error('Serving a page failed:', e); if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  const gateway = new Gateway(http, hub, o);
  const measurements = () => {
    const m = process.memoryUsage(), cpu = process.cpuUsage();
    return {
      seconds: (Date.now() - since) / 1000, cpu: (cpu.user + cpu.system) / 1e6, rss: m.rss, heap: m.heapUsed, external: m.external, connections: gateway.connections, sent: { ...gateway.sent, wire: gateway.wire }, received: gateway.received,
      rooms: [...hub.rooms.values()].map((r) => ({
        id: r.id, players: r.online, tick: r.ticks.read(), save: r.saveTimes.read(), chunks: r.chunks.stats(), mobs: r.server.mobs.mobs.size, refused: r.guard.total, ticks: r.server.tickCount, resting: r.mcc?.resting,
      })),
    };
  };
  await new Promise<void>((done, fail) => { http.once('error', fail); http.listen(o.port, o.host, done); });
  let stopping: Promise<void> | null = null;
  return {
    port: (http.address() as AddressInfo).port, hub, gateway,
    stop: () => stopping ??= (async () => {
      gateway.stop();
      http.close();
      await hub.shutdown();
      await gateway.end();
      http.closeAllConnections();
      await db.close();
    })(),
  };
}
