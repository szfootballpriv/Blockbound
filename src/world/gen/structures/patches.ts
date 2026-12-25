import { FractalNoise } from '../noise';

/** Smooth noise over the land for one structure. */
export class SimplexNoise2 {
  private readonly n: FractalNoise;
  constructor(seed: number) { this.n = new FractalNoise(seed >>> 0, 2, 0.5); }
  at(x: number, z: number): number { return this.n.sample2(x, z); }
}
