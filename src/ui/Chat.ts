import type { ChatLine, Online } from '../net/Online';
import { LEVELS } from '../commands/names';
import type { Rich } from '../commands/rich';
import type { ServerMessage } from '../game/protocol';
import { LIMITS, type ChatScope } from '../net/wire';
import { bars } from './OnlineMenus';
import { esc } from './Menus';
import { richHtml } from './richText';

/** A line stays this long while one plays, and fades at the end of it (vanilla: 10 s). */
const SHOWN_MS = 10_000, SHOWN_LINES = 10;
/** Colours of a command (vanilla CommandSuggestions): its words, five kinds of arguments in turn, and what cannot be read. */
const PAINT = ['#AAAAAA', '#55FFFF', '#FFFF55', '#55FF55', '#FF55FF', '#FFAA00', '#FF5555'];
/** Asking a server elsewhere waits until the fingers rest for a moment. */
const ASK_MS = 70;

type Advice = Extract<ServerMessage, { t: 'suggestions' }>;
export interface ChatActions {
  close(): void;
  /** Run a command; it has its slash. */
  command(text: string): void;
  /** Ask what could come next in one. */
  advise(id: number, text: string): void;
  /** Say something where nobody else is. */
  alone(text: string): void;
}

/**
 * The chat (vanilla ChatComponent and ChatScreen): the last lines over the
 * world for a while, all of them while writing. What begins with a slash is
 * a command: it is coloured by what it means, and what could come next is
 * proposed. And the list of players.
 */
export class Chat {
  readonly root: HTMLDivElement;
  private log: HTMLElement;
  private bar: HTMLElement;
  private input: HTMLInputElement;
  private paint: HTMLElement;
  private help: HTMLElement;
  private menu: HTMLElement;
  private scopeBtn: HTMLButtonElement;
  private list: HTMLElement;
  open = false;
  /** Is there anyone to write to, or is this somebody's own world? */
  private alone = false;
  private scope: ChatScope = 'server';
  /** Whom private lines go to. */
  private to = '';
  private sent: string[] = [];
  private back = 0;
  private drawnList = '';
  /** What was proposed last, and which of it is picked. */
  private advice: Advice | null = null;
  private pick = 0;
  /** It was put in: the same list stays, so that the next Tab puts in the next. */
  private kept: { from: number; rest: string; list: string[][] } | null = null;
  private asked = 0;
  private timer = 0;

