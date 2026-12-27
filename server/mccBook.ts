import { GAME_IDS, gameOf, type GameId } from '../src/mcc/games';
import { addOutcome, pastOf, readStats, PAST_MOST, type Outcome, type PastMatch } from '../src/mcc/stats';
import type { RecordsAnswer, StatsAnswer } from '../src/mcc/view';
import { Turns, type Db } from './db';

const AGAIN_MS = 15_000, RECORDS = 20;

/**
 * What players reached in the minigames, in tables of its own: nothing of it
 * touches what is counted of worlds. Every match counts once for everybody
 * in it, however often it is written: its key and the player are the key of
 * its row, and both the row and what follows from it go in together.
 */
export class MccBook {
  private turns = new Turns();
  private waiting: { account: string; o: Outcome }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private db: Db) {}

  /** Written soon; if the database is away, again until it is there. */
  record(account: string, o: Outcome): void { this.waiting.push({ account, o }); void this.flush(); }

  flush(): Promise<void> {
    return this.turns.run(async () => {
      while (this.waiting.length) {
        const w = this.waiting[0];
        try { await this.write(w.account, w.o); this.waiting.shift(); } catch (e) {
          console.error('A minigame result could not be written yet:', e);
          this.timer ??= setTimeout(() => { this.timer = null; void this.flush(); }, AGAIN_MS);
          this.timer.unref?.();
          return;
        }
      }
    });
  }

  private write(account: string, o: Outcome): Promise<void> {
    return this.db.tx(async (q) => {
      if (await q.one('SELECT id FROM mcc_past WHERE id = ? AND account = ?', o.key, account)) return;
      if (!(await q.one('SELECT id FROM accounts WHERE id = ?', account))) return; // gone meanwhile
      await q.run('INSERT INTO mcc_past (id, account, at, data) VALUES (?, ?, ?, ?) ON CONFLICT (id, account) DO NOTHING', o.key, account, o.at, JSON.stringify(pastOf(o)));
      const was = await q.one<{ data: string }>('SELECT data FROM mcc_stats WHERE account = ? AND game = ?', account, o.game), now = addOutcome(readStats(was ? JSON.parse(was.data) : null), o);
      await q.run('INSERT INTO mcc_stats (account, game, data) VALUES (?, ?, ?) ON CONFLICT (account, game) DO UPDATE SET data = excluded.data', account, o.game, JSON.stringify(now));
      for (const [map, ticks] of Object.entries(o.times)) await q.run('INSERT INTO mcc_best (map, account, ticks, at) VALUES (?, ?, ?, ?) ON CONFLICT (map, account) DO UPDATE SET ticks = excluded.ticks, at = excluded.at WHERE excluded.ticks < mcc_best.ticks', `${o.game}:${map}`, account, ticks, o.at);
      // Only the latest are kept.
      const old = await q.all<{ at: number }>('SELECT at FROM mcc_past WHERE account = ? ORDER BY at DESC LIMIT 1 OFFSET ?', account, PAST_MOST);
      if (old.length) await q.run('DELETE FROM mcc_past WHERE account = ? AND at <= ?', account, old[0].at);
    });
  }

  async stats(account: string, name: string): Promise<StatsAnswer> {
    await this.flush();
    const games: StatsAnswer['games'] = {};
    for (const r of await this.db.all<{ game: string; data: string }>('SELECT game, data FROM mcc_stats WHERE account = ?', account)) if (GAME_IDS.includes(r.game as GameId)) games[r.game as GameId] = readStats(JSON.parse(r.data));
    const past = (await this.db.all<{ data: string }>('SELECT data FROM mcc_past WHERE account = ? ORDER BY at DESC LIMIT ?', account, PAST_MOST)).map((r) => JSON.parse(r.data) as PastMatch);
    return { name, games, past };
  }

  async records(game: unknown, map: unknown): Promise<RecordsAnswer> {
    const g = gameOf(game), m = g?.maps.find((x) => x.id === map);
    if (!g || !m) return { rows: [] };
    await this.flush();
    const rows = await this.db.all<{ tag: string; ticks: number; at: number }>('SELECT a.tag AS tag, b.ticks AS ticks, b.at AS at FROM mcc_best b JOIN accounts a ON a.id = b.account WHERE b.map = ? ORDER BY b.ticks, b.at LIMIT ?', `${g.id}:${m.id}`, RECORDS);
    return { rows: rows.map((r) => ({ name: r.tag, ticks: Number(r.ticks), at: Number(r.at) })) };
  }

  /** An account goes, and all this with it. */
  forget(account: string): Promise<void> {
    this.waiting = this.waiting.filter((w) => w.account !== account);
    return this.turns.run(async () => { for (const t of ['mcc_past', 'mcc_stats', 'mcc_best']) await this.db.run(`DELETE FROM ${t} WHERE account = ?`, account); });
  }
  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }
}
