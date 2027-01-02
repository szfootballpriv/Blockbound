import * as THREE from 'three';
import { getItem } from '../../inventory/items';
import { TEXT_COLOURS } from '../../commands/rich';
import type { MobExtra, MobState } from '../../game/protocol';
import type { MobType } from '../../mobs/defs';
import { PLAIN, hungAt, isFrame, isHung, isProp, propBox, type Display, type Placing, type PaintingId, type Prop, type PropType, type TextShown } from '../../mobs/props';
import { SHEEP_WOOL_COLOURS, type SheepColour } from '../../world/blocks';
import { SIGN_FACE, pictureMaterial } from '../BlockDecor';
import type { LightProbe } from '../ItemEntities';
import type { MapSheets } from '../MapSheets';
import { markGlow } from '../glow';
import { WOOL_TINTS } from './animals';
import { blockModel, createItemMaterial, itemModel, lightPerObject } from '../itemModels';
import type { ChunkUniforms } from '../materials';
import { paintingDots } from '../paintings';

/** How far each is drawn (vanilla: 64 blocks for what is a block large; displays say it themselves). */
const SHOWN = 80;
const DEG = Math.PI / 180;
/** How what looks along +z is turned for each face it may look from: east, west, up, down, south, north. */
const TURN: readonly [number, number][] = [[0, 90], [0, -90], [-90, 0], [90, 0], [0, 0], [0, 180]];

// --- Shapes -----------------------------------------------------------------------------------------

/** Pictures the small things are made of, 16 dots a side, side by side. */
const SHEET_W = 16, SHEET_H = 3, WOOD = 0, LEATHER = 1, GLOWING = 2, BACK = 3;
type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile: number, row?: number];
/** Boxes in pixels, each face taking its piece of its picture from where it lies. */
function boxes(list: readonly Box[], dx: number, dy: number, dz: number): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [x0, y0, z0, x1, y1, z1, tile, row = 0] of list) {
    const quad = (c: number[][], n: number[], at: (p: number[]) => [number, number]) => {
      const b = pos.length / 3;
      for (const p of c) { pos.push((p[0] + dx) / 16, (p[1] + dy) / 16, (p[2] + dz) / 16); nrm.push(...n); const [u, v] = at(p); uv.push((tile + Math.max(0.01, Math.min(0.99, u / 16))) / SHEET_W, 1 - (row + Math.max(0.01, Math.min(0.99, 1 - v / 16))) / SHEET_H); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const front = (p: number[]): [number, number] => [p[0], p[1]], side = (p: number[]): [number, number] => [p[2], p[1]], top = (p: number[]): [number, number] => [p[0], p[2]];
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], front);
    quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], front);
    quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], side);
    quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], side);
    quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top);
    quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], top);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
/** A frame: four laths round a piece of leather, its back at z = 0 (vanilla template_item_frame); round a map the whole block wide. */
function frameShape(tile: number, whole: boolean): THREE.BufferGeometry {
  const a = whole ? 0 : 2, b = 16 - a;
  return boxes([[a + 1, a + 1, 0, b - 1, b - 1, 0.5, tile], [a, a, 0, b, a + 1, 1, WOOD], [a, b - 1, 0, b, b, 1, WOOD], [a, a + 1, 0, a + 1, b - 1, 1, WOOD], [b - 1, a + 1, 0, b, b - 1, 1, WOOD]], -8, -8, -0.5);
}
/** A cushion: full in the middle, its rim sewn. */
const cushionShape = (c: number): THREE.BufferGeometry => boxes([[0.5, 0, 0.5, 15.5, 2.6, 15.5, c, 2], [0, 0.7, 0, 16, 1.8, 16, c, 2], [1.5, 2.6, 1.5, 14.5, 3.4, 14.5, c, 1], [3, 3.4, 3, 13, 4, 13, c, 1]], -8, 0, -8);

