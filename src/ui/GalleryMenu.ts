import { canShare, download, share } from '../clips/ClipRecorder';
import { CLIP_NAME_MAX, clock, fileName, size, type ClipCard, type Gallery } from '../clips/Gallery';
import { clipName } from '../clips/lengths';
import type { Settings } from '../game/settings';
import { esc, type Menus } from './Menus';

export interface GalleryHost {
  settings(): Settings;
  changed(key: keyof Settings): void;
  canClip(): boolean;
  /** The key that saves a clip; null where there are no keys. */
  key(): string | null;
  inGame(): boolean;
  /** How loud films play, 0..1. */
  volume(): number;
}

const day = (at: number): string => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const title = (c: ClipCard): string => c.name || c.where || 'Clip';

/** The saved clips: a wall of them, and each by itself to be watched, shared, named or thrown away. */
export class GalleryMenu {
  private url: string | null = null;
  private turn = 0;

  constructor(private menus: Menus, private gallery: Gallery, private host: GalleryHost) {}

  private screen(html: string, id: string): HTMLDivElement {
    this.turn++;
    if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
    const inGame = this.host.inGame();
    return this.menus.show(html, { outside: !inGame, dim: inGame, id });
  }

  async open(back: () => void): Promise<void> {
    const { host } = this, el = this.screen(`<h2>Gallery</h2>
      <p class="mc-text grey gal-sum" data-testid="gallery-sum">&nbsp;</p>
      <div class="gal-wall" data-testid="gallery"></div>
      <div class="btn-row gal-foot"><button class="btn half" data-action="length"></button><button class="btn half" data-action="also"></button></div>
      <div class="btn-row"><button class="btn" data-action="back" data-main>Done</button></div>`, 'gallery'), turn = this.turn, s = host.settings();
    el.querySelector('[data-action=back]')!.addEventListener('click', () => { this.turn++; back(); });
    const length = el.querySelector<HTMLButtonElement>('[data-action=length]')!, also = el.querySelector<HTMLButtonElement>('[data-action=also]')!;
    length.textContent = !host.canClip() ? 'Clips: Not Available' : s.clips ? `Clips: ${clipName(s.clips)}` : 'Clips: OFF';
    length.disabled = !host.canClip();
    length.addEventListener('click', () => this.menus.mods(() => void this.open(back), host.inGame()));
    const sayAlso = () => { also.textContent = `Download Too: ${s.clipDownload ? 'ON' : 'OFF'}`; };
    also.addEventListener('click', () => { s.clipDownload = !s.clipDownload; sayAlso(); host.changed('clipDownload'); });
    sayAlso();
    const wall = el.querySelector<HTMLElement>('.gal-wall')!, sum = el.querySelector<HTMLElement>('.gal-sum')!;
    let all: ClipCard[], room: number | null;
    try { [all, room] = await Promise.all([this.gallery.list(), this.gallery.room()]); } catch (e) {
      console.warn('The gallery could not be opened:', e);
      if (turn === this.turn) wall.innerHTML = '<p class="mc-text grey gal-none">This browser blocks saving here, so clips cannot be kept in the Gallery. They go to your downloads instead.</p>';
      return;
    }
    if (turn !== this.turn) return;
    if (all.length) sum.textContent = `${all.length} ${all.length === 1 ? 'clip' : 'clips'}, ${size(all.reduce((n, c) => n + c.bytes, 0))}${room === null ? '' : ` · ${size(room)} free`}`;
    const key = host.key();
    wall.innerHTML = all.map((c) => `<button class="gal-card" data-id="${c.id}"><span class="gal-pic" style="background-image:url(${esc(c.picture)})"><i>${clock(c.seconds)}</i></span><b>${esc(title(c))}</b><small>${esc(day(c.at))}</small></button>`).join('')
      || `<p class="mc-text grey gal-none">${!host.canClip() ? 'This browser cannot record clips.' : `No clips yet. ${s.clips ? '' : 'Switch on Clips first, with the button below. '}When something great happens, ${key ? `press ${esc(key)}, or choose Save Clip in the game menu` : 'choose Save Clip in the game menu'}: the last moments come here, ready to watch and share.`}</p>`;
    for (const b of wall.querySelectorAll<HTMLElement>('.gal-card')) b.addEventListener('click', () => void this.watch(all, all.findIndex((c) => c.id === Number(b.dataset.id)), back));
  }

