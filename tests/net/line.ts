import { connect, createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

/**
 * A bad line between a player and the server: a TCP relay that delays what
 * passes, unevenly, stalls (as a lost packet does until it is sent again),
 * and can be cut. Order is kept, as TCP keeps it.
 */
export class BadLine {
  oneWay = 0; jitter = 0;
  /** Chance that a piece stalls, and for how long. */
  loss = 0; stall = 0;
  private pairs = new Set<[Socket, Socket]>();
  private stuck = 0;
  private srv;
  port = 0;
  constructor(target: number) {
    this.srv = createServer((a) => {
      const b = connect(target, '127.0.0.1'), pair: [Socket, Socket] = [a, b];
      this.pairs.add(pair);
      a.setNoDelay(true); b.setNoDelay(true);
      const pipe = (from: Socket, to: Socket) => {
        // One queue: timers of their own for each piece would now and then let two change places.
        const queue: { at: number; d: Buffer }[] = [];
        let due = 0, running = false;
        const run = () => {
          while (queue.length && queue[0].at <= performance.now()) { const q = queue.shift()!; if (to.writable) to.write(q.d); }
          running = queue.length > 0;
          if (running) setTimeout(run, Math.max(1, queue[0].at - performance.now()));
        };
        from.on('data', (d: Buffer) => {
          due = Math.max(due, performance.now() + this.oneWay + Math.random() * this.jitter + (Math.random() < this.loss ? this.stall : 0), this.stuck);
          queue.push({ at: due, d });
          if (!running) { running = true; run(); }
        });
        from.on('close', () => { this.pairs.delete(pair); to.destroy(); });
        from.on('error', () => to.destroy());
      };
      pipe(a, b); pipe(b, a);
    });
  }
  async open(): Promise<string> {
    await new Promise<void>((go) => this.srv.listen(0, '127.0.0.1', go));
    this.port = (this.srv.address() as AddressInfo).port;
    return `ws://127.0.0.1:${this.port}/ws`;
  }
  /** Nothing gets through for so long. */
  freeze(ms: number): void { this.stuck = performance.now() + ms; }
  cut(): void { for (const [a, b] of this.pairs) { a.destroy(); b.destroy(); } }
  close(): void { this.cut(); this.srv.close(); }
}
