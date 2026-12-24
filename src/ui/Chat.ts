import type { ChatLine, Online } from '../net/Online';
import { LIMITS, type ChatScope } from '../net/wire';
import { bars } from './OnlineMenus';
import { esc } from './Menus';

/** A line stays this long while one plays, and fades at the end of it (vanilla: 10 s). */
const SHOWN_MS = 10_000, SHOWN_LINES = 10;

/**
 * The chat (vanilla ChatComponent and ChatScreen): the last lines over the
 * world for a while, all of them while writing. And the list of players.
 */
export class Chat {
  readonly root: HTMLDivElement;
  private log: HTMLElement;
  private bar: HTMLElement;
  private input: HTMLInputElement;
  private scopeBtn: HTMLButtonElement;
  private list: HTMLElement;
  open = false;
  private scope: ChatScope = 'server';
  /** Whom private lines go to. */
  private to = '';
  private sent: string[] = [];
  private back = 0;
  private drawnList = '';

  constructor(parent: HTMLElement, private online: Online, private actions: { close(): void }) {
    this.root = document.createElement('div');
    this.root.className = 'chat hidden';
    this.root.innerHTML = `<div class="chat-log" data-testid="chat-log" role="log"></div>
      <div class="chat-bar hidden"><button class="btn" data-scope title="Whom to write to"></button><input type="text" maxlength="${LIMITS.chat}" data-testid="chat-input" aria-label="Chat message" autocomplete="off" autocapitalize="sentences" enterkeyhint="send"><button class="btn" data-send>Send</button><button class="btn" data-chat-close aria-label="Close chat">&#10005;</button></div>
      <div class="player-list hidden" data-testid="player-list"></div>`;
    parent.appendChild(this.root);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    this.log = q('.chat-log'); this.bar = q('.chat-bar'); this.input = q('input'); this.scopeBtn = q('[data-scope]'); this.list = q('.player-list');
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); this.send(); }
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      if (e.key === 'Tab') { e.preventDefault(); this.nextScope(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // Lines written before (vanilla).
        e.preventDefault();
        this.back = Math.max(0, Math.min(this.sent.length, this.back + (e.key === 'ArrowUp' ? 1 : -1)));
        this.input.value = this.back ? this.sent[this.sent.length - this.back] : '';
      }
    });
    q('[data-send]').addEventListener('click', () => this.send());
    q('[data-chat-close]').addEventListener('click', () => this.close());
    this.scopeBtn.addEventListener('click', () => { this.nextScope(); this.input.focus(); });
    // Touching a line private or from someone answers them.
    this.log.addEventListener('click', (e) => {
      const from = (e.target as HTMLElement).closest<HTMLElement>('[data-from]')?.dataset.from;
      if (!this.open || !from || from === this.online.me?.username) return;
      this.scope = 'private'; this.to = from;
      this.drawScope();
      this.input.focus();
    });
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    if (!v) { if (this.open) this.shut(); this.showList(false); this.log.innerHTML = ''; this.scope = 'server'; }
  }

  /** All that was written so far, and nothing twice: some of it came while the world was loading. */
  fill(lines: readonly ChatLine[]): void {
    this.log.innerHTML = '';
    for (const l of lines) this.add(l);
  }

  add(l: ChatLine): void {
    const el = document.createElement('div');
    el.className = `line ${l.kind}`;
    const name = `<b class="${l.role ?? ''}" data-from="${esc(l.from ?? '')}">${esc(l.tag ?? '')}</b>`, text = esc(l.text);
    el.innerHTML = l.kind === 'server' ? `&lt;${name}&gt; ${text}` : l.kind === 'party' ? `<i>[Party]</i> &lt;${name}&gt; ${text}` : l.kind === 'private' ? (l.mine ? `<i>To ${esc(l.to ?? '')}:</i> ${text}` : `<i>${name} to you:</i> ${text}`) : text;
    this.log.appendChild(el);
    while (this.log.childElementCount > 100) this.log.firstElementChild!.remove();
    const lines = this.log.children;
    for (let i = 0; i < lines.length - SHOWN_LINES; i++) lines[i].classList.add('old');
    setTimeout(() => el.classList.add('old'), SHOWN_MS);
    if (this.open || this.log.scrollTop + this.log.clientHeight > this.log.scrollHeight - 80) this.log.scrollTop = this.log.scrollHeight;
  }

  /** `to`: write to this player alone. */
  show(to?: string): void {
    if (to) { this.scope = 'private'; this.to = to; }
    this.open = true;
    this.back = 0;
    this.root.classList.add('open');
    this.bar.classList.remove('hidden');
    this.drawScope();
    this.input.value = '';
    this.input.focus();
    this.log.scrollTop = this.log.scrollHeight;
  }
  private shut(): void {
    this.open = false;
    this.root.classList.remove('open');
    this.bar.classList.add('hidden');
    this.input.blur();
    this.log.scrollTop = this.log.scrollHeight;
  }
  close(): void { if (!this.open) return; this.shut(); this.actions.close(); }

  private send(): void {
    const text = this.input.value.trim();
    if (text) {
      void this.online.say(text, this.scope, this.scope === 'private' ? this.to : undefined);
      this.sent.push(text);
      if (this.sent.length > 50) this.sent.shift();
    }
    this.close();
  }

  private nextScope(): void {
    const all: ChatScope[] = ['server', ...(this.online.social.party ? ['party' as const] : []), ...(this.to ? ['private' as const] : [])];
    this.scope = all[(all.indexOf(this.scope) + 1) % all.length];
    this.drawScope();
  }
  private drawScope(): void {
    if (this.scope === 'party' && !this.online.social.party) this.scope = 'server';
    this.scopeBtn.textContent = this.scope === 'server' ? 'All' : this.scope === 'party' ? 'Party' : `To ${this.to}`;
    this.input.placeholder = this.scope === 'server' ? 'Write to everyone here' : this.scope === 'party' ? 'Write to your party' : `Write to ${this.to}`;
  }

  /** Who is on (vanilla PlayerTabOverlay), while Tab is held. */
  showList(on: boolean): void {
    this.list.classList.toggle('hidden', !on);
    if (!on) return;
    const html = `<div class="head">${esc(this.online.link?.info.server.name ?? '')}</div>${this.online.who.map((p) => `<div class="who ${p.role}"><span>${esc(p.tag)}</span>${bars(p.ping)}</div>`).join('')}`;
    if (html !== this.drawnList) { this.drawnList = html; this.list.innerHTML = html; }
  }
}
