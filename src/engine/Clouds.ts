import * as THREE from 'three';

/** Java Edition cloud layer: 12×12 block cells, 4 blocks thick, at y 192. */
export const CLOUD_Y = 192;
const CELL = 12;
const THICK = 4;
/** Drift speed in blocks per second (vanilla moves clouds about 0.6 blocks per second). */
const SPEED = 0.6;
/** Cells drawn around the camera in each direction. */
const RANGE = 40;

/** Is there a cloud at cell (cx, cz)? Smooth value noise, thresholded (stable for all worlds, like vanilla). */
function hash(x: number, z: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x: number, z: number, scale: number): number {
  const fx = x / scale, fz = z / scale;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const a = hash(x0, z0), b = hash(x0 + 1, z0), c = hash(x0, z0 + 1), d = hash(x0 + 1, z0 + 1);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
}
export function isCloud(cx: number, cz: number): boolean {
  const n = valueNoise(cx, cz, 9) * 0.75 + valueNoise(cx + 913, cz - 377, 2.5) * 0.25;
  return n > 0.54;
}

/**
 * Clouds drawn like Java Edition's "fancy" clouds: solid cells with faces only
 * where a cell borders open sky, shaded per face (top brightest, bottom
 * darkest). A depth-only pass first, then colour with depth test "equal or
 * nearer", so only the nearest cloud surface is blended and internal faces
 * never show through. One mesh, rebuilt only when the camera or the drift
 * crosses a cell boundary.
 */
export class Clouds {
  readonly group = new THREE.Group();
  private geometry = new THREE.BufferGeometry();
  private depthMesh: THREE.Mesh;
  private colorMesh: THREE.Mesh;
  private uniforms = {
    uColor: { value: new THREE.Color(1, 1, 1) },
    uFogColor: { value: new THREE.Color() },
    uFadeStart: { value: 150 },
    uFadeEnd: { value: 280 },
    uCamera: { value: new THREE.Vector3() },
  };
  private key = '';

  constructor() {
    const vertexShader = `
      attribute float shade;
      varying float vShade;
      varying vec3 vWorld;
      void main() {
        vShade = shade;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`;
    const color = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      side: THREE.DoubleSide,
      vertexShader,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uFogColor;
        uniform float uFadeStart;
        uniform float uFadeEnd;
        uniform vec3 uCamera;
        varying float vShade;
        varying vec3 vWorld;
        void main() {
          float d = length(vWorld.xz - uCamera.xz);
          float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, d);
          if (fade <= 0.0) discard;
          vec3 c = mix(uFogColor, uColor * vShade, 0.35 + 0.65 * fade);
          gl_FragColor = vec4(c, 0.8 * fade);
        }`,
    });
    const depth = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true, // drawn in the transparent pass, after terrain
      colorWrite: false,
      side: THREE.DoubleSide,
      vertexShader,
      fragmentShader: `
        uniform float uFadeEnd;
        uniform vec3 uCamera;
        varying vec3 vWorld;
        void main() { if (length(vWorld.xz - uCamera.xz) > uFadeEnd) discard; gl_FragColor = vec4(0.0); }`,
    });
    this.depthMesh = new THREE.Mesh(this.geometry, depth);
    this.colorMesh = new THREE.Mesh(this.geometry, color);
    this.depthMesh.renderOrder = 3;
    this.colorMesh.renderOrder = 4;
    for (const m of [this.depthMesh, this.colorMesh]) { m.frustumCulled = false; this.group.add(m); }
  }

  /**
   * Per frame. `brightness` follows daylight; `rain` greys the clouds like
   * vanilla; `fog` is the colour they fade into.
   */
  update(camX: number, camY: number, camZ: number, time: number, brightness: number, rain: number, fog: THREE.Color): void {
    const drift = time * SPEED;
    const u = this.uniforms;
    u.uCamera.value.set(camX, camY, camZ);
    const grey = 1 - rain * 0.55;
    u.uColor.value.setRGB(brightness * grey, brightness * grey, brightness * (grey + rain * 0.05));
    u.uFogColor.value.copy(fog);
    // Clouds reach far past the terrain fog: at 120+ blocks up they are seen
    // at a shallow angle, so a short range would leave the lower sky empty.
    // They fade toward the fog colour, then out, over the outer half.
    u.uFadeEnd.value = RANGE * CELL - CELL;
    u.uFadeStart.value = u.uFadeEnd.value * 0.45;
    // Cell coordinates in the cloud field, which moves +X with the drift.
    const fx = Math.floor((camX - drift) / CELL), fz = Math.floor(camZ / CELL);
    const key = `${fx},${fz},${camY > CLOUD_Y + THICK ? 1 : camY < CLOUD_Y ? -1 : 0}`;
    if (key !== this.key) { this.key = key; this.rebuild(fx, fz); }
    this.group.position.set(drift, 0, 0);
  }

  private rebuild(fx: number, fz: number): void {
    const pos: number[] = [], shade: number[] = [], idx: number[] = [];
    const quad = (p: number[][], s: number) => {
      const b = pos.length / 3;
      for (const v of p) pos.push(v[0], v[1], v[2]);
      shade.push(s, s, s, s);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const y0 = CLOUD_Y, y1 = CLOUD_Y + THICK;
    for (let cz = fz - RANGE; cz <= fz + RANGE; cz++) for (let cx = fx - RANGE; cx <= fx + RANGE; cx++) {
      if ((cx - fx) * (cx - fx) + (cz - fz) * (cz - fz) > RANGE * RANGE || !isCloud(cx, cz)) continue;
      const x0 = cx * CELL, x1 = x0 + CELL, z0 = cz * CELL, z1 = z0 + CELL;
      quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], 1.0);
      quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0.7);
      if (!isCloud(cx - 1, cz)) quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], 0.9);
      if (!isCloud(cx + 1, cz)) quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 0.9);
      if (!isCloud(cx, cz - 1)) quad([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], 0.8);
      if (!isCloud(cx, cz + 1)) quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0.8);
    }
    // A fresh geometry each time: replacing attributes would leave the old GPU
    // buffers allocated until the geometry is disposed.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
    g.setIndex(idx);
    this.geometry.dispose();
    this.geometry = g;
    this.depthMesh.geometry = g;
    this.colorMesh.geometry = g;
  }

  /** Quads currently in the cloud mesh (for the debug screen). */
  get faces(): number {
    return (this.geometry.index?.count ?? 0) / 6;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.depthMesh.material as THREE.Material).dispose();
    (this.colorMesh.material as THREE.Material).dispose();
  }
}
