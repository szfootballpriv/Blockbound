import { describe, expect, it } from 'vitest';
import { deflateSync } from 'fflate';
import { PLAYER, playerModel } from '../../src/engine/player/playerModel';
import { hitSkin, partBox, skinModel, skinOfModel } from '../../src/engine/player/skinModel';
import { packSkin, unpackSkin } from '../../src/skin/pack';
import { SKIN_BYTES, SKIN_FACES, SKIN_PARTS, SKIN_TEXT, faceRect, placeMap, sameSkin, skinFromImage, tidySkin, toBase64, withArms, type Skin } from '../../src/skin/skin';
import { MOST_SKINS, Wardrobe } from '../../src/skin/wardrobe';
import { Pose } from '../../src/engine/mobs/model';

const at = (s: Skin, x: number, y: number) => [...s.px.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)];
/** A picture with another colour in every pixel. */
const picture = (w: number, h: number, alpha: (x: number, y: number) => number = () => 255) => {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([x % 256, y % 256, (x * 7 + y * 13) % 256, alpha(x, y)], (y * w + x) * 4);
  return d;
};
const noise = (): Skin => tidySkin({ px: Uint8Array.from({ length: SKIN_BYTES }, () => Math.floor(Math.random() * 256)), slim: false });

describe('the skin format', () => {
  it('has a place for every side of every part, none on top of another, where Java looks for them', () => {
    for (const slim of [false, true]) {
      const n = placeMap(slim).filter(Boolean).length;
      let want = 0;
      for (const p of SKIN_PARTS) for (const l of [0, 1] as const) for (const f of SKIN_FACES) { const r = faceRect(p, l, f, slim); want += r.w * r.h; expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 64 && r.y + r.h <= 64).toBe(true); }
      expect(n).toBe(want);
    }
    expect(faceRect('head', 0, 'front', false)).toEqual({ x: 8, y: 8, w: 8, h: 8 });
    expect(faceRect('head', 1, 'front', false)).toEqual({ x: 40, y: 8, w: 8, h: 8 });
    expect(faceRect('body', 0, 'back', false)).toEqual({ x: 32, y: 20, w: 8, h: 12 });
    expect(faceRect('armR', 0, 'front', false)).toEqual({ x: 44, y: 20, w: 4, h: 12 });
    expect(faceRect('armL', 0, 'front', true)).toEqual({ x: 36, y: 52, w: 3, h: 12 });
    expect(faceRect('legL', 1, 'front', false)).toEqual({ x: 4, y: 52, w: 4, h: 12 });
  });

  it('takes 64 x 64, wide or slim, and finer ones; the body is always solid', () => {
    const wide = skinFromImage(64, 64, picture(64, 64, (x, y) => (x < 16 && y < 16 ? 0 : 255)));
    expect(wide.slim).toBe(false);
    expect(at(wide, 8, 8)).toEqual([8, 8, (56 + 104) % 256, 255]); // no holes in a face
    expect(at(wide, 0, 0)[3]).toBe(0); // a corner that shows nowhere is emptied
    const slim = skinFromImage(64, 64, picture(64, 64, (x, y) => (y >= 20 && y < 32 && x >= 54 ? 0 : 255)));
    expect(slim.slim).toBe(true);
    const fine = skinFromImage(256, 256, picture(256, 256));
    expect(at(fine, 10, 10).slice(0, 2)).toEqual([42, 42]);
  });

  it('takes the old 64 x 32: the left limbs are the right ones mirrored, and a solid hat is no hat', () => {
    const s = skinFromImage(64, 32, picture(64, 32));
    expect(s.slim).toBe(false);
    // The left arm's front, first column: the right arm's front, last one.
    expect(at(s, 36, 52).slice(0, 2)).toEqual([47, 20]);
    // The outside of the left arm: the outside of the right one.
    expect(at(s, 40, 52).slice(0, 2)).toEqual([43, 20]);
    expect(at(s, 20, 52).slice(0, 2)).toEqual([7, 20]);
    expect(at(s, 40, 8)[3]).toBe(0);
    expect(at(skinFromImage(64, 32, picture(64, 32, (x, y) => (x >= 32 && y < 8 ? 0 : 255))), 40, 8)[3]).toBe(255);
  });

  it('says what is wrong with anything else', () => {
    for (const [w, h] of [[32, 32], [64, 48], [100, 100], [128, 32], [0, 0]]) expect(() => skinFromImage(w, h, picture(Math.max(1, w), Math.max(1, h))), `${w}x${h}`).toThrow(/64 x 64/);
    expect(() => skinFromImage(64, 64, new Uint8Array(SKIN_BYTES))).toThrow(/nothing/);
  });

  it('goes through text and back; what is not a skin does not', () => {
    const s = noise(), t = packSkin(s);
    expect(t.length).toBeLessThan(SKIN_TEXT);
    expect(sameSkin(unpackSkin(t, false)!, s)).toBe(true);
    for (const bad of [null, 5, '', 'nonsense!', t.slice(0, 50), toBase64(new Uint8Array(40)), toBase64(deflateSync(new Uint8Array(100))), toBase64(deflateSync(new Uint8Array(5_000_000))), 'A'.repeat(SKIN_TEXT + 1)]) expect(unpackSkin(bad, false)).toBeNull();
  });

  it('arms can be made slim and wide again', () => {
    const s = skinOfModel(PLAYER), slim = withArms(s, true);
    expect(slim.slim).toBe(true);
    expect(at(slim, 44, 25)).toEqual(at(s, 44, 25));
    const back = withArms(slim, false);
    expect(at(back, 47, 25)[3]).toBe(255);
    expect(at(back, 8, 8)).toEqual(at(s, 8, 8));
  });
});

