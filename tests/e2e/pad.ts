import type { Page } from '@playwright/test';

/** A pretend controller in the browser's standard layout: `pad(page)` sets sticks and buttons as if held in someone's hands. */
export async function plugIn(page: Page, id = 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)'): Promise<void> {
  await page.addInitScript((id) => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), p = { id, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 };
    (window as any).pad = p;
    Object.defineProperty(navigator, 'getGamepads', { value: () => (p.connected ? [p, null, null, null] : [null, null, null, null]) });
  }, id);
}
export const BUTTON = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;
export type Button = keyof typeof BUTTON;
export const sticks = (page: Page, lx = 0, ly = 0, rx = 0, ry = 0) => page.evaluate((a) => { const p = (window as any).pad; p.axes = a; p.timestamp = performance.now(); }, [lx, ly, rx, ry]);
export const button = (page: Page, b: Button, down: boolean) => page.evaluate(([i, d]) => { const p = (window as any).pad, k = p.buttons[i as number]; k.pressed = d; k.value = d ? 1 : 0; p.timestamp = performance.now(); }, [BUTTON[b], down] as const);
/** Down for some frames of the game and up again. */
export async function tap(page: Page, b: Button): Promise<void> {
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await button(page, b, true); await frames(); await button(page, b, false); await frames();
}

/** A tank of water high up, 41 blocks long and wide and nine deep, with a stone rim; the player stands on its rim. Returns its middle and the height of the water. */
export async function tank(page: Page): Promise<{ x: number; y: number; z: number }> {
  return page.evaluate(() => {
    const b = window.__blockbound!, g = b.game!, s = g.server, p = s.players.get('local')!, water = b.registry.blockId('blockbound:water')!, stone = b.registry.blockId('blockbound:stone')!;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.sim.time.day = 5000;
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z), y = 150;
    for (let x = -21; x <= 21; x++) for (let z = -21; z <= 21; z++) for (let k = 0; k <= 9; k++) s.world.setBlock(x0 + x, y - k, z0 + z, k === 9 || Math.abs(x) === 21 || Math.abs(z) === 21 ? stone : water);
    s.teleport(p, x0 + 0.5, y + 1, z0 + 21.5);
    return { x: x0 + 0.5, y: y + 1, z: z0 + 0.5 };
  });
}
/** A craft in the tank with the player at its helm. */
export async function board(page: Page, type: string, at: { x: number; y: number; z: number }): Promise<number> {
  const id = await page.evaluate(([type, at]) => {
    const s = window.__blockbound!.game!.server, m = s.mobs.spawn(type as 'submarine', at.x, at.y - 0.3, at.z + 14, 0);
    m.persistent = true;
    return m.id;
  }, [type, at] as const);
  await page.waitForTimeout(500);
  await page.evaluate((id) => {
    const s = window.__blockbound!.game!.server, p = s.players.get('local')!, m = s.mobs.mobs.get(id)!;
    s.teleport(p, m.x, at0(m), m.z + 2);
    function at0(m: { y: number }) { return m.y + 1; }
  }, id);
  await page.waitForTimeout(300);
  await page.evaluate((id) => window.__blockbound!.game!.send({ t: 'interact', id }), id);
  await page.waitForFunction((id) => window.__blockbound!.game!.mount?.id === id, id, { timeout: 15_000 });
  return id;
}
export const where = (page: Page, id: number) => page.evaluate((id) => { const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!; return { x: m.x, y: m.y, z: m.z, yaw: m.yaw, riders: m.riders.length }; }, id);
