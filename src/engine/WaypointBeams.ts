import * as THREE from 'three';
import { WAYPOINT_COLOURS } from '../game/waypoints';

const HIGH = 280, FURTHEST = 900;

/** `colour`: one of a waypoint's by its number, or any other as in a style sheet. */
export interface Beam { x: number; y: number; z: number; colour: number | string }

/**
 * A column of light over every waypoint of this dimension: a bright core and
 * a soft shine round it, with slow bands that climb, drawn in the sixteenths
 * of a block everything here is drawn in. Far off it is made wider, so that
 * it stays a line one can find, and what is further than the eye can see
 * stands at the edge of that.
 */
export class WaypointBeams {
  readonly group = new THREE.Group();
  private uniforms = { uTime: { value: 0 } };
  private geometry: THREE.BufferGeometry;
  private beams: { mesh: THREE.Mesh; w: Beam; m: THREE.ShaderMaterial }[] = [];

  /** `thick`: so many times as wide as a waypoint's. */
  constructor(private readonly thick = 1) {
    // Two boxes without lids in one: the core (0) and the shine (1).
    const at: number[] = [], shine: number[] = [];
    for (const [r, s] of [[0.14, 0], [0.34, 1]] as const) {
      const c = [[-r, -r], [r, -r], [r, r], [-r, r]];
      for (let i = 0; i < 4; i++) {
        const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4];
        for (const [x, y, z] of [[ax, 0, az], [bx, 0, bz], [bx, 1, bz], [ax, 0, az], [bx, 1, bz], [ax, 1, az]]) { at.push(x, y, z); shine.push(s); }
      }
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    this.geometry.setAttribute('shine', new THREE.Float32BufferAttribute(shine, 1));
  }

  set(list: readonly Beam[]): void {
    for (const b of this.beams) { this.group.remove(b.mesh); b.m.dispose(); }
    this.beams = list.map((w) => {
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: this.uniforms.uTime, uColour: { value: new THREE.Color(typeof w.colour === 'string' ? w.colour : WAYPOINT_COLOURS[w.colour][1]) }, uAlpha: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `
          attribute float shine;
          varying float vShine; varying float vUp;
          void main() {
            vShine = shine; vUp = position.y * ${HIGH.toFixed(1)};
            gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform float uTime; uniform vec3 uColour; uniform float uAlpha;
          varying float vShine; varying float vUp;
          void main() {
            float up = floor(vUp * 4.0) / 4.0, band = fract(up * 0.125 - uTime * 0.6);
            float light = vShine > 0.5 ? 0.24 : 0.6 + (band < 0.3 ? 0.25 : 0.0);
            float ends = clamp((${HIGH.toFixed(1)} - vUp) / 90.0, 0.0, 1.0);
            gl_FragColor = vec4(mix(uColour, vec3(1.0), vShine > 0.5 ? 0.0 : band < 0.3 ? 0.3 : 0.05), light * ends * uAlpha);
          }`,
      });
      const mesh = new THREE.Mesh(this.geometry, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      return { mesh, w, m };
    });
  }

  update(x: number, z: number, time: number): void {
    this.uniforms.uTime.value = time % 1000;
    for (const { mesh, w, m } of this.beams) {
      const dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz), k = d > FURTHEST ? FURTHEST / d : 1, wide = Math.max(1, (d * k) / 110) * this.thick;
      mesh.position.set(x + dx * k, w.y, z + dz * k);
      mesh.scale.set(wide, HIGH, wide);
      // Whoever stands in it sees through it.
      m.uniforms.uAlpha.value = Math.max(0, Math.min(1, (d - 1.5) / 5));
      mesh.visible = d > 1.5;
    }
  }

  dispose(): void { this.set([]); this.geometry.dispose(); }
}
