import { playerModel } from '../engine/player/playerModel';
import { skinOfModel, type Hit } from '../engine/player/skinModel';
import type { SkinNews } from '../net/skins';
import type { Outfit } from '../net/wire';
import { SKIN_PARTS, SKIN_SIZE, faceRect, partSize, placeMap, skinFromImage, withArms, type Skin, type SkinFace, type SkinLayer, type SkinPart } from '../skin/skin';
import { MOST_SKINS, SKIN_NAME, type Kept, type Wardrobe } from '../skin/wardrobe';
import { esc, type Menus } from './Menus';
import { SkinView } from './SkinView';

type RGB = [number, number, number];
/** What a new skin can begin as: the game's own character in different clothes. */
const STARTS: [name: string, outfit: Outfit][] = [
  ['Builder', { shirt: 'teal', hair: 'brown', skin: 'tan' }], ['Ranger', { shirt: 'green', hair: 'red', skin: 'fair' }], ['Miner', { shirt: 'orange', hair: 'black', skin: 'dark' }], ['Sailor', { shirt: 'blue', hair: 'blond', skin: 'light' }],
  ['Rogue', { shirt: 'black', hair: 'black', skin: 'brown' }], ['Mage', { shirt: 'purple', hair: 'white', skin: 'fair' }], ['Farmer', { shirt: 'yellow', hair: 'brown', skin: 'brown' }],
];
const PALETTE = [
  '#ffffff', '#c8c8c8', '#8f8f8f', '#585858', '#2e2e34', '#0f0f12', '#f6d3b3', '#d9a47c', '#a9724c', '#7a4c30', '#4d2f1e', '#f4c542',
  '#e8782a', '#c4342c', '#7d1f26', '#e889b0', '#a944b4', '#5b2f8e', '#2f3f9e', '#3f86d8', '#6cc7ea', '#2c8d84', '#4f9e3a', '#26562a',
];
const TOOLS = [['pencil', 'Pencil', 'B'], ['eraser', 'Eraser', 'E'], ['fill', 'Fill', 'G'], ['pick', 'Pick Colour', 'I'], ['light', 'Lighten', 'L'], ['dark', 'Darken', 'D']] as const;
type Tool = (typeof TOOLS)[number][0];
const GROUPS: [name: string, parts: SkinPart[]][] = [['Head', ['head']], ['Body', ['body']], ['Arms', ['armR', 'armL']], ['Legs', ['legR', 'legL']]];

const hex = (c: RGB) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

/** The front (or back) of someone in a skin as a small flat picture, 16 by 32 pixels. */
export function skinPicture(s: Skin, back = false): HTMLCanvasElement {
  const c = document.createElement('canvas'), face: SkinFace = back ? 'back' : 'front', arm = partSize('armR', s.slim)[0];
  c.width = 16; c.height = 32;
  const g = c.getContext('2d')!, whole = pixels(s), [l, r] = back ? (['armL', 'armR'] as const) : (['armR', 'armL'] as const), [ll, lr] = back ? (['legL', 'legR'] as const) : (['legR', 'legL'] as const);
  const places: [SkinPart, number, number][] = [['head', 4, 0], ['body', 4, 8], [l, 4 - arm, 8], [r, 12, 8], [ll, 4, 20], [lr, 8, 20]];
  for (const layer of [0, 1] as const) for (const [part, x, y] of places) { const q = faceRect(part, layer, face, s.slim); g.drawImage(whole, q.x, q.y, q.w, q.h, x, y, q.w, q.h); }
  return c;
}
/** Just the face of it, 8 by 8, as an address for a picture. */
export function skinFace(s: Skin): string {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 8;
  for (const layer of [0, 1] as const) { const q = faceRect('head', layer, 'front', s.slim); g.drawImage(pixels(s), q.x, q.y, 8, 8, 0, 0, 8, 8); }
  return c.toDataURL();
}
function pixels(s: Skin): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SKIN_SIZE;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(s.px), SKIN_SIZE, SKIN_SIZE), 0, 0);
  return c;
}

