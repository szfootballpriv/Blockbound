import type { Page } from '@playwright/test';

/** Setting the scene for a player in the page: what they carry, where they stand, what is round them. */
export const NETHER = 'blockbound:the_nether';
export type Stack = { item: string; count: number; damage?: number; ench?: Record<string, number> };
export const S = (item: string, count = 1, more: Partial<Stack> = {}): Stack => ({ item: `blockbound:${item}`, count, ...more });

/** Fill this player's slots. */
export const pack = (page: Page, slots: (Stack | null)[]) => page.evaluate((slots) => {
  const g = window.__blockbound!.game!, p = me(); function me() { return [...g.dimensions!.players()].find((q) => q.id === g.playerId)!; }
  p.inventory.slots.fill(null);
  slots.forEach((s, i) => { p.inventory.slots[i] = s as never; });
  p.sent.invDirty = true;
}, slots);
export const state = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!, p = [...g.dimensions!.players()].find((q) => q.id === g.playerId)!;
  return { dim: g.world.dimension.id, health: p.stats.health, dead: p.stats.dead, spawn: p.spawnPoint, slots: p.inventory.slots as (Stack | null)[], x: g.physics.x, y: g.physics.y, z: g.physics.z };
});
export const blockAt = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => { const b = window.__blockbound!; return b.registry.blockName(b.game!.world.getBlock(x, y, z)).slice(11); }, [x, y, z]);
export const put = (page: Page, x: number, y: number, z: number, name: string) => page.evaluate(([x, y, z, name]) => {
  const b = window.__blockbound!, g = b.game!;
  g.dimensions!.get(g.world.dimension.id)!.server.world.setBlock(x as number, y as number, z as number, b.registry.blockId(`blockbound:${name}`));
}, [x, y, z, name] as const);
/** Stand here and look there. */
export const face = async (page: Page, from: [number, number, number], x: number, y: number, z: number) => {
  await page.evaluate(([from, x, y, z]) => {
    const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, [fx, fy, fz] = from as number[];
    s.teleport(s.players.get(g.playerId)!, fx, fy, fz);
    window.__blockbound!.input.takeLook();
    const dx = (x as number) - fx, dy = (y as number) - fy - 1.62, dz = (z as number) - fz;
    g.yaw = Math.atan2(-dx, -dz); g.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }, [from, x, y, z] as const);
  await page.waitForTimeout(400);
};


/** To the Nether, onto a platform of its own at y 99, with no mobs but those put there. */
export async function toPlatform(page: Page, size = 17): Promise<void> {
  await page.evaluate(([id, size]) => {
    const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!, there = g.dimensions!.get(id as never)!.server;
    g.server.mobs.spawning = there.mobs.spawning = false;
    g.dimensions!.travel(p, { to: id as never, x: 8, y: 100, z: 8, reach: 1, arrive: (s) => {
      const w = s.world, name = window.__blockbound!.registry.blockId;
      for (let x = 0; x < (size as number); x++) for (let z = 0; z < (size as number); z++) for (let y = 99; y < 106; y++) w.setBlock(x, y, z, y === 99 ? name('blockbound:obsidian') : 0);
      return { x: 8.5, y: 100, z: 8.5 };
    } });
  }, [NETHER, size] as const);
  await page.waitForFunction((id) => { const g = window.__blockbound!.game!; return g.world.dimension.id === id && !g.travelling; }, NETHER, { timeout: 90_000 });
  await page.waitForTimeout(1500);
}
