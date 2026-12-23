// Puts BLOCKBOUND online from this computer: starts the game's server and a Cloudflare Tunnel to it.
// Needs nothing but Node. Started by START-ONLINE.bat / .command / .sh, or: node cloudflare/start.mjs [--setup]
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { build, cleanAddress, nameServer, readToken } from './site.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), DATA = join(ROOT, 'data'), SETTINGS = join(DATA, 'cloudflare.json');
const PORT = Number(process.env.PORT || 8080), WINDOWS = process.platform === 'win32';
const say = (text = '') => console.log(text), wait = (ms) => new Promise((go) => setTimeout(go, ms));
const fail = (text) => { say(`\n${text}\n`); process.exit(1); };

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) fail(`This needs Node.js 22.13 or newer, and here is ${process.versions.node}. Get the current one at https://nodejs.org`);
mkdirSync(DATA, { recursive: true });

// --- What to call it ---------------------------------------------------------------

async function settings() {
  let kept = null;
  try { kept = JSON.parse(readFileSync(SETTINGS, 'utf8')); } catch { /* the first time */ }
  if (process.env.TUNNEL_TOKEN) return { token: readToken(process.env.TUNNEL_TOKEN), address: cleanAddress(process.env.ADDRESS ?? '') ?? kept?.address ?? null };
  if (process.argv.includes('--quick')) return { token: null, address: null };
  if (kept && !process.argv.includes('--setup')) return kept;
  if (!process.stdin.isTTY) return { token: null, address: null };
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  // (Ctrl+C here just leaves.)
  ask.on('SIGINT', () => process.exit(0));
  say('\nFirst time here. CLOUDFLARE.md explains where to find what is asked for.\n');
  let token = null, address = null;
  for (;;) {
    const v = (await ask.question('Paste your Cloudflare tunnel token (or the whole command it is in),\nor just press Enter for a free address that changes each time: ')).trim();
    if (!v) break;
    token = readToken(v);
    if (token) break;
    say('\nThat has no tunnel token in it. It is a long piece of text that begins with eyJ.\n');
  }
  while (token && !address) {
    address = cleanAddress(await ask.question('\nWhich address did you give the tunnel? (for example play.example.com): '));
    if (!address) say('That does not look like an address.');
  }
  ask.close();
  const s = { token, address };
  if (token) {
    // The token is a password: only this user may read it, and data/ is never part of the project's history.
    writeFileSync(SETTINGS, JSON.stringify(s, null, 2), { mode: 0o600 });
    say('\nRemembered. To change it later: node cloudflare/start.mjs --setup');
  }
  return s;
}

// --- Cloudflare's program ----------------------------------------------------------

const NAMES = {
  'win32-x64': 'cloudflared-windows-amd64.exe', 'win32-arm64': 'cloudflared-windows-amd64.exe', 'win32-ia32': 'cloudflared-windows-386.exe',
  'darwin-x64': 'cloudflared-darwin-amd64.tgz', 'darwin-arm64': 'cloudflared-darwin-arm64.tgz',
  'linux-x64': 'cloudflared-linux-amd64', 'linux-arm64': 'cloudflared-linux-arm64', 'linux-arm': 'cloudflared-linux-arm',
};
const runs = (file) => spawnSync(file, ['--version'], { stdio: 'ignore', windowsHide: true }).status === 0;