  private async watch(all: ClipCard[], i: number, back: () => void): Promise<void> {
    const c = all[i], wall = () => void this.open(back), el = this.screen(`
      <div class="gal-top"><button class="btn mini" data-action="older" aria-label="Older">&lt;</button>
        <input class="gal-name" type="text" maxlength="${CLIP_NAME_MAX}" value="${esc(c.name)}" placeholder="${esc(c.where || 'Clip')}" aria-label="Name" spellcheck="false" autocomplete="off">
        <button class="btn mini" data-action="newer" aria-label="Newer">&gt;</button></div>
      <video class="gal-film" data-testid="film" controls playsinline loop poster="${esc(c.picture)}"></video>
      <p class="mc-text grey gal-sum" data-testid="film-about">${esc(day(c.at))} · ${clock(c.seconds)} · ${size(c.bytes)}</p>
      <div class="btn-row gal-acts"><button class="btn half go" data-action="share" disabled>Share...</button><button class="btn half" data-action="download" disabled>Download</button></div>
      <div class="btn-row gal-acts"><button class="btn half" data-action="delete">Delete</button><button class="btn half" data-action="back">Back</button></div>`, 'clip'), turn = this.turn;
    const get = <T extends HTMLElement>(a: string) => el.querySelector<T>(`[data-action=${a}]`)!, name = el.querySelector<HTMLInputElement>('.gal-name')!, video = el.querySelector('video')!, about = el.querySelector<HTMLElement>('.gal-sum')!;
    const saved = (): Promise<void> => {
      if (name.value === c.name) return Promise.resolve();
      c.name = name.value;
      return this.gallery.rename(c.id, name.value).catch((e) => console.warn('The clip could not be named:', e));
    };
    name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); });
    name.addEventListener('keyup', (e) => e.stopPropagation());
    name.addEventListener('change', () => void saved());
    const older = get<HTMLButtonElement>('older'), newer = get<HTMLButtonElement>('newer');
    older.disabled = i >= all.length - 1; newer.disabled = i <= 0;
    older.addEventListener('click', () => void saved().then(() => this.watch(all, i + 1, back)));
    newer.addEventListener('click', () => void saved().then(() => this.watch(all, i - 1, back)));
    get('back').addEventListener('click', () => void saved().then(wall));
    // Asked once more before it is gone for good.
    let sure = -Infinity;
    const away = get<HTMLButtonElement>('delete');
    away.addEventListener('click', () => {
      if (performance.now() - sure > 4000) {
        const at = sure = performance.now();
        away.textContent = 'Really Delete?'; away.classList.add('danger');
        setTimeout(() => { if (sure === at) { away.textContent = 'Delete'; away.classList.remove('danger'); } }, 4000);
        return;
      }
      void this.gallery.remove(c.id).then(wall, () => { about.textContent = 'It could not be deleted. Try again.'; });
    });
    const film = await this.gallery.film(c.id).catch(() => null);
    if (turn !== this.turn) return;
    if (!film) { about.textContent = 'This clip cannot be read any more.'; return; }
    this.url = URL.createObjectURL(film);
    video.volume = this.host.volume();
    video.src = this.url;
    void video.play().catch(() => undefined); // (then its own button starts it)
    // The film is at hand by now: a share sheet comes up only straight from a press.
    const file = () => new File([film], fileName({ name: name.value.trim(), at: c.at }), { type: 'video/mp4' }), pass = get<HTMLButtonElement>('share'), keep = get<HTMLButtonElement>('download');
    keep.disabled = false;
    keep.addEventListener('click', () => { void saved(); download(file()); about.textContent = 'It is in your downloads.'; });
    if (!canShare(file())) { pass.textContent = 'Share: Not Here'; pass.classList.remove('go'); pass.title = 'This browser cannot share videos. Download it, and send the file.'; return; }
    pass.disabled = false;
    pass.addEventListener('click', () => {
      video.pause();
      const f = file(); // (named first: nothing may come between the press and the sheet)
      void share(f).then((ok) => { if (!ok) about.textContent = 'Sharing did not work here. Download it instead.'; });
      void saved();
    });
  }
}