/** Noise that stays as it is. */
const noise = (x: number, y: number, s: number): number => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
function sheet(): THREE.DataTexture {
  const w = SHEET_W * 16, h = SHEET_H * 16, px = new Uint8Array(w * h * 4);
  const dot = (tile: number, row: number, x: number, y: number, c: number, k: number) => {
    const at = ((h - 1 - row * 16 - y) * w + tile * 16 + x) * 4;
    for (let i = 0; i < 3; i++) px[at + i] = Math.max(0, Math.min(255, (c >> (16 - i * 8) & 255) * k));
    px[at + 3] = 255;
  };
  const dye = WOOL_TINTS.map(([r, g, b]) => Math.round(r * 0.92) << 16 | Math.round(g * 0.92) << 8 | Math.round(b * 0.92));
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const lath = x < 3 || x > 12 ? noise(x, Math.floor(y / 5), 1) : noise(y, Math.floor(x / 5), 2);
    dot(WOOD, 0, x, y, 0xa8834f, 0.84 + lath * 0.26 - (noise(x, y, 3) > 0.94 ? 0.14 : 0));
    const hide = 0.88 + noise(x, y, 4) * 0.1 + noise(x >> 1, y >> 1, 5) * 0.1 - (x < 4 || x > 11 || y < 4 || y > 11 ? 0.08 : 0);
    dot(LEATHER, 0, x, y, 0x9c5a36, hide);
    dot(GLOWING, 0, x, y, 0xc98a5a, hide + 0.06);
    dot(BACK, 0, x, y, 0x8f6f43, (x % 8 === 0 || y % 16 === 0 ? 0.68 : 0.82 + noise(x, y >> 2, 6) * 0.22));
    SHEEP_WOOL_COLOURS.forEach((_, i) => {
      const d = Math.hypot(x - 7.5, y - 7.5), tuft = d < 1.2 ? 0.66 : d < 2.4 ? 0.86 : 1, fold = Math.abs(Math.abs(x - 7.5) - Math.abs(y - 7.5)) < 0.6 && d < 6 ? 0.92 : 1;
      dot(i, 1, x, y, dye[i], (0.93 + noise(x, y, i + 7) * 0.12) * tuft * fold * (1.04 - d * 0.008));
      const low = 15 - y, seam = low === 1 ? 0.7 : low === 0 ? 0.84 : 0.94;
      dot(i, 2, x, y, dye[i], seam * (0.94 + noise(x, y, i + 31) * 0.1) * (low === 1 && x % 2 ? 1.2 : 1));
    });
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

// --- Words ------------------------------------------------------------------------------------------

const DOT = 4, LINE = 10;
/** Words of a display on a canvas, four dots to each of the letters' own (vanilla TextDisplayRenderer: lines no wider than asked, ten high, on a pane that is seen through). */
export function drawText(t: TextShown): { texture: THREE.CanvasTexture; w: number; h: number } {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, font = (r: { bold?: true; italic?: true }) => `${r.italic ? 'italic ' : ''}${r.bold ? 'bold ' : ''}${9 * DOT}px ${SIGN_FACE}`;
  const most = (t.width ?? 200) * DOT, lines: { w: number; runs: { text: string; w: number; run: TextShown['lines'][number][number] }[] }[] = [];
  for (const line of t.lines) {
    let now: (typeof lines)[number] = { w: 0, runs: [] };
    lines.push(now);
    for (const run of line) {
      g.font = font(run);
      for (const word of run.text.split(/(?<= )/)) {
        const w = g.measureText(word).width;
        if (now.w && now.w + g.measureText(word.trimEnd()).width > most) lines.push(now = { w: 0, runs: [] });
        now.runs.push({ text: word, w, run }); now.w += w;
      }
    }
  }
  const wide = Math.ceil(Math.max(1, ...lines.map((l) => l.w)) / DOT), w = wide + 2, h = lines.length * LINE + 1;
  canvas.width = w * DOT; canvas.height = h * DOT;
  const back = t.plainBack ? 0x40000000 : t.back ?? 0x40000000, hex = (c: string) => TEXT_COLOURS[c] ?? (/^#[0-9a-f]{6}$/i.test(c) ? c : '#FFFFFF');
  g.fillStyle = `rgba(${back >>> 16 & 255}, ${back >>> 8 & 255}, ${back & 255}, ${(back >>> 24) / 255})`;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    let x = DOT + (t.align === 'left' ? 0 : t.align === 'right' ? wide * DOT - l.w : (wide * DOT - l.w) / 2);
    const y = (1 + i * LINE + 4.5) * DOT;
    for (const { text, w: tw, run } of l.runs) {
      g.font = font(run);
      const c = hex(run.colour ?? '#FFFFFF');
      for (const [o, k] of t.shadow ? [[DOT, 0.25], [0, 1]] : [[0, 1]]) {
        g.fillStyle = `rgb(${[1, 3, 5].map((n) => Math.round(parseInt(c.slice(n, n + 2), 16) * k)).join(',')})`;
        g.fillText(text, x + o, y + o);
        if (run.underlined) g.fillRect(x + o, y + 4.5 * DOT + o, tw, DOT);
        if (run.struck) g.fillRect(x + o, y + o - DOT / 2, tw, DOT);
      }
      x += tw;
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace; texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.anisotropy = 4;
  return { texture, w, h };
}
const TEXT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; uniform float uDaylight; uniform vec2 uLight; uniform float uSee;
in vec2 vUv; in float vShade; in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uMap, vUv);
  if (c.a < 0.02) discard;
  vec2 l = vec2(uLight.x * uDaylight, uLight.y), b = l / (4.0 - 3.0 * l);
  vec3 lit = mix(vec3(0.06), vec3(1.0), max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82)));
  outColor = vec4(mix(c.rgb / c.a * lit, uFogColor, smoothstep(uFogNear, uFogFar, vFogDepth)), c.a * uSee);
}`;

// --- Where an item lies, for each way it may be held (vanilla ItemTransforms of a block, a flat thing and a tool) ------------------------------------------------

type Lay = readonly [rx: number, ry: number, rz: number, x: number, y: number, z: number, size: number];
const LAYS: Record<'cube' | 'flat' | 'tool' | 'shield' | 'skull' | 'chest', Partial<Record<NonNullable<Display['pose']>, Lay>>> = {
  cube: { thirdperson_righthand: [75, 45, 0, 0, 2.5, 0, 0.375], firstperson_righthand: [0, 45, 0, 0, 0, 0, 0.4], firstperson_lefthand: [0, 225, 0, 0, 0, 0, 0.4], gui: [30, 225, 0, 0, 0, 0, 0.625], ground: [0, 0, 0, 0, 3, 0, 0.25], fixed: [0, 0, 0, 0, 0, 0, 0.5], on_shelf: [0, 180, 0, 0, 0, 0, 1] },
  shield: { thirdperson_righthand: [0, 90, 0, 10, 6, -4, 1], thirdperson_lefthand: [0, 90, 0, 10, 6, 12, 1], firstperson_righthand: [0, 180, 5, -10, 2, -10, 1.25], firstperson_lefthand: [0, 180, 5, 10, 0, -10, 1.25], gui: [15, -25, -5, 2, 3, 0, 0.65], ground: [0, 0, 0, 2, 4, 2, 0.25], fixed: [0, 180, 0, -4.5, 4.5, -5, 0.55], on_shelf: [0, 180, 0, -4.5, 4.5, -5, 0.55] },
  chest: { thirdperson_righthand: [75, 315, 0, 0, 2.5, 0, 0.375], firstperson_righthand: [0, 315, 0, 0, 0, 0, 0.4], firstperson_lefthand: [0, 315, 0, 0, 0, 0, 0.4], gui: [30, 45, 0, 0, 0, 0, 0.625], ground: [0, 0, 0, 0, 3, 0, 0.25], head: [0, 180, 0, 0, 0, 0, 1], fixed: [0, 180, 0, 0, 0, 0, 0.5], on_shelf: [0, 180, 0, 0, 0, 0, 1] },
  skull: { thirdperson_righthand: [45, 45, 0, 0, 3, 0, 0.5], gui: [30, 45, 0, 0, 3, 0, 1], ground: [0, 0, 0, 0, 3, 0, 0.5], fixed: [0, 180, 0, 0, 4, 0, 1], on_shelf: [0, 180, 0, 0, 4, 0, 1] },
  flat: { thirdperson_righthand: [0, 0, 0, 0, 3, 1, 0.55], firstperson_righthand: [0, -90, 25, 1.13, 3.2, 1.13, 0.68], head: [0, 180, 0, 0, 13, 7, 1], ground: [0, 0, 0, 0, 2, 0, 0.5], fixed: [0, 180, 0, 0, 0, 0, 1], on_shelf: [0, 180, 0, 0, 0, 0, 1] },
  tool: { thirdperson_righthand: [0, -90, 55, 0, 4, 0.5, 0.85], thirdperson_lefthand: [0, 90, -55, 0, 4, 0.5, 0.85], firstperson_righthand: [0, -90, 25, 1.13, 3.2, 1.13, 0.68], firstperson_lefthand: [0, 90, -25, 1.13, 3.2, 1.13, 0.68], head: [0, 180, 0, 0, 13, 7, 1], ground: [0, 0, 0, 0, 2, 0, 0.5], fixed: [0, 180, 0, 0, 0, 0, 1], on_shelf: [0, 180, 0, 0, 0, 0, 1] },
};
/** How an item is turned, moved and sized for a pose. */
export function layItem(id: string, pose: NonNullable<Display['pose']>): THREE.Matrix4 {
  const cube = itemModel(id).cube, all = LAYS[cube && /_(skull|head)$/.test(id) ? 'skull' : cube && /chest$/.test(id) ? 'chest' : getItem(id)?.use === 'block' ? 'shield' : cube ? 'cube' : /_(sword|axe|pickaxe|shovel|hoe)$|:(stick|mace|fishing_rod|bone|blaze_rod|breeze_rod)$/.test(id) ? 'tool' : 'flat'], left = pose.endsWith('lefthand');
  const mirrored = left && !all[pose], [rx, ry, rz, x, y, z, k] = all[pose] ?? all[pose.replace('left', 'right') as 'head'] ?? [0, 0, 0, 0, 0, 0, 1], s = mirrored ? -1 : 1;
  return new THREE.Matrix4().makeTranslation((left ? -1 : 1) * x / 16, y / 16, z / 16)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx * DEG, s * ry * DEG, s * rz * DEG, 'XYZ')))
    .multiply(new THREE.Matrix4().makeScale(k, k, k));
}

// --- The renderer -----------------------------------------------------------------------------------

interface Shown {
  id: number; type: PropType; prop: Prop; extra: MobExtra | null; yaw: number; pitch: number;
  x: number; y: number; z: number;
  /** Where it was, and how long it takes to where it is (displays glide). */
  from: [number, number, number]; moved: number;
  group: THREE.Group; inner: THREE.Group; light: [number, number]; age: number;
  /** A display on its way from one placing to another. */
  was: Placing; since: number; drawn: Placing;
  map: number | null; own: (THREE.Texture | THREE.Material)[]; fresh: boolean;
}

/** All but the armor stand of what mobs/props.ts speaks of: painted, hung, laid and shown. */
export class PropRenderer {
  readonly group = new THREE.Group();
  /** The maps one has seen, for those in frames. */
  maps: MapSheets | null = null;
  /** Which way the eye looks, for what turns to it. */
  gaze = { yaw: 0, pitch: 0 };
  private all = new Map<number, Shown>();
  private itemMaterial: THREE.ShaderMaterial;
  private sheet = sheet();
  private stuff: THREE.ShaderMaterial;
  private shapes = new Map<string, THREE.BufferGeometry>();
  private art = new Map<PaintingId, THREE.ShaderMaterial>();
  private sheets = new Map<number, THREE.ShaderMaterial>();
  private plane = new THREE.PlaneGeometry(1, 1);

  constructor(private uniforms: ChunkUniforms, private light: LightProbe) {
    this.itemMaterial = createItemMaterial(uniforms);
    this.stuff = pictureMaterial(uniforms, this.sheet);
  }
  static draws(t: MobType): boolean { return isProp(t) && t !== 'armor_stand'; }
  get count(): number { return this.all.size; }
  get(id: number): Readonly<Shown> | undefined { return this.all.get(id); }
  values(): IterableIterator<Readonly<Shown>> { return this.all.values(); }

  add(s: MobState): void {
    this.remove(s.id);
    const prop = s.extra?.prop;
    if (!prop) return;
    const placing = prop.show?.placing ?? PLAIN, group = new THREE.Group(), inner = new THREE.Group();
    group.add(inner);
    this.all.set(s.id, { id: s.id, type: s.mob as PropType, prop, extra: s.extra ?? null, yaw: s.yaw, pitch: s.pitch, x: s.x, y: s.y, z: s.z, from: [s.x, s.y, s.z], moved: 0, group, inner, light: [1, 0], age: 0, was: placing, drawn: placing, since: 0, map: null, own: [], fresh: true });
    this.group.add(group);
  }
  move(id: number, x: number, y: number, z: number, yaw: number, pitch: number): boolean {
    const r = this.all.get(id);
    if (!r) return false;
    r.from = this.at(r, 1); r.moved = r.age;
    r.x = x; r.y = y; r.z = z; r.yaw = yaw; r.pitch = pitch;
    return true;
  }
  setExtra(id: number, extra: MobExtra | null): boolean {
    const r = this.all.get(id);
    if (!r) return false;
    const next = extra?.prop ?? r.prop, d = next.show;
    if (d && JSON.stringify(d.placing) !== JSON.stringify(r.prop.show?.placing)) { r.was = r.drawn; r.since = r.age + (d.after ?? 0); }
    r.prop = next; r.extra = extra; r.fresh = true;
    return true;
  }
  remove(id: number): boolean {
    const r = this.all.get(id);
    if (!r) return false;
    this.strip(r);
    this.group.remove(r.group);
    return this.all.delete(id);
  }
  private strip(r: Shown): void { r.inner.clear(); for (const o of r.own.splice(0)) o.dispose(); r.map = null; }

  /** Where it is at a part of a tick: displays take their time to get somewhere. */
  private at(r: Shown, a: number): [number, number, number] {
    const over = r.prop.show?.glide ?? 1, t = Math.max(0, Math.min(1, (r.age + a - r.moved) / Math.max(1, over)));
    return [r.from[0] + (r.x - r.from[0]) * t, r.from[1] + (r.y - r.from[1]) * t, r.from[2] + (r.z - r.from[2]) * t];
  }

  tick(): void {
    for (const r of this.all.values()) {
      r.age++;
      if ((r.age + r.id) % 8 === 0 || r.age < 2) this.lightUp(r);
    }
  }
  private lightUp(r: Shown): void {
    const own = r.prop.show?.light, b = propBox(r.type, r.prop);
    if (own) { r.light = [own[0] / 15, own[1] / 15]; return; }
    const l = this.light(r.x, r.y + b.height / 2, r.z);
    r.light = [l[0], r.type === 'glow_item_frame' ? Math.max(l[1], 5 / 15) : l[1]];
  }

  /** The ray's first meeting with one of them, within reach. */
  pick(ray: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => number | null, reach: number): { id: number; distance: number; type: MobType; height: number } | null {
    let best: { id: number; distance: number; type: MobType; height: number } | null = null;
    for (const r of this.all.values()) {
      const b = propBox(r.type, r.prop);
      if (!b.height) continue;
      const t = ray(r.x - b.hx, r.y, r.z - b.hz, r.x + b.hx, r.y + b.height, r.z + b.hz);
      if (t !== null && t <= reach && (!best || t < best.distance)) best = { id: r.id, distance: t, type: r.type, height: b.height };
    }
    return best;
  }
  /** Circles of shade under displays that throw one. */
  *shades(): Generator<{ x: number; y: number; z: number; radius: number; strength: number }> {
    for (const r of this.all.values()) { const s = r.prop.show?.shadow; if (s && s[0] > 0 && r.group.visible) yield { x: r.x, y: r.y, z: r.z, radius: Math.min(64, s[0]), strength: s[1] }; }
  }

  update(a: number, camX: number, camY: number, camZ: number): void {
    for (const r of this.all.values()) {
      const [x, y, z] = this.at(r, a), far = Math.hypot(x - camX, y - camY, z - camZ), on = far < (r.prop.show ? 64 * (r.prop.show.reach ?? 1) : SHOWN) && r.type !== 'interaction' && r.type !== 'marker';
      r.group.visible = on;
      if (!on) continue;
      if (r.fresh) { r.fresh = false; this.strip(r); this.lightUp(r); this.make(r); markGlow(r.group, !!r.extra?.glowing); }
      const g = r.group, d = r.prop.show;
      if (isHung(r.type)) {
        const f = TURN[r.prop.face!], b = propBox(r.type, r.prop);
        g.position.set(x, y + b.height / 2, z);
        g.rotation.set(f[0] * DEG, f[1] * DEG, 0, 'YXZ');
        if (r.map !== null) this.maps?.picture(r.map); // (what changed on it is drawn anew)
      } else if (d) {
        g.position.set(x, y, z);
        const b = d.billboard ?? 'fixed', own = [r.yaw, r.pitch], eye = [this.gaze.yaw, this.gaze.pitch];
        const [yaw, pitch] = b === 'fixed' ? own : b === 'vertical' ? [eye[0], own[1]] : b === 'horizontal' ? [own[0] + Math.PI, eye[1]] : eye;
        g.rotation.set(pitch, b === 'fixed' ? yaw + Math.PI : yaw, 0, 'YXZ');
        this.placeInner(r, a);
      } else { g.position.set(x, y, z); g.rotation.set(0, r.yaw, 0, 'YXZ'); }
    }
  }

  /** What a display shows, moved, turned and sized; on its way there, in between. */
  private placeInner(r: Shown, a: number): void {
    const d = r.prop.show!, over = d.over ?? 0, t = over > 0 ? Math.max(0, Math.min(1, (r.age + a - r.since) / over)) : r.age + a >= r.since ? 1 : 0, p = d.placing, w = r.was;
    const mid = (u: readonly number[], v: readonly number[]) => u.map((n, i) => n + (v[i] - n) * t) as [number, number, number];
    const turn = (u: readonly number[], v: readonly number[]) => new THREE.Quaternion(...(u as [number, number, number, number])).slerp(new THREE.Quaternion(...(v as [number, number, number, number])), t);
    const left = turn(w.left, p.left), right = turn(w.right, p.right), move = mid(w.move, p.move), size = mid(w.size, p.size);
    r.drawn = t >= 1 ? p : { move, size, left: left.toArray() as Placing['left'], right: right.toArray() as Placing['right'] };
    const m = r.inner.matrix;
    r.inner.matrixAutoUpdate = false;
    m.makeTranslation(...move).multiply(_m.makeRotationFromQuaternion(left)).multiply(_m.makeScale(...size)).multiply(_m.makeRotationFromQuaternion(right));
    r.inner.matrixWorldNeedsUpdate = true;
  }

  private shape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.shapes.get(key);
    if (!g) this.shapes.set(key, g = make());
    return g;
  }
  private mesh(r: Shown, g: THREE.BufferGeometry, m: THREE.ShaderMaterial, full = false): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m), all: [number, number] = [1, 1];
    mesh.onBeforeRender = (_r, _s, _c, _g, mat) => {
      const l = full ? all : r.light, v = (mat as THREE.ShaderMaterial).uniforms.uLight.value as THREE.Vector2;
      if (v.x !== l[0] || v.y !== l[1]) { v.set(...l); (mat as THREE.ShaderMaterial).uniformsNeedUpdate = true; }
    };
    r.inner.add(mesh);
    return mesh;
  }
  private item(r: Shown, g: THREE.BufferGeometry, shines = false, full = false): THREE.Mesh {
    const m = new THREE.Mesh(g, this.itemMaterial);
    lightPerObject(m, () => (full ? [1, 1] : r.light), () => shines);
    r.inner.add(m);
    return m;
  }

  private make(r: Shown): void {
    const p = r.prop, d = p.show;
    if (r.type === 'painting') {
      const b = propBox('painting', p), w = Math.round(Math.max(b.hx, b.hz) * 32), h = Math.round((p.face === 2 || p.face === 3 ? b.hz * 2 : b.height) * 16);
      this.mesh(r, this.shape(`canvas:${w}:${h}`, () => {
        const list: Box[] = [];
        for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) list.push([0, 0, 0, 16, 16, 1, BACK]);
        const parts = list.map((one, i) => boxes([one], (i % (w / 16)) * 16 - w / 2, Math.floor(i / (w / 16)) * 16 - h / 2, -0.55));
        return joined(parts);
      }), this.stuff);
      const face = this.mesh(r, this.plane, this.picture(p.art ?? 'kebab'));
      face.scale.set(w / 16, h / 16, 1);
      face.position.z = 0.5 / 16;
    } else if (isFrame(r.type)) {
      const glows = r.type === 'glow_item_frame', map = p.item?.map?.id, whole = map !== undefined;
      if (!p.unseen) this.mesh(r, this.shape(`frame:${glows}:${whole}`, () => frameShape(glows ? GLOWING : LEATHER, whole)), this.stuff);
      if (!p.item) return;
      const z = p.unseen ? -1 / 32 : 1 / 32, turn = -(p.turn ?? 0) % 8 * Math.PI / 4;
      if (whole) {
        r.map = map;
        const sheet = this.mesh(r, this.shape('map', () => { const g = new THREE.PlaneGeometry(1, 1), uv = g.getAttribute('uv'), rim = 7 / 142; for (let i = 0; i < uv.count; i++) uv.setXY(i, rim + uv.getX(i) * (1 - rim * 2), rim + uv.getY(i) * (1 - rim * 2)); return g; }), this.chart(map), glows);
        sheet.position.z = z + 1 / 128; sheet.rotation.z = turn * 2;
        return;
      }
      const m = this.item(r, itemModel(p.item.item).geometry, !!p.item.ench, glows);
      m.matrixAutoUpdate = false;
      m.matrix.makeTranslation(0, 0, z).multiply(_m.makeRotationZ(turn)).multiply(_m.makeScale(0.5, 0.5, 0.5)).multiply(_m.makeRotationY(Math.PI)).multiply(layItem(p.item.item, 'fixed'));
    } else if (r.type === 'cushion') this.mesh(r, this.shape(`cushion:${p.colour}`, () => cushionShape(SHEEP_WOOL_COLOURS.indexOf(p.colour as SheepColour))), this.stuff);
    else if (r.type === 'block_display') {
      if (!d?.block) return;
      // (Its corner lies where the display is, not its middle.)
      this.item(r, blockModel(d.block).geometry).position.set(0.5, 0.5, 0.5);
    } else if (r.type === 'item_display') {
      if (!p.item) return;
      const m = this.item(r, itemModel(p.item.item).geometry, !!p.item.ench);
      m.matrixAutoUpdate = false;
      m.matrix.makeRotationY(Math.PI).multiply(layItem(p.item.item, d?.pose ?? 'none'));
    } else if (r.type === 'text_display' && d?.text?.lines.length) {
      const { texture, w, h } = drawText(d.text), through = !!d.text.through, u = this.uniforms;
      const material = pictureMaterial(u, texture);
      material.fragmentShader = TEXT_FRAG; material.transparent = true; material.depthWrite = false; material.depthTest = !through; material.side = THREE.FrontSide;
      material.uniforms.uSee = { value: (d.text.see ?? 255) / 255 };
      r.own.push(texture, material);
      const m = this.mesh(r, this.plane, material);
      m.scale.set(w / 40, h / 40, 1); m.position.set(0, h / 80, 0); m.renderOrder = through ? 9 : 6;
    }
  }
  private picture(id: PaintingId): THREE.ShaderMaterial {
    let m = this.art.get(id);
    if (m) return m;
    const { w, h, px } = paintingDots(id), dots = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = px[y * w + x], at = ((h - 1 - y) * w + x) * 4; dots[at] = c >> 16 & 255; dots[at + 1] = c >> 8 & 255; dots[at + 2] = c & 255; dots[at + 3] = 255; }
    const t = new THREE.DataTexture(dots, w, h, THREE.RGBAFormat);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    this.art.set(id, m = pictureMaterial(this.uniforms, t));
    return m;
  }
  private chart(id: number): THREE.ShaderMaterial {
    const t = this.maps!.texture(id), had = this.sheets.get(id);
    if (had) { had.uniforms.uMap.value = t; return had; }
    const m = pictureMaterial(this.uniforms, t);
    this.sheets.set(id, m);
    return m;
  }
  /** A map one had not seen came in, or is another picture now. */
  mapCame(id: number): void { const m = this.sheets.get(id); if (m) m.uniforms.uMap.value = this.maps!.texture(id); }

  /** For a player who sits on a cushion. */
  seatOf(id: number): { x: number; y: number; z: number } | null { const r = this.all.get(id); return r && r.type === 'cushion' ? { x: r.x, y: r.y + 0.25, z: r.z } : null; }

  clear(): void { for (const id of [...this.all.keys()]) this.remove(id); }
  dispose(): void {
    this.clear();
    for (const g of this.shapes.values()) g.dispose();
    for (const m of this.art.values()) { (m.uniforms.uMap.value as THREE.Texture).dispose(); m.dispose(); }
    for (const m of this.sheets.values()) m.dispose();
    this.sheet.dispose(); this.stuff.dispose(); this.itemMaterial.dispose(); this.plane.dispose();
  }
}
const _m = new THREE.Matrix4();
/** Several shapes in one. */
function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), idx: number[] = [];
  let base = 0;
  for (const p of parts) { for (const i of Array.from(p.getIndex()!.array)) idx.push(base + i); base += p.getAttribute('position').count; }
  for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((p) => Array.from(p.getAttribute(name).array)), n));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
/** Where the floor of what hangs is, for a look before it is hung (and for tests). */
export const hungPlace = hungAt;
