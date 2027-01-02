import type { ChatLine, Online } from '../net/Online';
import { LEVELS } from '../commands/names';
import type { Settings } from '../game/settings';
import type { Rich } from '../commands/rich';
import { CommandLine, type Advice } from './CommandLine';
import { LIMITS, type ChatScope } from '../net/wire';
import { bars } from './OnlineMenus';
import { esc } from './Menus';
import { TEAMS } from '../mcc/games';
import { richHtml } from './richText';

/** A line stays this long while one plays, and fades at the end of it (vanilla: 10 s). */
const SHOWN_MS = 10_000, SHOWN_LINES = 10;
/** What a bot asked can be answered with one touch for so long. */
const ASKED_MS = 15_000;
export interface ChatActions {
  close(): void;
  /** Run a command; it has its slash. */
  command(text: string): void;
  /** Ask what could come next in one. */
  advise(id: number, text: string): void;
  /** Say something where nobody else is. */
  alone(text: string): void;
  /** Say something to one's own side. */
  team(text: string): void;
  /** Is there anybody to talk to in a world of one's own? */
  company?(): boolean;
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
  private line: CommandLine;
  private scopeBtn: HTMLButtonElement;
  private list: HTMLElement;
  private quick: HTMLElement;
  open = false;
  /** Is there anyone to write to, or is this somebody's own world? */
  private alone = false;
  private scope: ChatScope = 'server';
  /** Whom private lines go to. */
  private to = '';
  /** One is on a side: its colour, and what one may want to tell it in a hurry. */
  private side: { css: string; quick: readonly string[] } | null = null;
  /** A bot has asked something, and can still be answered (performance.now). */
  private askedUntil = 0;
  private sent: string[] = [];
  private back = 0;
  private drawnList = '';

