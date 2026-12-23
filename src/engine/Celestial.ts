import * as THREE from 'three';

/**
 * The sky is drawn last of what is solid and lies behind everything, so that
 * only what the world leaves open has to be painted: vertex shader code, and
 * where it goes in the order.
 */
export const BEHIND_ALL = 'gl_Position.z = gl_Position.w * 0.999999;';
export const SKY_ORDER = 10;

/**
 * Sun, moon and stars (vanilla LevelRenderer.renderSky). They hang on a
 * sphere around the camera that turns with the time of day: the sun rises
 * in the east, the moon is opposite it and shows one of 8 phases, and 1500
 * stars fade in at dusk. Sun and moon add their light to the sky (additive
 * blending), so the moon's dark side lets the sky through and rain fades
 * them out.
 */
const DIST = 420;

/** Deterministic random for the star field (vanilla uses a fixed seed too). */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 16x16 pixel-art moon: grey disc-in-square with darker craters (alpha 0 outside). */
function moonTexture(): THREE.DataTexture {
  const S = 16, d = new Uint8Array(S * S * 4);
  const r = mulberry(0x300f);
  const craters: [number, number, number][] = [[5, 5, 2.2], [10, 9, 2.8], [6, 11, 1.5], [11, 4, 1.2], [8, 7, 1]];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const inside = x >= 2 && x <= 13 && y >= 2 && y <= 13 && !((x === 2 || x === 13) && (y === 2 || y === 13));
    if (!inside) continue;
    let v = 205 + r() * 25;
    for (const [cx, cy, cr] of craters) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < cr) v -= 55;
    if (x === 2 || y === 13) v -= 25;
    d[i] = v; d[i + 1] = v; d[i + 2] = v + 12; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

export class Celestial {
  readonly group = new THREE.Group();
  private sunMat: THREE.ShaderMaterial;
  private moonMat: THREE.ShaderMaterial;
  private starMat: THREE.ShaderMaterial;
  private q1 = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private axisX = new THREE.Vector3(1, 0, 0);
  private axisY = new THREE.Vector3(0, 1, 0);

  constructor() {
    // Opaque pass, additive, after the sky and so after the terrain (see BEHIND_ALL).
    const additive = { transparent: false, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending };
    // The sun: a hot square with a soft, slightly larger glow around it.
    this.sunMat = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uAlpha: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); ${BEHIND_ALL} }`,
      fragmentShader: `uniform float uAlpha; varying vec2 vUv;
        void main(){
          vec2 p = abs(vUv - 0.5) * 2.0;
          float m = max(p.x, p.y);
          vec3 c = vec3(0.0);
          if (m < 0.5) c = mix(vec3(1.0, 1.0, 0.86), vec3(1.0, 0.93, 0.55), smoothstep(0.25, 0.5, m));
          else c = vec3(1.0, 0.85, 0.45) * pow(1.0 - (m - 0.5) * 2.0, 3.0) * 0.35;
          gl_FragColor = vec4(c * uAlpha, 1.0);
        }`,
    });
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), this.sunMat);
    sun.position.set(0, DIST, 0);
    sun.rotation.x = Math.PI / 2;
    // The moon: pixel-art disc lit according to its phase.
    this.moonMat = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uAlpha: { value: 1 }, uPhase: { value: 0 }, uTex: { value: moonTexture() } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); ${BEHIND_ALL} }`,
      fragmentShader: `uniform float uAlpha; uniform float uPhase; uniform sampler2D uTex; varying vec2 vUv;
        void main(){
          vec4 t = texture2D(uTex, vUv);
          if (t.a < 0.5) discard;
          // Waning from full (phase 0) to new (4), then waxing back; the terminator moves across.
          float u = (floor(vUv.x * 16.0) + 0.5) / 8.0 - 1.0;
          float k = uPhase / 8.0;
          bool dark = k <= 0.5 ? u > cos(6.2831853 * k) : u < -cos(6.2831853 * k);
          vec3 c = t.rgb * (dark ? 0.06 : 1.0);
          gl_FragColor = vec4(c * uAlpha, 1.0);
        }`,
    });
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), this.moonMat);
    moon.position.set(0, -DIST, 0);
    moon.rotation.x = -Math.PI / 2;
    // Stars (vanilla createStars: 1500 random points, fixed seed, random roll).
    const rand = mulberry(10842);
    const pos: number[] = [], idx: number[] = [];
    const v = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3();
    for (let i = 0; i < 1500; i++) {
      v.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      const size = (0.15 + rand() * 0.1) * DIST / 100;
      const len = v.lengthSq();
      if (len <= 0.01 || len >= 1) continue;
      v.normalize();
      tmp.set(Math.abs(v.y) < 0.9 ? 0 : 1, Math.abs(v.y) < 0.9 ? 1 : 0, 0);
      right.crossVectors(tmp, v).normalize();
      up.crossVectors(v, right).normalize();
      const roll = rand() * Math.PI * 2, c = Math.cos(roll), s = Math.sin(roll);
      const rx = right.clone().multiplyScalar(c).addScaledVector(up, s).multiplyScalar(size);
      const ux = up.clone().multiplyScalar(c).addScaledVector(right, -s).multiplyScalar(size);
      const base = pos.length / 3;
      const centre = v.clone().multiplyScalar(DIST);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = centre.clone().addScaledVector(rx, a).addScaledVector(ux, b);
        pos.push(p.x, p.y, p.z);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setIndex(idx);
    this.starMat = new THREE.ShaderMaterial({
      ...additive,
      side: THREE.DoubleSide,
      uniforms: { uBright: { value: 0 } },
      vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); ${BEHIND_ALL} }`,
      fragmentShader: 'uniform float uBright; void main(){ gl_FragColor = vec4(vec3(uBright), 1.0); }',
    });
    const stars = new THREE.Mesh(sg, this.starMat);
    for (const m of [stars, sun, moon]) { m.frustumCulled = false; this.group.add(m); }
    stars.renderOrder = SKY_ORDER + 1;
    sun.renderOrder = moon.renderOrder = SKY_ORDER + 2;
    sun.material.side = moon.material.side = THREE.DoubleSide;
  }

  /** Place the sky around the camera for a celestial angle (0 noon, 0.5 midnight). */
  update(camera: THREE.Vector3, angle: number, phase: number, starBrightness: number, rain: number): void {
    this.group.position.copy(camera);
    // Vanilla: rotate -90 degrees about Y, then the time of day about X.
    this.q1.setFromAxisAngle(this.axisY, -Math.PI / 2);
    this.q2.setFromAxisAngle(this.axisX, angle * Math.PI * 2);
    this.group.quaternion.copy(this.q1).multiply(this.q2);
    const a = 1 - rain;
    this.sunMat.uniforms.uAlpha.value = a;
    this.moonMat.uniforms.uAlpha.value = a;
    this.moonMat.uniforms.uPhase.value = phase;
    this.starMat.uniforms.uBright.value = starBrightness * a;
    this.starMat.visible = starBrightness * a > 0.001;
  }
}
