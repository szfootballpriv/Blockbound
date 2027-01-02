import * as THREE from 'three';
import { BANNER_STATE, CAMPFIRE_STATE, SIGN_STATE, TURN_OF, getBlock, type Horizontal } from '../world/blocks';
import { dataKind, written, type BlockData, type SignSide } from '../world/blockData';
import { CLOTH_H, CLOTH_W } from '../inventory/bannerPatterns';
import type { World } from '../world/World';
import { clothCanvas } from './cloth';
import { createItemMaterial, itemModel, lightPerObject } from './itemModels';
import { GAMMA_GLSL, type ChunkUniforms } from './materials';
import type { LightProbe } from './ItemEntities';

/** How far away each is drawn (vanilla block entity renderers: 64). */
const SHOWN = 64, KEPT = 100, TEXT_SHOWN = 40;
/** Most signs whose writing is drawn at once: the nearest. */
const MOST_SIGNS = 80;

/** Letters: how big they are in a sign's own pixels, and how wide a line may be (vanilla: 90, on hanging signs 60). */
export const SIGN_FONT = 9;
export const signWidth = (hanging: boolean): number => (hanging ? 60 : 90);
export const SIGN_FACE = "'Minecraftish', 'Monocraft', ui-monospace, 'DejaVu Sans Mono', monospace";
let pen: CanvasRenderingContext2D | null = null;
/** How wide a line is, in a sign's pixels. */
export function lineWidth(text: string): number {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `100px ${SIGN_FACE}`;
  return pen.measureText(text).width / 100 * SIGN_FONT;
}
/** What of a line fits. */
export function fitLine(text: string, hanging: boolean): string {
  while (text && lineWidth(text) > signWidth(hanging) + 0.01) text = text.slice(0, -1);
  return text;
}

/** Text colours (vanilla DyeColor text colours). */
export const INK: Record<string, number> = {
  white: 0xffffff, orange: 0xff681f, magenta: 0xff00ff, light_blue: 0x9ac0cd, yellow: 0xffff00, lime: 0xbfff00, pink: 0xff69b4, gray: 0x808080,
  light_gray: 0xd3d3d3, cyan: 0x00ffff, purple: 0xa020f0, blue: 0x0000ff, brown: 0x8b4513, green: 0x00ff00, red: 0xff0000, black: 0x000000,
};
const css = (c: number, k = 1) => `rgb(${[16, 8, 0].map((s) => Math.round(((c >> s) & 255) * k)).join(',')})`;
/** The colour of the letters, and of the rim round them when they glow (vanilla SignRenderer.getDarkColor). */
export function inkOf(side: SignSide): { fill: string; rim: string | null } {
  const c = INK[side.colour ?? 'black'], dark = side.glow && c === 0 ? '#f0ebcc' : css(c, 0.4);
  return side.glow ? { fill: css(c), rim: dark } : { fill: dark, rim: null };
}

const VERT = /* glsl */ `
out vec2 vUv;
out float vShade;
out float vFogDepth;
void main() {
  vUv = uv;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vShade = min(1.0, 0.4 + 0.6 * (max(dot(n, normalize(vec3(0.2, 1.0, -0.7))), 0.0) + max(dot(n, normalize(vec3(-0.2, 1.0, 0.7))), 0.0)));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vFogDepth = length(mv.xyz);
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
uniform vec2 uLight;
uniform float uBright;
in vec2 vUv;
in float vShade;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uMap, vUv);
  if (c.a < 0.35) discard;
  vec2 l = vec2(uLight.x * uDaylight, uLight.y);
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
  vec3 lit = mix(vec3(0.06), vec3(1.0), max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82))) * vShade;
  outColor = vec4(mix(c.rgb / max(c.a, 0.01) * mix(lit, vec3(1.0), uBright), uFogColor, smoothstep(uFogNear, uFogFar, vFogDepth)), 1.0);
}`;

/** A material that shows one picture, with the light it stands in. */
export function pictureMaterial(u: ChunkUniforms, texture: THREE.Texture, light: [number, number] = [1, 0], bright = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uMap: { value: texture }, uFogColor: u.uFogColor, uFogNear: u.uFogNear, uFogFar: u.uFogFar, uDaylight: u.uDaylight, uGamma: u.uGamma, uLight: { value: new THREE.Vector2(...light) }, uBright: { value: bright ? 1 : 0 } },
  });
}

