import type { ArenaSide, ArenaView } from '../src/net/wire';
import { STARTS } from '../src/pvp/arena';
import { DEFAULT_LAYOUT, type KitLayout, type MatchSetup } from '../src/pvp/kit';
import { Match } from '../src/pvp/match';
import type { GameServer, ServerPlayer } from '../src/server/GameServer';

/** The winner may stand there this long before the next pair is called. */
const NEXT_TICKS = 100;

/**
 * PvP practice between players: the same match as against the bot (Stage 6),
 * with a queue. Two fight, the rest watch from the air; whoever wins the
 * match stays, whoever loses goes to the end of the queue.
 */
export class ArenaHost {
  private queue: string[] = [];
  private match: Match | null = null;
  private fighting: [string, string] | null = null;
  private wait = 0;
  private layouts = new Map<string, KitLayout>();
  private sinceTold = 0;

  constructor(private server: GameServer, private setup: MatchSetup, private tell: (v: ArenaView | null) => void) {
    server.sim.still = true;
    server.mobs.spawning = false;
  }

  /** How somebody wants their kit laid out: from the next round on, also in the middle of a match. */
  layout(id: string, l: KitLayout): void {
    this.layouts.set(id, l);
    if (this.fighting?.includes(id) && this.match) this.match.layouts[id] = l;
  }

  joined(p: ServerPlayer): void {
    this.queue.push(p.id);
    this.watch(p);
    this.next();
    this.tell(this.view());
  }

  left(id: string): void {
    this.queue = this.queue.filter((q) => q !== id);
    this.layouts.delete(id);
    if (this.fighting?.includes(id)) {
      // Whoever is still there has won.
      const other = this.fighting[0] === id ? this.fighting[1] : this.fighting[0];
      this.stop();
      if (this.server.players.has(other)) { this.queue.unshift(other); this.watch(this.server.players.get(other)!); }
    }
    this.next();
    this.tell(this.view());
  }

  private stop(): void {
    this.match?.restore();
    this.server.hold(false);
    this.server.rules = null;
    this.fighting = null;
    this.wait = 0;
  }

  /** Up among the watchers, with nothing in hand. */
  private watch(p: ServerPlayer): void {
    p.inventory.load({ slots: [], selected: 0, cursor: null });
    this.server.renew(p, STARTS[0].x, STARTS[0].y + 9, STARTS[0].z + 6, 0);
    this.server.setGameMode(p, 'spectator');
  }

  private next(): void {
    if (this.fighting || this.queue.length < 2) return;
    const pair = this.queue.splice(0, 2) as [string, string];
    this.fighting = pair;
    for (const id of pair) this.server.setGameMode(this.server.players.get(id)!, 'survival');
    const layouts = Object.fromEntries(pair.map((id) => [id, this.layouts.get(id) ?? DEFAULT_LAYOUT]));
    if (this.match) {
      this.server.rules = this.match;
      this.match.between(pair, layouts);
    } else {
      this.match = new Match(this.server, this.setup, layouts, pair);
      this.match.onChange = () => { this.sinceTold = 0; this.tell(this.view()); };
      this.match.start();
    }
  }

  tick(): void {
    const m = this.match;
    if (!m || !this.fighting) return;
    if (m.state.phase === 'done') {
      if (++this.wait < NEXT_TICKS) return;
      const winner = m.state.winner!, loser = m.other(winner);
      this.stop();
      this.queue.unshift(winner);
      this.queue.push(loser);
      for (const id of [winner, loser]) { const p = this.server.players.get(id); if (p) this.watch(p); }
      this.next();
      this.tell(this.view());
      return;
    }
    m.tick();
    // Health moves between the turns of the match: four times a second is enough for the bars.
    if (++this.sinceTold >= 5) { this.sinceTold = 0; this.tell(this.view()); }
  }

  view(): ArenaView | null {
    const m = this.match, names = this.queue.map((id) => this.server.players.get(id)?.name ?? '');
    if (!m || !this.fighting) return null;
    const side = (id: string): ArenaSide => {
      const p = this.server.players.get(id), up = !!p && !p.stats.dead;
      return { id, name: p?.name ?? '', health: up ? p.stats.health : 0, absorption: up ? p.stats.absorption : 0, score: m.state.score[id] ?? 0 };
    };
    const { phase, round, ticks, winner, message } = m.state;
    return { a: side(this.fighting[0]), b: side(this.fighting[1]), phase, round, rounds: this.setup.rounds, ticks, winner, message, waiting: names };
  }
}
