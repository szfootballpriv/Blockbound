import { expect, it } from 'vitest';
import { field } from './fighters';
import * as B from '../../src/world/blocks';
import { findPath } from '../../src/server/mobs/pathfinding';

/** A loft three blocks up with a ladder to it, as in the tall houses of villages. */
const loft = () => {
  const f = field(), id = (n: string) => B.blockIdByName(`blockbound:${n}`)!;
  for (let x = 3; x <= 7; x++) for (let z = 3; z <= 7; z++) f.world.setBlock(x, 66, z, id('oak_planks'));
  for (let y = 64; y <= 66; y++) { f.world.setBlock(3, y, 2, id('oak_planks')); f.world.setBlock(3, y, 3, id('ladder')); }
  return f;
};

it('a villager goes up a ladder and down again; a zombie does not know how', () => {
  const { server, world, run } = loft();
  const z = server.mobs.spawn('zombie', 6.5, 64, 6.5);
  expect(findPath(world, z, 6, 67, 5, 512)?.reached).toBe(false);
  server.mobs.remove(z);
  const m = server.mobs.spawn('villager', 6.5, 64, 6.5);
  const go = (x: number, y: number, z: number) => { m.noAi = false; for (let i = 0; i < 30 && Math.hypot(m.x - x, m.y - y, m.z - z) > 1.2; i++) { if (!m.navigating) m.navigateTo(world, x, y, z, 0.5, 512); run(10); } return Math.hypot(m.x - x, m.y - y, m.z - z); };
  expect(go(6.5, 67, 5.5)).toBeLessThan(1.3);
  expect(go(6.5, 64, 6.5)).toBeLessThan(1.3);
  expect(m.health).toBe(m.maxHealth);
});
