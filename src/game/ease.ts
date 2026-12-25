/**
 * In a world of one's own the page does everything itself, and a hundred
 * animals that think far off cost pictures here. So the time its turns take is
 * watched: when they take long, mobs far from the player have fewer of them
 * (MobManager.strain, as on a strained server; server/strain.ts).
 */
export class Ease {
  /** 0 to 3. */
  level = 0;
  private sum = 0;
  private turns = 0;
  private bad = 0;
  private good = 0;
  /** A turn that took this many milliseconds. Settles once a second. */
  took(ms: number): void {
    // (One long halt, as when land is made or saved, is not more than one long turn.)
    this.sum += Math.min(ms, 40);
    if (++this.turns < 20) return;
    const mean = this.sum / this.turns;
    this.sum = this.turns = 0;
    if (mean > UP[this.level]) { this.good = 0; if (++this.bad >= 2) { this.level++; this.bad = 0; } return; }
    this.bad = 0;
    if (mean > DOWN[this.level]) this.good = 0;
    else if (++this.good >= 10) { this.level--; this.good = 0; }
  }
}
/** Milliseconds a turn: above it one step harder, below it one step easier (each about half of what brought it here, or it would swing to and fro). */
const UP = [6, 9, 14, Infinity], DOWN = [-1, 2.5, 4, 6];
