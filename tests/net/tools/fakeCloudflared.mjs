#!/usr/bin/env node
// Stands in for Cloudflare's program in tests: passes requests and WebSockets on to the server, naming the caller as Cloudflare does.
// It opens nothing to the outside. FAKE_PORT: where it listens; FAKE_BAD: refuse the token; FAKE_DIE: ms until it falls over the first time.
import { createServer, request } from 'node:http';
import { existsSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('cloudflared version stand-in'); process.exit(0); }
const { FAKE_PORT, FAKE_BAD, FAKE_DIE, FAKE_MARK, FAKE_TO, TUNNEL_TOKEN } = process.env;
if (args.includes('run')) { if (!TUNNEL_TOKEN) { console.error('no token'); process.exit(2); } if (FAKE_BAD) { console.error('Provided Tunnel token is not valid.'); process.exit(255); } } else console.error('INF |  https://some-made-up-words.trycloudflare.com  |');
const to = new URL(args.includes('--url') ? args[args.indexOf('--url') + 1] : FAKE_TO);
const pass = (req) => request({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-for': '203.0.113.7' } });
const http = createServer((req, res) => { const r = pass(req); r.on('response', (a) => { res.writeHead(a.statusCode, a.headers); a.pipe(res); }); r.on('error', () => { res.writeHead(502); res.end(); }); req.pipe(r); });
http.on('upgrade', (req, socket, head) => {
  const r = pass(req);
  r.on('upgrade', (a, up, first) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${a.rawHeaders.reduce((s, v, i) => s + (i % 2 ? `${v}\r\n` : `${v}: `), '')}\r\n`);
    up.write(head); socket.write(first); up.pipe(socket).pipe(up);
    for (const s of [up, socket]) s.on('error', () => { up.destroy(); socket.destroy(); });
  });
  r.on('response', () => socket.destroy()); r.on('error', () => socket.destroy()); r.end();
});
http.listen(Number(FAKE_PORT), '127.0.0.1', () => console.error('INF Registered tunnel connection connIndex=0'));
const starter = process.ppid;
setInterval(() => { if (process.ppid !== starter) process.exit(0); }, 500); // never left behind by a test
if (FAKE_DIE && !existsSync(FAKE_MARK)) { writeFileSync(FAKE_MARK, ''); setTimeout(() => process.exit(1), Number(FAKE_DIE)); }
