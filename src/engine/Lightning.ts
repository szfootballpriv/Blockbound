import * as THREE from 'three';

/**
 * Lightning bolts (vanilla LightningBolt and LightningBoltRenderer): a
 * jagged main bolt 128 blocks tall with two side branches, drawn in four
 * widening passes of additive blue-white. A bolt flickers: it is visible for
 * a couple of ticks, then may flash again 1-3 times with a new shape. Each
 * visible tick lights up the sky (skyFlash).
 */
interface Bolt {
  x: number; y: number; z: number;
  seed: number;
  life: number;
  flashes: number;
  mesh: THREE.Mesh | null;
}

/** java.util.Random's nextInt, so bolt shapes follow the vanilla algorithm. */
class JRandom {
  private hi: number; private lo: number;
  constructor(seed: number) {
    const s = BigInt(seed) ^ 0x5deece66dn;
    this.hi = Number((s >> 24n) & 0xffffffn); this.lo = Number(s & 0xffffffn);
  }
  private next(bits: number): number {
    // 48-bit LCG split into two 24-bit halves.
    const a = 0x5deece66d;
    const aHi = Math.floor(a / 0x1000000), aLo = a & 0xffffff;
    const lo = this.lo * aLo + 0xb;
    const hi = (this.hi * aLo + this.lo * aHi + Math.floor(lo / 0x1000000)) & 0xffffff;
    this.lo = lo & 0xffffff; this.hi = hi;
    return Math.floor((this.hi * 0x1000000 + this.lo) / 2 ** (48 - bits));
  }
  nextInt(n: number): number {
    return this.next(31) % n;
  }
}

export class Lightning {
  readonly group = new THREE.Group();
  private bolts: Bolt[] = [];
  private material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.45, 0.45, 0.5), transparent: true, opacity: 0.3, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  /** Sky flash level for the renderer (vanilla skyFlashTime, counts down per tick). */
  flash = 0;

  strike(x: number, y: number, z: number, seed: number): void {
    const b: Bolt = { x, y, z, seed, life: 2, flashes: 1 + Math.floor(Math.random() * 3), mesh: null };
    this.bolts.push(b);
    this.show(b);
  }

  get count(): number {
    return this.bolts.length;
  }

  /** Per client tick: flicker, re-shape on new flashes, fade out. */
  tick(): void {
    if (this.flash > 0) this.flash--;
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      b.life--;
      if (b.life < 0) {
        if (b.flashes === 0) { this.hide(b); this.bolts.splice(i--, 1); continue; }
        if (b.life < -Math.floor(Math.random() * 10)) {
          b.flashes--;
          b.life = 1;
          b.seed = Math.floor(Math.random() * 0x7fffffff);
          this.show(b);
        } else if (b.mesh) b.mesh.visible = false;
      } else if (b.mesh) { b.mesh.visible = true; this.flash = 2; }
    }
  }

  private hide(b: Bolt): void {
    if (!b.mesh) return;
    this.group.remove(b.mesh);
    b.mesh.geometry.dispose();
    b.mesh = null;
  }

  private show(b: Bolt): void {
    this.hide(b);
    b.mesh = new THREE.Mesh(boltGeometry(b.seed), this.material);
    b.mesh.position.set(b.x, b.y, b.z);
    b.mesh.frustumCulled = false;
    this.group.add(b.mesh);
    this.flash = 2;
  }

  clear(): void {
    for (const b of this.bolts) this.hide(b);
    this.bolts = [];
    this.flash = 0;
  }
}

/** Vanilla LightningBoltRenderer geometry as triangles (block units, origin at the strike). */
function boltGeometry(seed: number): THREE.BufferGeometry {
  const xs = new Float32Array(8), zs = new Float32Array(8);
  let x = 0, z = 0;
  const r = new JRandom(seed);
  for (let i = 7; i >= 0; i--) { xs[i] = x; zs[i] = z; x += r.nextInt(11) - 5; z += r.nextInt(11) - 5; }
  const pos: number[] = [];
  const quad = (x1: number, z1: number, y: number, x0: number, z0: number, w1: number, w2: number, a: boolean, b: boolean, c: boolean, d: boolean) => {
    const p = (px: number, py: number, pz: number) => pos.push(px, py, pz);
    // The new point (x1, z1) is the bottom of the segment, the previous one its top.
    const v = [
      [x1 + (a ? w2 : -w2), y * 16, z1 + (b ? w2 : -w2)],
      [x0 + (a ? w1 : -w1), (y + 1) * 16, z0 + (b ? w1 : -w1)],
      [x0 + (c ? w1 : -w1), (y + 1) * 16, z0 + (d ? w1 : -w1)],
      [x1 + (c ? w2 : -w2), y * 16, z1 + (d ? w2 : -w2)],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) p(v[k][0], v[k][1], v[k][2]);
  };
  for (let pass = 0; pass < 4; pass++) {
    const r2 = new JRandom(seed);
    for (let branch = 0; branch < 3; branch++) {
      let top = 7, bottom = 0;
      if (branch > 0) { top = 7 - branch; bottom = top - 2; }
      let bx = xs[top] - x, bz = zs[top] - z;
      for (let y = top; y >= bottom; y--) {
        const px = bx, pz = bz;
        if (branch === 0) { bx += r2.nextInt(11) - 5; bz += r2.nextInt(11) - 5; }
        else { bx += r2.nextInt(31) - 15; bz += r2.nextInt(31) - 15; }
        let w1 = 0.1 + pass * 0.2; if (branch === 0) w1 *= y * 0.1 + 1;
        let w2 = 0.1 + pass * 0.2; if (branch === 0) w2 *= (y - 1) * 0.1 + 1;
        quad(bx, bz, y, px, pz, w1, w2, false, false, false, true);
        quad(bx, bz, y, px, pz, w1, w2, true, false, true, true);
        quad(bx, bz, y, px, pz, w1, w2, true, true, false, true);
        quad(bx, bz, y, px, pz, w1, w2, false, true, true, true);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
