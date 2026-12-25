import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { CLOSE_FLOOD, CLOSE_REPLACED, CLOSE_SHUTDOWN, COUNTED, PROTOCOL_VERSION, registryHash, type ErrorCode, type Unread } from '../src/net/wire';
import { readMessage } from '../src/net/validate';
import type { ClientMessage } from '../src/game/protocol';
import type { Hub, Session } from './hub';
import { DEAD_BYTES, type Wire } from './room';
import { Bucket, Buckets, Refusal, isPlain } from './util';

export interface GatewayOptions {
  /** Behind a proxy that says who is calling (X-Forwarded-For): how many of them there are. */
  proxies?: number;
  /** Pages of these sites may connect; empty: any. (Logging in goes by tokens a page holds itself, never by cookies.) */
  origins?: string[];
  connectionsPerIp?: number;
  /** Pack messages: a quarter less to send, for a little more work. */
  compress?: boolean;
}

const HELLO_MS = 15_000, LOGIN_MS = 10 * 60_000, BEAT_MS = 10_000, MAX_FRAME = 64 * 1024, MAX_BATCH = 200;

/** The address of whoever is calling, as far as it can be trusted. */
export function addressOf(req: IncomingMessage, proxies: number): string {
  const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  // Each proxy adds whom it heard from at the end; what stands before that could be made up.
  return (proxies > 0 && chain[chain.length - proxies]) || req.socket.remoteAddress || '?';
}

/** WebSocket connections: reads and checks what comes in, and hands it on to the hub. */
export class Gateway {
  private wss: WebSocketServer;
  private perIp = new Map<string, number>();
  private calls = new Buckets(30, 1);
  private beat: NodeJS.Timeout;
  private closing = false;
  readonly sent = { frames: 0, bytes: 0, wire: 0 };
  readonly received = { frames: 0, bytes: 0, refused: 0 };
  private sockets = new Set<{ ws: WebSocket; alive: boolean; at: number; session: Session | null; socket: Socket }>();
  /** Everything sent so far, as it went over the line. */
  get wire(): number { let n = this.sent.wire; for (const c of this.sockets) n += c.socket.bytesWritten; return n; }

