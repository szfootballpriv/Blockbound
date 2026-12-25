import * as THREE from 'three';
import type { ClientMessage } from '../game/protocol';
import { WAYPOINT_COLOURS, WAYPOINT_NAME_MAX, farText, type Waypoint } from '../game/waypoints';
import { DIMENSION_TYPES } from '../world/dimensions';
import { esc, type Menus } from './Menus';

const gem = (w: Pick<Waypoint, 'colour' | 'death'>): string => `<i class="wp-gem${w.death ? ' death' : ''}" style="--wp:${WAYPOINT_COLOURS[w.colour][1]}"></i>`;

/** The signs over waypoints: a gem and how far, and the name of the one that is looked at. */
export class WaypointMarks {
  private root = document.createElement('div');
  private marks: { el: HTMLElement; far: HTMLElement; w: Waypoint; text: string; shown: boolean }[] = [];
  private v = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.root.className = 'wp-marks';
    this.root.dataset.testid = 'waypoint-marks';
    parent.appendChild(this.root);
  }

  set(list: readonly Waypoint[]): void {
    this.root.innerHTML = '';
    this.marks = list.map((w) => {
      const el = document.createElement('div');
      el.className = 'wp-mark hidden';
      el.innerHTML = `${gem(w)}<b>${esc(w.name)}</b><span></span>`;
      this.root.appendChild(el);
      return { el, far: el.querySelector('span')!, w, text: '', shown: false };
    });
  }

  /** After the camera has its place for this picture. */
  frame(camera: THREE.PerspectiveCamera, width: number, height: number, on: boolean): void {
    if (!this.marks.length) return;
    this.root.classList.toggle('hidden', !on);
    if (!on) return;
    camera.updateMatrixWorld();
    let best: typeof this.marks[number] | null = null, nearest = 0.16;
    const c = camera.position, wide = width / height;
    for (const m of this.marks) {
      const { w } = m, d = Math.hypot(w.x - c.x, w.y - c.y, w.z - c.z);
      this.v.set(w.x, w.y + 1.4, w.z).project(camera);
      const seen = this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05 || (d > 1000 && this.ahead(camera, w));
      if (seen !== m.shown) { m.shown = seen; m.el.classList.toggle('hidden', !seen); }
      if (!seen) continue;
      m.el.style.transform = `translate(${((this.v.x + 1) / 2 * width).toFixed(1)}px, ${((1 - this.v.y) / 2 * height).toFixed(1)}px)`;
      m.el.style.zIndex = String(1000 - Math.min(999, Math.round(Math.log2(d + 1) * 60)));
      m.el.style.opacity = d < 6 ? String(Math.max(0, (d - 1.5) / 4.5)) : '';
      const text = farText(d);
      if (text !== m.text) m.far.textContent = m.text = text;
      const off = Math.hypot(this.v.x * wide, this.v.y);
      if (off < nearest) { nearest = off; best = m; }
    }
    for (const m of this.marks) m.el.classList.toggle('looked', m === best);
  }
  /** Beyond what the camera draws, but before it? (Then its place on the picture holds all the same.) */
  private ahead(camera: THREE.PerspectiveCamera, w: Waypoint): boolean {
    if (Math.abs(this.v.x) >= 1.05 || Math.abs(this.v.y) >= 1.05) return false;
    const e = camera.matrixWorld.elements;
    return -(e[8] * (w.x - e[12]) + e[9] * (w.y - e[13]) + e[10] * (w.z - e[14])) > 0;
  }
}

export interface WaypointHost {
  list(): readonly Waypoint[];
  here(): { x: number; y: number; z: number; dimension: string };
  mayGo(): boolean;
  /** Is there anybody to share with? */
  online(): boolean;
  send(m: Extract<ClientMessage, { t: 'setWaypoint' | 'waypoint' }>): void;
  /** Back to the game. */
  done(): void;
}

