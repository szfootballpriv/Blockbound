import { describe, expect, it } from 'vitest';
import { moveBody, moveBox } from '../../src/player/physics';
import { STONE } from '../../src/world/blocks';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { flatWorld } from './helpers';

describe('walls hold', () => {
  it('a body whose edge is a rounding error past a wall is still stopped by it', () => {
    const w = flatWorld(1, 64);
    for (let y = 64; y < 67; y++) for (let k = -16; k < 32; k++) { w.setBlock(5, y, k, STONE); w.setBlock(k, y, 5, STONE); }
    for (const width of [0.35, 0.6, 0.8, 1.4]) for (const off of [-1e-15, 0, 1e-15, 5e-8]) for (const axis of ['x', 'z'] as const) for (const side of [-1, 1]) {
      const h = width / 2, at = side > 0 ? 6 + h - off : 5 - h + off;
      const body = () => ({ x: 8, y: 64, z: 8, vx: 0, vy: 0, vz: 0, onGround: true, horizontalCollision: false, [axis]: at });
      const a = body(), b = body(), d = -side * 0.2;
      for (let t = 0; t < 5; t++) {
        moveBox(a, h, 0.8, w, axis === 'x' ? d : 0, -0.08, axis === 'z' ? d : 0, true);
        moveBody(b, h, 0.8, w, axis === 'x' ? d : 0, -0.08, axis === 'z' ? d : 0);
      }
      const why = `width ${width}, ${off} in, ${axis} ${side}`;
      expect(Math.abs(a[axis] - at), why).toBeLessThan(1e-6);
      expect(Math.abs(b[axis] - at), why).toBeLessThan(1e-6);
      expect(a.y, why).toBe(64);
    }
  });
});

describe('the edge of the loaded world', () => {
  function edge(type: 'pig' | 'salmon') {
    const w = flatWorld(0, 64);
    const s = new GameServer(w, { seed: 3, spawn: { x: 8, y: 64, z: 8 } });
    s.mobs.spawning = false;
    s.addPlayer(createServerPlayer({ id: 'p', x: 8, y: 64, z: 8, gameMode: 'creative', send: () => {} }));
    const m = s.mobs.spawn(type, 15.9, 64, 8, 0);
    m.noAi = true;
    return { w, s, m };
  }

  it('holds a mob back but does not suffocate it', () => {
    const { s, m } = edge('pig');
    for (let t = 0; t < 200; t++) s.tick();
    expect(m.health).toBe(m.maxHealth);
  });

  it('while real rock around its head still does', () => {
    const { w, s, m } = edge('pig');
    m.x = 8.5; m.z = 4.5;
    w.setBlock(8, 64, 4, STONE);
    for (let t = 0; t < 60 && m.alive; t++) s.tick();
    expect(m.health).toBeLessThan(m.maxHealth);
  });
});