  constructor(http: Server, private hub: Hub, private opts: GatewayOptions = {}) {
    this.wss = new WebSocketServer({
      noServer: true, maxPayload: MAX_FRAME, clientTracking: false,
      // Off unless asked for: all messages together are some 8 KB a second for a player (land is packed already), and each one's
      // trip through the compressor, both ways, costs a small machine more than what is in it. Where the line is dearer than the
      // machine: a small window keeps the memory for it at some 100 KB for a player.
      perMessageDeflate: !!this.opts.compress && { threshold: 128, serverMaxWindowBits: 13, clientNoContextTakeover: true, zlibDeflateOptions: { level: 3, memLevel: 7 }, concurrencyLimit: 4 },
    });
    http.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => this.upgrade(req, socket, head));
    this.beat = setInterval(() => this.heartbeat(), BEAT_MS);
  }

  private upgrade(req: IncomingMessage, socket: Socket, head: Buffer): void {
    const no = (line: string) => { socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    socket.on('error', () => socket.destroy());
    const ip = addressOf(req, this.opts.proxies ?? 0), origin = req.headers.origin;
    if ((req.url ?? '').split('?')[0] !== '/ws') return no('404 Not Found');
    if (this.closing) return no('503 Service Unavailable');
    if (this.opts.origins?.length && origin && !this.opts.origins.includes(origin)) return no('403 Forbidden');
    if ((this.perIp.get(ip) ?? 0) >= (this.opts.connectionsPerIp ?? 20) || !this.calls.take(ip)) return no('429 Too Many Requests');
    this.wss.handleUpgrade(req, socket, head, (ws) => this.connected(ws, ip, req.socket as Socket));
  }

  private connected(ws: WebSocket, ip: string, socket: Socket): void {
    socket.setNoDelay(true);
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
    const c = { ws, alive: true, at: 0, session: null as Session | null, socket };
    this.sockets.add(c);
    let greeted = false, busy = false, over = false;
    // A player sends some 30 messages a second; after a stall, many at once.
    const frames = new Bucket(600, 90), messages = new Bucket(1500, 250), strikes = new Bucket(40, 0.5);
    const wire: Wire = {
      text: (s) => { if (ws.readyState !== ws.OPEN) return; this.sent.frames++; this.sent.bytes += s.length; ws.send(s); if (ws.bufferedAmount > DEAD_BYTES) ws.terminate(); },
      bytes: (b) => { if (ws.readyState !== ws.OPEN) return; this.sent.frames++; this.sent.bytes += b.length; ws.send(b, { binary: true, compress: false }); if (ws.bufferedAmount > DEAD_BYTES) ws.terminate(); },
      waiting: () => ws.bufferedAmount,
      cork: (on) => { if (on) socket.cork(); else socket.uncork(); },
    };
    const reply = (r: number, p: Promise<unknown>) => p.then((d) => wire.text(JSON.stringify({ r, ok: true, ...(d === undefined ? {} : { d }) })), (e) => {
      if (e instanceof Refusal) return wire.text(JSON.stringify({ r, e: e.code, msg: e.message }));
      console.error('A request failed:', e);
      wire.text(JSON.stringify({ r, e: 'error' satisfies ErrorCode, msg: 'Something went wrong on the server. Try again.' }));
    });
    let wait = setTimeout(() => ws.close(1008, 'No greeting.'), HELLO_MS);

    /** False: this was nonsense. */
    const read = (text: string): boolean => {
      let v: unknown;
      try { v = JSON.parse(text); } catch { return false; }
      if (!isPlain(v)) return false;
      if (Array.isArray(v.m)) {
        if (!c.session || v.m.length > MAX_BATCH) return false;
        if (!messages.take(v.m.length)) { ws.close(CLOSE_FLOOD, 'Too many messages.'); return true; }
        const good: (ClientMessage | Unread)[] = [];
        let bad = false;
        for (const x of v.m) {
          const m = readMessage(x);
          if (m) { good.push(m); continue; }
          bad = true;
          this.received.refused++;
          if (isPlain(x) && COUNTED.has(x.t as never)) good.push({ t: 'unread' }); // (both sides go on counting alike)
        }
        if (c.session.on) c.session.on.room.handle(c.session.account.id, good);
        return !bad;
      }
      const { r, op, d } = v;
      if (!Number.isSafeInteger(r) || typeof op !== 'string' || op.length > 32) return false;
      if (c.session) { void reply(r as number, this.hub.ask(c.session, op, d)); return true; }
      if (op === 'hello') {
        const o = isPlain(d) ? d : {}, same = o.version === PROTOCOL_VERSION && o.hash === registryHash();
        greeted = same;
        void reply(r as number, same ? Promise.resolve({ version: PROTOCOL_VERSION }) : Promise.reject(new Refusal('version', 'This page is of another version than the server. Reload it to get the current one.')));
        clearTimeout(wait);
        wait = setTimeout(() => ws.close(1008, 'Not logged in.'), LOGIN_MS);
        return true;
      }
      if (op === 'ping') { void reply(r as number, Promise.resolve(Date.now())); return true; }
      if (!greeted || busy) return false;
      busy = true;
      void reply(r as number, (async () => {
        try {
          const e = await this.hub.enter(op, isPlain(d) ? d : {}, ip);
          if (over) throw new Refusal('stopped', 'The connection was closed.');
          const s = await this.hub.open(e, ip, wire, (code, why) => ws.close(code, why), CLOSE_REPLACED);
          if (over) { this.hub.end(s); throw new Refusal('stopped', 'The connection was closed.'); }
          c.session = s;
          // How far away they are matters from their first blow on.
          c.at = performance.now();
          ws.ping();
          clearTimeout(wait);
          return { token: e.token, me: this.hub.accounts.own(e.account), ...(e.recovery ? { recovery: e.recovery } : {}) };
        } finally { busy = false; }
      })());
      return true;
    };

    ws.on('message', (data, binary) => {
      c.alive = true;
      const text = binary ? '' : String(data);
      this.received.frames++;
      this.received.bytes += text.length;
      if (!frames.take()) return ws.close(CLOSE_FLOOD, 'Too many messages.');
      if ((binary || !read(text)) && !strikes.take()) ws.close(CLOSE_FLOOD, 'Too much that makes no sense.');
    });
    ws.on('pong', () => { c.alive = true; if (c.session && c.at) { const t = performance.now() - c.at; c.session.ping = c.session.ping ? c.session.ping * 0.7 + t * 0.3 : t; } });
    ws.on('error', () => undefined); // it closes after this
    ws.on('close', () => {
      over = true;
      clearTimeout(wait);
      this.sockets.delete(c);
      this.sent.wire += socket.bytesWritten;
      const n = (this.perIp.get(ip) ?? 1) - 1;
      if (n > 0) this.perIp.set(ip, n); else this.perIp.delete(ip);
      if (c.session) this.hub.end(c.session);
    });
  }

  /** Whoever says nothing for two beats has gone without a goodbye. */
  private heartbeat(): void {
    for (const c of this.sockets) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.at = performance.now();
      c.ws.ping();
    }
  }

  get connections(): number { return this.sockets.size; }

  /** No more newcomers. */
  stop(): void { this.closing = true; clearInterval(this.beat); }
  async end(): Promise<void> {
    for (const c of this.sockets) c.ws.close(CLOSE_SHUTDOWN, 'The server is restarting.');
    const until = Date.now() + 2000;
    while (this.sockets.size && Date.now() < until) await new Promise((go) => setTimeout(go, 20));
    for (const c of this.sockets) c.ws.terminate();
    this.wss.close();
  }
}
