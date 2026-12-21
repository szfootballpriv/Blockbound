import { describe, expect, it } from 'vitest';
import { ALL_SOUNDS, SAMPLE_RATE, synthesize, variantCount } from '../../src/audio/synth';
import { soundTypeOf } from '../../src/audio/materials';
import * as B from '../../src/world/blocks';

describe('sound synthesis', () => {
  it('builds every variant of every sound: finite, audible, within range, no clicks at the ends', () => {
    const t0 = performance.now();
    const built = ALL_SOUNDS.flatMap((name) => Array.from({ length: variantCount(name) }, (_, v) => [name, synthesize(name, v)] as const));
    const ms = performance.now() - t0;
    let total = 0;
    for (const [name, buf] of built) {
      {
        total += buf.length;
        expect(buf.length, name).toBeGreaterThan(SAMPLE_RATE * 0.02);
        expect(buf.length, name).toBeLessThan(SAMPLE_RATE * 6);
        let peak = 0, energy = 0;
        let finite = true;
        for (const s of buf) { finite &&= Number.isFinite(s); peak = Math.max(peak, Math.abs(s)); energy += s * s; }
        expect(finite, name).toBe(true);
        expect(peak, name).toBeLessThanOrEqual(1);
        expect(peak, name).toBeGreaterThan(0.3);
        expect(Math.sqrt(energy / buf.length), name).toBeGreaterThan(0.005);
        expect(Math.abs(buf[0]), name).toBeLessThan(0.01);
        expect(Math.abs(buf[buf.length - 1]), name).toBeLessThan(0.01);
      }
    }
    // The whole set stays small and quick to build at start-up.
    // (Raised from 130 s to 132 s in Stage 4 for the burning and drowning hurt voices,
    // to 140 s in Stage 5 for the door sounds, and to 150 s for the drowned voice.)
    expect(total / SAMPLE_RATE).toBeLessThan(150);
    expect(ms).toBeLessThan(1500);
  });

  it('variants differ, and the same variant is identical every time', () => {
    const a = synthesize('dig.stone', 0), b = synthesize('dig.stone', 1), a2 = synthesize('dig.stone', 0);
    expect(a2).toEqual(a);
    expect(b).not.toEqual(a);
  });

  it('the rain loop joins seamlessly', () => {
    const r = synthesize('rain', 0);
    // The jump from the last sample to the first is no bigger than a typical step inside the loop.
    let typical = 0;
    for (let i = 1; i < r.length; i++) typical += Math.abs(r[i] - r[i - 1]);
    typical /= r.length - 1;
    expect(Math.abs(r[0] - r[r.length - 1])).toBeLessThan(typical * 6 + 0.02);
  });
});

describe('block sound types', () => {
  it('match the vanilla material groups', () => {
    expect(soundTypeOf(B.STONE)).toBe('stone');
    expect(soundTypeOf(B.IRON_ORE)).toBe('stone');
    expect(soundTypeOf(B.OAK_LOG)).toBe('wood');
    expect(soundTypeOf(B.OAK_PLANKS)).toBe('wood');
    expect(soundTypeOf(B.DIRT)).toBe('gravel');
    expect(soundTypeOf(B.GRAVEL)).toBe('gravel');
    expect(soundTypeOf(B.FARMLAND[3])).toBe('gravel');
    expect(soundTypeOf(B.GRASS_BLOCK)).toBe('grass');
    expect(soundTypeOf(B.OAK_LEAVES)).toBe('grass');
    expect(soundTypeOf(B.SHORT_GRASS)).toBe('grass');
    expect(soundTypeOf(B.WHEAT[2])).toBe('grass');
    expect(soundTypeOf(B.SAND)).toBe('sand');
    expect(soundTypeOf(B.SNOW)).toBe('snow');
    expect(soundTypeOf(B.SNOW_BLOCK)).toBe('snow');
    expect(soundTypeOf(B.GLASS)).toBe('glass');
    expect(soundTypeOf(B.ICE)).toBe('glass');
    expect(soundTypeOf(B.WHITE_WOOL)).toBe('wool');
    expect(soundTypeOf(B.CACTUS)).toBe('wool');
    expect(soundTypeOf(B.TORCH)).toBe('wood');
    expect(soundTypeOf(B.BEDS.foot_north)).toBe('wood');
  });
});
