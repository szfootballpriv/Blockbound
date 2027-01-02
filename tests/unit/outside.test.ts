import { describe, expect, it } from 'vitest';
import { roomBehind } from '../../src/game/OwnBody';
import { posePlayer, type PlayerPose } from '../../src/engine/player/pose';
import { playerModel } from '../../src/engine/player/playerModel';
import { Pose, buildModel } from '../../src/engine/mobs/model';
import { blockIdByName } from '../../src/world/blocks';
import { loadSettings, VIEWS } from '../../src/game/settings';
import { flatWorld } from './helpers';

describe('the view from outside', () => {
  it('stands four blocks back in the open and stops short of a wall, but not of glass or plants', () => {
    const w = flatWorld(2, 10), at = (name: string) => { w.setBlock(0, 11, 3, blockIdByName(`blockbound:${name}`)); w.setBlock(0, 12, 3, blockIdByName(`blockbound:${name}`)); return roomBehind(w, 0.5, 11.62 + 0.2, 0.5, 0, 0, 1, 4); };
    expect(at('air')).toBe(4);
    expect(at('stone')).toBeCloseTo(2.4, 5); // (the eight points reach a tenth further)
    expect(at('glass')).toBe(4);
    expect(at('short_grass')).toBe(4);
  });
  it('keeps above the ground when looking up', () => {
    const w = flatWorld(2, 10), floor = 10, eye = floor + 1.62, d = roomBehind(w, 0.5, eye, 0.5, 0, -1, 0, 4);
    expect(d).toBeCloseTo(1.52, 5);
  });
  it('is from the eyes unless one chose otherwise', () => {
    expect(loadSettings().view).toBe('first');
    expect(VIEWS).toEqual(['first', 'back', 'front']);
  });
});

describe('a swimming body', () => {
  const base: PlayerPose = { pos: 0, amt: 1, headYaw: 0, pitch: 0, time: 0, swing: 0, swingLeft: false, crouching: false, right: 'empty', left: 'empty' };
  const posed = (s: Partial<PlayerPose>) => { const p = new Pose(buildModel(playerModel('player'))); posePlayer(p, { ...base, ...s }); const r = (n: string) => { const e = p.get(n); return [e.rx, e.ry, e.rz].map((v) => Math.round(v * 1000) / 1000); }; return { r: r('armR'), l: r('armL'), head: r('head'), leg: r('legR') }; };
  it('moves its arms in strokes of 26 steps, beats with its legs and looks ahead', () => {
    const reach = posed({ swim: 1, pos: 0 }), out = posed({ swim: 1, pos: 14 }), back = posed({ swim: 1, pos: 22 });
    // Stretched out ahead, then to the sides, then down along the body and ahead again.
    expect(Math.abs(reach.r[2])).toBeCloseTo(Math.PI, 2);
    expect(Math.abs(out.r[2])).toBeCloseTo(Math.PI - 1.8707964, 2);
    expect(Math.abs(back.r[0])).toBeCloseTo(Math.PI / 2, 2);
    expect(posed({ swim: 1, pos: 26 }).r).toEqual(reach.r);
    expect(Math.abs(posed({ swim: 1, pos: 4 }).leg[0])).toBeLessThanOrEqual(0.3);
    // Somebody upright is posed as before.
    expect(posed({ swim: 0, pos: 5 })).toEqual(posed({ pos: 5 }));
    // The arm that strikes does so.
    expect(posed({ swim: 1, pos: 14, swing: 0.5 }).r).not.toEqual(out.r);
  });
});
