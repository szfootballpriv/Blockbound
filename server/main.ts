import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startApp } from './app';
import { RoomChunks } from './roomChunks';

/** The multiplayer server. Settings come from the environment: see docs/HOSTING.md. */
const env = process.env;
const num = (name: string, or: number): number => {
  const v = env[name];
  if (v === undefined || v === '') return or;
  if (!Number.isFinite(Number(v))) { console.error(`${name} must be a number, not "${v}".`); process.exit(1); }
  return Number(v);
};
// The page as built here (dist), or as it comes in the ZIP (website).
const folder = (name: string): string => fileURLToPath(new URL(`../${name}`, import.meta.url));
const site = env.SITE_DIR ?? (existsSync(folder('dist')) ? folder('dist') : folder('website'));

RoomChunks.budget = num('MAX_CHUNKS', RoomChunks.budget);
// A small host (Render's free plan, or one told to take few players) runs fewer minigames at a time.
const small = !!env.RENDER || num('MAX_PLAYERS', 60) <= 8;
try {
  const app = await startApp({
    port: num('PORT', 8080), host: env.HOST || undefined, database: env.DATABASE_URL || env.DATA_FILE || 'data/blockbound.db', site: existsSync(site) ? site : undefined,
    proxies: num('PROXIES', 0), origins: env.ALLOWED_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean), connectionsPerIp: num('CONNECTIONS_PER_IP', 20),
    maxRooms: num('MAX_SERVERS', 8), maxPlayers: num('MAX_PLAYERS', 60), mccMatches: num('MCC_MATCHES', small ? 2 : 3), mccBots: num('MCC_BOTS', small ? 8 : 32), maxView: num('MAX_VIEW', 10), farView: num('FAR_VIEW', 13), idleMs: num('IDLE_SECONDS', 60) * 1000, signupsPerHour: num('SIGNUPS_PER_HOUR', 6), stats: env.STATS === '1', compress: env.COMPRESS === '1', threads: num('THREADS', 0) || undefined,
  });
  console.log(`BLOCKBOUND server ready on port ${app.port}${existsSync(site) ? ` (http://localhost:${app.port})` : ', without the game page (run "npm run build" first to serve it too)'}`);
  // Render's free disk is wiped with every start.
  if (env.RENDER && !env.DATABASE_URL) console.error('WARNING: no DATABASE_URL is set. Accounts and worlds go into a file that this host deletes with every update. See docs/HOSTING.md.');
  let stopping = false;
  const stop = async (why: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`${why}: saving and closing...`);
    // Hosts wait some 30 seconds before they pull the plug.
    setTimeout(() => { console.error('Closing took too long.'); process.exit(1); }, 25_000).unref();
    await app.stop();
    console.log('Everything is saved.');
    process.exit(0);
  };
  // Started by cloudflare/start.mjs: it says when to stop, and takes the server along when it goes itself.
  if (process.send) {
    process.on('message', (m) => { if (m === 'stop') void stop('Stopping'); });
    process.on('disconnect', () => void stop('The starter is gone'));
  }
  // The window was closed.
  if (process.send || process.platform === 'win32') process.on('SIGHUP', () => void stop('Window closed'));
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('Interrupted'));
} catch (e) {
  console.error('The server could not start:', e);
  process.exit(1);
}
process.on('unhandledRejection', (e) => console.error('Unhandled:', e));
