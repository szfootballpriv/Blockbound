import { GlowPass } from './glow';
import * as THREE from 'three';
import { Sight } from './Sight';
import { PostEffect } from './PostEffect';
import { ATLAS_GLSL, createAtlasTexture, createChunkMaterials, type ChunkMaterials, type ChunkUniforms, FOIL_TIME, packGamma } from './materials';
import { tileIndex } from './tiles';
import { BEHIND_ALL, Celestial, SKY_ORDER } from './Celestial';
import { moonPhase, skyBrightness, skyDarken, starBrightness, sunDirection, sunriseColor, timeOfDay } from '../world/daytime';

// Raw sRGB values (see setEnvironment).
const SKY_ZENITH = new THREE.Color().setRGB(0x78 / 255, 0xa7 / 255, 1, THREE.LinearSRGBColorSpace);
const SKY_HORIZON = new THREE.Color().setRGB(0xbc / 255, 0xd6 / 255, 1, THREE.LinearSRGBColorSpace);
const LAVA_FOG = new THREE.Color().setRGB(0.6, 0.1, 0, THREE.LinearSRGBColorSpace);
const SNOW_FOG = new THREE.Color().setRGB(0.623, 0.734, 0.785, THREE.LinearSRGBColorSpace);
/** Vanilla overworld fog colour. */
const NO_HAZE = [0, 0, 0];
const FOG_BASE = 0xc0d8ff;

export interface Environment {
  submerged: 'none' | 'water' | 'lava' | 'snow';
  /** Biome-blended sky colour (0xRRGGBB). */
  skyColor: number;
  waterColor: number;
  waterFogColor: number;
  /** Rain and thunder levels in [0, 1]. */
  rain: number;
  thunder: number;
  /** World day clock in ticks, including the fraction of the current tick. */
  dayTime: number;
  /** Lightning sky flash, 0..1 (vanilla skyFlashTime). */
  flash: number;
  /** How much Night Vision lights up and how far Blindness has closed in, 0..1. */
  nightVision: number;
  /** How deep in the dark of a cave the eyes are, 0 to 1: no daylight hangs in its air. */
  cavern?: number;
  /** The haze of the caves about, where they have one of their own (0xRRGGBB). */
  cavernHaze?: number;
  /** How dark a wither makes the sky, 0 to 1. */
  dread?: number;
  /** Under water behind the glass of a submarine. */
  porthole?: boolean;
  blindness: number;
  /** The same for Darkness, from fifteen blocks off. */
  darkness: number;
  /** Under a roof, as in the Nether: no sky, only the haze of the biome (0xRRGGBB) near and all around, and the light everything has. */
  enclosed?: { haze: number; ambient: number; /** In the End: open sky, but nothing in it; now and then it lights up (`flash`, 0 to 1, over there). */ end?: { flash: number; x: number; y: number; z: number } } | null;
}

/** 0xRRGGBB to sRGB components in [0, 1]. */
function rgb(hex: number): number[] {
  return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
}

/** Vanilla rain/thunder desaturation (sRGB): mix towards a darkened luminance grey. */
function weatherGrey(c: number[], level: number, greyScale: number): void {
  if (level <= 0) return;
  const g = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * greyScale;
  const f = level * 0.75;
  for (let i = 0; i < 3; i++) c[i] = c[i] * (1 - f) + g * f;
}

type BlockBox = readonly [number, number, number, number, number, number];

/**
 * Owns the WebGL renderer, scene graph, camera and world-independent visuals
 * (sky, sun, block outline, breaking cracks).
 */