async function cloudflared() {
  const own = join(DATA, WINDOWS ? 'cloudflared.exe' : 'cloudflared');
  for (const f of [process.env.CLOUDFLARED, 'cloudflared', own]) if (f && runs(f)) return f;
  const name = NAMES[`${process.platform}-${process.arch}`];
  if (!name) fail('Please install cloudflared yourself: https://developers.cloudflare.com/tunnel/downloads/');
  say('Getting cloudflared, Cloudflare\'s own free program, from its official page (about 40 MB, only once)...');
  try {
    // What the release says the file's fingerprint is. (Asked too often, GitHub does not answer; the download is from the same place either way.)
    const release = await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const asset = release?.assets?.find((a) => a.name === name);
    const res = await fetch(asset?.browser_download_url ?? `https://github.com/cloudflare/cloudflared/releases/latest/download/${name}`);
    if (!res.ok) throw new Error(`the download answered ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer()), sum = asset?.digest?.replace(/^sha256:/, '');
    if (sum && createHash('sha256').update(bytes).digest('hex') !== sum) throw new Error('what arrived is not what was published');
    const part = join(DATA, `part-${name}`);
    writeFileSync(part, bytes);
    if (name.endsWith('.tgz')) {
      const r = spawnSync('tar', ['-xzf', part, '-C', DATA, 'cloudflared']);
      rmSync(part);
      if (r.status !== 0) throw new Error('it could not be unpacked');
    } else renameSync(part, own);
    if (!WINDOWS) chmodSync(own, 0o755);
    if (!runs(own)) throw new Error('it does not start on this computer');
    return own;
  } catch (e) {
    return fail(`Getting cloudflared did not work: ${e.message}.\nInstall it yourself (https://developers.cloudflare.com/tunnel/downloads/) and start this again.`);
  }
}

// --- Running -------------------------------------------------------------------------

const { token, address } = await settings();
if (token === null && process.env.TUNNEL_TOKEN) fail('TUNNEL_TOKEN holds no tunnel token.');
const site = await build(ROOT);
if (address) nameServer(join(site, 'index.html'), address);
const program = await cloudflared();

const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(ROOT, 'dist-server', 'main.js')], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  // Only the tunnel talks to it, and says who is calling.
  env: { DATA_FILE: join(DATA, 'blockbound.db'), ...process.env, TUNNEL_TOKEN: '', PORT: String(PORT), HOST: '127.0.0.1', PROXIES: '1', SITE_DIR: site },
});
const ready = new Promise((go) => server.stdout.on('data', (b) => { if (String(b).includes('ready on port')) go(true); else process.stdout.write(b); }));
let ending = false, tunnel = null;
server.on('exit', (code) => {
  tunnel?.kill();
  if (!ending) say(`\nThe game server stopped by itself (${code}). If another program is using port ${PORT}, close that one, or set PORT to another number.`);
  process.exit(ending ? 0 : 1);
});
/** Everything is saved before the server goes. */
const end = () => {
  if (ending) return;
  ending = true;
  say('\nSaving the worlds...');
  if (server.connected) server.send('stop');
};
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, end);
await ready;

const log = createWriteStream(join(DATA, 'cloudflared.log'));
let shown = false, quick = null;
const announce = () => {
  if (shown) return;
  shown = true;
  const at = address ?? quick;
  say(`
  ==============================================================
   BLOCKBOUND is online.

   ${at ? `Play here, and send this to your friends:\n\n       ${at}` : 'Play at the address you gave your tunnel.'}

   Keep this window open: closing it closes the server.
   Worlds and accounts are kept in the folder "data". Ctrl+C stops.
  ==============================================================
`);
  if (address) void check(address);
};
/** Does the address really lead here? */
async function check(at) {
  for (let i = 0; i < 6 && !ending; i++) {
    const r = await fetch(`${at}/health`).then((x) => x.json()).catch(() => null);
    if (r?.game === 'blockbound') { say('Checked: the address leads to this server.'); return; }
    await wait(5000);
  }
  if (!ending) say(`${at} does not lead to this server yet. In Cloudflare's dashboard, the tunnel needs a published application\nwith that address and the service http://localhost:${PORT} (CLOUDFLARE.md, step 3). A new address can take some minutes.`);
}

for (let tries = 0; !ending; tries++) {
  const from = Date.now();
  let bad = false;
  const args = token ? ['tunnel', '--no-autoupdate', 'run'] : ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`];
  if (!token) {
    // An old configuration of the user's own would get in the way of a free address.
    const none = join(DATA, 'no-config.yml');
    if (!existsSync(none)) writeFileSync(none, '# left empty on purpose\n');
    args.splice(1, 0, '--config', none);
  }
  say(tries ? 'Connecting to Cloudflare again...' : 'Connecting to Cloudflare...');
  tunnel = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ...(token ? { TUNNEL_TOKEN: token } : {}) } });
  const hear = (b) => {
    const text = String(b);
    log.write(text);
    quick ??= /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(text.replace(/https:\/\/api\.trycloudflare\.com/g, ''))?.[0] ?? null;
    if (/token is not valid|Unauthorized|Invalid tunnel secret/i.test(text)) bad = true;
    if (/Registered tunnel connection/.test(text)) announce();
  };
  tunnel.stdout.on('data', hear);
  tunnel.stderr.on('data', hear);
  await new Promise((go) => { tunnel.on('exit', go); tunnel.on('error', go); });
  if (ending) break;
  if (bad) { say('\nCloudflare does not accept the tunnel token. Set it again with: node cloudflare/start.mjs --setup'); end(); break; }
  say(`The tunnel closed. What it said is in ${join(DATA, 'cloudflared.log')}`);
  if (!token) { shown = false; quick = null; }
  await wait(Date.now() - from > 60_000 ? 1000 : Math.min(30_000, 2000 * 2 ** Math.min(tries, 4)));
}
