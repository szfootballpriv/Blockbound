// The game page for Cloudflare, in the folder "website".
// By itself: node cloudflare/site.mjs [play.example.com]   (what Cloudflare runs when it builds from GitHub: npm run website)
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The tunnel token somewhere in what was pasted. */
export function readToken(text) { return /eyJ[A-Za-z0-9+/_-]{40,}={0,2}/.exec(text)?.[0] ?? null; }

/** https://play.example.com, however it was typed; null if that is no address. */
export function cleanAddress(text) {
  const t = String(text).trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && !u.username && (u.hostname.includes('.') || u.hostname === 'localhost') ? u.origin : null;
  } catch { return null; }
}

/** Write into the page where its multiplayer server is. */
export function nameServer(file, address) {
  const from = readFileSync(file, 'utf8'), to = from.replace(/(<meta name="blockbound-server" content=")[^"]*(")/, `$1${address}$2`);
  if (!/<meta name="blockbound-server"/.test(from)) throw new Error(`${file} has no place for the server's address.`);
  if (to !== from) writeFileSync(file, to);
}

function run(root, command) {
  console.log(`> ${command}`);
  if (spawnSync(command, { cwd: root, stdio: 'inherit', shell: true }).status !== 0) { console.error(`\n"${command}" failed.`); process.exit(1); }
}

/** Page and server, ready to run. A downloaded ZIP has them already; a copy from GitHub makes them now. Gives back the page's folder. */
export async function build(root, { fresh = false, server = true } = {}) {
  const site = join(root, 'website'), main = join(root, 'dist-server', 'main.js');
  const page = fresh || !existsSync(join(site, 'index.html')), rest = server && !existsSync(main);
  if ((page || rest) && !existsSync(join(root, 'node_modules', 'vite'))) run(root, 'npm ci');
  if (page) {
    rmSync(site, { recursive: true, force: true });
    run(root, 'npx vite build --outDir website --sourcemap false');
    cpSync(join(root, 'cloudflare', '_headers'), join(site, '_headers'));
  }
  if (rest) run(root, 'npx vite build -c vite.server.config.ts');
  return site;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const typed = process.argv[2] ?? process.env.VITE_SERVER_URL ?? '', address = cleanAddress(typed);
  if (typed.trim() && !address) { console.error(`"${typed}" is not an address.`); process.exit(1); }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  // Without the sources' tools there is nothing to build anew, only the address to write in.
  const site = await build(root, { fresh: !!process.env.npm_lifecycle_event || process.argv.includes('--fresh'), server: false });
  if (address) nameServer(join(site, 'index.html'), address);
  console.log(address ? `The folder "website" is ready. Its multiplayer goes to ${address}.` : 'The folder "website" is ready. Its multiplayer looks for the server at its own address.');
}
