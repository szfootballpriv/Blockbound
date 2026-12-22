import type { Db, Sql } from './db';
import { newId } from './util';

const LENGTH = 30_000, RENEW = 10_000;

/**
 * Which server process may write worlds. Hosts start a new process before
 * they stop the old one, and two of them saving the same world would undo
 * each other's work. The lease is held only while worlds are open, and each
 * save checks it in the same transaction, so a process that lost it (stuck
 * for a while, say) can write nothing over what the new one has done.
 */
export class Lease {
  readonly me = newId();
  private held = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(private db: Db, private lost: () => void) {}

  /** Wait until it is ours. False: somebody else still has it after `patience` ms. */
  async take(patience = 45_000): Promise<boolean> {
    if (this.held) return true;
    for (const until = Date.now() + patience; ;) {
      const now = Date.now();
      // A file belongs to one computer: whoever starts last there has it.
      const free = this.db.kind === 'sqlite' ? '1 = 1' : 'lease.ends < ? OR lease.holder = excluded.holder', values = this.db.kind === 'sqlite' ? [] : [now];
      const n = await this.db.run(`INSERT INTO lease (k, holder, ends) VALUES (1, ?, ?) ON CONFLICT (k) DO UPDATE SET holder = excluded.holder, ends = excluded.ends WHERE ${free}`, this.me, now + LENGTH, ...values);
      if (n) break;
      if (now > until) return false;
      await new Promise((go) => setTimeout(go, 500));
    }
    this.held = true;
    this.timer ??= setInterval(() => void this.renew(), RENEW);
    return true;
  }

  private async renew(): Promise<void> {
    try {
      if (!(await this.db.run('UPDATE lease SET ends = ? WHERE k = 1 AND holder = ?', Date.now() + LENGTH, this.me)) && this.held) { this.stop(); this.lost(); }
    } catch (e) { console.warn('Could not renew the lease:', (e as Error).message); }
  }

  async check(q: Sql): Promise<void> {
    if (!(await q.run('UPDATE lease SET ends = ? WHERE k = 1 AND holder = ?', Date.now() + LENGTH, this.me))) throw new Error('Another server process has taken over; nothing is written.');
  }

  private stop(): void { this.held = false; if (this.timer) clearInterval(this.timer); this.timer = null; }
  async drop(): Promise<void> {
    if (!this.held) return;
    this.stop();
    await this.db.run('UPDATE lease SET ends = 0 WHERE k = 1 AND holder = ?', this.me);
  }
}
