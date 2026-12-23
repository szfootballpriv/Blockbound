/** A picture this often is what one aims for (60 a second), with a little slack for uneven clocks. */
const GOOD_MS = 18, SLOW_MS = 20;
/** How long one looks before deciding, and how many pictures at least. */
const WINDOW_MS = 700, WINDOW_FRAMES = 12;
export const PACE_STEPS = [1, 0.8, 0.64, 0.5];

/**
 * Dynamic resolution: draws fewer pixels while the graphics card cannot keep
 * up, and more again once it can. It only looks at how far apart pictures are
 * and how long the game itself worked on each. If the game is what takes the
 * time, or fewer pixels do not help (a phone in low power mode shows 30
 * pictures a second whatever one does), the full picture comes back.
 */
export class Pace {
  private step = 0;
  private sum = 0;
  private work = 0;
  private frames = 0;
  /** Pictures just after a change say nothing. */
  private skip = 0;
  /** How far apart pictures were before the first step down. */
  private before = 0;
  private good = 0;
  private patience = 8000;
  private raisedFor = Infinity;
  private rest = 0;

  get scale(): number { return PACE_STEPS[this.step]; }

  reset(): void { this.step = this.sum = this.work = this.frames = this.good = this.before = this.rest = 0; this.skip = 10; this.patience = 8000; this.raisedFor = Infinity; }

  /** One picture: `interval` ms after the last, of which the game worked `work` ms. True when the scale changed. */
  frame(interval: number, work: number): boolean {
    if (this.skip > 0) { this.skip--; return false; }
    if (interval > 250) return false; // a hidden page, a world being loaded
    this.sum += interval; this.work += work; this.frames++;
    this.raisedFor += interval;
    if (this.rest > 0) this.rest -= interval;
    if (this.sum < WINDOW_MS || this.frames < WINDOW_FRAMES) return false;
    const every = this.sum / this.frames, own = this.work / this.frames, time = this.sum;
    this.sum = this.work = this.frames = 0;
    if (every > SLOW_MS) {
      this.good = 0;
      if (this.rest > 0 || own > every * 0.7) return false;
      if (this.raisedFor < 5000) this.patience = Math.min(120_000, this.patience * 2); // more was too much
      this.raisedFor = Infinity;
      if (this.step === 0) this.before = every;
      if (this.step < PACE_STEPS.length - 1) return this.to(this.step + 1);
      // As few pixels as there may be: did it do any good?
      if (every > this.before * 0.9) { this.rest = 60_000; return this.to(0); }
      return false;
    }
    if (every > GOOD_MS || this.step === 0) { this.good = 0; return false; }
    this.good += time;
    if (this.good < this.patience) return false;
    this.raisedFor = 0;
    return this.to(this.step - 1);
  }

  private to(step: number): boolean { this.step = step; this.good = 0; this.skip = 6; return true; }
}
