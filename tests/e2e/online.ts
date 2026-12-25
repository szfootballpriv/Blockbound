import { chromium, devices, expect, type Browser, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { testApp } from '../net/app';
import { waitPlaying } from './helpers';

const executablePath = process.env.CHROMIUM_PATH ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
export const PASSWORD = 'correct horse 9';

/** The real server on a port of its own, serving the built game: pages of it connect back to where they came from. */
export async function onlineApp(more: Parameters<typeof testApp>[0] = {}) {
  const app = await testApp({ site: 'dist', ...more });
  return { ...app, web: `http://127.0.0.1:${app.port}` };
}
export type OnlineApp = Awaited<ReturnType<typeof onlineApp>>;

/** A player with a browser of their own (another process, sharing nothing with the others). */
export class WebPlayer {
  errors: string[] = [];
  private constructor(readonly browser: Browser, readonly page: Page, readonly name: string, readonly phone: boolean) {}

  static async open(web: string, name: string, phone = false): Promise<WebPlayer> {
    const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
    const context = await browser.newContext(phone ? { ...devices['Pixel 7 landscape'] } : { viewport: { width: 960, height: 600 } });
    const page = await context.newPage(), p = new WebPlayer(browser, page, name, phone);
    page.setDefaultTimeout(12_000);
    page.on('pageerror', (e) => p.errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/404|WebSocket connection|cancelable=false/.test(m.text())) p.errors.push(m.text()); });
    await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })); });
    await page.goto(web);
    await page.waitForFunction(() => window.__blockbound?.wardrobe, null, { timeout: 60_000 });
    return p;
  }

  async press(selector: string): Promise<void> { if (this.phone) await this.page.tap(selector); else await this.page.click(selector); }

  /** Press a button that goes through its choices until it shows the one meant. */
  async choose(selector: string, text: string): Promise<void> {
    const b = this.page.locator(selector), seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const now = (await b.textContent())!.trim();
      if (now === text) return;
      seen.push(now);
      await this.press(selector);
      await expect(b).not.toHaveText(now);
    }
    throw new Error(`${selector} never says "${text}", only ${seen.join(', ')}`);
  }

  /** Make an account the way anyone would. */
  async signUp(): Promise<this> {
    await this.press('[data-screen=main] [data-action=multiplayer]');
    await this.press('[data-screen=net-login] [data-action=signup]');
    await this.page.fill('input[name=username]', this.name);
    await this.page.fill('input[name=password]', PASSWORD);
    await this.page.fill('input[name=again]', PASSWORD);
    await this.press('[data-action=go]');
    await this.press('[data-screen=net-code] [data-action=done]');
    await this.page.waitForSelector('[data-screen=net-lobby]');
    return this;
  }
  /** From the lobby, by the server's code. */
  async joinByCode(code: string, password?: string): Promise<void> {
    await this.press('[data-tab=servers]');
    await this.press('[data-foot] [data-action=code]');
    await this.page.fill('input[name=code]', code);
    await this.press('[data-screen=net-code-entry] [data-action=go]');
    if (password !== undefined) { await this.page.fill('[data-screen=net-password] input[name=password]', password); await this.press('[data-screen=net-password] [data-action=go]'); } else await this.press('[data-screen=net-server] [data-action=join]');
  }
  async playing(): Promise<void> {
    await waitPlaying(this.page);
    await this.page.waitForFunction(() => { const g = window.__blockbound!.game!; return g.chunkRenderer.pendingWork === 0 && g.link!.pendingChunks === 0; }, null, { timeout: 40_000 });
  }
  /** Ask the server for something as this player, past the screens. */
  ask<T = any>(op: string, d: unknown = {}): Promise<T> { return this.page.evaluate(([op, d]) => window.__blockbound!.online.ask(op as string, d), [op, d]) as Promise<T>; }

  /** What this player's own game holds. */
  look(yaw: number, pitch: number): Promise<void> {
    return this.page.evaluate(([y, p]) => { const b = window.__blockbound!, g = b.game!; b.input.takeLook(); g.yaw = (y * Math.PI) / 180; g.pitch = (p * Math.PI) / 180; }, [yaw, pitch]);
  }
  block(x: number, y: number, z: number): Promise<string> { return this.page.evaluate(([x, y, z]) => { const b = window.__blockbound!; return b.registry.blockName(b.game!.world.getBlock(x, y, z)); }, [x, y, z]); }
  me() { return this.page.evaluate(() => { const g = window.__blockbound!.game!, p = g.physics, s = g.inventory; return { x: p.x, y: p.y, z: p.z, state: g.state, id: g.playerId, slots: s.slots.map((i) => (i ? { item: i.item, count: i.count } : null)), selected: s.selected, stats: g.stats, wrong: g.link?.wrongGuesses ?? 0 }; }); }
  /** Another player as drawn here. */
  sees(name: string): Promise<{ x: number; y: number; z: number; hurt: number; flags: number } | null> {
    return this.page.evaluate((name) => {
      for (const r of (window.__blockbound!.game!.others as any).players.values()) if (r.name === name) return { x: r.x, y: r.y, z: r.z, hurt: r.hurtTime, flags: r.flags };
      return null;
    }, name);
  }
  mobs(): Promise<{ id: number; type: string; x: number; y: number; z: number }[]> {
    return this.page.evaluate(() => [...(window.__blockbound!.game!.mobs as any).mobs.entries()].map(([id, m]: [number, any]) => ({ id, type: m.type, x: m.x, y: m.y, z: m.z })));
  }
  shot(name: string): Promise<unknown> { return this.page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/${name}.png` }); }
  close(): Promise<void> { return this.browser.close(); }
}