/** Read a picture file as a skin. Throws words for the player. */
export async function readSkin(file: Blob): Promise<Skin> {
  if (file.size > 4_000_000) throw new Error('That file is too big to be a skin.');
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { throw new Error('That file is not a picture. A skin is a PNG of 64 x 64 pixels.'); }
  const { width, height } = bmp;
  if (width > 1024 || height > 1024) throw new Error(`A skin is a picture of 64 x 64 pixels. This one has ${width} x ${height}.`);
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return skinFromImage(width, height, g.getImageData(0, 0, width, height).data);
}

/** What is said of the skin one wears and those one plays with. */
const NEWS: Record<SkinNews, string> = {
  alone: 'Friends see your skin once you are logged in to Multiplayer.',
  plain: 'You wear the default look, and friends see that.',
  sending: 'Sending your skin to the server...',
  waiting: 'The server is busy. Your skin is sent again in a moment.',
  seen: 'Your friends see this skin online.',
  refused: 'Your skin could not be sent.',
};

/** The Skins screens: everything the player has, what they wear, bringing one in, and drawing one. */
export class SkinMenus {
  private view: SkinView | null = null;
  private selected: string | null = null;
  /** The colour in hand, and those used before it. */
  private colour = '#3f86d8';
  private used: string[] = [];

  constructor(private menus: Menus, private wardrobe: Wardrobe, private act: { back(): void; outfit(): Outfit | undefined; news(): SkinNews }) {}

  /** There is news of whether others see it. */
  told: () => void = () => undefined;

  /** The game's own character, as the player has it. */
  private plain(): Skin { return skinOfModel(playerModel('player', this.act.outfit())); }