interface Entry {
  x: number; y: number; z: number;
  data: BlockData;
  block: number;
  group: THREE.Group | null;
  /** The cloth of a banner. */
  cloth: THREE.Mesh | null;
  /** What turns in a vault. */
  turning?: THREE.Mesh;
  light: [number, number];
  /** Textures of its own, freed with it. */
  own: THREE.Texture[];
}

/**
 * What the server says blocks keep, shown on them: writing on signs, things
 * on shelves and campfires, the cloth of banners, moving in the wind.
 */
export class BlockDecor {
  readonly group = new THREE.Group();
  private entries = new Map<string, Entry>();
  private itemMaterial: THREE.ShaderMaterial;
  private cloths = new Map<string, { texture: THREE.Texture; uses: number }>();
  private clothGeo: THREE.BufferGeometry;
  private textGeo = { board: new THREE.PlaneGeometry(1, 1), hanging: new THREE.PlaneGeometry(1, 1) };
  private ticks = 0;
  /** A disc begins, or is over (null). */
  onDisc: ((x: number, y: number, z: number, item: string | null, played: number) => void) | null = null;

  /** A campfire burns here: once a tick. */
  onBurn: ((x: number, y: number, z: number, items: readonly unknown[]) => void) | null = null;

  constructor(private uniforms: ChunkUniforms, private world: World, private light: LightProbe) {
    this.itemMaterial = createItemMaterial(uniforms);
    this.clothGeo = clothGeometry();
  }

  get size(): number { return this.entries.size; }
  at(x: number, y: number, z: number): BlockData | null { return this.entries.get(`${x},${y},${z}`)?.data ?? null; }
  /** How many signs have their writing drawn now. */
  get drawn(): number { let n = 0; for (const e of this.entries.values()) if (e.group) n++; return n; }

  watch(world: World): void { this.clear(); this.world = world; }

  set(x: number, y: number, z: number, data: BlockData, played?: number): void {
    const k = `${x},${y},${z}`, old = this.entries.get(k);
    if (old) this.strip(old);
    if (data.kind === 'jukebox') {
      const was = old?.data.kind === 'jukebox' ? old.data.disc?.item ?? null : null, now = data.disc?.item ?? null;
      if (was !== now || (now && !old)) this.onDisc?.(x, y, z, played !== undefined ? now : null, played ?? 0);
    }
    this.entries.set(k, { x, y, z, data, block: -1, group: null, cloth: null, light: [1, 0], own: [] });
  }

  private strip(e: Entry): void {
    if (e.group) this.group.remove(e.group);
    e.group = e.cloth = null; e.turning = undefined;
    for (const t of e.own.splice(0)) {
      const shared = [...this.cloths].find(([, c]) => c.texture === t);
      if (!shared) t.dispose();
      else if (--shared[1].uses === 0) { t.dispose(); this.cloths.delete(shared[0]); }
    }
  }
  private drop(k: string, e: Entry): void {
    this.strip(e);
    this.entries.delete(k);
    if (e.data.kind === 'jukebox' && e.data.disc) this.onDisc?.(e.x, e.y, e.z, null, 0);
  }

  /** Once a tick: what is near enough is made, what is gone or far is let go. */
  tick(px: number, py: number, pz: number): void {
    this.ticks++;
    for (const e of this.entries.values()) if (e.data.kind === 'campfire' && CAMPFIRE_STATE[e.block]?.lit) this.onBurn?.(e.x, e.y, e.z, e.data.items);
    if (this.ticks % 2) return;
    const signs: [number, Entry][] = [];
    for (const [k, e] of this.entries) {
      const id = this.world.getBlockOr(e.x, e.y, e.z, -1), far = Math.max(Math.abs(px - e.x), Math.abs(pz - e.z));
      if (far > KEPT || (id >= 0 && dataKind(id) !== e.data.kind)) { this.drop(k, e); continue; }
      if (id < 0) { this.strip(e); continue; }
      if (id !== e.block) { this.strip(e); e.block = id; }
      const d = Math.hypot(px - e.x - 0.5, py - e.y - 0.5, pz - e.z - 0.5);
      if (e.data.kind === 'sign') { if (d < TEXT_SHOWN && (written(e.data.front) || written(e.data.back))) signs.push([d, e]); else this.strip(e); continue; }
      if (d > SHOWN) { this.strip(e); continue; }
      this.show(e);
    }
    if (signs.length > MOST_SIGNS) signs.sort((a, b) => a[0] - b[0]);
    signs.forEach(([, e], i) => { if (i < MOST_SIGNS) this.show(e); else this.strip(e); });
  }

