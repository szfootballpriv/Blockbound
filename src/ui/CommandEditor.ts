import { plain } from '../commands/rich';
import type { ClientMessage, ServerMessage } from '../game/protocol';
import { CommandLine, type Advice } from './CommandLine';

export type CommandCellView = Extract<ServerMessage, { t: 'commandBlock' }>;
type Orders = Extract<ClientMessage, { t: 'setCommand' }>;
const MOST = 32500, MODES = ['impulse', 'chain', 'repeating'] as const, MODE_NAMES = { impulse: 'Impulse', chain: 'Chain', repeating: 'Repeat' } as const;

/**
 * The screen of a command block (vanilla CommandBlockEditScreen): what it is
 * told to do, what it said last, and how it runs. One in a minecart has only
 * the command and what it said.
 */
export class CommandEditor {
  readonly root: HTMLDivElement;
  private at: CommandCellView | null = null;
  private line: CommandLine | null = null;

  constructor(parent: HTMLElement, private o: { done(m: Orders | null): void; advise(id: number, text: string): void; near(): boolean }) {
    this.root = document.createElement('div');
    this.root.className = 'screen dim command-edit hidden';
    this.root.dataset.screen = 'command';
    parent.appendChild(this.root);
  }
  get open(): boolean { return this.at !== null; }
  get where(): CommandCellView | null { return this.at; }

  show(c: CommandCellView): void {
    this.at = c;
    const out = c.out ? plain(c.out).replace(/\n/g, ' ') : '', set = { track: c.track, mode: c.mode ?? 'impulse', conditional: !!c.conditional, auto: !!c.auto };
    this.root.innerHTML = `<h2>Set Console Command for ${c.cart === undefined ? 'Block' : 'Minecart'}</h2>
      <div class="cmd-form">
        <label for="cmd-text">Console Command</label>
        <div class="chat-field"><div class="chat-paint" aria-hidden="true"><span></span></div><input id="cmd-text" type="text" maxlength="${MOST}" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" enterkeyhint="done" data-testid="cmd-text">
          <div class="chat-help hidden"></div><div class="chat-menu hidden" role="listbox" data-testid="cmd-menu"></div></div>
        <label for="cmd-out">Previous Output</label>
        <div class="cmd-row"><input id="cmd-out" type="text" readonly data-testid="cmd-out"><button class="btn small" data-set="track" title="Remember what it says" aria-label="Remember what it says"></button></div>
        ${c.mode === undefined ? '' : `<div class="cmd-row cmd-ways"><button class="btn" data-set="mode"></button><button class="btn" data-set="conditional"></button><button class="btn" data-set="auto"></button></div>
        <div class="cmd-row cmd-wait"><label for="cmd-wait">Delay in Ticks</label><input id="cmd-wait" type="number" min="0" max="72000" step="1" inputmode="numeric" value="${c.wait ?? 0}" data-testid="cmd-wait"><span class="grey" data-wait></span></div>`}
        <div class="cmd-row"><button class="btn" data-testid="cmd-done">Done</button><button class="btn" data-testid="cmd-cancel">Cancel</button></div>
      </div>`;
    this.root.classList.remove('hidden');
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!, input = q<HTMLInputElement>('#cmd-text'), said = q<HTMLInputElement>('#cmd-out'), wait = this.root.querySelector<HTMLInputElement>('#cmd-wait');
    const line = this.line = new CommandLine({ input, paint: q('.chat-paint span'), help: q('.chat-help'), menu: q('.chat-menu') }, { advise: this.o.advise, is: () => true, near: this.o.near, most: MOST });
    const draw = () => {
      said.value = set.track ? out || '-' : '-';
      q('[data-set=track]').textContent = set.track ? 'O' : 'X';
      if (c.mode === undefined) return;
      q('[data-set=mode]').textContent = MODE_NAMES[set.mode];
      q('[data-set=conditional]').textContent = set.conditional ? 'Conditional' : 'Unconditional';
      q('[data-set=auto]').textContent = set.auto ? 'Always Active' : 'Needs Redstone';
      const n = Math.max(0, Math.min(72000, Math.floor(Number(wait!.value)) || 0));
      q('[data-wait]').textContent = `${n / 20} s${set.mode === 'repeating' ? ' between runs' : ' before it runs'}`;
    };
    const finish = (keep: boolean): void => {
      if (this.at !== c) return;
      const m: Orders = { t: 'setCommand', ...(c.cart === undefined ? {} : { cart: c.cart }), x: c.x, y: c.y, z: c.z, command: input.value, track: set.track, ...(c.mode === undefined ? {} : { mode: set.mode, conditional: set.conditional, auto: set.auto, wait: Math.max(0, Math.min(72000, Math.floor(Number(wait!.value)) || 0)) }) };
      this.hide();
      this.o.done(keep ? m : null);
    };
    this.finish = finish;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-set]')) b.addEventListener('click', () => {
      const k = b.dataset.set as keyof typeof set;
      if (k === 'mode') set.mode = MODES[(MODES.indexOf(set.mode) + 1) % 3]; else set[k] = !set[k];
      draw();
    });
    wait?.addEventListener('input', draw);
    q('[data-testid=cmd-done]').addEventListener('click', () => finish(true));
    q('[data-testid=cmd-cancel]').addEventListener('click', () => finish(false));
    this.root.onkeydown = (e) => {
      e.stopPropagation();
      const here = e.target === input;
      if (e.key === 'Escape') { e.preventDefault(); if (here && line.listed) line.hush(); else finish(false); }
      if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && !e.isComposing) { e.preventDefault(); finish(true); }
      if (here && e.key === 'Tab') { e.preventDefault(); line.tab(e.shiftKey); }
      if (here && line.listed && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); line.move(e.key === 'ArrowUp' ? -1 : 1); }
    };
    this.root.onkeyup = (e) => e.stopPropagation();
    // (Only while one writes there: it lies over what is below.)
    input.addEventListener('blur', () => q('.chat-field').classList.add('away'));
    input.addEventListener('focus', () => q('.chat-field').classList.remove('away'));
    draw();
    line.on = true;
    line.write(c.command);
  }
  /** Close it; `keep`: what is there is what it is to do. */
  finish: (keep: boolean) => void = () => undefined;
  advise(a: Advice): void { this.line?.advise(a); }
  hide(): void {
    if (this.line) { this.line.on = false; this.line.forget(); }
    this.line = this.at = null;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
  }
}