/** The list of waypoints, and the screen on which one is made or changed. */
export class WaypointMenu {
  constructor(private menus: Menus, private host: WaypointHost) {}

  /** The list the server has is another now. */
  changed(): void { if (this.menus.visible && this.menus.screen === 'waypoints') this.open(this.back); }
  private back: () => void = () => undefined;

  open(back: () => void): void {
    this.back = back;
    const was = this.menus.screen === 'waypoints' ? document.querySelector('.wp-list')?.scrollTop ?? 0 : 0, focus = this.menus.screen === 'waypoints' ? (document.activeElement as HTMLElement | null)?.dataset.key : undefined;
    const { host } = this, at = host.here(), all = host.list(), go = host.mayGo(), far = (w: Waypoint) => (w.dimension === at.dimension ? Math.hypot(w.x - at.x, w.y - at.y, w.z - at.z) : Infinity);
    const rows = [...all].sort((a, b) => Number(!!b.death) - Number(!!a.death) || far(a) - far(b) || a.name.localeCompare(b.name));
    const el = this.menus.show(`<h2>Waypoints</h2>
      <div class="world-list net-list tall wp-list" data-testid="waypoints">${rows.map((w) => `<div class="net-row wp-row${w.hidden ? ' off' : ''}" data-id="${w.id}">${gem(w)}
        <span class="grow">${esc(w.name)}<small>${Math.floor(w.x)}, ${Math.floor(w.y)}, ${Math.floor(w.z)} &middot; ${w.dimension === at.dimension ? farText(far(w)) : esc(dimensionName(w.dimension))}${w.id < 0 ? ` &middot; shared by ${esc(w.by || '?')}` : ''}</small></span>
        ${go ? `<button class="btn mini" data-do="go" data-key="go${w.id}">Go</button>` : ''}<button class="btn mini" data-do="${w.hidden ? 'show' : 'hide'}" data-key="eye${w.id}">${w.hidden ? 'Show' : 'Hide'}</button>${w.id > 0 || w.mine ? `<button class="btn mini" data-do="edit" data-key="edit${w.id}">Edit</button>` : ''}</div>`).join('')
        || '<p class="mc-text grey" style="text-align:center">No waypoints yet. Make one where you stand, and you will find your way back here from anywhere.</p>'}</div>
      <div class="btn-row"><button class="btn half" data-action="new" data-main>New Waypoint</button><button class="btn half" data-action="back">Done</button></div>`, { dim: true, id: 'waypoints' });
    const list = el.querySelector<HTMLElement>('.wp-list')!;
    list.scrollTop = was;
    if (focus) el.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus();
    for (const b of list.querySelectorAll<HTMLElement>('[data-do]')) b.addEventListener('click', () => {
      const id = Number(b.closest<HTMLElement>('[data-id]')!.dataset.id), what = b.dataset.do as 'go' | 'show' | 'hide' | 'edit';
      if (what === 'edit') { const w = host.list().find((v) => v.id === id); if (w) this.edit(w); return; }
      host.send({ t: 'waypoint', do: what, id });
      if (what === 'go') host.done();
    });
    el.querySelector('[data-action=new]')!.addEventListener('click', () => this.edit(null));
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.back());
  }

  private edit(w: Waypoint | null): void {
    const { host } = this, at = host.here(), used = new Set(host.list().map((v) => v.colour)), free = WAYPOINT_COLOURS.findIndex((_, i) => i > 0 && !used.has(i));
    const n = host.list().filter((v) => !v.death).length + 1, from = w ?? { name: `Waypoint ${n}`, x: at.x, y: at.y, z: at.z, dimension: at.dimension, colour: free < 0 ? n % WAYPOINT_COLOURS.length : free };
    let colour = from.colour, shared = (w?.id ?? 1) < 0, dimension = from.dimension;
    const box = (k: 'x' | 'y' | 'z') => `<label class="mc-text">${k.toUpperCase()}<input type="number" step="1" data-at="${k}" value="${Math.floor(from[k])}" inputmode="numeric"></label>`;
    const el = this.menus.show(`<h2>${w ? 'Edit Waypoint' : 'New Waypoint'}</h2><div class="net-form wp-form">
      <label class="mc-text">Name<input type="text" data-field="name" maxlength="${WAYPOINT_NAME_MAX}" value="${esc(from.name)}" autocomplete="off" spellcheck="false"></label>
      <div class="swatches" role="group" aria-label="Colour"><span class="mc-text">Colour</span>${WAYPOINT_COLOURS.map(([name, c], i) => `<button data-colour="${i}" style="background:${c}" title="${name}" aria-label="${name}"></button>`).join('')}</div>
      <div class="wp-at">${box('x')}${box('y')}${box('z')}</div>
      <p class="mc-text grey" data-dim></p>
      <button class="btn" data-action="here">Where I Stand Now</button>
      ${host.online() ? '<button class="btn" data-action="share"></button>' : ''}</div>
      <div class="btn-row"><button class="btn half" data-action="save" data-main>Save</button><button class="btn half" data-action="cancel">Cancel</button></div>
      ${w ? '<button class="btn" data-action="remove">Delete</button>' : ''}`, { dim: true, id: 'waypoint-edit' });
    const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!, name = q<HTMLInputElement>('[data-field=name]'), cells = { x: q<HTMLInputElement>('[data-at=x]'), y: q<HTMLInputElement>('[data-at=y]'), z: q<HTMLInputElement>('[data-at=z]') };
    const draw = () => {
      for (const b of el.querySelectorAll<HTMLElement>('[data-colour]')) { const on = Number(b.dataset.colour) === colour; b.classList.toggle('chosen', on); b.setAttribute('aria-pressed', String(on)); }
      q('[data-dim]').textContent = dimensionName(dimension);
      const s = el.querySelector('[data-action=share]');
      if (s) s.textContent = `Seen by: ${shared ? 'Everyone on This Server' : 'Only Me'}`;
    };
    for (const b of el.querySelectorAll<HTMLElement>('[data-colour]')) b.addEventListener('click', () => { colour = Number(b.dataset.colour); draw(); });
    q('[data-action=here]').addEventListener('click', () => { const p = host.here(); for (const k of ['x', 'y', 'z'] as const) cells[k].value = String(Math.floor(p[k])); dimension = p.dimension; draw(); });
    el.querySelector('[data-action=share]')?.addEventListener('click', () => { shared = !shared; draw(); });
    const save = () => {
      // The middle of the block it says; what was not touched stays as exact as it was.
      const v = (k: 'x' | 'y' | 'z') => { const t = Math.floor(Number(cells[k].value)), max = k === 'y' ? 4000 : 29_999_999; return !cells[k].value.trim() || !Number.isFinite(t) || t === Math.floor(from[k]) ? from[k] : Math.max(-max, Math.min(max, t)) + (k === 'y' ? 0 : 0.5); };
      host.send({ t: 'setWaypoint', ...(w ? { id: w.id } : {}), name: name.value.trim() || from.name, x: v('x'), y: v('y'), z: v('z'), dimension, colour, ...(shared ? { shared: true } : {}) });
      this.open(this.back);
    };
    q('[data-action=save]').addEventListener('click', save);
    q('[data-action=cancel]').addEventListener('click', () => this.open(this.back));
    el.querySelector('[data-action=remove]')?.addEventListener('click', () => { host.send({ t: 'waypoint', do: 'remove', id: w!.id }); this.open(this.back); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && !e.isComposing) { e.preventDefault(); save(); } });
    draw();
    if (!matchMedia('(pointer: coarse)').matches) { name.focus(); name.select(); }
  }
}

const dimensionName = (id: string): string => DIMENSION_TYPES[id]?.name ?? id.replace(/^.*:/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