  private show(e: Entry): void {
    if (this.ticks % 16 < 2 || !e.group) e.light = this.light(e.x + 0.5, e.y + 0.5, e.z + 0.5);
    if (e.group) return;
    const g = e.group = new THREE.Group(), d = e.data;
    g.position.set(e.x + 0.5, e.y, e.z + 0.5);
    this.group.add(g);
    if (d.kind === 'sign') this.write(e, g, d);
    else if (d.kind === 'shelf') this.shelf(e, g, d.items);
    else if (d.kind === 'campfire') this.food(e, g, d.items);
    else if (d.kind === 'banner') this.banner(e, g, d.patterns);
    else if (d.kind === 'vault' && d.show) this.shown(e, g, d.show);
  }

  /** A material that shows one picture, lit as its block is. */
  private picture(e: Entry, texture: THREE.Texture, bright = false): THREE.ShaderMaterial {
    return pictureMaterial(this.uniforms, texture, e.light, bright);
  }

  private write(e: Entry, g: THREE.Group, d: Extract<BlockData, { kind: 'sign' }>): void {
    const s = SIGN_STATE[e.block]!;
    g.rotation.y = -s.turn * Math.PI / 8;
    // vanilla SignRenderer and HangingSignRenderer: where the middle of the board is, how far in front of it the letters (a hair more than there, for the board's corners lie on quarters of a pixel), and how big.
    const wall = s.on === 'wall' && !s.hanging, y = s.hanging ? 0.3125 : wall ? 0.5208 : 0.8333, z = wall ? -0.3965 : 0, out = s.hanging ? 0.0665 : 0.05, px = s.hanging ? 0.9 / 64 : 1 / 96;
    const w = signWidth(s.hanging) + 4, line = s.hanging ? 9 : 10, h = line * 4 + 4;
    for (const [side, sign] of [[d.front, 1], [d.back, -1]] as const) {
      if (!written(side)) continue;
      const tex = drawWriting(side, w, h, line);
      e.own.push(tex);
      const m = new THREE.Mesh(this.textGeo[s.hanging ? 'hanging' : 'board'], this.picture(e, tex, side.glow));
      m.scale.set(w * px, h * px, 1);
      m.position.set(0, y, z + out * sign);
      if (sign < 0) m.rotation.y = Math.PI;
      this.lit(m, e);
      g.add(m);
    }
  }
  /** Keep a picture's light up to date. */
  private lit(m: THREE.Mesh, e: Entry): void {
    m.onBeforeRender = (_r, _s, _c, _g, mat) => {
      const v = (mat as THREE.ShaderMaterial).uniforms.uLight.value as THREE.Vector2;
      if (v.x !== e.light[0] || v.y !== e.light[1]) { v.set(...e.light); (mat as THREE.ShaderMaterial).uniformsNeedUpdate = true; }
    };
  }

  private item(e: Entry, id: string, shines: boolean): THREE.Mesh {
    const m = new THREE.Mesh(itemModel(id).geometry, this.itemMaterial);
    lightPerObject(m, () => e.light, () => shines);
    return m;
  }

  private shelf(e: Entry, g: THREE.Group, items: Extract<BlockData, { kind: 'shelf' }>['items']): void {
    g.rotation.y = -TURN_OF[getBlock(e.block).facing as Horizontal] * Math.PI / 8;
    items.forEach((s, i) => {
      if (!s) return;
      const model = itemModel(s.item), m = this.item(e, s.item, !!s.ench), k = model.cube ? 0.25 : 0.29;
      m.scale.setScalar(k);
      // vanilla ShelfRenderer: a third of a block apart, a quarter of a block behind the middle.
      m.position.set((i - 1) * 0.3125, 0.5, -0.25 + (model.cube ? 0.02 : 0));
      if (model.cube) m.rotation.y = 0;
      g.add(m);
    });
  }

  /** What a vault has to give, turning behind its bars (vanilla VaultRenderer). */
  private shown(e: Entry, g: THREE.Group, id: string): void {
    const m = e.turning = this.item(e, id, false), cube = itemModel(id).cube;
    m.scale.setScalar(cube ? 0.3 : 0.4);
    m.position.set(0, 0.5, 0);
    g.add(m);
  }