  /** All skins, with the chosen one to be seen from every side. */
  open(tell = '', bad = false): void {
    const w = this.wardrobe;
    if (this.selected !== null && !w.list.some((k) => k.id === this.selected)) this.selected = null;
    const el = this.menus.show(`
      <h2>Skins</h2>
      <div class="skins">
        <div class="skin-stand"><div class="skin-stage" data-testid="skin-stage"></div><div class="mc-text skin-tip">Drag to turn</div></div>
        <div class="skin-side">
          <div class="skin-list" data-testid="skin-list"></div>
          <div class="skin-acts">
            <button class="btn go" data-action="wear">Wear</button><button class="btn" data-action="edit">Edit</button><button class="btn" data-action="copy">Copy</button>
            <button class="btn" data-action="export">Save PNG</button><button class="btn danger" data-action="delete">Delete</button>
          </div>
        </div>
      </div>
      <div class="skin-news" data-testid="skin-news" role="status"></div>
      <div class="net-error" role="alert"></div>
      <div class="btn-row skin-foot">
        <button class="btn" data-action="new">Design New...</button><button class="btn" data-action="import">Import PNG...</button><button class="btn" data-action="others"></button><button class="btn" data-action="back">Done</button>
        <input type="file" accept="image/png,.png" class="hidden" data-testid="skin-file">
      </div>`, { outside: true, id: 'skins' });
    const say = (text: string, error = true) => { const e = el.querySelector<HTMLElement>('.net-error')!; e.textContent = text; e.classList.toggle('good', !error); };
    const list = el.querySelector<HTMLElement>('.skin-list')!, on = (a: string, f: () => void) => el.querySelector(`[data-action=${a}]`)!.addEventListener('click', f);
    const view = this.view = new SkinView({ walk: true }), kept = () => w.list.find((k) => k.id === this.selected) ?? null;
    const now = (): Skin => { const k = kept(); return k ? w.skin(k) : this.plain(); };
    const draw = () => {
      list.innerHTML = '';
      const card = (k: Kept | null) => {
        const b = document.createElement('button'), worn = (w.worn?.id ?? null) === (k?.id ?? null);
        b.className = `skin-card${worn ? ' worn' : ''}${this.selected === (k?.id ?? null) ? ' chosen' : ''}`;
        b.dataset.skin = k?.id ?? '';
        b.append(skinPicture(k ? w.skin(k) : this.plain()));
        b.insertAdjacentHTML('beforeend', `<span>${esc(k?.name ?? 'Default')}</span>${worn ? '<i>Worn</i>' : ''}`);
        b.addEventListener('click', () => { this.selected = k?.id ?? null; draw(); });
        b.addEventListener('dblclick', () => { w.wear(k?.id ?? null); draw(); });
        list.append(b);
      };
      card(null);
      for (const k of w.list) card(k);
      const k = kept(), worn = (w.worn?.id ?? null) === this.selected;
      const wear = el.querySelector<HTMLButtonElement>('[data-action=wear]')!;
      wear.disabled = worn;
      wear.textContent = worn ? 'Wearing' : 'Wear';
      for (const a of ['edit', 'delete']) el.querySelector<HTMLButtonElement>(`[data-action=${a}]`)!.disabled = !k;
      el.querySelector('[data-action=others]')!.textContent = `Others' Skins: ${w.others ? 'ON' : 'OFF'}`;
      view.setSkin({ ...now(), px: now().px.slice() });
    };
    this.told = () => {
      const e = el.querySelector<HTMLElement>('.skin-news');
      if (!e?.isConnected) return;
      const n = this.act.news();
      e.dataset.news = n;
      e.textContent = NEWS[n];
    };
    this.told();
    if (view.ok) view.mount(el.querySelector('.skin-stage')!); else el.querySelector('.skin-stand')!.classList.add('hidden');
    this.selected ??= w.worn?.id ?? null;
    draw();
    if (tell) say(tell, bad);
    list.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
    const file = el.querySelector<HTMLInputElement>('[data-testid=skin-file]')!;
    const take = async (f: File | undefined) => {
      if (!f) return;
      try {
        const k = w.keep(await readSkin(f), f.name.replace(/\.png$/i, '').replace(/[_-]+/g, ' ') || 'Imported');
        if (!el.isConnected) return;
        this.selected = k.id;
        w.wear(k.id);
        draw();
        say(`${k.name} is yours, and you are wearing it.`, false);
      } catch (e) { say(e instanceof Error ? e.message : String(e)); }
    };
    file.addEventListener('change', () => { void take(file.files?.[0]); file.value = ''; });
    el.addEventListener('dragover', (e) => e.preventDefault());
    el.addEventListener('drop', (e) => { e.preventDefault(); void take(e.dataTransfer?.files[0]); });
    on('import', () => file.click());
    on('wear', () => { w.wear(this.selected); draw(); });
    on('new', () => this.begin());
    on('edit', () => { const k = kept(); if (k) this.edit(w.skin(k), k.name, k.id); });
    on('copy', () => { const k = kept(); try { this.selected = w.keep(now(), `${k?.name ?? 'My Skin'}${k ? ' 2' : ''}`).id; draw(); } catch (e) { say(e instanceof Error ? e.message : String(e)); } });
    on('export', () => pixels(now()).toBlob((b) => {
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `${(kept()?.name ?? 'skin').replace(/[^\w -]+/g, '') || 'skin'}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }));
    on('delete', () => {
      const k = kept();
      if (!k) return;
      const ask = this.menus.show(`<h2>Delete this skin?</h2><p class="mc-text" style="color:#a0a0a0">'${esc(k.name)}' will be lost forever!</p><div class="btn-row"><button class="btn half" data-action="yes">Delete</button><button class="btn half" data-action="no">Cancel</button></div>`, { outside: true, id: 'skin-delete' });
      ask.querySelector('[data-action=yes]')!.addEventListener('click', () => { w.drop(k.id); this.selected = null; this.open(); });
      ask.querySelector('[data-action=no]')!.addEventListener('click', () => this.open());
    });
    on('others', () => { w.others = !w.others; draw(); });
    on('back', () => { this.selected = null; this.act.back(); });
  }

  /** What to start a new one from. */
  private begin(): void {
    if (this.wardrobe.list.length >= MOST_SKINS) { this.open(`You have ${MOST_SKINS} skins. Delete one to make room.`, true); return; }
    const el = this.menus.show('<h2>Start From</h2><div class="skin-list starts" data-testid="skin-starts"></div><div class="btn-row"><button class="btn half" data-action="back">Cancel</button></div>', { outside: true, id: 'skin-new' });
    const list = el.querySelector('.skin-list')!, blank: Skin = { px: new Uint8Array(SKIN_SIZE * SKIN_SIZE * 4), slim: false };
    placeMap(false).forEach((p, i) => { if (p?.layer === 0) blank.px.set([222, 222, 222, 255], i * 4); });
    for (const [name, s] of [...STARTS.map(([n, o]) => [n, skinOfModel(playerModel('player', o))] as const), ['Blank', blank] as const]) {
      const b = document.createElement('button');
      b.className = 'skin-card';
      b.append(skinPicture(s));
      b.insertAdjacentHTML('beforeend', `<span>${name}</span>`);
      b.addEventListener('click', () => this.edit(s, 'My Skin'));
      list.append(b);
    }
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.open());
  }

  /** Draw on a skin: on the character itself, or on the flat picture of it. */
  private edit(from: Skin, name: string, id?: string): void {
    const el = this.menus.show(`
      <div class="skin-top"><input type="text" class="skin-name" maxlength="${SKIN_NAME}" value="${esc(name)}" aria-label="Name" autocomplete="off">
        <button class="btn" data-action="undo" title="Ctrl+Z">Undo</button><button class="btn" data-action="redo" title="Ctrl+Y">Redo</button><button class="btn" data-action="arms"></button>
        <button class="btn" data-action="cancel">Cancel</button><button class="btn go" data-action="save">Save &amp; Wear</button></div>
      <div class="skin-room">
        <div class="skin-tools">
          ${TOOLS.map(([t, n, k]) => `<button class="btn" data-tool="${t}" title="${n} (${k})">${n}</button>`).join('')}
          <div class="three" data-sizes>${[1, 2, 3].map((n) => `<button class="btn" data-size="${n}" title="Brush size" aria-label="Brush size ${n}"><b style="--n:${n}"></b></button>`).join('')}</div>
          <button class="btn" data-flip="mirror" title="Draw on both sides at once (M)"></button><button class="btn" data-flip="rough" title="Vary the colour a little, like cloth"></button><button class="btn" data-flip="grid" title="Show the pixels"></button>
        </div>
        <div class="skin-stage big" data-testid="skin-stage"><canvas class="skin-flat hidden" width="64" height="64" data-testid="skin-flat"></canvas><div class="mc-text skin-tip"></div></div>
        <div class="skin-tools right">
          <span class="cap">Draw on</span><div class="two"><button class="btn" data-layer="0" title="The body itself">Skin</button><button class="btn" data-layer="1" title="Hat, jacket, sleeves and trousers over it">Clothes</button></div>
          <span class="cap">Shown</span><div class="two" data-testid="skin-parts">${GROUPS.map(([n], i) => `<button class="btn" data-group="${i}" title="Show or hide">${n}</button>`).join('')}</div>
          <div class="skin-colour"><label title="Any colour"><input type="color" data-testid="skin-colour"></label><span class="mc-text"></span></div>
          <div class="skin-used" data-testid="skin-used"></div>
          <div class="skin-palette" data-testid="skin-palette">${PALETTE.map((c) => `<button style="background:${c}" data-colour="${c}" aria-label="${c}"></button>`).join('')}</div>
          <div class="two"><button class="btn" data-action="turn">Turn</button><button class="btn" data-action="flat"></button></div>
        </div>
      </div>`, { outside: true, id: 'skin-edit' });
    let skin: Skin = { px: from.px.slice(), slim: from.slim }, tool: Tool = 'pencil', size = 1, layer: SkinLayer = 0, flat = false;
    const flip = { mirror: false, rough: false, grid: true }, was = from;
    /** As it was before each stroke. */
    let past: Skin[] = [], next: Skin[] = [];
    const copy = (): Skin => ({ px: skin.px.slice(), slim: skin.slim });
    const remember = () => { past.push(copy()); if (past.length > 80) past.shift(); next = []; };
    const q = <T extends HTMLElement = HTMLButtonElement>(s: string) => el.querySelector<T>(s)!, all = (s: string) => el.querySelectorAll<HTMLButtonElement>(s);
    const field = q<HTMLInputElement>('.skin-name'), paper = q<HTMLCanvasElement>('.skin-flat'), picker = q<HTMLInputElement>('[type=color]');

    /** Pixels this stroke has been over: each is lightened or roughened once. */
    let stroke = new Set<number>();
    const put = (i: number) => {
      const p = placeMap(skin.slim)[i], o = i * 4, px = skin.px;
      if (!p || p.layer !== layer || stroke.has(i)) return;
      stroke.add(i);
      const set = (c: ArrayLike<number>, a = 255) => { px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = a; };
      if (tool === 'eraser') {
        // Clothes come off; a hole in the body is not possible, so there it is as it was when this was opened.
        if (layer) set([0, 0, 0], 0); else set(withArms(was, skin.slim).px.subarray(o, o + 3));
        return;
      }
      if (tool === 'light' || tool === 'dark') {
        if (px[o + 3]) set([0, 1, 2].map((k) => Math.max(0, Math.min(255, Math.round(tool === 'light' ? px[o + k] + (255 - px[o + k]) * 0.1 + 2 : px[o + k] * 0.88)))));
        return;
      }
      const k = flip.rough ? 0.9 + Math.random() * 0.17 : 1;
      set(rgb(this.colour).map((v) => Math.min(255, Math.round(v * k))));
    };
    /** The same place on the other side of the body. */
    const other = (x: number, y: number): [number, number] | null => {
      const p = placeMap(skin.slim)[y * SKIN_SIZE + x];
      if (!p) return null;
      const part = ({ armR: 'armL', armL: 'armR', legR: 'legL', legL: 'legR' } as Partial<Record<SkinPart, SkinPart>>)[p.part] ?? p.part, face = p.face === 'left' ? 'right' : p.face === 'right' ? 'left' : p.face;
      const r = faceRect(part, p.layer, face, skin.slim);
      return [r.x + r.w - 1 - p.u, r.y + p.v];
    };
    const dab = (x: number, y: number) => {
      const p = placeMap(skin.slim)[y * SKIN_SIZE + x];
      if (!p) return;
      const r = faceRect(p.part, p.layer, p.face, skin.slim), from = size === 3 ? -1 : 0;
      for (let dy = from; dy < from + size; dy++) for (let dx = from; dx < from + size; dx++) {
        const u = x + dx, v = y + dy;
        if (u >= r.x && v >= r.y && u < r.x + r.w && v < r.y + r.h) put(v * SKIN_SIZE + u);
      }
    };
    /** Everything of one colour that hangs together, on one face. */
    const pour = (x: number, y: number) => {
      const p = placeMap(skin.slim)[y * SKIN_SIZE + x];
      if (!p || p.layer !== layer) return;
      const r = faceRect(p.part, p.layer, p.face, skin.slim), key = (i: number) => (skin.px[i * 4 + 3] ? skin.px[i * 4] << 16 | skin.px[i * 4 + 1] << 8 | skin.px[i * 4 + 2] : -1), want = key(y * SKIN_SIZE + x), todo = [[x, y]], seen = new Set<number>();
      while (todo.length) {
        const [u, v] = todo.pop()!, i = v * SKIN_SIZE + u;
        if (u < r.x || v < r.y || u >= r.x + r.w || v >= r.y + r.h || seen.has(i) || key(i) !== want) continue;
        seen.add(i);
        todo.push([u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]);
      }
      for (const i of seen) put(i);
    };
    const hue = (c: string) => { this.colour = c; draw(); };
    const paint = (x: number, y: number, start: boolean) => {
      const o = (y * SKIN_SIZE + x) * 4;
      if (tool === 'pick') { if (skin.px[o + 3]) { hue(hex([skin.px[o], skin.px[o + 1], skin.px[o + 2]])); tool = 'pencil'; draw(); } return; }
      if (start) { remember(); stroke = new Set(); if (tool === 'pencil' || tool === 'fill') this.use(this.colour); }
      const b = flip.mirror ? other(x, y) : null, how = tool === 'fill' ? pour : dab;
      if (tool === 'fill' && !start) return;
      how(x, y);
      if (b) how(b[0], b[1]);
      show();
    };
    // Picking ends the stroke at once: what follows of it must not draw.
    let live = false;
    const stage = q<HTMLElement>('.skin-stage'), view = this.view = new SkinView({
      paint: (h: Hit, start) => { if (start) live = tool !== 'pick'; else if (!live) return; paint(h.x, h.y, start); },
      done: () => draw(),
    });
    if (view.ok) view.mount(stage); else { flat = true; q('[data-action=flat]').disabled = true; }

    const show = () => {
      view.refresh();
      const g = paper.getContext('2d')!;
      g.clearRect(0, 0, 64, 64);
      // Places of the other layer are there, but faint.
      const map = placeMap(skin.slim), img = new ImageData(64, 64);
      map.forEach((p, i) => {
        if (!p) return;
        const on = p.layer === layer, a = skin.px[i * 4 + 3], grey = ((i + (i >> 6)) & 1) ? 70 : 86;
        for (let k = 0; k < 3; k++) img.data[i * 4 + k] = a ? skin.px[i * 4 + k] : grey;
        img.data[i * 4 + 3] = on ? 255 : 95;
      });
      g.putImageData(img, 0, 0);
    };
    const reload = () => { view.setSkin(skin); show(); };
    const draw = () => {
      for (const b of all('[data-tool]')) b.classList.toggle('chosen', b.dataset.tool === tool);
      for (const b of all('[data-size]')) b.classList.toggle('chosen', Number(b.dataset.size) === size);
      for (const b of all('[data-layer]')) b.classList.toggle('chosen', Number(b.dataset.layer) === layer);
      for (const b of all('[data-flip]')) { const k = b.dataset.flip as keyof typeof flip; b.textContent = `${{ mirror: 'Mirror', rough: 'Texture', grid: 'Grid' }[k]}: ${flip[k] ? 'ON' : 'OFF'}`; }
      for (const b of all('[data-group]')) b.classList.toggle('away', GROUPS[Number(b.dataset.group)][1].every((p) => view.hidden.has(p)));
      for (const b of all('[data-colour]')) b.classList.toggle('chosen', b.dataset.colour === this.colour);
      q('.skin-used').innerHTML = this.used.map((c) => `<button style="background:${c}" data-old="${c}" aria-label="${c}"></button>`).join('');
      for (const b of all('[data-old]')) b.addEventListener('click', () => hue(b.dataset.old!));
      picker.value = this.colour;
      q('.skin-colour span').textContent = this.colour.toUpperCase();
      q('[data-action=undo]').disabled = !past.length;
      q('[data-action=redo]').disabled = !next.length;
      q('[data-action=arms]').textContent = `Arms: ${skin.slim ? 'Slim' : 'Wide'}`;
      q('[data-action=flat]').textContent = flat ? '3D' : 'Flat';
      q('[data-action=turn]').disabled = flat;
      paper.classList.toggle('hidden', !flat);
      view.canvas.classList.toggle('hidden', flat);
      q('.skin-tip').textContent = flat ? 'Every side of the skin, unfolded' : 'Draw on the character. Drag beside it to turn.';
      view.layer = layer;
      view.outer = layer === 1;
      view.grid = flip.grid;
    };
    const back = (a: Skin[], b: Skin[]) => { const s = a.pop(); if (!s) return; b.push(copy()); skin = s; reload(); draw(); };
    const undo = () => back(past, next), redo = () => back(next, past);

    // The flat picture.
    const cell = (e: PointerEvent): [number, number] => { const r = paper.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / r.width * 64), Math.floor((e.clientY - r.top) / r.height * 64)]; };
    let last: [number, number] | null = null;
    paper.addEventListener('contextmenu', (e) => e.preventDefault());
    paper.addEventListener('pointerdown', (e) => {
      const [x, y] = cell(e), p = placeMap(skin.slim)[y * SKIN_SIZE + x];
      if (!p || last) return;
      e.preventDefault();
      if (p.layer !== layer) { layer = p.layer; draw(); show(); }
      live = tool !== 'pick';
      if (live) { try { paper.setPointerCapture(e.pointerId); } catch { /* gone again already */ } last = [x, y]; }
      paint(x, y, true);
    });
    paper.addEventListener('pointermove', (e) => {
      if (!last) return;
      const to = cell(e), n = Math.max(Math.abs(to[0] - last[0]), Math.abs(to[1] - last[1]));
      for (let i = 1; i <= n; i++) { const x = Math.round(last[0] + (to[0] - last[0]) * i / n), y = Math.round(last[1] + (to[1] - last[1]) * i / n); if (x >= 0 && y >= 0 && x < 64 && y < 64) paint(x, y, false); }
      last = to;
    });
    for (const n of ['pointerup', 'pointercancel'] as const) paper.addEventListener(n, () => { last = null; draw(); });

    for (const b of all('[data-tool]')) b.addEventListener('click', () => { tool = b.dataset.tool as Tool; draw(); });
    for (const b of all('[data-size]')) b.addEventListener('click', () => { size = Number(b.dataset.size); draw(); });
    for (const b of all('[data-layer]')) b.addEventListener('click', () => { layer = Number(b.dataset.layer) as SkinLayer; draw(); show(); });
    for (const b of all('[data-flip]')) b.addEventListener('click', () => { const k = b.dataset.flip as keyof typeof flip; flip[k] = !flip[k]; draw(); });
    for (const b of all('[data-group]')) b.addEventListener('click', () => { const g = GROUPS[Number(b.dataset.group)][1], gone = g.every((p) => view.hidden.has(p)); for (const p of g) if (gone) view.hidden.delete(p); else view.hidden.add(p); if (view.hidden.size === SKIN_PARTS.length) view.hidden.clear(); draw(); });
    for (const b of all('[data-colour]')) b.addEventListener('click', () => hue(b.dataset.colour!));
    picker.addEventListener('input', () => hue(picker.value));
    const on = (a: string, f: () => void) => q(`[data-action=${a}]`).addEventListener('click', f);
    on('undo', undo);
    on('redo', redo);
    on('arms', () => { remember(); skin = withArms(skin, !skin.slim); reload(); draw(); });
    on('flat', () => { flat = !flat; draw(); show(); });
    // From one side to the next.
    on('turn', () => view.turnTo(Math.round(view.facing / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 2));
    const stop = () => { window.removeEventListener('keydown', key, true); this.open(); };
    on('cancel', () => {
      if (!past.length) { stop(); return; }
      // The drawing waits behind the question.
      const ask = document.createElement('div');
      ask.className = 'screen dim';
      ask.dataset.testid = 'skin-leave';
      ask.innerHTML = '<h2>Leave without saving?</h2><p class="mc-text" style="color:#a0a0a0">What you have drawn will be lost.</p><div class="btn-row"><button class="btn half" data-yes>Leave</button><button class="btn half" data-no>Keep Drawing</button></div>';
      el.append(ask);
      ask.querySelector('[data-yes]')!.addEventListener('click', stop);
      ask.querySelector('[data-no]')!.addEventListener('click', () => ask.remove());
    });
    on('save', () => {
      try {
        const k = this.wardrobe.keep(copy(), field.value, id);
        this.wardrobe.wear(k.id);
        this.selected = k.id;
        stop();
      } catch (e) { q('.skin-tip').textContent = e instanceof Error ? e.message : String(e); }
    });
    const key = (e: KeyboardEvent) => {
      if (!el.isConnected) { window.removeEventListener('keydown', key, true); return; }
      if (e.target === field) { e.stopPropagation(); return; }
      if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (e.code === 'KeyY' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); redo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = TOOLS.find(([, , k]) => e.code === `Key${k}`);
      if (t) tool = t[0]; else if (e.code === 'KeyM') flip.mirror = !flip.mirror; else if (/^Digit[123]$/.test(e.code)) size = Number(e.code[5]); else return;
      e.preventDefault();
      draw();
    };
    window.addEventListener('keydown', key, true);
    reload();
    draw();
  }

  /** A colour that was drawn with. */
  private use(c: string): void { this.used = [c, ...this.used.filter((o) => o !== c)].slice(0, 10); }

  /** For tests: the character being looked at. */
  get stage(): SkinView | null { return this.view; }
}
