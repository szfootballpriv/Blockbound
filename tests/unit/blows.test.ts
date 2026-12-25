import { describe, expect, it } from 'vitest';
import { foresee, stands, thrown, type Blow, type Striker, type Struck } from '../../src/net/blows';
import type { Connection } from '../../src/net/connection';
import { Playback, type Nudge } from '../../src/net/playback';
import { Random } from '../../src/world/gen/random';
import { RemoteLink } from '../../src/net/RemoteLink';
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
  /**
   * Someone is struck at tick 40, going `going` a tick by themselves; the news is played back later than it happens, as
   * it would be on a far server. `off`: so much later than reckoned (ticks). `twice`: struck again so much later.
   * `got`: how far the page of the struck had come by each tick of the server's.
   */
  function watch(o: { news: boolean; off?: number; wrong?: number; going?: number; twice?: number; got?: number[] }) {
    let now = 0;
    const path = thrown(flat(), body(), [[0, 2.5, 0.4], [0, 1, 0.5]]), pb = new Playback(() => now), seen: number[] = [], RTT = 5, going = o.going ?? 0;
    pb.add(1, 'player', 0, [0, 64, 0, 0, 0]);
    const thrownBy = (i: number, a: number) => (i <= 0 ? 0 : path[Math.min(i, path.length) - 1][a]);
    const truth = (k: number, a: number) => [thrownBy(k - 40, a), o.twice ? thrownBy(k - 40 - o.twice, a) : 0].reduce((x, y) => x + y) + (a === 2 ? going * k : a === 1 ? 64 : 0);
    let at = [0, 64, 0], push: Nudge | null = null;
    for (now = 0; now < 110; now++) {
      // The server learns of the blow half a round trip after it was struck, and is heard as much later.
      const k = now - RTT;
      if (k >= 0 && k % 2 === 0) {
        pb.heard(k);
        const u = o.got ? o.got[k] : k;
        pb.sample(k, 'player', 1, o.news ? truth(u, 0) : 0, o.news ? truth(u, 1) : 64, o.news ? truth(u, 2) : going * k, [0, 0]);
      }
      // (It takes effect there at tick 40: struck here at 40, less the way there, shown so much later.)
      if (now === 40 || (o.twice && now === 40 + o.twice)) push = pb.nudge(1, path, RTT + pb.delay - (o.off ?? 0));
      if (now === o.wrong) pb.unnudge(push);
      const m = pb.tick().player;
      if (m.length) at = m.slice(1, 4);
      seen.push(at[2]);
    }
    return { seen, far: path.at(-1)![2], steps: seen.slice(1).map((z, i) => z - seen[i]) };
  }

  it('begins at once and passes into the news without a jerk or a way back, although it comes sooner or later than reckoned', () => {
    for (const off of [0, 1, 1.5, 2, 3, 4, 5, -1, -2, -3, -4, -5, -6, -8, -10]) {
      const { seen, far, steps } = watch({ news: true, off });
      expect(seen[39]).toBe(0);
      expect(seen[42], `${off} late`).toBeLessThan(-1); // three ticks after the blow
      expect(seen.at(-1)).toBeCloseTo(far, 5);
      // Never towards us again (news comes every other tick, and what lies between is a straight line: hence the little).
      expect(Math.max(...steps), `${off} late`).toBeLessThan(0.1);
      expect(Math.min(...seen), `${off} late`).toBeGreaterThan(far - 0.1);
    }
  });

  it('does so for someone on the run, too, and for a second blow before there is news of the first', () => {
    for (const going of [-0.28, 0.2]) for (const off of [0, 2, -1]) {
      const { seen, steps } = watch({ news: true, going, off });
      // (Shown so much later, they are as much behind; after that it is their own running again.)
      expect(Math.max(...steps.slice(38)), `${going} a tick, ${off} late`).toBeLessThan(Math.max(0, going) + 0.12);
      expect(seen.at(-1)! - seen.at(-2)!).toBeCloseTo(going, 2);
    }
    for (const off of [0, 1.5, -1]) {
      const { seen, far, steps } = watch({ news: true, twice: 10, off });
      expect(seen.at(-1)).toBeCloseTo(far * 2, 5);
      expect(Math.max(...steps), `${off} late`).toBeLessThan(0.12);
      expect(seen[52] - seen[49], `${off} late`).toBeLessThan(-0.8); // the second shows at once as well
    }
  });

  it('stays smooth when the page of the struck stands still now and then and makes up for it', () => {
    // (Half a block and more, now and then, when the news is taken to come evenly; a whole one after the longer halts.)
    for (const [halt, usual, most] of [[3, 0.1, 0.25], [6, 0.15, 0.5]]) {
      const backs: number[] = [];
      for (let seed = 1; seed <= 60; seed++) {
        const rng = new Random(seed), got: number[] = [];
        for (let k = 0, hold = 0; k < 110; k++) { got.push(hold > 0 ? got[k - 1] : k); if (hold > 0) hold--; else if (rng.nextInt(7) === 0) hold = 1 + rng.nextInt(halt); }
        const { seen, far } = watch({ news: true, got });
        let lo = 0, back = 0;
        for (const z of seen) { lo = Math.min(lo, z); back = Math.max(back, z - lo); }
        backs.push(back);
        expect(seen.at(-1)).toBeCloseTo(far, 5);
      }
      backs.sort((a, b) => a - b);
      expect([backs[30] < usual, backs[57] < most], `${halt}: ${backs[30]} ${backs.slice(-5).join(' ')}`).toEqual([true, true]);
    }
  });

  it('never sinks into the floor or a wall, wherever in a jump somebody was struck, and lands where they do', () => {
    const w = flat();
    for (let x = -3; x < 4; x++) for (const y of [64, 65, 66]) w.setBlock(x, y, -6, B.STONE);
    const lows: number[] = [], jumps: number[] = [];
    for (const hit of [0, 2, 4, 6, 8, 10, 11, 12]) for (const late of [0, 2]) {
      let now = 0;
      const pb = new Playback(() => now), RTT = 5, p = createPhysicsState(0.5, 64, 0.5), way: number[][] = [];
      pb.world = () => w;
      p.onGround = true;
      const go = { forward: 0, strafe: 0, jump: true, descend: false, sneak: false, sprint: false, yaw: 0, speed: 1 } as MoveInput;
      // They jump all the while; struck in the tick 40 + hit, as their own game has it.
      for (let k = 0; k < 120; k++) {
        way.push([p.x, p.y, p.z, p.onGround ? 1 : 0]);
        if (k === 40 + hit) { p.vz = -0.7; p.vy = p.onGround ? 0.4 : p.vy; }
        tickPhysics(p, { ...go, jump: k < 40 + hit }, w);
      }
      pb.add(1, 'player', 0, [...way[0].slice(0, 3), 0, 0]);
      let at = way[0], low = 99, jump = 0;
      for (now = 0; now < 125; now++) {
        const k = now - RTT;
        if (k >= 0 && k < 120 && k % 2 === 0) { pb.heard(k); pb.sample(k, 'player', 1, way[k][0], way[k][1], way[k][2], [0, 0]); }
        if (now === 40 + hit) { const b = body({ x: at[0], y: at[1], z: at[2], onGround: stands(w, at[0], at[1], at[2], 0.3) }); pb.nudge(1, thrown(w, b, [[0, 2.5, 0.4], [0, 1, 0.5]]), RTT + pb.delay + late, { size: [0.3, 1.8], air: !b.onGround }); }
        const m = pb.tick().player;
        if (!m.length) continue;
        if (now > 40 + hit) jump = Math.max(jump, m[3] - at[2]);
        at = m.slice(1, 4);
        low = Math.min(low, at[1]);
        expect(at[2], `into the wall, struck ${hit}`).toBeGreaterThan(-4.71);
      }
      lows.push(low); jumps.push(jump);
      expect(Math.hypot(at[0] - p.x, at[1] - p.y, at[2] - p.z)).toBeLessThan(0.05);
    }
    expect(Math.min(...lows), lows.map((v) => v.toFixed(2)).join()).toBeGreaterThan(63.95);
    expect(Math.max(...jumps), jumps.map((v) => v.toFixed(2)).join()).toBeLessThan(0.2);
  });

  it('goes back gently when no push ever comes and nothing is said about it', () => {
    const { seen, steps } = watch({ news: false });
    expect(seen[44]).toBeLessThan(-1);
    expect(seen.at(-1)).toBe(0);
    expect(Math.max(...steps)).toBeLessThan(0.45);
  });

  it('is taken back softly when the server would not have it', () => {
    const { seen, steps } = watch({ news: false, wrong: 47 });
    expect(seen[44]).toBeLessThan(-1);
    expect(seen[60]).toBe(0);
    expect(Math.max(...steps)).toBeLessThan(1);
  });
});