describe('the character in a skin', () => {
  it('has the bones of the usual one, so every pose, armor and item fits', () => {
    const m = skinModel(skinOfModel(PLAYER));
    expect(m.parts.map((p) => [p.name, p.pivot])).toEqual(PLAYER.parts.map((p) => [p.name, p.pivot]));
    expect(() => new Pose(m).get('armL')).not.toThrow();
    for (const p of PLAYER.parts) expect(partBox(p.name as 'head', 0, false).min).toEqual(p.cubes[0].from);
  });

  it('the game\'s own clothes as a skin look the same from all sides', () => {
    const s = skinOfModel(playerModel('player', { shirt: 'red', hair: 'blond', skin: 'dark' }));
    const [r, g, b] = at(s, 23, 24); // the shirt
    expect(r).toBeGreaterThan(g * 2); expect(r).toBeGreaterThan(b * 2);
    // White of the eyes on both sides, hair on top.
    expect(at(s, 9, 12)[0]).toBeGreaterThan(200); expect(at(s, 14, 12)[0]).toBeGreaterThan(200);
    expect(at(s, 12, 3)[0]).toBeGreaterThan(at(s, 12, 3)[2] + 40);
  });

  it('a look at a pixel finds that pixel, on every side and both layers', () => {
    const all = () => true;
    // The mob's right (+X) is the picture's left.
    expect(hitSkin([3.5, 31.5, -40], [0, 0, 1], false, 0, all)).toMatchObject({ part: 'head', face: 'front', x: 8, y: 8 });
    expect(hitSkin([-3.5, 24.5, -40], [0, 0, 1], false, 0, all)).toMatchObject({ part: 'head', face: 'front', x: 15, y: 15 });
    expect(hitSkin([3.5, 31.5, 40], [0, 0, -1], false, 0, all)).toMatchObject({ part: 'head', face: 'back', x: 31, y: 8 });
    expect(hitSkin([40, 21.5, -1.5], [-1, 0, 0], false, 0, all)).toMatchObject({ part: 'armR', face: 'right', x: 43, y: 22 });
    expect(hitSkin([-40, 21.5, -1.5], [1, 0, 0], false, 0, all)).toMatchObject({ part: 'armL', face: 'left', x: 40, y: 54 });
    expect(hitSkin([3.5, 60, -3.5], [0, -1, 0], false, 0, all)).toMatchObject({ part: 'head', face: 'top', x: 8, y: 7 });
    expect(hitSkin([3.5, -20, -1.5], [0, 1, 0], false, 0, all)).toMatchObject({ part: 'legR', face: 'bottom', x: 8, y: 19 });
    expect(hitSkin([0.5, 20.5, -40], [0, 0, 1], false, 1, all)).toMatchObject({ part: 'body', layer: 1, x: 23, y: 39 });
    // The arm out of the way: the body behind it.
    expect(hitSkin([40, 20.5, 0.5], [-1, 0, 0], false, 0, (p) => p !== 'armR')).toMatchObject({ part: 'body', face: 'right' });
    expect(hitSkin([0, 50, -40], [0, 0, 1], false, 0, all)).toBeNull();
  });
});

describe('the wardrobe', () => {
  const store = (full = false) => { const m = new Map<string, string>(); return { m, full, getItem: (k: string) => m.get(k) ?? null, setItem(k: string, v: string) { if (this.full) throw new Error('quota'); m.set(k, v); } }; };
  it('keeps skins and what is worn, and tells when that changes', () => {
    const st = store(), w = new Wardrobe(st), s = noise();
    let told = 0;
    w.onWorn(() => told++);
    const k = w.keep(s, '  My   Hero  ');
    expect(k.name).toBe('My Hero');
    expect(w.worn).toBeNull();
    w.wear(k.id);
    const again = new Wardrobe(st);
    expect(again.worn?.id).toBe(k.id);
    expect(sameSkin(again.wornSkin!, s)).toBe(true);
    expect(told).toBe(1);
    // Another name is no other skin; another pixel is.
    w.known(k.id, 'net-1', 5);
    expect(w.keep(s, 'Renamed', k.id).net).toBe('net-1');
    expect(told).toBe(1);
    expect(w.keep(noise(), 'Renamed', k.id).net).toBeUndefined();
    expect(told).toBe(2);
    expect(w.list).toHaveLength(1);
    w.drop(k.id);
    expect(w.worn).toBeNull();
    expect(told).toBe(3);
  });
  it('says so when there is no room, and loses nothing by it', () => {
    const st = store(), w = new Wardrobe(st), k = w.keep(noise(), 'One');
    st.full = true;
    expect(() => w.keep(noise(), 'Two')).toThrow(/no room/);
    expect(() => w.keep(noise(), 'One', k.id)).toThrow(/no room/);
    expect(w.list).toEqual([k]);
    st.full = false;
    for (let i = 1; i < MOST_SKINS; i++) w.keep(noise(), `${i}`);
    expect(() => w.keep(noise(), 'more')).toThrow(/Delete one/);
  });
  it('starts afresh from a store that makes no sense', () => {
    for (const bad of ['', '{', 'null', '[]', '{"list":[{"id":1}],"worn":"x"}', '{"list":[{"id":"a","name":"b","slim":false,"data":"zzz"}],"worn":"a"}']) { const st = store(); st.m.set('blockbound.skins', bad); const w = new Wardrobe(st); expect(w.list).toEqual([]); expect(w.worn).toBeNull(); }
  });
});
