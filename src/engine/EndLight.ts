import * as THREE from 'three';
import { hashFloat, hashInts } from '../world/gen/random';

/** How the End lights up now and then, and the shafts that stand over its gateways. */

export interface EndGlow { flash: number; x: number; y: number; z: number }
const EVERY = 600;
/**
 * vanilla EndFlashState: once in half a minute, at its own time, for its own
 * while and in its own place, the same for everyone: a pure function of time.
 */
export function endFlash(time: number): EndGlow {
  const n = Math.floor(time / EVERY), r = (i: number) => hashFloat(hashInts(0xf1a5, n, i), n, i, 7);
  const starts = Math.floor(r(0) * 201), lasts = 100 + Math.floor(r(1) * (Math.min(380, EVERY - starts) - 99)), t = time - n * EVERY - starts;
  const up = (10 + r(2) * 60) * Math.PI / 180, round = r(3) * Math.PI * 2;
  return { flash: t > 0 && t < lasts ? Math.sin(t / lasts * Math.PI) : 0, x: Math.cos(up) * Math.cos(round), y: Math.sin(up), z: Math.cos(up) * Math.sin(round) };
}

/** A shaft of violet light up and down from a gateway that was just made or used (vanilla TheEndGatewayRenderer). */
export class GateShafts {
  readonly group = new THREE.Group();
  private geometry = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
  private all: { mesh: THREE.Mesh; m: THREE.ShaderMaterial; left: number; lasts: number }[] = [];
  show(x: number, z: number, lasts = 40): void {
    const old = this.all.find((s) => s.mesh.position.x === x + 0.5 && s.mesh.position.z === z + 0.5);
    if (old) { old.left = old.lasts = lasts; return; }
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying float vUp; void main() { vUp = position.y * 256.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uK; uniform float uTime; varying float vUp; void main() { float b = fract(floor(vUp * 2.0) / 2.0 * 0.11 - uTime * 0.07); gl_FragColor = vec4(mix(vec3(0.62, 0.22, 0.95), vec3(1.0, 0.8, 1.0), step(b, 0.3) * 0.5) * uK * 0.7, 1.0); }',
    });
    const mesh = new THREE.Mesh(this.geometry, m);
    mesh.frustumCulled = false; mesh.renderOrder = 6;
    mesh.position.set(x + 0.5, 75, z + 0.5);
    this.group.add(mesh);
    this.all.push({ mesh, m, left: lasts, lasts });
  }
  tick(): void { this.all = this.all.filter((s) => { if (--s.left > 0) return true; this.group.remove(s.mesh); s.m.dispose(); return false; }); }
  update(a: number): void {
    for (const s of this.all) {
      const k = Math.max(0, (s.left - a) / s.lasts), w = 0.12 + Math.sin(k * Math.PI) * 0.22;
      s.mesh.scale.set(w, 512, w); s.mesh.rotation.y = (s.lasts - s.left + a) * 0.05;
      s.m.uniforms.uK.value = Math.min(1, k * 1.5); s.m.uniforms.uTime.value = s.lasts - s.left + a;
    }
  }
  clear(): void { for (const s of this.all) { this.group.remove(s.mesh); s.m.dispose(); } this.all = []; }
  dispose(): void { this.clear(); this.geometry.dispose(); }
}
