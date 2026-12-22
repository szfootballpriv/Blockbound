/** A scroll event, as far as it matters here. */
export interface Scroll { deltaY: number; deltaMode: number; timeStamp: number }

/** A mouse wheel moves the page this much or more with each click; a finger on a smooth surface sends less, many times over. */
const CLICK = 50;
/** Chrome on a Mac gives a click of an ordinary wheel as multiples of this. */
const MAC_CLICK = 4.000244140625;
/** How far a finger slides for one slot, in pixels, and how soon the next can follow, in ms. */
const SLIDE = 80, REST = 70;

/**
 * Turns scrolling into steps along the hotbar. A click of a wheel is a step.
 * An Apple mouse or a trackpad has no clicks: it sends a stream of small
 * movements and goes on by itself after the finger has left. Those are added
 * up, a step for every bit of way, and the coasting at the end counts for
 * nothing. `sensitivity` scales either (vanilla Scroll Sensitivity); 0 is off.
 */
export class WheelSteps {
  private sum = 0;
  private last = -1e9;
  private lastStep = -1e9;
  private lastSmooth = -1e9;
  private lastSize = 0;
  private peak = 0;

  steps(e: Scroll, sensitivity: number): number {
    // (Firefox says how it counts only to those who ask before looking at the number.)
    const lines = e.deltaMode !== 0, d = e.deltaY, size = Math.abs(d), now = e.timeStamp;
    if (d === 0 || sensitivity <= 0) return 0;
    if (now - this.last > 600 || Math.sign(d) !== Math.sign(this.sum)) this.sum = 0;
    if (now - this.last > 150) this.peak = 0;
    this.last = now;
    const macClicks = size / MAC_CLICK, smooth = !lines && (now - this.lastSmooth < 200 || (size < CLICK && !(size % 1 && Math.abs(macClicks - Math.round(macClicks)) < 1e-6)));
    if (!smooth) {
      this.sum += Math.sign(d) * sensitivity;
      const n = Math.trunc(this.sum + Math.sign(d) * 1e-9);
      this.sum -= n;
      return n;
    }
    this.lastSmooth = now;
    // A fresh push while it still coasts counts again.
    if (size > this.lastSize * 2 + 4) this.peak = 0;
    this.lastSize = size;
    this.peak = Math.max(this.peak, size);
    if (size < this.peak * 0.35) return 0;
    this.sum += d / SLIDE * sensitivity;
    if (Math.abs(this.sum) < 1 || now - this.lastStep < REST / Math.max(1, sensitivity)) return 0;
    this.lastStep = now;
    this.sum = 0;
    return Math.sign(d);
  }
}
