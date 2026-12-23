import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, so that it runs without being built
import { cleanAddress, nameServer, readToken } from '../../cloudflare/site.mjs';
import { NetPlayer, until } from './player';

/**
 * The starter for playing over Cloudflare, run in a folder like the one of
 * the ZIP: page and server, no node_modules. In place of Cloudflare's
 * program stands one that stays on this computer.
 */
const TOKEN = `eyJ${'a1B2'.repeat(20)}`, FAKE = resolve('tests/net/tools/fakeCloudflared.mjs');
const freePort = () => new Promise<number>((go) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => go(port)); }); });
const dirs: string[] = [], running: ChildProcess[] = [];
afterEach(() => { for (const p of running.splice(0)) p.kill('SIGKILL'); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function folder(): string {
  const d = mkdtempSync(join(tmpdir(), 'bb-online-'));
  dirs.push(d);
  cpSync('cloudflare', join(d, 'cloudflare'), { recursive: true });
  cpSync('dist-server', join(d, 'dist-server'), { recursive: true });
  cpSync('index.html', join(d, 'website', 'index.html'));
  return d;
}
async function start(dir: string, env: Record<string, string>) {
  const port = await freePort(), out = await freePort();
  const p = spawn(process.execPath, [join(dir, 'cloudflare/start.mjs')], { cwd: tmpdir(), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CLOUDFLARED: FAKE, PORT: String(port), FAKE_PORT: String(out), FAKE_TO: `http://127.0.0.1:${port}`, ...env, ADDRESS: env.ADDRESS?.replace('OUT', String(out)) ?? '' } });
  running.push(p);
  let said = '';
  p.stdout.on('data', (b) => { said += b; });
  p.stderr.on('data', (b) => { said += b; });
  const done = new Promise<number | null>((go) => p.on('exit', go));
  return { p, port, out, done, said: () => said, url: `ws://127.0.0.1:${out}/ws` };
}

describe('playing over Cloudflare', () => {
  it('understands what people paste', () => {
    expect(readToken(TOKEN)).toBe(TOKEN);
    expect(readToken(`cloudflared.exe service install ${TOKEN}\r\n`)).toBe(TOKEN);
    expect(readToken('sudo cloudflared service install')).toBe(null);
    for (const t of ['play.example.com', ' https://play.example.com/ ', 'play.example.com/ws']) expect(cleanAddress(t)).toBe('https://play.example.com');
    for (const t of ['', 'play', 'ftp://x.y', 'https://me:pw@x.y', 'two words.com']) expect(cleanAddress(t), t).toBe(null);
  });

  it('writes the address into the page, again and again', () => {
    const f = join(folder(), 'website/index.html');
    for (const a of ['https://play.example.com', 'https://other.example.com']) {
      nameServer(f, a);
      expect(readFileSync(f, 'utf8')).toContain(`<meta name="blockbound-server" content="${a}">`);
    }
  });

  it('own address: accounts, a world and messages through the tunnel, kept over a restart', async () => {
    const dir = folder(), env = { TUNNEL_TOKEN: TOKEN, ADDRESS: 'http://localhost:OUT' };
    const one = await start(dir, env);
    await until(() => one.said().includes('leads to this server'), 15_000);
    expect(one.said()).toContain('BLOCKBOUND is online');
    expect(one.said()).not.toContain(TOKEN);
    expect(readFileSync(join(dir, 'website/index.html'), 'utf8')).toContain(`content="http://localhost:${one.out}"`);
    let a = await NetPlayer.signUp(one.url, 'Tina'), b = await NetPlayer.signUp(one.url, 'Udo');
    const s = await a.ask('createServer', { name: 'Over the clouds', rules: { difficulty: 'peaceful' } });
    await a.join(s.id, { view: 2 });
    await a.ask('friend', { username: 'Udo' }); await b.ask('accept', { username: 'Tina' });
    b.close();
    await a.ask('chat', { scope: 'private', to: 'Udo', text: 'see you tomorrow' });
    one.p.kill('SIGINT');
    expect(await one.done).toBe(0);
    expect(one.said()).toContain('Everything is saved');
    const two = await start(dir, env);
    await until(() => two.said().includes('BLOCKBOUND is online'), 15_000);
    b = await b.again(two.url); a = await a.again(two.url);
    expect(await b.ask('talk', { username: 'Tina' })).toMatchObject([{ mine: false, text: 'see you tomorrow' }]);
    expect((await a.ask<{ name: string }[]>('myServers')).map((x) => x.name)).toEqual(['Over the clouds']);
    await a.join(s.id, { view: 2 });
    a.close(); b.close();
    two.p.kill('SIGTERM');
    expect(await two.done).toBe(0);
  }, 60_000);

  it('no address of one\'s own: shows the free one, and connects again when the tunnel falls over', async () => {
    const dir = folder(), t = await start(dir, { TUNNEL_TOKEN: '', FAKE_DIE: '1500', FAKE_MARK: join(dir, 'died') });
    await until(() => t.said().includes('https://some-made-up-words.trycloudflare.com'), 15_000);
    await until(() => t.said().split('BLOCKBOUND is online').length === 3, 15_000);
    expect(t.said()).toContain('Connecting to Cloudflare again');
    (await NetPlayer.signUp(t.url, 'Vera')).close();
    t.p.kill('SIGINT');
    expect(await t.done).toBe(0);
  }, 40_000);

  it('a wrong token is said plainly, and the server does not stay behind', async () => {
    const t = await start(folder(), { TUNNEL_TOKEN: TOKEN, FAKE_BAD: '1' });
    expect(await t.done).toBe(0);
    expect(t.said()).toContain('does not accept the tunnel token');
    await expect(fetch(`http://127.0.0.1:${t.port}/health`)).rejects.toThrow();
  }, 30_000);

  it('the server saves and goes when the starter is killed', async () => {
    const dir = folder(), t = await start(dir, { TUNNEL_TOKEN: TOKEN });
    await until(() => t.said().includes('BLOCKBOUND is online'), 15_000);
    t.p.kill('SIGKILL');
    await until(() => fetch(`http://127.0.0.1:${t.port}/health`).then(() => false, () => true), 15_000);
    expect(existsSync(join(dir, 'data/blockbound.db'))).toBe(true);
  }, 30_000);

  it('the token is kept where only its owner reads it', async () => {
    const dir = folder();
    mkdirSync(join(dir, 'data'));
    writeFileSync(join(dir, 'data/cloudflare.json'), JSON.stringify({ token: TOKEN, address: null }), { mode: 0o600 });
    const t = await start(dir, { TUNNEL_TOKEN: '' });
    await until(() => t.said().includes('BLOCKBOUND is online'), 15_000); // remembered: nothing is asked
    expect(t.said()).toContain('the address you gave your tunnel');
    expect(statSync(join(dir, 'data/cloudflare.json')).mode & 0o077).toBe(0);
    t.p.kill('SIGINT');
    await t.done;
  }, 30_000);
});