describe('what the server makes of blows already shown', () => {
  /** The link of a player at (0.5, 64, 3) to a server that says what it is told to; two others stand before them. */
  function linked() {
    const told: string[] = [], link = new RemoteLink({ ping: 250, play: () => undefined } as unknown as Connection), world = flat();
    link.info = { server: { rules: { mode: 'survival' } } } as never;
    const strike = (id: number): Blow | null => (id === 3 ? null : { mob: id === 2, crit: false, fx: [{ kind: 'attackStrong', x: 0.5, y: 65.6, z: 3 }], path: [[0, 0.4, -0.7], [0, 0.7, -1.1]], who: { size: [0.3, 1.8], air: false } });
    link.start({
      world, pool: null as never, inventory: () => null as never, mode: () => 'survival', others: () => [], blow: strike,
      receive: (m) => { told.push(m.t === 'fx' ? m.kind : m.t === 'mobEvent' || m.t === 'playerEvent' ? `${m.event} ${m.id}` : m.t); },
      player: () => ({ x: 0.5, y: 64, z: 3, yaw: 0, pitch: 0, sneaking: false }),
    });
    for (const [id, kind] of [[1, 'player'], [2, 'mob'], [3, 'player']] as const) link.playback.add(id, kind, 0, [0.5, 64, 0.5, 0, 0, 0]);
    let k = 0;
    const says = (...m: unknown[]) => link.frame({ k: ++k, m: m as never }), took = () => told.splice(0);
    const pushes = (id: number): boolean[] => ((link.playback as any).tracks.get(id).nudges ?? []).map((g: Nudge) => !g.wrong);
    return { link, says, took, pushes };
  }
  const sound = { t: 'fx', kind: 'attackStrong', x: 0.5, y: 65.6, z: 3 }, nothing = { ...sound, kind: 'attackNoDamage' }, no = { t: 'actionRejected', action: 'attack', reason: 'too far' };

  it('says nothing twice when it is as was shown', () => {
    const { link, says, took } = linked();
    link.send({ t: 'attack', id: 1 });
    expect(took()).toEqual(['hurt 1', 'attackStrong']);
    says({ t: 'playerEvent', id: 1, event: 'hurt' }, sound);
    expect(took()).toEqual([]);
    // Hurt again by someone else, with a sound from elsewhere: that is news.
    says({ t: 'playerEvent', id: 1, event: 'hurt' }, { ...sound, x: 5 });
    expect(took()).toEqual(['hurt 1', 'attackStrong']);
  });

  it('takes back only the push of the blow that came to nothing', () => {
    const { link, says, took, pushes } = linked();
    link.send({ t: 'attack', id: 1 });
    link.send({ t: 'attack', id: 1 });
    says({ t: 'playerEvent', id: 1, event: 'hurt' }, sound);
    says(no);
    expect(pushes(1)).toEqual([true, false]);
    expect(link.wrongBlows).toBe(1);
    // Immune for the moment, or a shield: heard as it is, and the push undone.
    link.send({ t: 'attack', id: 2 });
    took();
    says(nothing);
    expect(took()).toEqual(['attackNoDamage']);
    expect(pushes(2)).toEqual([false]);
  });

  it('is not misled by a blow of which nothing was shown', () => {
    const { link, says, took, pushes } = linked();
    link.send({ t: 'attack', id: 3 }); // (behind a shield, as far as one can see)
    link.send({ t: 'attack', id: 1 });
    expect(took()).toEqual(['hurt 1', 'attackStrong']);
    says(no);
    expect(pushes(1)).toEqual([true]);
    says({ t: 'playerEvent', id: 1, event: 'hurt' }, sound);
    expect(took()).toEqual(['actionRejected']);
    // The shield was down after all.
    link.send({ t: 'attack', id: 3 });
    says({ t: 'playerEvent', id: 3, event: 'hurt' });
    expect(took()).toEqual(['hurt 3']);
  });
});
