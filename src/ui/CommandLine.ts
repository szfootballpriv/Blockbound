import type { ServerMessage } from '../game/protocol';
import { esc } from './Menus';

/** Colours of a command (vanilla CommandSuggestions): its words, five kinds of arguments in turn, and what cannot be read. */
const PAINT = ['#AAAAAA', '#55FFFF', '#FFFF55', '#55FF55', '#FF55FF', '#FFAA00', '#FF5555'];
/** Asking a server elsewhere waits until the fingers rest for a moment. */
const ASK_MS = 70;

export type Advice = Extract<ServerMessage, { t: 'suggestions' }>;
let asked = 0;

/**
 * A line a command is written on (vanilla CommandSuggestions): coloured by
 * what it means, with what could come next above it and what is wrong with
 * it. In the chat, and on the screen of a command block.
 */
export class CommandLine {
  /** Is anyone writing on it? */
  on = false;
  private advice: Advice | null = null;
  private pick = 0;
  /** It was put in: the same list stays, so that the next Tab puts in the next. */
  private kept: { from: number; rest: string; list: string[][] } | null = null;
  private asked = 0;
  private askedFor = '';
  private timer = 0;
  private measure: CanvasRenderingContext2D | null = null;

  constructor(private el: { input: HTMLInputElement; paint: HTMLElement; help: HTMLElement; menu: HTMLElement }, private o: {
    /** Ask what could come next in a command. */
    advise(id: number, text: string): void;
    /** Is what is written a command? */
    is(v: string): boolean;
    /** Is whoever knows right here? */
    near(): boolean;
    most: number;
    changed?(command: boolean): void;
  }) {
    const { input, menu } = el;
    input.addEventListener('input', () => { this.kept = null; this.edited(); });
    input.addEventListener('scroll', () => this.follow());
    for (const what of ['keyup', 'click', 'select'] as const) input.addEventListener(what, () => { this.follow(); if (this.command && !this.kept && this.advice && this.head() !== this.askedFor) this.edited(); });
    menu.addEventListener('mousedown', (e) => e.preventDefault()); // the line keeps the focus
    menu.addEventListener('click', (e) => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i !== undefined) { this.pick = Number(i); this.apply(); this.kept = null; this.edited(); input.focus(); } });
    menu.addEventListener('mousemove', (e) => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i !== undefined && Number(i) !== this.pick) { this.pick = Number(i); this.drawMenu(false); } });
  }

  get command(): boolean { return this.o.is(this.el.input.value); }
  get listed(): boolean { return !this.el.menu.classList.contains('hidden'); }
  write(text: string): void {
    const { input } = this.el;
    input.value = text;
    input.focus();
    input.setSelectionRange(text.length, text.length);
    this.kept = null;
    this.edited();
  }

  /** Tab: the next one, if one was put in just before. */
  /** Is what could come next shown without being asked for? */
  proposes = true;
  private wanted = false;
  tab(back: boolean): void {
    if (this.kept) this.step(back ? -1 : 1);
    if (this.listed || this.kept) this.apply(); else this.edited(true);
  }
  /** Up or down the list. */
  move(by: number): void { this.step(by); this.drawMenu(); this.drawPaint(); }
  /** Away with the list, for now. */
  hush(): void { this.kept = null; this.advice = null; this.draw(); }

  /** What is written up to where one writes. */
  private head(): string { const { input } = this.el; return input.value.slice(0, input.selectionStart ?? input.value.length); }
  private list(): string[][] { return this.kept?.list ?? this.advice?.list ?? []; }

  /** The line is another than it was. */
  edited(now = false): void {
    this.wanted = now;
    if (!this.command) { this.forget(); return; }
    this.o.changed?.(true);
    this.drawPaint();
    clearTimeout(this.timer);
    const ask = () => { if (this.on) this.o.advise(this.asked = ++asked, this.askedFor = this.head()); };
    if (this.o.near() || now) ask(); else this.timer = window.setTimeout(ask, ASK_MS);
  }
  forget(): void {
    clearTimeout(this.timer);
    this.advice = this.kept = null;
    this.askedFor = '';
    this.draw();
    this.o.changed?.(false);
  }
  /** What could come next, as whoever runs commands here says. */
  advise(a: Advice): void {
    if (!this.on || a.id !== this.asked || !this.command) return;
    // (Who does not want to be told still sees the line in its colours, and may ask with Tab.)
    this.advice = this.proposes || this.wanted ? a : { ...a, list: [] };
    if (!this.kept) this.pick = 0;
    this.draw();
  }
  private step(by: number): void { const n = this.list().length; if (n) this.pick = (this.pick + by + n) % n; }
  /** Put in the one that is picked. */
  private apply(): void {
    const { input } = this.el, list = this.list(), it = list[this.pick]?.[0], value = input.value;
    if (it === undefined) return;
    this.kept ??= { from: this.advice!.from, rest: value.slice(this.head().length), list };
    const head = value.slice(0, this.kept.from) + it;
    input.value = (head + this.kept.rest).slice(0, this.o.most);
    input.setSelectionRange(head.length, head.length);
    this.edited();
    this.drawMenu();
  }

  private draw(): void { this.drawPaint(); this.drawMenu(); this.drawHelp(); }
  private drawPaint(): void {
    const { input, paint } = this.el, v = input.value, on = this.command, a = this.advice;
    input.parentElement!.classList.toggle('command', on);
    if (!on) { paint.textContent = ''; return; }
    let out = '', at = 0;
    const put = (to: number, c: string) => { if (to > at) { out += `<i style="color:${c}">${esc(v.slice(at, to))}</i>`; at = to; } };
    // (What was said of the line may be a letter behind: only what still stands is coloured.)
    let same = 0;
    while (same < v.length && same < this.askedFor.length && v[same] === this.askedFor[same]) same++;
    if (v[0] === '/') put(1, PAINT[0]);
    const parts = a?.parts ?? [];
    for (let i = 0; i + 2 < parts.length; i += 3) { put(Math.min(parts[i], same), PAINT[0]); put(Math.min(parts[i + 1], same), PAINT[parts[i + 2]] ?? '#fff'); }
    put(v.length, '#FFFFFF');
    // The rest of the one that is picked, faintly.
    const it = this.kept ? undefined : a?.list[this.pick]?.[0], typed = a ? v.slice(a.from) : '';
    if (it && v && this.head() === v && same === v.length && it.startsWith(typed)) out += `<i class="ghost">${esc(it.slice(typed.length))}</i>`;
    paint.innerHTML = out;
    this.follow();
  }
  private follow(): void { this.el.paint.style.transform = `translateX(${-this.el.input.scrollLeft}px)`; }
  private drawMenu(scroll = true): void {
    const { input, menu } = this.el, list = this.list(), on = this.on && this.command && list.length > 0;
    menu.classList.toggle('hidden', !on);
    if (!on) { menu.innerHTML = ''; return; }
    // The next of a long list as one goes through it, not all of it.
    const from = Math.max(0, Math.min(this.pick - 50, list.length - 100));
    menu.innerHTML = list.slice(from, from + 100).map(([s, tip], i) => `<div role="option" class="${from + i === this.pick ? 'on' : ''}" data-i="${from + i}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(s)}</div>`).join('');
    // Over the word it is about.
    const at = this.kept?.from ?? this.advice!.from, ctx = (this.measure ??= document.createElement('canvas').getContext('2d')!), css = getComputedStyle(input);
    ctx.font = `${css.fontSize} ${css.fontFamily}`;
    const x = input.getBoundingClientRect().left + parseFloat(css.paddingLeft) + ctx.measureText(input.value.slice(0, at)).width - input.scrollLeft, base = (menu.offsetParent ?? document.body).getBoundingClientRect().left;
    menu.style.left = `${Math.max(4, Math.min(innerWidth - menu.offsetWidth - 4, x)) - base}px`;
    if (scroll) (menu.querySelector('.on') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  }
  /** Without anything to propose: how it goes on, or what is wrong with it. */
  private drawHelp(): void {
    const a = this.advice, v = this.el.input.value, { help } = this.el, said = !a || this.list().length || !v.replace('/', '').trim() ? '' : a.usage.length ? a.usage.map((s) => `<div>${esc(s)}</div>`).join('') : a.error ? `<div class="bad">${esc(a.error)}</div>` : '';
    help.classList.toggle('hidden', !said || !this.on);
    help.innerHTML = said;
  }
}