  constructor(parent: HTMLElement, private online: Online, private actions: ChatActions) {
    this.root = document.createElement('div');
    this.root.className = 'chat hidden';
    this.root.innerHTML = `<div class="chat-log" data-testid="chat-log" role="log"></div>
      <div class="chat-help hidden" data-testid="chat-help"></div><div class="chat-menu hidden" data-testid="chat-menu" role="listbox"></div>
      <div class="chat-bar hidden"><button class="btn" data-scope title="Whom to write to"></button><div class="chat-field"><div class="chat-paint" aria-hidden="true"><span></span></div><input type="text" maxlength="${LIMITS.chat}" data-testid="chat-input" aria-label="Chat message" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send"></div><button class="btn" data-send>Send</button><button class="btn" data-chat-close aria-label="Close chat">&#10005;</button></div>
      <div class="player-list hidden" data-testid="player-list"></div>`;
    parent.appendChild(this.root);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    this.log = q('.chat-log'); this.bar = q('.chat-bar'); this.input = q('input'); this.scopeBtn = q('[data-scope]'); this.list = q('.player-list');
    this.paint = q('.chat-paint span'); this.help = q('.chat-help'); this.menu = q('.chat-menu');
    this.input.addEventListener('keydown', (e) => this.key(e));
    this.input.addEventListener('input', () => { this.kept = null; this.edited(); });
    this.input.addEventListener('scroll', () => this.follow());
    for (const what of ['keyup', 'click', 'select'] as const) this.input.addEventListener(what, () => { this.follow(); if (this.input.value[0] === '/' && !this.kept && this.advice && this.head() !== this.askedFor) this.edited(); });
    q('[data-send]').addEventListener('click', () => this.send());
    q('[data-chat-close]').addEventListener('click', () => this.close());
    this.scopeBtn.addEventListener('click', () => { this.nextScope(); this.input.focus(); });
    // Touching a line private or from someone answers them; a piece of text may write or run something.
    this.log.addEventListener('click', (e) => {
      if (!this.open) return;
      const at = e.target as HTMLElement, fill = at.closest<HTMLElement>('[data-fill]')?.dataset.fill, run = at.closest<HTMLElement>('[data-run]')?.dataset.run;
      if (fill !== undefined) { this.write(fill); return; }
      if (run !== undefined) {
        // What anybody may do is done; anything else is only written there, for its reader to see first what it is.
        const text = run.startsWith('/') ? run : `/${run}`;
        if (LEVELS[text.slice(1).split(' ', 1)[0]] === 0) { this.actions.command(text); this.close(); } else this.write(text);
        return;
      }
      const from = at.closest<HTMLElement>('[data-from]')?.dataset.from;
      if (!from || from === this.online.me?.username) return;
      this.scope = 'private'; this.to = from;
      this.drawScope();
      this.input.focus();
    });
    this.menu.addEventListener('mousedown', (e) => e.preventDefault()); // the line keeps the focus
    this.menu.addEventListener('click', (e) => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i !== undefined) { this.pick = Number(i); this.apply(); this.kept = null; this.edited(); this.input.focus(); } });
    this.menu.addEventListener('mousemove', (e) => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i !== undefined && Number(i) !== this.pick) { this.pick = Number(i); this.drawMenu(false); } });
  }

  /** `alone`: a world of one's own, with commands but nobody to write to. */
  setVisible(v: boolean, alone = false): void {
    this.root.classList.toggle('hidden', !v);
    this.alone = alone;
    if (!v) { if (this.open) this.shut(); this.showList(false); this.log.innerHTML = ''; this.scope = 'server'; }
  }

  /** All that was written so far, and nothing twice: some of it came while the world was loading. */
  fill(lines: readonly ChatLine[]): void {
    for (const el of [...this.log.children]) if (!el.classList.contains('rich')) el.remove();
    const said = document.createDocumentFragment();
    for (const l of lines) said.append(this.lineOf(l));
    this.log.prepend(said);
    this.tidy();
  }

  add(l: ChatLine): void { this.put(this.lineOf(l)); }
  /** Something a command says, or that the game has to tell. */
  addRich(text: Rich, tone?: 'bad' | 'quiet'): void {
    const el = document.createElement('div');
    el.className = `line rich${tone ? ` ${tone}` : ''}`;
    el.innerHTML = richHtml(text);
    this.put(el);
  }
  private lineOf(l: ChatLine): HTMLElement {
    const el = document.createElement('div');
    el.className = `line ${l.kind}`;
    const name = `<b class="${l.role ?? ''}" data-from="${esc(l.from ?? '')}">${esc(l.tag ?? '')}</b>`, text = esc(l.text);
    el.innerHTML = l.kind === 'server' ? `&lt;${name}&gt; ${text}` : l.kind === 'party' ? `<i>[Party]</i> &lt;${name}&gt; ${text}` : l.kind === 'private' ? (l.mine ? `<i>To ${esc(l.to ?? '')}:</i> ${text}` : `<i>From ${name}:</i> ${text}`) : text;
    return el;
  }
  private put(el: HTMLElement): void {
    this.log.appendChild(el);
    this.tidy();
    setTimeout(() => el.classList.add('old'), SHOWN_MS);
    if (this.open || this.log.scrollTop + this.log.clientHeight > this.log.scrollHeight - 80) this.log.scrollTop = this.log.scrollHeight;
  }
  private tidy(): void {
    while (this.log.childElementCount > 100) this.log.firstElementChild!.remove();
    const lines = this.log.children;
    for (let i = 0; i < lines.length - SHOWN_LINES; i++) lines[i].classList.add('old');
  }

  /** `to`: write to this player alone. `text`: what is there to begin with. */
  show(to?: string, text = ''): void {
    if (to) { this.scope = 'private'; this.to = to; }
    this.open = true;
    this.back = 0;
    this.root.classList.add('open');
    this.bar.classList.remove('hidden');
    this.drawScope();
    this.write(text);
    this.log.scrollTop = this.log.scrollHeight;
  }
  private write(text: string): void {
    this.input.value = text;
    this.input.focus();
    this.input.setSelectionRange(text.length, text.length);
    this.kept = null;
    this.edited();
  }
  private shut(): void {
    this.open = false;
    this.root.classList.remove('open');
    this.bar.classList.add('hidden');
    this.forget();
    this.input.blur();
    this.log.scrollTop = this.log.scrollHeight;
  }
  close(): void { if (!this.open) return; this.shut(); this.actions.close(); }

  private send(): void {
    const text = this.input.value.trim();
    if (text) {
      if (this.sent[this.sent.length - 1] !== text) this.sent.push(text);
      if (this.sent.length > 100) this.sent.shift();
      if (text[0] === '/') this.actions.command(text);
      else if (this.alone) this.actions.alone(text);
      else void this.online.say(text, this.scope, this.scope === 'private' ? this.to : undefined);
    }
    this.close();
  }

  private key(e: KeyboardEvent): void {
    e.stopPropagation();
    const listed = !this.menu.classList.contains('hidden');
    if (e.key === 'Enter') { e.preventDefault(); if (!e.isComposing) this.send(); }
    if (e.key === 'Escape') { e.preventDefault(); if (listed) { this.kept = null; this.advice = null; this.draw(); } else this.close(); }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (this.input.value[0] !== '/') { if (!this.alone) this.nextScope(); return; }
      // The next one, if one was put in just before.
      if (this.kept) this.step(e.shiftKey ? -1 : 1);
      if (listed || this.kept) this.apply(); else this.edited(true);
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const by = e.key === 'ArrowUp' ? -1 : 1;
      if (listed && !this.back) { this.step(by); this.drawMenu(); this.drawPaint(); return; }
      // Lines written before (vanilla).
      this.back = Math.max(0, Math.min(this.sent.length, this.back - by));
      const text = this.back ? this.sent[this.sent.length - this.back] : '';
      this.input.value = text;
      this.input.setSelectionRange(text.length, text.length);
      this.kept = null;
      this.edited();
    }
  }

  // --- Commands ---------------------------------------------------------------------

  private askedFor = '';
  /** What is written up to where one writes. */
  private head(): string { return this.input.value.slice(0, this.input.selectionStart ?? this.input.value.length); }
  private list_(): string[][] { return this.kept?.list ?? this.advice?.list ?? []; }

  /** The line is another than it was. */
  private edited(now = false): void {
    if (this.input.value[0] !== '/') { this.forget(); return; }
    this.drawScope();
    this.drawPaint();
    clearTimeout(this.timer);
    const ask = () => { if (this.open) this.actions.advise(++this.asked, this.askedFor = this.head()); };
    if (this.alone || now) ask(); else this.timer = window.setTimeout(ask, ASK_MS);
  }
  private forget(): void {
    clearTimeout(this.timer);
    this.advice = this.kept = null;
    this.askedFor = '';
    this.draw();
    this.drawScope();
  }
  /** What could come next, as whoever runs commands here says. */
  advise(a: Advice): void {
    if (!this.open || a.id !== this.asked || this.input.value[0] !== '/') return;
    this.advice = a;
    if (!this.kept) this.pick = 0;
    this.draw();
  }
  private step(by: number): void { const n = this.list_().length; if (n) this.pick = (this.pick + by + n) % n; }
  /** Put in the one that is picked. */
  private apply(): void {
    const list = this.list_(), it = list[this.pick]?.[0], value = this.input.value;
    if (it === undefined) return;
    this.kept ??= { from: this.advice!.from, rest: value.slice(this.head().length), list };
    const head = value.slice(0, this.kept.from) + it;
    this.input.value = (head + this.kept.rest).slice(0, LIMITS.chat);
    this.input.setSelectionRange(head.length, head.length);
    this.edited();
    this.drawMenu();
  }

  private draw(): void { this.drawPaint(); this.drawMenu(); this.drawHelp(); }
  private drawPaint(): void {
    const v = this.input.value, on = v[0] === '/', a = this.advice;
    this.bar.classList.toggle('command', on);
    if (!on) { this.paint.textContent = ''; return; }
    let out = '', at = 0;
    const put = (to: number, c: string) => { if (to > at) { out += `<i style="color:${c}">${esc(v.slice(at, to))}</i>`; at = to; } };
    // (What was said of the line may be a letter behind: only what still stands is coloured.)
    let same = 0;
    while (same < v.length && same < this.askedFor.length && v[same] === this.askedFor[same]) same++;
    put(1, PAINT[0]);
    const parts = a?.parts ?? [];
    for (let i = 0; i + 2 < parts.length; i += 3) { put(Math.min(parts[i], same), PAINT[0]); put(Math.min(parts[i + 1], same), PAINT[parts[i + 2]] ?? '#fff'); }
    put(v.length, '#FFFFFF');
    // The rest of the one that is picked, faintly.
    const it = this.kept ? undefined : a?.list[this.pick]?.[0], typed = a ? v.slice(a.from) : '';
    if (it && this.head() === v && same === v.length && it.startsWith(typed)) out += `<i class="ghost">${esc(it.slice(typed.length))}</i>`;
    this.paint.innerHTML = out;
    this.follow();
  }
  private follow(): void { this.paint.style.transform = `translateX(${-this.input.scrollLeft}px)`; }
  private drawMenu(scroll = true): void {
    const list = this.list_(), on = this.open && this.input.value[0] === '/' && list.length > 0;
    this.menu.classList.toggle('hidden', !on);
    if (!on) { this.menu.innerHTML = ''; return; }
    // The next of a long list as one goes through it, not all of it.
    const from = Math.max(0, Math.min(this.pick - 50, list.length - 100));
    this.menu.innerHTML = list.slice(from, from + 100).map(([s, tip], i) => `<div role="option" class="${from + i === this.pick ? 'on' : ''}" data-i="${from + i}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(s)}</div>`).join('');
    // Over the word it is about.
    const at = this.kept?.from ?? this.advice!.from, ctx = (this.measure ??= document.createElement('canvas').getContext('2d')!), css = getComputedStyle(this.input);
    ctx.font = `${css.fontSize} ${css.fontFamily}`;
    const x = this.input.getBoundingClientRect().left + parseFloat(css.paddingLeft) + ctx.measureText(this.input.value.slice(0, at)).width - this.input.scrollLeft;
    this.menu.style.left = `${Math.max(4, Math.min(innerWidth - this.menu.offsetWidth - 4, x))}px`;
    if (scroll) (this.menu.querySelector('.on') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  }
  private measure: CanvasRenderingContext2D | null = null;
  /** Without anything to propose: how it goes on, or what is wrong with it. */
  private drawHelp(): void {
    const a = this.advice, v = this.input.value, said = !a || this.list_().length || v.trim() === '/' ? '' : a.usage.length ? a.usage.map((s) => `<div>${esc(s)}</div>`).join('') : a.error ? `<div class="bad">${esc(a.error)}</div>` : '';
    this.help.classList.toggle('hidden', !said || !this.open);
    this.help.innerHTML = said;
  }

  // --- Whom to write to ---------------------------------------------------------------

  private nextScope(): void {
    const all: ChatScope[] = ['server', ...(this.online.social.party ? ['party' as const] : []), ...(this.to ? ['private' as const] : [])];
    this.scope = all[(all.indexOf(this.scope) + 1) % all.length];
    this.drawScope();
  }
  private drawScope(): void {
    if (this.scope === 'party' && !this.online.social.party) this.scope = 'server';
    this.scopeBtn.classList.toggle('hidden', this.alone || this.input.value[0] === '/');
    this.scopeBtn.textContent = this.scope === 'server' ? 'All' : this.scope === 'party' ? 'Party' : `To ${this.to}`;
    this.input.placeholder = this.alone ? 'Write / for a command' : this.scope === 'server' ? 'Write to everyone here' : this.scope === 'party' ? 'Write to your party' : `Write to ${this.to}`;
  }

  /** Who is on (vanilla PlayerTabOverlay), while Tab is held. */
  showList(on: boolean): void {
    this.list.classList.toggle('hidden', !on);
    if (!on) return;
    const html = `<div class="head">${esc(this.online.link?.info.server.name ?? '')}</div>${this.online.who.map((p) => `<div class="who ${p.role}"><span>${esc(p.tag)}</span>${bars(p.ping)}</div>`).join('')}`;
    if (html !== this.drawnList) { this.drawnList = html; this.list.innerHTML = html; }
  }
}
