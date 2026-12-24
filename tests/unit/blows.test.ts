import { describe, expect, it } from 'vitest';
import { foresee, thrown, type Striker, type Struck } from '../../src/net/blows';
import { Playback } from '../../src/net/playback';
import { createPhysicsState, tickPhysics, type MoveInput } from '../../src/player/physics';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';
import { MIN_Y, SECTIONS_PER_CHUNK, sectionIndex } from '../../src/world/constants';
import { World } from '../../src/world/World';

/** What a player far from the server sees of their own blows before it has answered. */

function flat(): World {
  const w = new World();
  for (const cx of [-1, 0]) for (const cz of [-1, 0]) {
    const sections: (Uint16Array | null)[] = Array(SECTIONS_PER_CHUNK).fill(null), si = Math.floor((63 - MIN_Y) / 16), s = sections[si] = new Uint16Array(4096);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) s[sectionIndex(x, 15, z)] = B.STONE;
    w.addChunk(new Chunk(cx, cz, sections));
  }
  return w;
}
const body = (o: Partial<Struck> = {}): Struck => ({ mob: false, x: 0.5, y: 64, z: 0.5, halfWidth: 0.3, height: 1.8, onGround: true, steady: 0, ...o });
const me = (o: Partial<Striker> = {}): Striker => ({ x: 0.5, y: 64, z: 3, yaw: 0, height: 1.8, eye: 1.62, onGround: true, falling: false, sprinting: false, strength: 1, knockback: 0, weapon: 'blockbound:iron_sword', ...o });

describe('a blow foreseen', () => {
  it('throws a player where their own game will take them', () => {
    const w = flat(), path = thrown(w, body(), [[0, 2.5, 0.4], [0, 1, 0.5]]);
    const p = createPhysicsState(0.5, 64, 0.5);
    p.onGround = true; p.vz = -0.7; p.vy = 0.4; // as GameServer.knock has it
    const still = { forward: 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw: 0, speed: 1 } as MoveInput;
    for (const at of path) {
      tickPhysics(p, still, w);
      expect(Math.hypot(p.x - 0.5 - at[0], p.y - 64 - at[1], p.z - 0.5 - at[2])).toBeLessThan(0.06);
    }
    expect(path.at(-1)![2]).toBeLessThan(-3);
    expect(Math.abs(path.at(-1)![1])).toBeLessThan(1e-6);
  });

  it('stops at a wall, spares whoever stands firm, and is nothing for one who cannot be moved', () => {
    const w = flat();
    for (const y of [64, 65, 66]) for (let x = -2; x < 3; x++) w.setBlock(x, y, -2, B.STONE);
    const push = [[0, 1, 0.4], [0, 1, 0.5]] as const;
    expect(thrown(w, body(), push).at(-1)![2]).toBeCloseTo(-1.2, 5);
    const free = flat(), far = -thrown(free, body(), push).at(-1)![2];
    expect(-thrown(free, body({ steady: 0.4 }), push).at(-1)![2]).toBeLessThan(far * 0.75);
    expect(thrown(free, body({ steady: 1 }), push)).toEqual([]);
  });

  it('sounds as it will', () => {
    const w = flat(), kinds = (o: Partial<Striker>) => foresee(w, me(o), body()).fx.map((f) => f.kind);
    expect(kinds({})).toEqual(['attackSweep']);
    expect(kinds({ weapon: 'blockbound:iron_axe' })).toEqual(['attackStrong']);
    expect(kinds({ strength: 0.5 })).toEqual(['attackWeak']);
    expect(kinds({ sprinting: true })).toEqual(['attackKnockback', 'attackStrong']);
    expect(kinds({ falling: true, onGround: false })).toEqual(['attackCrit']);
    expect(foresee(w, me({ falling: true, onGround: false }), body()).crit).toBe(true);
  });
});

describe('a push shown before the news of it', () => {
  /** Someone standing still is struck at tick 40; the news is played back `delay` later than it happens, as it would be on a far server. */
  function watch(o: { news: boolean; late?: number; wrong?: number }) {
    let now = 0;
    const path = thrown(flat(), body(), [[0, 2.5, 0.4], [0, 1, 0.5]]), pb = new Playback(() => now), seen: number[] = [], RTT = 5;
    pb.add(1, 'player', 0, [0, 64, 0, 0, 0]);
    let at = [0, 64, 0], late = 0;
    for (now = 0; now < 110; now++) {
      // The server learns of the blow half a round trip after it was struck, and is heard as much later.
      const k = now - RTT, i = k - 40;
      if (k >= 0 && k % 2 === 0) {
        pb.heard(k);
        const p = o.news && i >= 0 ? path[Math.min(i, path.length - 1)] : [0, 0, 0];
        pb.sample(k, 'player', 1, p[0], 64 + p[1], p[2], [0, 0]);
      }
      // (It takes effect there at tick 40: struck here at 40, less the way there, shown so much later.)
      if (now === 40) { late = o.late ?? RTT + pb.delay; pb.nudge(1, path, late); }
      if (now === o.wrong) pb.unnudge(1);
      const m = pb.tick().player;
      if (m.length) at = m.slice(1, 4);
      seen.push(at[2]);
    }
    return { seen, far: path.at(-1)![2], steps: seen.slice(1).map((z, i) => z - seen[i]) };
  }

  it('begins at once and passes into the news without a jerk or a way back', () => {
    const { seen, far, steps } = watch({ news: true });
    expect(seen[39]).toBe(0);
    expect(seen[42]).toBeLessThan(-1); // three ticks after the blow
    expect(seen.at(-1)).toBeCloseTo(far, 5);
    // Hardly ever towards us again (news comes every other tick, and what lies between is a straight line).
    expect(Math.max(...steps)).toBeLessThan(0.2);
    expect(Math.min(...seen)).toBeGreaterThan(far - 0.3);
  });

  it('is off by little when the way is longer than reckoned', () => {
    const { seen, far, steps } = watch({ news: true, late: 6 });
    expect(seen.at(-1)).toBeCloseTo(far, 5);
    expect(Math.max(...steps)).toBeLessThan(0.75);
  });

  it('is taken back softly when the server would not have it', () => {
    const { seen, steps } = watch({ news: false, wrong: 47 });
    expect(seen[44]).toBeLessThan(-1);
    expect(seen[60]).toBe(0);
    expect(Math.max(...steps)).toBeLessThan(1);
  });
});
