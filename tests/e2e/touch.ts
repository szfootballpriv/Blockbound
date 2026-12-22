import type { CDPSession, Page } from '@playwright/test';
import { waitPlaying } from './helpers';

/** Multi-touch driver over the Chrome DevTools Protocol. */
export class Touch {
  private points = new Map<number, { x: number; y: number }>();
  constructor(private cdp: CDPSession) {}
  private async send(type: 'touchStart' | 'touchMove' | 'touchEnd') {
    const touchPoints = [...this.points.entries()].map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 2, radiusY: 2, force: 1 }));
    await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  async down(id: number, x: number, y: number) { this.points.set(id, { x, y }); await this.send('touchStart'); }
  async move(id: number, x: number, y: number, steps = 6) {
    const p = this.points.get(id)!;
    for (let i = 1; i <= steps; i++) {
      this.points.set(id, { x: p.x + ((x - p.x) * i) / steps, y: p.y + ((y - p.y) * i) / steps });
      await this.send('touchMove');
    }
  }
  /** A quick double tap: all four events are sent without waiting in between. */
  async doubleTap(id: number, x: number, y: number) {
    const pt = [{ x, y, id, radiusX: 2, radiusY: 2, force: 1 }];
    const sends = [
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }),
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }),
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    ];
    await Promise.all(sends);
  }
  /**
   * A quick tap of `ms` milliseconds, timed like a real finger: the end is
   * sent `ms` after the start without waiting for the page to handle the
   * start, and both carry their real times. (Waiting for each event to be
   * handled first stretched taps past the tap limit whenever a software-
   * rendered frame was slow.)
   */
  async tap(id: number, x: number, y: number, ms = 60) {
    const pt = [{ x, y, id, radiusX: 2, radiusY: 2, force: 1 }];
    const start = this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt, timestamp: Date.now() / 1000 });
    await new Promise((r) => setTimeout(r, ms));
    const end = this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: Date.now() / 1000 });
    await Promise.all([start, end]);
  }
  /** A quick tap and a second press that stays down, `ms` apart, timed like tap(). */
  async tapAndHold(id: number, x: number, y: number, ms = 60) {
    const pt = [{ x, y, id, radiusX: 2, radiusY: 2, force: 1 }], sends: Promise<unknown>[] = [];
    for (const [type, touchPoints] of [['touchStart', pt], ['touchEnd', []], ['touchStart', pt]] as const) {
      if (sends.length) await new Promise((r) => setTimeout(r, ms));
      sends.push(this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...touchPoints], timestamp: Date.now() / 1000 }));
    }
    this.points.set(id, { x, y });
    await Promise.all(sends);
  }
  async up(id: number) {
    this.points.delete(id);
    // touchEnd lists the remaining touches; the ended one is inferred.
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...this.points.entries()].map(([i, p]) => ({ x: p.x, y: p.y, id: i })) });
  }
}

export async function createTouchWorld(page: Page, mode: 'survival' | 'creative' | 'hardcore' = 'creative', seed = 'touch-seed'): Promise<Touch> {
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.tap('[data-action=singleplayer]');
  await page.tap('[data-action=create]');
  await page.fill('#world-seed', seed);
  // The Game Mode button cycles Survival, Hardcore, Creative (vanilla's order).
  for (let i = 0; i < { survival: 0, hardcore: 1, creative: 2 }[mode]; i++) await page.tap('[data-action=mode]');
  await page.tap('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  return new Touch(await page.context().newCDPSession(page));
}