  constructor(parent: HTMLElement, private online: Online, private actions: ChatActions) {
    this.root = document.createElement('div');
    this.root.className = 'chat hidden';
    this.root.innerHTML = `<div class="chat-log" data-testid="chat-log" role="log"></div><div class="chat-quick hidden" data-testid="chat-quick"></div>
      <div class="chat-help hidden" data-testid="chat-help"></div><div class="chat-menu hidden" data-testid="chat-menu" role="listbox"></div>
      <div class="chat-bar hidden"><button class="btn" data-scope title="Whom to write to"></button><div class="chat-field"><div class="chat-paint" aria-hidden="true"><span></span></div><input type="text" maxlength="${LIMITS.chat}" data-testid="chat-input" aria-label="Chat message" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send"></div><button class="btn" data-send>Send</button><button class="btn" data-chat-close aria-label="Close chat">&#10005;</button></div>
      <div class="player-list hidden" data-testid="player-list"></div>`;
    parent.appendChild(this.root);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    this.log = q('.chat-log');
    // (What else is written along the same side of the screen keeps below it.)
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => document.body.style.setProperty('--said', `${this.log.offsetHeight}px`)).observe(this.log);
     this.bar = q('.chat-bar'); this.input = q('input'); this.scopeBtn = q('[data-scope]'); this.list = q('.player-list');
    this.line = new CommandLine({ input: this.input, paint: q('.chat-paint span'), help: q('.chat-help'), menu: q('.chat-menu') }, {
      advise: (id, text) => this.actions.advise(id, text), is: (v) => v[0] === '/', near: () => this.alone, most: LIMITS.chat, changed: () => this.drawScope(),
    });
    this.input.addEventListener('keydown', (e) => this.key(e));
    this.quick = q('.chat-quick');
    this.quick.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-say]'); if (!b) return; this.actions.team(b.dataset.say!); this.askedUntil = 0; this.close(); });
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
  }

  /** `alone`: a world of one's own, with commands but nobody to write to. */
  setVisible(v: boolean, alone = false): void {
    this.root.classList.toggle('hidden', !v);
    this.alone = alone;
    if (!v) { if (this.open) this.shut(); this.showList(false); this.log.innerHTML = ''; this.scope = 'server'; }
  }

  get teamed(): boolean { return !!this.side; }
  /** On a side from now on (what is written goes to it unless one chooses otherwise), or on none any more. */
  setTeam(side: { css: string; quick: readonly string[] } | null): void {
    const was = this.side;
    this.side = side;
    if (side && !was) this.scope = 'team'; else if (!side && this.scope === 'team') this.scope = 'server';
    if (!side) this.askedUntil = 0;
    if (this.open) this.drawScope();
  }

  /** All that was written so far, and nothing twice: some of it came while the world was loading. */
  fill(lines: readonly ChatLine[]): void {
    for (const el of [...this.log.children]) if (!el.classList.contains('rich')) el.remove();
    const said = document.createDocumentFragment();
    for (const l of lines) said.append(this.lineOf(l));
    this.log.prepend(said);
    this.tidy();
  }

  add(l: ChatLine): void {
    if (l.asks) this.askedUntil = performance.now() + ASKED_MS;
    this.onLine?.(`<${l.tag ?? ''}> ${l.text}`, true);
    if (this.shows !== 'all') return;
    this.put(this.lineOf(l));
    if (l.asks && this.open) this.drawScope();
  }
  private shows: Settings['chat'] = 'all';
  private shownMs = SHOWN_MS;
  /** How the player wants it (vanilla's Chat Settings). */
  setLook(s: Settings): void {
    this.shows = s.chat;
    this.shownMs = s.chatTime * 1000;
    this.line.proposes = s.chatSuggestions;
    this.root.classList.toggle('plain', !s.chatColours);
    // (The letters and what is behind them fade apart from each other, though a line is one thing.)
    const look = { '--chat-text': s.chatOpacity, '--chat-back': Math.min(1, s.chatBackground / s.chatOpacity), '--chat-size': s.chatSize, '--chat-gap': s.chatSpacing, '--chat-wide': s.chatWidth, '--chat-high': s.chatHeight };
    for (const [k, v] of Object.entries(look)) this.root.style.setProperty(k, String(v));
  }
  /** Nothing said before is to be seen any more (F3+D). */
  clear(): void { this.log.replaceChildren(); }
  /** Told of every line, for the narrator. */
  onLine: ((text: string, chat: boolean) => void) | null = null;
  /** Something a command says, or that the game has to tell. */
  addRich(text: Rich, tone?: 'bad' | 'quiet'): void {
    const el = document.createElement('div');
    el.className = `line rich${tone ? ` ${tone}` : ''}`;
    el.innerHTML = richHtml(text);
    const said = /^</.test(el.textContent ?? '');
    this.onLine?.(el.textContent ?? '', said);
    if (this.shows === 'off' || (said && this.shows === 'commands')) return;
    this.put(el);
  }
  private lineOf(l: ChatLine): HTMLElement {
    const el = document.createElement('div');
    el.className = `line ${l.kind}`;
    const name = `<b class="${l.role ?? ''}" data-from="${esc(l.from ?? '')}">${esc(l.tag ?? '')}</b>`, text = esc(l.text);
    if (l.kind === 'team') { el.innerHTML = `<i style="color:${l.team ? TEAMS[l.team].css : this.side?.css ?? ''}">[Team]</i> &lt;${name}&gt; ${text}`; if (l.asks) el.classList.add('asks'); return el; }
    el.innerHTML = l.kind === 'server' ? `&lt;${name}&gt; ${text}` : l.kind === 'party' ? `<i>[Party]</i> &lt;${name}&gt; ${text}` : l.kind === 'private' ? (l.mine ? `<i>To ${esc(l.to ?? '')}:</i> ${text}` : `<i>From ${name}:</i> ${text}`) : text;
    return el;
  }
  private put(el: HTMLElement): void {
    this.log.appendChild(el);
    this.tidy();
    setTimeout(() => el.classList.add('old'), this.shownMs);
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
    this.open = this.line.on = true;
    this.back = 0;
    this.root.classList.add('open');
    this.bar.classList.remove('hidden');
    this.drawScope();
    this.write(text);
    this.log.scrollTop = this.log.scrollHeight;
  }
  private write(text: string): void { this.line.write(text); }
  private shut(): void {
    this.open = this.line.on = false;
    this.root.classList.remove('open');
    this.bar.classList.add('hidden');
    this.quick.classList.add('hidden');
    this.line.forget();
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
      else if (this.scope === 'team') { this.askedUntil = 0; this.actions.team(text); } else if (this.alone) this.actions.alone(text);
      else void this.online.say(text, this.scope, this.scope === 'private' ? this.to : undefined);
    }
    this.close();
  }

  private key(e: KeyboardEvent): void {
    e.stopPropagation();
    const { listed } = this.line;
    if (e.key === 'Enter') { e.preventDefault(); if (!e.isComposing) this.send(); }
    if (e.key === 'Escape') { e.preventDefault(); if (listed) this.line.hush(); else this.close(); }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (this.input.value[0] !== '/') { if (!this.alone) this.nextScope(); return; }
      this.line.tab(e.shiftKey);
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const by = e.key === 'ArrowUp' ? -1 : 1;
      if (listed && !this.back) { this.line.move(by); return; }
      // Lines written before (vanilla).
      this.back = Math.max(0, Math.min(this.sent.length, this.back - by));
      const text = this.back ? this.sent[this.sent.length - this.back] : '';
      this.line.write(text);
    }
  }

  /** What could come next in the command, as whoever runs them here says. */
  advise(a: Advice): void { this.line.advise(a); }

  // --- Whom to write to ---------------------------------------------------------------

  private nextScope(): void {
    const all: ChatScope[] = [...(this.side ? ['team' as const] : []), ...(this.alone ? [] : ['server' as const]), ...(this.online.social.party ? ['party' as const] : []), ...(this.to ? ['private' as const] : [])];
    this.scope = all[(all.indexOf(this.scope) + 1) % all.length];
    this.drawScope();
  }
  private drawScope(): void {
    if (this.scope === 'party' && !this.online.social.party) this.scope = 'server';
    const team = this.open && this.scope === 'team' && this.input.value[0] !== '/', quick = team ? [...(performance.now() < this.askedUntil ? ['Yes', 'No'] : []), ...this.side!.quick] : [];
    this.quick.classList.toggle('hidden', !quick.length);
    const key = quick.join('|');
    if (this.quick.dataset.of !== key) { this.quick.dataset.of = key; this.quick.innerHTML = quick.map((t) => `<button class="btn${t === 'Yes' || t === 'No' ? ' answer' : ''}" data-say="${esc(t)}">${esc(t)}</button>`).join(''); }
    this.root.style.setProperty('--quick', `${this.quick.offsetHeight}px`); // (however many rows they take)
    this.scopeBtn.style.color = this.scope === 'team' ? this.side!.css : '';
    this.scopeBtn.classList.toggle('hidden', this.alone || this.input.value[0] === '/');
    this.scopeBtn.textContent = this.scope === 'team' ? 'Team' : this.scope === 'server' ? 'All' : this.scope === 'party' ? 'Party' : `To ${this.to}`;
    this.input.placeholder = this.scope === 'team' ? 'Talk to your team: "follow me", "help", "attack"...' : this.alone ? (this.actions.company?.() ? 'Talk to your bots, or write / for a command' : 'Write / for a command') : this.scope === 'server' ? 'Write to everyone here' : this.scope === 'party' ? 'Write to your party' : `Write to ${this.to}`;
  }

  /** Who is on (vanilla PlayerTabOverlay), while Tab is held. */
  showList(on: boolean): void {
    this.list.classList.toggle('hidden', !on);
    if (!on) return;
    const html = `<div class="head">${esc(this.online.link?.info.server.name ?? '')}</div>${this.online.who.map((p) => `<div class="who ${p.role}"><span>${esc(p.tag)}</span>${bars(p.ping)}</div>`).join('')}`;
    if (html !== this.drawnList) { this.drawnList = html; this.list.innerHTML = html; }
  }
}
