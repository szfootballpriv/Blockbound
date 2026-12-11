import * as THREE from 'three';
import { createAtlasTexture, createChunkMaterials, type ChunkUniforms } from './materials';
import { tileIndex } from './tiles';

const SKY_ZENITH = new THREE.Color(0x6f9fff);
const SKY_HORIZON = new THREE.Color(0xbcd6ff);
const WATER_FOG = new THREE.Color(0x1e3f8f);

/**
 * Owns the WebGL renderer, scene graph, camera and world-independent visuals
 * (sky, sun, block outline, breaking cracks).
 */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly uniforms: ChunkUniforms;
  readonly materials: { opaque: THREE.ShaderMaterial; water: THREE.ShaderMaterial };
  private sky: THREE.Mesh;
  private sun: THREE.Mesh;
  private outline: THREE.LineSegments;
  private crack: THREE.Mesh;
  private crackLayer: { value: number };
  private renderScale = 1;
  private fogFar = 128;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.setClearColor(SKY_HORIZON);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 1200);
    this.camera.rotation.order = 'YXZ';

    const atlas = createAtlasTexture();
    this.uniforms = {
      uAtlas: { value: atlas },
      uFogColor: { value: SKY_HORIZON.clone() },
      uFogNear: { value: 80 },
      uFogFar: { value: 128 },
      uDaylight: { value: 1 },
      uGamma: { value: 0.5 },
      uTime: { value: 0 },
    };
    this.materials = createChunkMaterials(this.uniforms);

    // Sky dome with a vertical gradient that matches the fog at the horizon.
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: { uTop: { value: SKY_ZENITH }, uBottom: { value: SKY_HORIZON } },
      vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uTop; uniform vec3 uBottom; varying vec3 vPos; void main(){ float h = normalize(vPos).y; gl_FragColor = vec4(mix(uBottom, uTop, smoothstep(0.0, 0.5, h)), 1.0); }',
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), skyMat);
    this.sky.renderOrder = -2;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0xfff6c8, depthWrite: false, depthTest: false, fog: false }));
    this.sun.renderOrder = -1;
    this.sun.frustumCulled = false;
    this.scene.add(this.sun);

    const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.outline = new THREE.LineSegments(box, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 }));
    this.outline.visible = false;
    this.scene.add(this.outline);

    this.crackLayer = { value: tileIndex('destroy_stage_0') };
    const crackMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: { uAtlas: this.uniforms.uAtlas, uLayer: this.crackLayer },
      vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'precision highp sampler2DArray; uniform sampler2DArray uAtlas; uniform float uLayer; in vec2 vUv; layout(location = 0) out highp vec4 outColor; void main(){ vec4 c = texture(uAtlas, vec3(vUv, uLayer)); if (c.a < 0.1) discard; outColor = vec4(c.rgb, 0.75); }',
    });
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002), crackMat);
    this.crack.visible = false;
    this.scene.add(this.crack);
    this.resize();
  }

  setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.renderScale);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  setRenderDistance(chunks: number): void {
    this.fogFar = Math.max(24, chunks * 16 - 4);
  }

  setGamma(g: number): void {
    this.uniforms.uGamma.value = g;
  }

  /** Underwater view: thick blue fog. */
  setUnderwater(under: boolean): void {
    if (under) {
      this.uniforms.uFogColor.value.copy(WATER_FOG);
      this.uniforms.uFogNear.value = 0;
      this.uniforms.uFogFar.value = 24;
      this.gl.setClearColor(WATER_FOG);
    } else {
      this.uniforms.uFogColor.value.copy(SKY_HORIZON);
      this.uniforms.uFogNear.value = this.fogFar * 0.7;
      this.uniforms.uFogFar.value = this.fogFar;
      this.gl.setClearColor(SKY_HORIZON);
    }
    this.sky.visible = !under;
    this.sun.visible = !under;
  }

  /** Show the selection outline around a block-space box (null hides it). */
  setOutline(box: [number, number, number, number, number, number] | null, x = 0, y = 0, z = 0): void {
    if (!box) { this.outline.visible = false; return; }
    const e = 0.002;
    this.outline.visible = true;
    this.outline.position.set(x + (box[0] + box[3]) / 2, y + (box[1] + box[4]) / 2, z + (box[2] + box[5]) / 2);
    this.outline.scale.set(box[3] - box[0] + e, box[4] - box[1] + e, box[5] - box[2] + e);
  }

  /** Breaking progress overlay; stage in [0, 9] or -1 to hide. */
  setCrack(stage: number, x = 0, y = 0, z = 0): void {
    if (stage < 0) { this.crack.visible = false; return; }
    this.crack.visible = true;
    this.crack.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.crackLayer.value = tileIndex(`destroy_stage_${Math.min(9, Math.max(0, stage))}`);
  }

  render(time: number): void {
    this.uniforms.uTime.value = time;
    this.sky.position.copy(this.camera.position);
    this.sun.position.set(this.camera.position.x + 250, this.camera.position.y + 320, this.camera.position.z - 120);
    this.sun.lookAt(this.camera.position);
    this.gl.render(this.scene, this.camera);
  }

  info(): { calls: number; triangles: number; geometries: number; textures: number } {
    const i = this.gl.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  dispose(): void {
    this.gl.dispose();
  }
}
