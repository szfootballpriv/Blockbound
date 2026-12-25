/**
 * A free host gives a tenth of a processor, dealt out every tenth of a second:
 * whoever has used it up stands still until the next deal. So when the clock
 * runs late, the work nobody waits for has to give way, in two steps: new land
 * is made in smaller bites with more rest between them (chunkWorker.ts), and
 * mobs far from everybody have fewer turns (MobManager.strain). On a machine
 * that keeps up neither happens.
 */
export class Strain {
  /** 0 to 4. */
  level = 0;
  /** Milliseconds a maker of land rests after each bite. */
  pause = 0;
  private late = 0;
  private steps = 0;
  private bad = 0;
  private good = 0;
  /** Every step of the clock: how late it came, in milliseconds. Settles once a second. */
  step(late: number): void {
    // (One long halt is not more than one late step.)
    this.late += Math.min(late, 250);
    if (++this.steps < 20) return;
    const mean = this.late / this.steps;
    this.late = this.steps = 0;
    if (mean > 12) { this.good = 0; this.bad++; this.pause = Math.min(PAUSE_MAX, this.pause * 1.5 + 6); if (this.bad >= 2) { this.level = Math.min(4, this.level + 1); this.bad = 0; } }
    else {
      this.bad = 0;
      if (mean > 4) { this.good = 0; return; }
      this.pause = this.pause < 2 ? 0 : this.pause * 0.85;
      if (++this.good >= 12 && this.level) { this.level--; this.good = 0; }
    }
  }
}
export const PAUSE_MAX = 60;
