import { describe, expect, it } from 'vitest';
import { find, visit } from './places';

/** A village as the land makes it, and what goes on in it. */
describe('a village of the land itself', () => {
  const p = find('village'), v = visit(p), { server } = v;
  v.stand(p.heart[0], 120, p.heart[2]);
  const all = (type: string) => [...server.mobs.mobs.values()].filter((m) => m.type === type && m.alive);
  const folk = () => all('villager');

  it('has people and a golem, and by day they find work of many kinds and beds of their own', () => {
    server.sim.time.day = 2000;
    v.run(1);
    expect(folk().length).toBeGreaterThanOrEqual(8);
    expect(all('iron_golem')).toHaveLength(1);
    v.run(1000);
    const jobs = folk().map((m) => m.trader!.job).filter((j) => j !== 'none'), beds = folk().map((m) => m.trader!.bed).filter((b) => b).map((b) => `${b!.x},${b!.y},${b!.z}`), work = folk().map((m) => m.trader!.work).filter((b) => b).map((b) => `${b!.x},${b!.y},${b!.z}`);
    expect(jobs.length).toBeGreaterThanOrEqual(3);
    expect(new Set(jobs).size).toBeGreaterThanOrEqual(3);
    expect(beds.length).toBeGreaterThanOrEqual(folk().length / 2);
    expect(new Set(beds).size).toBe(beds.length);
    expect(new Set(work).size).toBe(work.length);
  }, 30000);

  it('whoever has a bed is in it at night, in at the door from the path and all', () => {
    server.sim.time.day = 13000;
    v.run(1000);
    expect(folk().filter((m) => m.trader!.bed && !m.sleeping).map((m) => [m.x, m.y, m.z, m.trader!.bed])).toEqual([]);
  }, 30000);

  it('is besieged by twenty zombies from one side when its night has come, and not when all is peaceful', () => {
    const siege = (server.mobs as unknown as { siege: { begin(): boolean } }).siege;
    server.sim.time.day = 18200;
    v.stand(p.heart[0], p.heart[1] + 20, p.heart[2]);
    server.setDifficulty('peaceful');
    v.run(1); // (the night is counted)
    expect(siege.begin()).toBe(true);
    v.run(60);
    expect(all('zombie')).toHaveLength(0);
    server.setDifficulty('normal');
    server.mobs.spawning = true; (server.mobs.spawner as unknown as { host: { monsters(): boolean } }).host.monsters = () => false; // nobody else comes
    expect(siege.begin()).toBe(true);
    v.run(50);
    const z = all('zombie');
    expect(z.length).toBeGreaterThan(10); expect(z.length).toBeLessThanOrEqual(25);
    const cx = z.reduce((n, m) => n + m.x, 0) / z.length, cz = z.reduce((n, m) => n + m.z, 0) / z.length;
    expect(z.filter((m) => Math.hypot(m.x - cx, m.z - cz) < 16).length).toBeGreaterThan(z.length * 0.7);
    // They come for the people, and the people and their golem answer.
    v.run(300);
    expect(all('zombie').some((m) => m.target !== null) || all('zombie').length < z.length).toBe(true);
  }, 30000);
});
