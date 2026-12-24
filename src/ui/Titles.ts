import type { Rich } from '../commands/rich';
import type { ServerMessage } from '../game/protocol';
import type { Sidebar } from '../server/commands/scoreboard';
import { esc } from './Menus';
import { richHtml } from './richText';

type TitleMessage = Extract<ServerMessage, { t: 'title' }>;
/** Ticks a title takes to come, stays and takes to go, when nothing else is said (vanilla). */
const USUAL: readonly [number, number, number] = [10, 70, 20], BAR_TICKS = 60, TICK_MS = 50;

/** Big words in the middle, a line over the hotbar, and the list of scores at the side (vanilla Gui.renderTitle, renderOverlayMessage and displayScoreboardSidebar). */
export class Titles {
  private readonly root: HTMLDivElement;
  private readonly big: HTMLElement;
  private readonly small: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly side: HTMLElement;
  private times: readonly [number, number, number] = USUAL;
  private began = -Infinity;
  private barAt = -Infinity;
  private under: Rich | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'titles';
    this.root.innerHTML = '<div class="title-block"><div class="title-big" data-testid="title"></div><div class="title-small" data-testid="subtitle"></div></div><div class="action-bar" data-testid="action-bar"></div><div class="score-side hidden" data-testid="sidebar"></div>';
    parent.appendChild(this.root);
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    this.big = q('.title-big'); this.small = q('.title-small'); this.bar = q('.action-bar'); this.side = q('.score-side');
  }

  take(m: TitleMessage, now: number): void {
    switch (m.part) {
      case 'title': this.big.innerHTML = richHtml(m.text); this.small.innerHTML = this.under ? richHtml(this.under) : ''; this.began = now; break;
      // (It is only seen along with a title: one that is there already, or the next.)
      case 'subtitle': this.under = m.text; if (this.shown(now)) this.small.innerHTML = richHtml(m.text); break;
      case 'actionbar': this.bar.innerHTML = richHtml(m.text); this.barAt = now; break;
      case 'times': this.times = m.times; break;
      case 'reset': this.times = USUAL; this.began = -Infinity; this.under = null; break;
      case 'clear': this.began = -Infinity; this.under = null; break;
    }
  }
  private shown(now: number): boolean { return now - this.began < (this.times[0] + this.times[1] + this.times[2]) * TICK_MS; }

  setSidebar(v: Sidebar | null): void {
    this.side.classList.toggle('hidden', !v);
    this.side.innerHTML = v ? `<div class="head">${richHtml(v.title)}</div>${v.rows.map(([n, k]) => `<div class="row"><span>${esc(n)}</span><b>${k}</b></div>`).join('')}` : '';
  }

  frame(now: number): void {
    const [come, stay, go] = this.times, t = (now - this.began) / TICK_MS, a = t < 0 || t >= come + stay + go ? 0 : t < come ? t / Math.max(1, come) : t < come + stay ? 1 : 1 - (t - come - stay) / Math.max(1, go);
    this.fade(this.big.parentElement!, a);
    const left = BAR_TICKS - (now - this.barAt) / TICK_MS;
    this.fade(this.bar, left <= 0 ? 0 : Math.min(1, left / 20));
  }
  private fade(el: HTMLElement, a: number): void { const s = a <= 0.02 ? '0' : a.toFixed(2); if (el.style.opacity !== s) el.style.opacity = s; }

  clear(): void { this.times = USUAL; this.began = this.barAt = -Infinity; this.under = null; this.setSidebar(null); this.frame(performance.now()); }
}
