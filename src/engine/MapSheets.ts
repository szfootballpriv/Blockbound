import * as THREE from 'three';
import { MAP_SIZE, unpackPixels, type MapMark, type MapView, type MarkKind } from '../game/maps';
import { MAP_RGB, SHADES } from '../world/mapColors';
import { GAMMA_GLSL, type ChunkUniforms } from './materials';

/** Picture dots for each dot of a map, and the bare rim of the paper (vanilla: 7 dots of 142). */
const K = 4, RIM = 7, SIDE = (MAP_SIZE + RIM * 2) * K;

/** Every colour in its four shades, ready to be laid into a picture. */
const INK = new Uint32Array(256);
for (let i = 4; i < MAP_RGB.length * 4; i++) {
  const c = MAP_RGB[i >> 2], f = SHADES[i & 3] / 255;
  INK[i] = (255 << 24 | Math.floor((c & 255) * f) << 16 | Math.floor((c >> 8 & 255) * f) << 8 | Math.floor((c >> 16) * f)) >>> 0;
}

/** The marks, dot by dot. The arrows point north here. */
const PALETTE: Record<string, string> = {
  w: '#ffffff', k: '#1c1712', r: '#d0281e', R: '#8c1712', g: '#3f7d33', G: '#28521f', b: '#3f78c8', B: '#26487c', y: '#ecc94b', n: '#7a5230', N: '#4c321c', s: '#9c9890', S: '#6a665f', t: '#d7b878', T: '#a98a4e', c: '#7ec4b4', C: '#3f8576', o: '#d9803a', O: '#9a5424', v: '#6b4b7c',
};
const GLYPHS: Record<MarkKind, string[]> = {
  banner: ['...nn...', '.knnnnk.', '.kwwwwk.', '.kwwwwk.', '.kwwwwk.', '.kwwwwk.', '.kwkkwk.', '.kk..kk.'],
  frame: ['...kk...', '..kggk..', '..kggk..', '.kggggk.', '.kggggk.', 'kggkkggk', 'kgk..kgk', '.k....k.'],
  you: ['...kk...', '..kwwk..', '..kwwk..', '.kwwwwk.', '.kwwwwk.', 'kwwkkwwk', 'kwk..kwk', '.k....k.'],
  other: ['...kk...', '..kbbk..', '..kbbk..', '.kbbbbk.', '.kbbbbk.', 'kbbkkbbk', 'kbk..kbk', '.k....k.'],
  far: ['........', '..kkkk..', '.kwwwwk.', '.kwwwwk.', '.kwwwwk.', '.kwwwwk.', '..kkkk..', '........'],
  farther: ['........', '........', '...kk...', '..kwwk..', '..kwwk..', '...kk...', '........', '........'],
  cross: ['rr....rr', 'rrr..rrr', '.rrrrrr.', '..rrRr..', '..rRrr..', '.rrrrrr.', 'RrR..RrR', 'RR....RR'],
  monument: ['...kk...', '..kcck..', '.kccCck.', '.kcyyck.', 'kccyyCck', 'kcCccCck', 'kCCkkCCk', 'kkkkkkkk'],
  mansion: ['..k..k..', '.kNkkNk.', 'kNNNNNNk', 'ksnnnnsk', 'knynnynk', 'knnnnnnk', 'knynkkyk', 'kkkkkkkk'],
  trial: ['kkkkkkkk', 'kOooooOk', 'kossssok', 'kosbbsok', 'kosbbsok', 'kossssok', 'kOooooOk', 'kkkkkkkk'],
  temple: ['...kk...', '..kssk..', '..kgSk..', '.kssssk.', '.ksGgsk.', 'kssSSssk', 'ksgkksGk', 'kkkkkkkk'],
  hut: ['...kk...', '..kvvk..', '.kvvvvk.', 'kvvvvvvk', '.knnynk.', '.knnnnk.', '.kNkkNk.', '.k....k.'],
  camp: ['........', '...kk...', '..kwwk..', '..kwwk..', '.kwNNwk.', '.kwNNwk.', 'kwwNNwwk', 'kkkkkkkk'],
  city: ['kkkkkkkk', 'kBccccBk', 'kckkkkck', 'kckBBkck', 'kckBBkck', 'kckBBkck', 'kBkBBkBk', 'kkkkkkkk'],
  shaft: ['kkkkkkkk', 'knnnnnnk', 'kNkkkkNk', 'kNkkkkNk', 'kNksskNk', 'kNsSSsNk', 'kNskksNk', 'kkkkkkkk'],
  pyramid: ['...kk...', '..kyyk..', '..kyTk..', '.kyyTTk.', '.kyNNTk.', 'kyyNNTTk', 'kyyyTTTk', 'kkkkkkkk'],
  ruins: ['kk....kk', 'kykkkkyk', 'kyTTTTyk', 'kykkkkyk', 'kyk..kyk', 'kTk..kTk', 'kykkkkyk', 'kkkkkkkk'],
  village: ['...kk...', '..krrk..', '.krrrrk.', 'kRRRRRRk', '.kttttk.', '.ktNNtk.', '.ktNNtk.', '.kkkkkk.'],
};
const glyphs = new Map<string, HTMLCanvasElement>();
function glyph(k: MarkKind, dye?: number): HTMLCanvasElement {
  const key = dye === undefined ? k : `${k}#${dye}`;
  let c = glyphs.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d')!;
  GLYPHS[k].forEach((row, y) => [...row].forEach((d, x) => { if (d !== '.') { g.fillStyle = d === 'w' && dye !== undefined ? `#${dye.toString(16).padStart(6, '0')}` : PALETTE[d]; g.fillRect(x, y, 1, 1); } }));
  glyphs.set(key, c);
  return c;
}

