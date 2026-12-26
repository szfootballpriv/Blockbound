import type { FireworkStar } from '../inventory/endItems';
import type { Particles } from './Particles';

/** What comes out of a rocket when it goes off (vanilla FireworkParticles.Starter): its stars one after the other, a tenth of a second apart. */
interface Show { x: number; y: number; z: number; vx: number; vy: number; vz: number; stars: FireworkStar[]; age: number }

const gauss = (): number => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** Half the outline of a star, and of a creeper's face, from the top of it round to the foot of it. */
const STAR = Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 2 - i * Math.PI / 5, r = i % 2 ? 0.46 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; });
const FACE = [[0, 0.2], [0.2, 0.2], [0.2, 0.6], [0.6, 0.6], [0.6, 0.2], [0.2, 0.2], [0.2, 0], [0.4, 0], [0.4, -0.6], [0.2, -0.6], [0.2, -0.4], [0, -0.4]];

export class Fireworks {
  private shows: Show[] = [];
  constructor(private particles: Particles, private sound: (name: 'blast' | 'large_blast' | 'twinkle', x: number, y: number, z: number, volume: number) => void) {}

  add(s: Omit<Show, 'age'>): void {
    if (!s.stars.length) {
      // Only powder: a few puffs.
      for (let i = 2 + Math.floor(Math.random() * 3); i > 0; i--) this.particles.poof(s.x, s.y, s.z, gauss() * 0.05, 0.005, gauss() * 0.05);
      return;
    }
    if (this.shows.length < 24) this.shows.push({ ...s, age: 0 });
    this.sound(s.stars.length >= 3 || s.stars.some((k) => k.shape === 'large_ball') ? 'large_blast' : 'blast', s.x, s.y, s.z, 20);
  }

  tick(): void {
    if (!this.shows.length) return;
    this.shows = this.shows.filter((s) => {
      if (s.age % 2 === 0 && s.age / 2 < s.stars.length) this.star(s, s.stars[s.age / 2]);
      const end = s.stars.length * 2 + 15;
      if (++s.age < end) return true;
      if (s.stars.some((k) => k.twinkle)) this.sound('twinkle', s.x, s.y, s.z, 20);
      return false;
    });
  }

  private star(s: Show, k: FireworkStar): void {
    const pick = (c: number[]) => c[Math.floor(Math.random() * c.length)];
    const go = (vx: number, vy: number, vz: number) => this.particles.spark(s.x, s.y, s.z, vx, vy, vz, pick(k.colours), { trail: k.trail, twinkle: k.twinkle, fade: k.fades ? pick(k.fades) : undefined });
    if (k.shape === 'star' || k.shape === 'creeper') this.outline(k.shape === 'star' ? STAR : FACE, k.shape === 'star' ? 0.34 : 0.034, go);
    else if (k.shape === 'burst') {
      const ax = gauss() * 0.05, az = gauss() * 0.05;
      for (let i = 0; i < 70; i++) go(s.vx * 0.5 + gauss() * 0.15 + ax, s.vy * 0.5 + Math.random() * 0.5, s.vz * 0.5 + gauss() * 0.15 + az);
    } else {
      const n = k.shape === 'large_ball' ? 4 : 2, speed = k.shape === 'large_ball' ? 0.5 : 0.25, off = () => (Math.random() - Math.random()) * 0.5;
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let l = -n; l <= n; l++) {
        // (The skin of a cube, which the length of each way makes a ball.)
        if (Math.max(Math.abs(i), Math.abs(j), Math.abs(l)) < n) continue;
        const x = i + off(), y = j + off(), z = l + off(), d = Math.hypot(x, y, z) / speed + gauss() * 0.05;
        go(x / d, y / d, z / d);
      }
    }
    this.particles.flash(s.x, s.y, s.z, k.colours[0]);
  }

  /** A drawing in light, standing up, turned three ways (vanilla createParticleShape). */
  private outline(shape: number[][], spread: number, go: (vx: number, vy: number, vz: number) => void): void {
    const from = Math.random() * Math.PI;
    for (let i = 0; i < 3; i++) {
      const a = from + i * Math.PI * spread, sin = Math.sin(a) * 0.5, cos = Math.cos(a) * 0.5;
      for (let p = 0; p + 1 < shape.length; p++) for (let t = 0; t < 1; t += 0.25) {
        const x = shape[p][0] + (shape[p + 1][0] - shape[p][0]) * t, y = (shape[p][1] + (shape[p + 1][1] - shape[p][1]) * t) * 0.5;
        for (const side of [1, -1]) go(x * side * cos, y, x * side * sin);
      }
    }
  }

  clear(): void { this.shows = []; }
}
