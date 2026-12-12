import * as THREE from 'three';

/** Columns of rain or snow are drawn within this horizontal radius (vanilla uses 5 or 10). */
export const PRECIPITATION_RADIUS = 10;
const MAX_COLUMNS = (PRECIPITATION_RADIUS * 2 + 1) ** 2;

/** What falls in one column: 0 nothing, 1 rain, 2 snow; `floor` is where it stops. */
export interface PrecipitationSource {
  /** Kind of precipitation at the column's surface (ignores whether it is raining). */
  kindAt(x: number, z: number): 0 | 1 | 2;
  /** First y above the surface (rain stops here). -1 when the column is not loaded. */
  floorAt(x: number, z: number): number;
}

/**
 * Rain and snow around the camera. Like vanilla, precipitation is a vertical
 * billboard per block column that stops at the column's surface, so it never
 * falls inside caves or under roofs. One instanced draw call; the streaks are
 * procedural (no texture), animated in the shader.
 */
export class Precipitation {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.InstancedBufferGeometry;
  private column: THREE.InstancedBufferAttribute;
  private uniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
    uBrightness: { value: 1 },
    uCamera: { value: new THREE.Vector3() },
  };
  private lastKey = '';
  private refreshIn = 0;

  constructor() {
    const base = new THREE.PlaneGeometry(1, 1);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = base.index;
    this.geometry.setAttribute('position', base.getAttribute('position'));
    this.geometry.setAttribute('uv', base.getAttribute('uv'));
    // x, z, bottom y, top y + kind * 1000 (packed so one vec4 per column suffices)
    this.column = new THREE.InstancedBufferAttribute(new Float32Array(MAX_COLUMNS * 4), 4);
    this.column.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aColumn', this.column);
    this.geometry.instanceCount = 0;

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec4 aColumn;
        uniform vec3 uCamera;
        varying vec2 vUv;
        varying float vKind;
        varying float vSeed;
        varying float vFade;
        void main() {
          float kind = floor(aColumn.w / 1000.0);
          float top = aColumn.w - kind * 1000.0;
          vec2 centre = aColumn.xy + 0.5;
          vec2 toCam = uCamera.xz - centre;
          float d = length(toCam);
          vec2 side = d > 0.001 ? vec2(-toCam.y, toCam.x) / d : vec2(1.0, 0.0);
          vec2 xz = centre + side * position.x;
          float y = mix(aColumn.z, top, position.y + 0.5);
          vUv = vec2(position.x + 0.5, y);
          vKind = kind;
          vSeed = fract(sin(dot(aColumn.xy, vec2(12.9898, 78.233))) * 43758.5453);
          vFade = 1.0 - smoothstep(${(PRECIPITATION_RADIUS * 0.6).toFixed(1)}, ${PRECIPITATION_RADIUS.toFixed(1)}, d);
          gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, y, xz.y, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform float uStrength;
        uniform float uBrightness;
        varying vec2 vUv;
        varying float vKind;
        varying float vSeed;
        varying float vFade;
        float hash(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          float a;
          vec3 c;
          // Lanes narrower than a pixel alias into noise, so streaks widen and fade with distance.
          float pix = fwidth(vUv.x);
          if (vKind < 1.5) {
            // Rain: two lanes per column; each lane has one short drop every few blocks.
            float lane = floor(vUv.x * 2.0);
            float lx = fract(vUv.x * 2.0) - 0.5;
            float h = hash(lane + vSeed * 17.0);
            float v = vUv.y * 0.25 + uTime * (2.4 + h * 0.6) + h * 13.0;
            float cell = floor(v);
            float fy = fract(v);
            float present = step(0.45, hash(cell * 1.7 + h * 57.0));
            float seg = smoothstep(0.0, 0.05, fy) * (1.0 - smoothstep(0.12, 0.2, fy));
            float w = max(0.03, pix * 2.0);
            a = present * seg * (1.0 - smoothstep(w, w * 2.0, abs(lx))) * 0.45 * min(1.0, 0.06 / w);
            c = vec3(0.62, 0.7, 0.95);
          } else {
            // Snow: flakes drifting slowly with some sideways sway.
            float lane = floor(vUv.x * 2.0);
            float h = hash(lane + vSeed * 31.0);
            float v = vUv.y * 0.6 + uTime * (0.3 + h * 0.15) + h * 7.0;
            float cell = floor(v);
            float fy = fract(v);
            float sway = sin(uTime * 1.3 + cell * 2.1 + h * 6.0) * 0.15;
            float fx = fract(vUv.x * 2.0) - 0.5 - sway;
            float r = length(vec2(fx, (fy - 0.5) * 0.5));
            float size = max(0.06, pix * 3.0);
            a = (1.0 - smoothstep(size, size * 1.8, r)) * step(0.55, hash(cell * 1.3 + h * 91.0)) * 0.85 * min(1.0, 0.1 / size);
            c = vec3(1.0);
          }
          a *= uStrength * vFade;
          if (a < 0.01) discard;
          gl_FragColor = vec4(c * uBrightness, a);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  /**
   * Update for this frame. `strength` is the rain level in [0, 1] (vanilla
   * ramps it in and out); columns are rebuilt when the camera moves to a new
   * block and periodically so placed or broken blocks are picked up.
   */
  update(source: PrecipitationSource, cx: number, cy: number, cz: number, strength: number, time: number, brightness: number): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uStrength.value = strength;
    this.uniforms.uBrightness.value = brightness;
    this.uniforms.uCamera.value.set(cx, cy, cz);
    if (strength <= 0.001) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const bx = Math.floor(cx), by = Math.floor(cy), bz = Math.floor(cz);
    const key = `${bx},${by},${bz}`;
    if (key === this.lastKey && --this.refreshIn > 0) return;
    this.lastKey = key;
    this.refreshIn = 10;
    this.rebuild(source, bx, by, bz);
  }

  private rebuild(source: PrecipitationSource, bx: number, by: number, bz: number): void {
    const R = PRECIPITATION_RADIUS;
    const out = this.column.array as Float32Array;
    let n = 0;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dz * dz > R * R) continue;
      const x = bx + dx, z = bz + dz;
      const kind = source.kindAt(x, z);
      if (kind === 0) continue;
      const floor = source.floorAt(x, z);
      if (floor < 0) continue;
      const lo = Math.max(floor, by - R), hi = by + R;
      if (lo >= hi) continue;
      out[n * 4] = x;
      out[n * 4 + 1] = z;
      out[n * 4 + 2] = lo;
      out[n * 4 + 3] = hi + kind * 1000;
      n++;
    }
    this.geometry.instanceCount = n;
    this.column.needsUpdate = true;
    this.column.addUpdateRange(0, n * 4);
  }

  /** Number of columns currently drawn (for the debug screen and tests). */
  get columns(): number {
    return this.mesh.visible ? this.geometry.instanceCount : 0;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