const DREAD = new THREE.Vector3();
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly uniforms: ChunkUniforms;
  readonly materials: ChunkMaterials;
  private sky: THREE.Mesh;
  readonly celestial = new Celestial();
  private sunDir = new THREE.Vector3(0, 1, 0);
  private sunrise = { value: new THREE.Vector4(0, 0, 0, 0) };
  private look = new THREE.Vector3();
  private outline: THREE.LineSegments;
  private crack: THREE.Mesh;
  private crackLayer: { value: number };
  private mobCracks = new Map<number, { mesh: THREE.Mesh; layer: { value: number } }>();
  private renderScale = 1;
  /** Dynamic resolution's part of it (see Pace). */
  private paceScale = 1;
  private fogFar = 128;
  private renderDistance = 8;
  private skyTop = SKY_ZENITH.clone();
  private skyBottom = SKY_HORIZON.clone();
  private tmpSky = new THREE.Color();
  private tmpFog = new THREE.Color();
  private tmpWater = new THREE.Color();
  private tmpWater2 = new THREE.Color();
  private sunGlow = { value: 1 };
  private endSky = { value: 0 };
  private endFlash = new THREE.Vector4(0, 1, 0, 0);

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.setClearColor(SKY_HORIZON);
    // Several passes per frame (world, hand): count them all in the stats.
    this.gl.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 1200);
    this.camera.rotation.order = 'YXZ';
    // Translucent chunk sections (water, ice) are drawn back to front by the
    // distance to their centre, like vanilla. three.js would sort by the mesh
    // origin, which is a section corner; at chunk borders that draws a nearer
    // section first and the farther water then blends over the nearer ice.
    const cam = this.camera.position;
    const centreDist = (o: THREE.Object3D) => {
      const e = o.matrixWorld.elements, h = (o.userData.sectionHalf as number | undefined) ?? 0;
      const dx = e[12] + h - cam.x, dy = e[13] + h - cam.y, dz = e[14] + h - cam.z;
      return dx * dx + dy * dy + dz * dz;
    };
    this.gl.setTransparentSort((a, b) => {
      if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
      if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
      const da = a.object.userData.sectionHalf !== undefined ? centreDist(a.object) : NaN;
      const db = b.object.userData.sectionHalf !== undefined ? centreDist(b.object) : NaN;
      if (da === da && db === db && da !== db) return db - da;
      if (a.z !== b.z) return b.z - a.z;
      return a.id - b.id;
    });

    const atlas = createAtlasTexture(this.gl);
    this.uniforms = {
      uAtlas: { value: atlas.texture },
      uAtlasPack: { value: atlas.pack },
      uFogColor: { value: SKY_HORIZON.clone() },
      uFogNear: { value: 80 },
      uFogFar: { value: 128 },
      uDaylight: { value: 1 },
      uGamma: { value: 0.5 },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSkyColor: { value: SKY_ZENITH.clone() },
      uRain: { value: 0 },
      uGlint: { value: 1 },
      uSkyTint: { value: new THREE.Vector3(1, 1, 1) },
    };
    this.materials = createChunkMaterials(this.uniforms);

    // Sky dome with a vertical gradient that matches the fog at the horizon.
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTop: { value: this.skyTop }, uBottom: { value: this.skyBottom }, uSunDir: { value: this.sunDir }, uGlow: this.sunGlow, uSunrise: this.sunrise, uEnd: this.endSky, uFlashAt: { value: this.endFlash } },
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); ${BEHIND_ALL} }`,
      // Zenith-to-horizon gradient, a soft warm halo around the sun and the
      // sunrise/sunset glow over the horizon on the sun's side (vanilla's sunrise fan).
      fragmentShader: `uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uSunDir; uniform float uGlow; uniform vec4 uSunrise; uniform float uEnd; uniform vec4 uFlashAt; varying vec3 vPos;
        float eh(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main(){
          vec3 d = normalize(vPos);
          if (uEnd > 0.0) {
            // The sky of the End (vanilla renderEndSky, painted anew): still, grainy violet dark on the six sides of a cube.
            vec3 a = abs(d);
            vec2 p = a.x >= a.y && a.x >= a.z ? vec2(d.z, d.y) / a.x + (d.x > 0.0 ? 3.0 : 7.0) : a.y >= a.z ? d.xz / a.y + (d.y > 0.0 ? 11.0 : 17.0) : vec2(d.x, d.y) / a.z + (d.z > 0.0 ? 23.0 : 29.0);
            vec2 g = floor(p * 110.0);
            float fine = eh(g), mid = eh(floor(g / vec2(5.0, 2.0)) + 91.0), wide = eh(floor(g / vec2(3.0, 11.0)) + 37.0);
            float k = fine * 0.5 + mid * 0.32 + wide * 0.18;
            vec3 c = mix(vec3(0.086, 0.074, 0.104), vec3(0.205, 0.180, 0.232), k * k) + vec3(0.06, 0.045, 0.075) * step(0.985, fine);
            float s = max(dot(d, uFlashAt.xyz), 0.0);
            c += vec3(0.62, 0.42, 0.86) * uFlashAt.w * (pow(s, 40.0) * 0.75 + pow(s, 7.0) * 0.22 + 0.035) * (0.75 + 0.5 * fine);
            gl_FragColor = vec4(c * uEnd, 1.0);
            return;
          }
          vec3 c = mix(uBottom, uTop, smoothstep(0.0, 0.5, d.y));
          if (uSunrise.a > 0.0) {
            float side = uSunDir.x >= 0.0 ? 1.0 : -1.0;
            float az = dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), vec3(side, 0.0, 0.0));
            float g = uSunrise.a * pow(max(az, 0.0) * 0.5 + 0.5, 3.0) * (1.0 - smoothstep(-0.05, 0.45, abs(d.y - 0.03)));
            c = mix(c, uSunrise.rgb, g);
          }
          float s = max(dot(d, uSunDir), 0.0);
          c += vec3(1.0, 0.9, 0.7) * (pow(s, 6.0) * 0.18 + pow(s, 48.0) * 0.35) * uGlow;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), skyMat);
    this.sky.renderOrder = SKY_ORDER;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.scene.add(this.celestial.group);

    const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.outline = new THREE.LineSegments(box, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 }));
    this.outline.visible = false;
    this.scene.add(this.outline);

    this.crackLayer = { value: tileIndex('destroy_stage_0') };
    // Like vanilla's crumbling layer: it darkens what is under it (2 x source x screen), so it is
    // never lighter than the block, and it lies on the block's own shape, not on a full cube.
    const crackMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: { uAtlas: this.uniforms.uAtlas, uAtlasPack: this.uniforms.uAtlasPack, uLayer: this.crackLayer, uMin: { value: new THREE.Vector3() }, uMax: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: `uniform vec3 uMin, uMax; out vec2 vUv; void main(){
        vec3 p = mix(uMin, uMax, position + 0.5);
        vUv = abs(normal.y) > 0.5 ? vec2(p.x, 1.0 - p.z) : vec2(abs(normal.x) > 0.5 ? p.z : p.x, p.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + normal * 0.001, 1.0); }`,
      fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray uAtlas; ${ATLAS_GLSL} uniform float uLayer; in vec2 vUv; layout(location = 0) out highp vec4 outColor; void main(){ vec4 c = atlasTexture(uAtlas, vec3(vUv, uLayer)); if (c.a < 0.1) discard; outColor = vec4(vec3(0.12 + c.r * 0.45), 1.0); }`,
    });
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), crackMat);
    this.crack.frustumCulled = false; // the shader places it
    this.crack.visible = false;
    this.scene.add(this.crack);
    this.resize();
  }

  setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.resize();
  }

  setPaceScale(scale: number): void {
    if (scale === this.paceScale) return;
    this.paceScale = scale;
    // Stretched by odd amounts, hard pixels would come out uneven.
    this.canvas.style.imageRendering = scale < 1 ? 'auto' : '';
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.renderScale * this.paceScale);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.placeSight();
  }

  setFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** The crosshair, once there is one (see Sight). */
  sight: Sight | null = null;
  readonly post = new PostEffect();
  private gui = 2;
  setGuiScale(scale: number): void { this.gui = scale; this.placeSight(); }
  placeSight(): void { const { width, height } = this.canvas; this.sight?.resize(width, height, this.gui * height / Math.max(1, window.innerHeight)); }

  private queasy = false;
  /** vanilla GameRenderer's nausea: the picture is squeezed along an axis that keeps turning. */
  /** The shine of magic things: 0.5 and 0.75 are as usual. */
  glint = { speed: 0.5, strength: 0.75 };
  private foil = 0;
  private foilAt = 0;

  setNausea(amount: number, angle: number): void {
    if (amount <= 0 && !this.queasy) return;
    this.queasy = amount > 0;
    this.camera.updateProjectionMatrix();
    if (amount > 0) {
      let f = 5 / (amount * amount + 5) - amount * 0.04;
      f *= f;
      const axis = new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2), m = new THREE.Matrix4();
      this.camera.projectionMatrix.multiply(m.makeRotationAxis(axis, angle)).multiply(m.makeScale(1 / f, 1, 1)).multiply(m.makeRotationAxis(axis, -angle));
    }
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  setRenderDistance(chunks: number): void {
    this.fogFar = Math.max(24, chunks * 16 - 4);
    this.renderDistance = chunks;
  }

  setGamma(g: number, fullbright = false): void { this.gamma = g; this.fullbright = fullbright; }
  private gamma = 0;
  private fullbright = false;

  /**
   * Sky, fog and light for the camera's surroundings (vanilla FogRenderer and
   * ClientLevel.getSkyColor): biome sky colour at the zenith, a horizon/fog
   * colour blended towards it by render distance, both greyed by rain and
   * thunder; daylight reduced by weather (skyDarken); thick fog when the eye
   * is inside water (biome water fog colour) or lava.
   */
  private readonly haze = [0, 0, 0];
  setEnvironment(env: Environment): void {
    const rain = env.rain, thunder = env.thunder;
    const angle = timeOfDay(env.dayTime);
    const day = skyBrightness(angle);
    // Vanilla does this arithmetic on sRGB values; convert to linear at the end.
    const sky = rgb(env.skyColor).map((v) => v * day);
    const fog = rgb(FOG_BASE);
    fog[0] *= day * 0.94 + 0.06; fog[1] *= day * 0.94 + 0.06; fog[2] *= day * 0.91 + 0.09;
    // Looking towards a rising or setting sun tints the fog with the sunrise colour.
    const sr = sunriseColor(angle);
    const [sx, sy, sz] = sunDirection(angle);
    this.sunDir.set(sx, sy, sz);
    if (sr && this.renderDistance >= 4) {
      this.camera.getWorldDirection(this.look);
      const h = Math.max(0, this.look.x * Math.sign(sx || 1)) * sr[3];
      for (let i = 0; i < 3; i++) fog[i] = fog[i] * (1 - h) + sr[i] * h;
    }
    // Fog colour leans towards the sky colour as render distance grows.
    const k = 1 - Math.pow(0.25 + 0.75 * Math.min(32, this.renderDistance) / 32, 0.25);
    for (let i = 0; i < 3; i++) fog[i] += (sky[i] - fog[i]) * k;
    fog[0] *= 1 - rain * 0.5; fog[1] *= 1 - rain * 0.5; fog[2] *= 1 - rain * 0.4;
    for (let i = 0; i < 3; i++) fog[i] *= 1 - thunder * 0.5;
    weatherGrey(sky, rain, 0.6);
    weatherGrey(sky, thunder, 0.2);
    // Lightning lights up the whole sky for a moment.
    if (env.flash > 0) {
      const f = Math.min(1, env.flash) * 0.45;
      sky[0] = sky[0] * (1 - f) + 0.8 * f; sky[1] = sky[1] * (1 - f) + 0.8 * f; sky[2] = sky[2] * (1 - f) + f;
    }
    const enclosed = env.enclosed;
    if (enclosed) { const h = rgb(enclosed.haze); for (let i = 0; i < 3; i++) sky[i] = fog[i] = h[i]; }
    if (env.dread) for (let i = 0; i < 3; i++) { const k = 1 - env.dread * [0.45, 0.6, 0.52][i]; sky[i] *= k; fog[i] *= k; }
    const gloom = enclosed ? 0 : (env.cavern ?? 0);
    // (It comes and goes over a second or two.)
    { const to = env.cavernHaze === undefined ? NO_HAZE : rgb(env.cavernHaze); for (let i = 0; i < 3; i++) this.haze[i] += (to[i] * 0.12 - this.haze[i]) * 0.04; }
    if (gloom > 0) for (let i = 0; i < 3; i++) { const c = Math.max([0.014, 0.016, 0.022][i], this.haze[i]); sky[i] += (c - sky[i]) * gloom; fog[i] += (c - fog[i]) * gloom; }
    // The sky dome and chunk shaders write their result without an output
    // colour-space conversion, so their uniforms take sRGB values as they are.
    const skyC = this.tmpSky.setRGB(sky[0], sky[1], sky[2], THREE.LinearSRGBColorSpace);
    const fogC = this.tmpFog.setRGB(fog[0], fog[1], fog[2], THREE.LinearSRGBColorSpace);

    // Vanilla skyDarken: night removes up to 11 of the 15 sky light levels, rain and thunder 5/16 each.
    const darken = skyDarken(angle, rain, thunder);
    this.uniforms.uDaylight.value = Math.min(1, 1 - darken / 15 + env.flash * 0.25);
    // Moonlight is a little blue (vanilla's lightmap blends sky light towards blue at night).
    const night = Math.min(1, darken / 11);
    this.uniforms.uSkyTint.value.set(1 - 0.2 * night, 1 - 0.14 * night, 1 + 0.12 * night);
    if (env.dread) this.uniforms.uSkyTint.value.multiply(DREAD.set(1 - 0.3 * env.dread, 1 - 0.4 * env.dread, 1 - 0.4 * env.dread)); // (vanilla lightmap: 0.7, 0.6, 0.6)
    // Water glints with the sun by day and faintly with the moon by night.
    const sunUp = Math.max(0, Math.min(1, (sy + 0.05) / 0.15));
    if (sy > -0.05) this.uniforms.uSunDir.value.set(sx, sy, sz);
    else this.uniforms.uSunDir.value.set(-sx, -sy, -sz);
    this.uniforms.uGlint.value = sy > -0.05 ? sunUp : 0.3 * Math.min(1, (-sy - 0.05) / 0.15);
    this.sunGlow.value = (1 - rain) * sunUp;
    const a = sr && !enclosed ? sr[3] * (1 - rain) : 0;
    const end = enclosed?.end;
    if (enclosed) { this.uniforms.uGlint.value = this.sunGlow.value = 0; if (end) this.uniforms.uSkyTint.value.set(0.95, 0.93, 1); else this.uniforms.uSkyTint.value.set(1, 0.9, 0.82); }
    this.endSky.value = end ? ((1 - env.blindness) * (1 - env.darkness)) ** 2 + 0.001 : 0;
    if (end) this.endFlash.set(end.x, end.y, end.z, end.flash);
    this.sunrise.value.set(sr ? sr[0] : 0, sr ? sr[1] : 0, sr ? sr[2] : 0, a);
    this.celestial.update(this.camera.position, angle, moonPhase(env.dayTime), starBrightness(angle), rain);

    const u = this.uniforms;
    u.uGamma.value = packGamma(this.gamma, this.fullbright ? 1 : env.nightVision, enclosed ? enclosed.ambient + (end ? end.flash * 0.14 : 0) : 0);
    // vanilla FogRenderer: Night Vision brings the fog up to its brightest shade.
    // (Not in the End: its haze is the dark of the sky, and would stand out against it.)
    if (env.nightVision > 0 && !end) { const top = Math.max(fogC.r, fogC.g, fogC.b); if (top > 0 && top < 1) fogC.multiplyScalar(1 - env.nightVision + env.nightVision / top); }
    if (env.submerged === 'water') {
      const wf = rgb(env.waterFogColor), wc = rgb(env.waterColor), b = 0.6 + 0.4 * u.uDaylight.value;
      const w = this.tmpWater.setRGB((wf[0] * 0.5 + wc[0] * 0.35) * b, (wf[1] * 0.5 + wc[1] * 0.35) * b, (wf[2] * 0.5 + wc[2] * 0.35) * b, THREE.LinearSRGBColorSpace);
      u.uFogColor.value.copy(w);
      u.uFogNear.value = 0;
      u.uFogFar.value = env.porthole ? 72 : 40;
      this.setClear(w);
    } else if (env.submerged === 'snow') {
      // vanilla FogRenderer: powder snow is white all round, two blocks deep.
      u.uFogColor.value.copy(SNOW_FOG).multiplyScalar(0.25 + 0.75 * u.uDaylight.value);
      u.uFogNear.value = 0;
      u.uFogFar.value = 2;
      this.setClear(u.uFogColor.value);
    } else if (env.submerged === 'lava') {
      u.uFogColor.value.copy(LAVA_FOG);
      u.uFogNear.value = 0;
      u.uFogFar.value = 2;
      this.setClear(LAVA_FOG);
    } else {
      u.uFogColor.value.copy(fogC);
      // vanilla Nether biomes: fog from ten blocks off to 96.
      u.uFogNear.value = enclosed && !end ? Math.min(10, this.fogFar * 0.1) : this.fogFar * (end ? 0.55 : 0.7);
      u.uFogFar.value = enclosed && !end ? Math.min(96, this.fogFar) : this.fogFar;
      this.setClear(fogC);
    }
    // vanilla BlindnessFogEnvironment: black, from a block and a quarter away to five.
    if (env.blindness > 0) {
      const k = env.blindness, far = u.uFogFar.value + (5 - u.uFogFar.value) * k;
      u.uFogColor.value.multiplyScalar((1 - k) ** 2);
      u.uFogNear.value += (far * 0.25 - u.uFogNear.value) * k; u.uFogFar.value = far;
      skyC.multiplyScalar((1 - k) ** 2); fogC.multiplyScalar((1 - k) ** 2);
      this.setClear(u.uFogColor.value);
    }
    // vanilla DarknessFogEnvironment: black fifteen blocks away, nearer with each beat.
    if (env.darkness > 0) {
      const k = Math.min(1, env.darkness * 1.4), far = u.uFogFar.value + (17 - 8 * env.darkness - u.uFogFar.value) * k, dim = (1 - k) ** 2;
      u.uFogColor.value.multiplyScalar(dim);
      u.uFogNear.value += (far * 0.45 - u.uFogNear.value) * k; u.uFogFar.value = Math.min(far, u.uFogFar.value);
      skyC.multiplyScalar(dim); fogC.multiplyScalar(dim);
      this.setClear(u.uFogColor.value);
    }
    this.skyTop.copy(skyC);
    this.skyBottom.copy(fogC);
    // Water reflects the sky between horizon and zenith.
    u.uSkyColor.value.copy(skyC).lerp(fogC, 0.45);
    u.uRain.value = rain;
    this.sky.visible = env.submerged === 'none';
    this.celestial.group.visible = env.submerged === 'none' && env.blindness < 1 && env.darkness < 0.7 && !enclosed && gloom < 0.7;
  }

  /** Clear colour from a raw sRGB colour (three converts clear colours itself). */
  private setClear(raw: THREE.Color): void {
    this.gl.setClearColor(this.tmpWater2.setRGB(raw.r, raw.g, raw.b, THREE.SRGBColorSpace));
  }

  /** Show the selection outline around a block-space box (null hides it). */
  setOutline(box: BlockBox | null, x = 0, y = 0, z = 0): void {
    if (!box) { this.outline.visible = false; return; }
    const e = 0.002;
    this.outline.visible = true;
    this.outline.position.set(x + (box[0] + box[3]) / 2, y + (box[1] + box[4]) / 2, z + (box[2] + box[5]) / 2);
    this.outline.scale.set(box[3] - box[0] + e, box[4] - box[1] + e, box[5] - box[2] + e);
  }

  /**
   * Cracks on blocks other entities are breaking (vanilla
   * destroyBlockProgress, a zombie at a door), keyed by the breaker; stage
   * -1 removes one. Each is its own box with its own crack stage.
   */
  clearMobCracks(): void { for (const id of [...this.mobCracks.keys()]) this.setMobCrack(id, -1, 0, 0, 0); }
  setMobCrack(id: number, stage: number, x: number, y: number, z: number, box: BlockBox | null = null): void {
    let c = this.mobCracks.get(id);
    if (stage < 0 || stage > 9) {
      if (c) { this.scene.remove(c.mesh); (c.mesh.material as THREE.Material).dispose(); this.mobCracks.delete(id); }
      return;
    }
    if (!c) {
      const layer = { value: 0 };
      const mat = (this.crack.material as THREE.ShaderMaterial).clone();
      mat.uniforms.uLayer = layer;
      mat.uniforms.uAtlas = this.uniforms.uAtlas;
      mat.uniforms.uAtlasPack = this.uniforms.uAtlasPack;
      mat.uniforms.uMin = { value: new THREE.Vector3() };
      mat.uniforms.uMax = { value: new THREE.Vector3(1, 1, 1) };
      const mesh = new THREE.Mesh(this.crack.geometry, mat);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      c = { mesh, layer };
      this.mobCracks.set(id, c);
    }
    this.placeCrack(c.mesh, x, y, z, box);
    c.layer.value = tileIndex(`destroy_stage_${stage}`);
  }

  private placeCrack(mesh: THREE.Mesh, x: number, y: number, z: number, box: BlockBox | null): void {
    const u = (mesh.material as THREE.ShaderMaterial).uniforms, b = box ?? [0, 0, 0, 1, 1, 1];
    mesh.position.set(x, y, z);
    (u.uMin.value as THREE.Vector3).set(b[0], b[1], b[2]);
    (u.uMax.value as THREE.Vector3).set(b[3], b[4], b[5]);
  }

  /** Breaking progress on the block's box (a full block when null); stage in [0, 9] or -1 to hide. */
  setCrack(stage: number, x = 0, y = 0, z = 0, box: BlockBox | null = null): void {
    if (stage < 0) { this.crack.visible = false; return; }
    this.crack.visible = true;
    this.placeCrack(this.crack, x, y, z, box);
    this.crackLayer.value = tileIndex(`destroy_stage_${Math.min(9, Math.max(0, stage))}`);
  }

  /** Draw the world, then `overlay` (the first-person hand) on top. */
  render(time: number, overlay?: (gl: THREE.WebGLRenderer) => void): void {
    const began = performance.now();
    this.gl.info.reset();
    this.uniforms.uTime.value = time;
    // (Counted on by what has passed, or another speed would make it jump.)
    this.foil = (this.foil + Math.max(0, Math.min(1, time - this.foilAt)) * this.glint.speed * 2) % 1000;
    this.foilAt = time;
    FOIL_TIME.value.set(this.foil, this.glint.strength / 0.75);
    this.sky.position.copy(this.camera.position);
    this.celestial.group.position.copy(this.camera.position);
    this.gl.render(this.scene, this.camera);
    this.glow.render(this.gl, this.scene, this.camera);
    if (overlay) {
      this.gl.autoClear = false;
      overlay(this.gl);
      this.gl.autoClear = true;
    }
    this.post.render(this.gl);
    this.sight?.render(this.gl);
    this.drawn = performance.now() - began;
  }
  /** How long the last picture took to hand to the graphics card, in ms: long also where the card is still busy with the one before. */
  drawn = 0;

  /** What draws the pictures, as the browser tells it. */
  get card(): string {
    if (this.cardName === null) {
      const gl = this.gl.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      this.cardName = /swiftshader|llvmpipe|softpipe|basic render/i.test(name) ? `none in use (${name.slice(0, 40)}): turn on hardware acceleration in the browser's settings` : name.slice(0, 90);
    }
    return this.cardName;
  }
  private cardName: string | null = null;
  /** The size of the picture drawn, in pixels. */
  get picture(): string { return `${this.canvas.width}x${this.canvas.height}${this.paceScale < 1 ? ` (${Math.round(this.paceScale * 100)}%, dynamic)` : ''}`; }

  info(): { calls: number; triangles: number; geometries: number; textures: number } {
    const i = this.gl.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  private glow = new GlowPass();

  dispose(): void {
    this.glow.dispose();
    this.sight?.dispose();
    this.post.dispose();
    this.gl.dispose();
  }
}
