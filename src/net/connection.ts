import type { ClientMessage } from '../game/protocol';
import { PROTOCOL_VERSION, registryHash, type ClientFrame, type ErrorCode, type Notice, type Reply, type ServerFrame } from './wire';

/** The server said no, or could not be asked. */
export class NetError extends Error {
  constructor(readonly code: ErrorCode | 'offline' | 'timeout', message: string) { super(message); }
}

/** What a frame of the game goes to: one server that is being played on. */
export interface FrameSink { frame(f: ServerFrame): void; bytes(b: Uint8Array): void }

const OPEN_MS = 15_000, ASK_MS = 20_000, PING_MS = 2000;

/** One WebSocket to the server process: questions and answers, notices, and the frames of a game. */
export class Connection {
  onNotice: (n: Notice) => void = () => undefined;
  /** It is gone (not told when we closed it ourselves). */
  onClose: (code: number, reason: string) => void = () => undefined;
  onTraffic: () => void = () => undefined;
  game: FrameSink | null = null;
  /** Round trip in ms, smoothed; 0 until first measured. */
  ping = 0;
  /** When anything last came in. */
  heard = performance.now();
  readonly received = { frames: 0, bytes: 0 };
  private next = 1;
  private open = new Map<number, { done: (d: unknown) => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private pinger: ReturnType<typeof setInterval>;
  private over = false;

  private constructor(private ws: WebSocket) {
    ws.onmessage = (e: MessageEvent) => this.read(e.data as string | ArrayBuffer);
    ws.onclose = (e) => this.ended(e.code, e.reason);
    this.pinger = setInterval(() => void this.measure(), PING_MS);
    setTimeout(() => void this.measure(), 50);
  }

  /** Connect and greet. `url` is ws:// or wss://. */
  static async to(url: string): Promise<Connection> {
    const c = await new Promise<Connection>((done, fail) => {
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { fail(new NetError('offline', 'That is not the address of a server.')); return; }
      ws.binaryType = 'arraybuffer';
      const no = () => { clearTimeout(timer); ws.onopen = ws.onerror = ws.onclose = null; try { ws.close(); } catch { /* it never opened */ } fail(new NetError('offline', 'The multiplayer server cannot be reached.')); };
      const timer = setTimeout(no, OPEN_MS);
      ws.onerror = ws.onclose = no;
      ws.onopen = () => { clearTimeout(timer); ws.onopen = ws.onerror = null; done(new Connection(ws)); };
    });
    try { await c.ask('hello', { version: PROTOCOL_VERSION, hash: registryHash() }); } catch (e) { c.close(); throw e; }
    return c;
  }

  private read(data: string | ArrayBuffer): void {
    this.heard = performance.now();
    this.received.frames++;
    this.received.bytes += typeof data === 'string' ? data.length : data.byteLength;
    if (typeof data !== 'string') { this.game?.bytes(new Uint8Array(data)); this.onTraffic(); return; }
    const v = JSON.parse(data) as ServerFrame | Reply | { n: Notice };
    if ('m' in v) { this.game?.frame(v); this.onTraffic(); }
    else if ('n' in v) this.onNotice(v.n);
    else {
      const q = this.open.get(v.r);
      if (!q) return;
      this.open.delete(v.r);
      clearTimeout(q.timer);
      if ('ok' in v) q.done(v.d); else q.fail(new NetError(v.e, v.msg));
    }
  }

  get up(): boolean { return !this.over && this.ws.readyState === WebSocket.OPEN; }

  ask<T = unknown>(op: string, d: unknown = {}, ms = ASK_MS): Promise<T> {
    if (!this.up) return Promise.reject(new NetError('offline', 'The connection to the server was lost.'));
    return new Promise<T>((done, fail) => {
      const r = this.next++;
      const timer = setTimeout(() => { this.open.delete(r); fail(new NetError('timeout', 'The server did not answer in time.')); }, ms);
      this.open.set(r, { done: done as (d: unknown) => void, fail, timer });
      this.ws.send(JSON.stringify({ r, op, d }));
    });
  }

  play(m: ClientMessage[]): void { if (this.up) this.ws.send(JSON.stringify({ m } satisfies ClientFrame)); }
  /** Bytes not sent yet. */
  get waiting(): number { return this.ws.bufferedAmount; }

  private async measure(): Promise<void> {
    const from = performance.now();
    try { await this.ask('ping', {}, 10_000); } catch { return; }
    const t = performance.now() - from;
    this.ping = this.ping ? this.ping * 0.7 + t * 0.3 : t;
  }

  private ended(code: number, reason: string): void {
    if (this.over) return;
    this.over = true;
    clearInterval(this.pinger);
    for (const q of this.open.values()) { clearTimeout(q.timer); q.fail(new NetError('offline', 'The connection to the server was lost.')); }
    this.open.clear();
    this.onClose(code, reason);
  }

  /** Leave, without a word to onClose. */
  close(): void {
    this.onClose = () => undefined;
    this.ended(1000, '');
    try { this.ws.close(1000); } catch { /* never opened */ }
  }
}
