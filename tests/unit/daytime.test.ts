import { describe, expect, it } from 'vitest';
import { DAY_LENGTH, isDay, moonPhase, skyDarken, starBrightness, sunDirection, sunriseColor, timeOfDay } from '../../src/world/daytime';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

describe('day/night cycle', () => {
  it('follows the vanilla celestial angle: noon at 6000, midnight at 18000', () => {
    expect(timeOfDay(6000)).toBeCloseTo(0, 6);
    expect(timeOfDay(18000)).toBeCloseTo(0.5, 6);
    expect(timeOfDay(6000 + DAY_LENGTH * 3)).toBeCloseTo(0, 6);
    // The sun rises in the east (+X) and is overhead at noon.
    expect(sunDirection(timeOfDay(0))[0]).toBeGreaterThan(0.9);
    expect(sunDirection(timeOfDay(6000))[1]).toBeCloseTo(1, 6);
    expect(sunDirection(timeOfDay(12000))[0]).toBeLessThan(-0.9);
  });

  it('darkens the sky by 11 light levels at night, less in daytime, more in storms', () => {
    expect(skyDarken(timeOfDay(6000), 0, 0)).toBeCloseTo(0, 6);
    expect(skyDarken(timeOfDay(18000), 0, 0)).toBeCloseTo(11, 6);
    expect(skyDarken(timeOfDay(6000), 1, 1)).toBeGreaterThan(5);
    expect(isDay(6000, false, false)).toBe(true);
    expect(isDay(18000, false, false)).toBe(false);
    // Vanilla: you can sleep from about 12542 (dusk) and in thunderstorms.
    expect(isDay(12400, false, false)).toBe(true);
    expect(isDay(12600, false, false)).toBe(false);
    expect(isDay(6000, true, true)).toBe(false);
  });

  it('has sunrise colours only at dawn and dusk, stars at night and 8 moon phases', () => {
    expect(sunriseColor(timeOfDay(6000))).toBeNull();
    expect(sunriseColor(timeOfDay(18000))).toBeNull();
    expect(sunriseColor(timeOfDay(0))![3]).toBeGreaterThan(0.3);
    expect(sunriseColor(timeOfDay(12000))![3]).toBeGreaterThan(0.3);
    expect(starBrightness(timeOfDay(6000))).toBe(0);
    expect(starBrightness(timeOfDay(18000))).toBeCloseTo(0.5, 5);
    expect([0, 1, 7, 8, 9].map((d) => moonPhase(d * DAY_LENGTH))).toEqual([0, 1, 7, 0, 1]);
  });

  it('the server clock advances, is sent to players every second and restores from a save', () => {
    const world = flatWorld(1, 64);
    const server = new GameServer(world, { time: { day: 1000, game: 50 } });
    const msgs: ServerMessage[] = [];
    server.addPlayer(createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { msgs.push(structuredClone(m)); } }));
    expect(msgs.some((m) => m.t === 'time' && m.dayTime === 1000)).toBe(true);
    for (let i = 0; i < 40; i++) server.tick();
    expect(server.sim.time).toEqual({ day: 1040, game: 90 });
    const times = msgs.filter((m) => m.t === 'time');
    expect(times.length).toBe(3);
    server.setDayTime(18000);
    expect(msgs.at(-1)).toEqual({ t: 'time', dayTime: 18000, gameTime: 90 });
  });
});

describe('lightning', () => {
  it('sets fire where it strikes on Normal, hurts and ignites players nearby, burns items', () => {
    const world = flatWorld(1, 64);
    const server = new GameServer(world, { seed: 5 });
    const msgs: ServerMessage[] = [];
    const p = createServerPlayer({ id: 'p', x: 1.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { msgs.push(structuredClone(m)); } });
    server.addPlayer(p);
    const item = server.entities.spawnItem(0.5, 64, 2.5, { item: 'blockbound:stick', count: 1 }, [0, 0, 0])!;
    server.lightning(0, 64, 0);
    expect(B.FIRE_AGE[world.getBlock(0, 64, 0)]).toBeGreaterThanOrEqual(0);
    expect(p.stats.health).toBe(15);
    expect(p.stats.fire).toBeGreaterThan(100);
    expect(item.removed).toBe(true);
    expect(msgs.some((m) => m.t === 'lightning' && m.x === 0.5 && m.y === 64)).toBe(true);
    expect(msgs.some((m) => m.t === 'hurt' && m.cause === 'lightning')).toBe(true);
  });

  it('does not start fires on Easy, and strikes happen on their own in thunderstorms', () => {
    const world = flatWorld(2, 64);
    const server = new GameServer(world, { seed: 9, difficulty: 'easy' });
    server.lightning(3, 64, 3);
    expect(world.getBlock(3, 64, 3)).toBe(B.AIR);
    const strikes: number[][] = [];
    server.sim.onLightning = (x, y, z) => { strikes.push([x, y, z]); };
    server.addPlayer(createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => {} }));
    server.sim.setWeather('thunder', 1_000_000);
    // 25 chunks at 1/100000 per tick: about one strike in 4000 ticks.
    for (let i = 0; i < 40000 && strikes.length === 0; i++) server.sim.tick();
    expect(strikes.length).toBeGreaterThan(0);
    expect(strikes[0][1]).toBe(64);
  });
});
