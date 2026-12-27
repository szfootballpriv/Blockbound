import * as THREE from 'three';

/** How near it has to be before it shows, and how high the piece drawn reaches above and below the eye. */
const SHOWS = 48, REACH = 96;

/**
 * The wall a world ends at: four sheets of slanted light that come out of
 * nothing as one walks towards them (as vanilla's force field does), the
 * brighter the nearer. Only the piece around the player is ever drawn.
 */
export class WorldBorder {
  readonly group = new THREE.Group();
  private walls: THREE.Mesh[] = [];
  private uniforms = { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uColour: { value: new THREE.Color(0.125, 0.627, 1) } };
  private geometry = new THREE.PlaneGeometry(2 * SHOWS, 2 * REACH);
  private material = new THREE.ShaderMaterial({
    uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vAt;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uEye;
      uniform vec3 uColour;
      varying vec3 vAt;
      void main() {
        // Sixteen dots to a block's side, as everything here has them.
        float along = floor((vAt.x + vAt.z) * 8.0) / 8.0, up = floor(vAt.y * 8.0) / 8.0;
        float stripe = fract((along + up) * 0.25 - uTime * 0.35), fine = fract((along - up) * 0.5 + uTime * 0.15);
        float light = (stripe < 0.4 ? 0.62 : 0.2) + (fine < 0.125 ? 0.25 : 0.0);
        float d = distance(vAt, uEye), a = clamp(1.0 - d / ${SHOWS.toFixed(1)}, 0.0, 1.0);
        gl_FragColor = vec4(uColour * light, a * a * 0.95);
      }`,
  });

  constructor() {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(this.geometry, this.material);
      m.frustumCulled = false;
      m.renderOrder = 6;
      if (i < 2) m.rotation.y = Math.PI / 2;
      this.walls.push(m);
      this.group.add(m);
    }
    this.group.visible = false;
  }

  /** `cx`, `cz`: its middle. `closing`: it comes nearer, and is red (as vanilla's). */
  update(ex: number, y: number, ez: number, time: number, limit: number, cx = 0, cz = 0, closing = false): void {
    const x = ex - cx, z = ez - cz, gap = [limit - x, x + limit, limit - z, z + limit].map(Math.abs);
    this.group.position.set(cx, 0, cz);
    if (closing) this.uniforms.uColour.value.setRGB(1, 0.188, 0.094); else this.uniforms.uColour.value.setRGB(0.125, 0.627, 1);
    this.group.visible = limit !== Infinity && Math.min(...gap) < SHOWS;
    if (!this.group.visible) return;
    this.uniforms.uTime.value = time % 1000;
    this.uniforms.uEye.value.set(ex, y, ez);
    this.walls.forEach((m, i) => {
      m.visible = gap[i] < SHOWS;
      if (!m.visible) return;
      const side = i % 2 ? -limit : limit;
      // The sheet follows the player, and stops at the corners.
      const along = i < 2 ? z : x, from = Math.max(-limit, along - SHOWS), to = Math.min(limit, along + SHOWS), mid = (from + to) / 2;
      m.scale.x = Math.max(1e-3, (to - from) / (2 * SHOWS));
      m.position.set(i < 2 ? side : mid, y, i < 2 ? mid : side);
    });
  }

  dispose(): void { this.geometry.dispose(); this.material.dispose(); }
}