  private food(e: Entry, g: THREE.Group, items: Extract<BlockData, { kind: 'campfire' }>['items']): void {
    const first = ['south', 'west', 'north', 'east'].indexOf(CAMPFIRE_STATE[e.block]!.facing);
    items.forEach((s, i) => {
      if (!s) return;
      // vanilla CampfireRenderer: lying flat, one in each corner.
      const m = this.item(e, s.item, false), turn = new THREE.Group();
      turn.rotation.y = -((i + first) % 4) * Math.PI / 2;
      m.scale.setScalar(0.375);
      m.rotation.x = -Math.PI / 2;
      m.position.set(-0.3125, 0.449 + i * 0.0004, 0.3125);
      turn.add(m);
      g.add(turn);
    });
  }

  private banner(e: Entry, g: THREE.Group, patterns: Extract<BlockData, { kind: 'banner' }>['patterns']): void {
    const s = BANNER_STATE[e.block]!, key = JSON.stringify([s.colour, patterns]);
    g.rotation.y = -s.turn * Math.PI / 8;
    let c = this.cloths.get(key);
    if (!c) this.cloths.set(key, c = { texture: clothTexture(s.colour, patterns), uses: 0 });
    c.uses++;
    e.own.push(c.texture);
    const m = e.cloth = new THREE.Mesh(this.clothGeo, this.picture(e, c.texture));
    const wall = s.on === 'wall';
    m.position.set(0, (wall ? 40 / 3 : 88 / 3) / 16, wall ? (5 / 3 - 8) / 16 + 0.003 : 2 / 3 / 16 + 0.003);
    this.lit(m, e);
    g.add(m);
  }

  /** Once a frame: cloth in the wind (vanilla BannerRenderer: a swing of its own for each place, once in five seconds). */
  frame(partial: number): void {
    for (const e of this.entries.values()) {
      if (e.turning) e.turning.rotation.y = -(this.ticks + partial) * 10 * Math.PI / 180;
      if (!e.cloth) continue;
      const f = ((((e.x * 7 + e.y * 9 + e.z * 13) % 100) + 100 + this.ticks) % 100 + partial) / 100;
      e.cloth.rotation.x = -(-0.0125 + 0.01 * Math.cos(Math.PI * 2 * f)) * Math.PI;
    }
  }

  clear(): void { for (const [k, e] of [...this.entries]) this.drop(k, e); }
  dispose(): void {
    this.clear();
    this.itemMaterial.dispose(); this.clothGeo.dispose(); this.textGeo.board.dispose(); this.textGeo.hanging.dispose();
  }
}

/** The four lines of a side, as a picture `w` by `h` of a sign's pixels, four times as fine. */
function drawWriting(side: SignSide, w: number, h: number, line: number): THREE.Texture {
  const k = 4, c = document.createElement('canvas');
  c.width = w * k; c.height = h * k;
  const g = c.getContext('2d')!, { fill, rim } = inkOf(side);
  g.font = `${SIGN_FONT * k}px ${SIGN_FACE}`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  side.lines.forEach((l, i) => {
    const y = (2 + line * (i + 0.5)) * k + 1;
    if (rim) { g.strokeStyle = rim; g.lineWidth = k * 1.6; g.strokeText(l, c.width / 2, y, (w - 4) * k); }
    g.fillStyle = fill;
    g.fillText(l, c.width / 2, y, (w - 4) * k);
  });
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  return t;
}

function clothTexture(colour: string, patterns: readonly (readonly [string, string])[]): THREE.Texture {
  const t = new THREE.CanvasTexture(clothCanvas(colour, patterns));
  t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter;
  return t;
}
/** Two thirds of a 20 x 40 x 1 pixel box that hangs from its upper edge (vanilla BannerFlagModel). */
export function clothGeometry(): THREE.BufferGeometry {
  const w = CLOTH_W / 24, h = CLOTH_H / 24, d = 1 / 24, geo = new THREE.BoxGeometry(w, h, d).translate(0, -h / 2, d / 2), uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  // The narrow sides show the edge of the cloth beside them.
  for (let f = 0; f < 4; f++) for (let i = 0; i < 4; i++) { const n = f * 4 + i; if (f < 2) uv.setX(n, f ? 0.025 : 0.975); else uv.setY(n, f === 2 ? 0.99 : 0.01); }
  return geo;
}