let sheet: HTMLCanvasElement | null = null;
/** An old sheet: darker and torn towards the rim, with stains and creases. */
function paper(): HTMLCanvasElement {
  if (sheet) return sheet;
  sheet = document.createElement('canvas'); sheet.width = sheet.height = SIDE;
  const g = sheet.getContext('2d')!, n = SIDE / K, d = g.createImageData(n, n);
  const noise = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const smooth = (x: number, y: number, f: number, s: number) => {
    const gx = x / f, gy = y / f, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (noise(ix, iy, s) * (1 - u) + noise(ix + 1, iy, s) * u) * (1 - v) + (noise(ix, iy + 1, s) * (1 - u) + noise(ix + 1, iy + 1, s) * u) * v;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const rim = Math.min(x, y, n - 1 - x, n - 1 - y), worn = smooth(x, y, 5, 1) * 3 + noise(x, y, 2) * 1.2, i = (y * n + x) * 4;
    if (rim + 0.6 < worn) continue;
    let f = 0.93 + smooth(x, y, 26, 3) * 0.08 + (noise(x, y, 4) - 0.5) * 0.045 - Math.max(0, smooth(x, y, 17, 5) - 0.72) * 0.35;
    if (rim < 7) f *= 0.76 + rim * 0.034;
    if (x === n >> 1 || y === n >> 1) f *= 0.95; // where it was folded
    d.data[i] = Math.min(255, 221 * f); d.data[i + 1] = Math.min(255, 200 * f); d.data[i + 2] = Math.min(255, 158 * f * f); d.data[i + 3] = 255;
  }
  const small = document.createElement('canvas'); small.width = small.height = n;
  small.getContext('2d')!.putImageData(d, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(small, 0, 0, SIDE, SIDE);
  return sheet;
}

interface Sheet { px: Uint8Array; marks: MapMark[]; scale: number; locked: boolean; land: HTMLCanvasElement; view: HTMLCanvasElement; texture: THREE.CanvasTexture | null; stale: boolean; version: number }

/** The maps this player has been shown, and pictures of them. */
export class MapSheets {
  private all = new Map<number, Sheet>();
  /** Something came in: whoever shows one may look again. */
  changed: () => void = () => undefined;

  receive(v: MapView): void {
    let s = this.all.get(v.id);
    if (!s) {
      const canvas = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
      this.all.set(v.id, s = { px: new Uint8Array(MAP_SIZE * MAP_SIZE), marks: [], scale: 0, locked: false, land: canvas(MAP_SIZE), view: canvas(SIDE), texture: null, stale: true, version: 0 });
    }
    s.marks = v.marks; s.scale = v.scale; s.locked = v.locked; s.stale = true; s.version++;
    if (v.patch) {
      const { x, z, w, h } = v.patch, px = unpackPixels(v.patch.px, w * h);
      if (px && x >= 0 && z >= 0 && x + w <= MAP_SIZE && z + h <= MAP_SIZE) {
        for (let j = 0; j < h; j++) s.px.set(px.subarray(j * w, (j + 1) * w), (z + j) * MAP_SIZE + x);
        const img = new ImageData(w, h), ink = new Uint32Array(img.data.buffer);
        for (let i = 0; i < px.length; i++) ink[i] = INK[px[i]];
        s.land.getContext('2d')!.putImageData(img, x, z);
      }
    }
    this.changed();
  }
  info(id: number): { scale: number; locked: boolean; version: number; marks: readonly MapMark[]; px: Uint8Array } | null { return this.all.get(id) ?? null; }

  /** The sheet as it is held: paper, land and marks. */
  picture(id: number): HTMLCanvasElement {
    const s = this.all.get(id);
    if (!s) return paper();
    if (!s.stale) return s.view;
    s.stale = false;
    const g = s.view.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, SIDE, SIDE);
    g.drawImage(paper(), 0, 0);
    g.drawImage(s.land, RIM * K, RIM * K, MAP_SIZE * K, MAP_SIZE * K);
    // (vanilla: a mark is eight dots across; one's own lies on top.)
    for (const m of [...s.marks].sort((a, b) => Number(a.k === 'you') - Number(b.k === 'you'))) {
      g.save();
      g.translate((m.x / 2 + 64 + RIM) * K, (m.z / 2 + 64 + RIM) * K);
      if (m.k === 'you' || m.k === 'other' || m.k === 'frame') g.rotate((m.r / 16) * Math.PI * 2);
      g.drawImage(glyph(m.k, m.c), -4 * K, -4 * K, 8 * K, 8 * K);
      if (m.n) {
        // (vanilla: a banner's name stands under it.)
        g.font = `${5 * K}px ui-monospace, monospace`; g.textAlign = 'center'; g.textBaseline = 'top';
        const w = g.measureText(m.n).width;
        g.fillStyle = 'rgba(0, 0, 0, 0.35)'; g.fillRect(-w / 2 - K, 4 * K, w + 2 * K, 6 * K);
        g.fillStyle = '#fff'; g.fillText(m.n, 0, 4.5 * K);
      }
      g.restore();
    }
    if (s.texture) s.texture.needsUpdate = true;
    return s.view;
  }
  texture(id: number): THREE.Texture {
    const s = this.all.get(id);
    if (!s) return this.bare ??= dress(new THREE.CanvasTexture(paper()));
    this.picture(id);
    return s.texture ??= dress(new THREE.CanvasTexture(s.view));
  }
  private bare: THREE.CanvasTexture | null = null;
  dispose(): void { for (const s of this.all.values()) s.texture?.dispose(); this.bare?.dispose(); this.all.clear(); }
}
function dress(t: THREE.CanvasTexture): THREE.CanvasTexture {
  t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  return t;
}

/** A sheet in the hands: as wide as vanilla draws it, lit by the world's light. */
export function mapMesh(shared: ChunkUniforms, light: () => [number, number]): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const w = 0.38 * (MAP_SIZE + RIM * 2) / MAP_SIZE;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    uniforms: { uSheet: { value: null }, uDaylight: shared.uDaylight, uGamma: shared.uGamma, uLight: { value: new THREE.Vector2(1, 0) } },
    vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uSheet; uniform float uDaylight; uniform float uGamma; uniform vec2 uLight;
in vec2 vUv;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uSheet, vUv);
  if (c.a < 0.5) discard;
  vec2 l = vec2(uLight.x * uDaylight, uLight.y);
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
  vec3 lit = max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82));
  outColor = vec4(c.rgb / c.a * mix(vec3(0.06), vec3(1.0), lit), 1.0);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w), material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.onBeforeRender = () => { material.uniforms.uLight.value.set(...light()); material.uniformsNeedUpdate = true; };
  return mesh;
}
