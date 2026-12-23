import { SIGN_STATE, blockByName } from '../world/blocks';
import { SIGN_LINE, cleanLine } from '../world/blockData';
import { SIGN_FONT, fitLine, signWidth } from '../engine/BlockDecor';
import { tileDataUrl } from './icons';
import { esc } from './Menus';

/**
 * Writing on a sign (vanilla SignEditScreen, HangingSignEditScreen): the
 * board, large, with four lines on it. Enter and the arrow keys go from line
 * to line; Done, Escape or walking away finish it.
 */
export class SignEditor {
  readonly root: HTMLDivElement;
  private at: { x: number; y: number; z: number } | null = null;
  private hanging = false;

  constructor(parent: HTMLElement, private done: (at: { x: number; y: number; z: number }, lines: string[]) => void) {
    this.root = document.createElement('div');
    this.root.className = 'screen dim sign-edit hidden';
    this.root.dataset.screen = 'sign';
    parent.appendChild(this.root);
  }

  get where(): { x: number; y: number; z: number } | null { return this.at; }
  get open(): boolean { return this.at !== null; }

  show(at: { x: number; y: number; z: number }, block: string, lines: string[]): void {
    const s = SIGN_STATE[blockByName(block)?.id ?? -1];
    if (!s) return;
    this.at = at;
    this.hanging = s.hanging;
    const wood = `url(${tileDataUrl(s.hanging ? `stripped_${s.wood}_log` : `${s.wood}_planks`, 1)})`;
    this.root.innerHTML = `<h2>Edit Sign Message</h2>
      <div class="sign-board ${s.hanging ? 'hanging' : ''}" style="background-image:${wood}">${[0, 1, 2, 3].map((i) =>
        `<input type="text" maxlength="${SIGN_LINE}" spellcheck="false" autocomplete="off" autocapitalize="sentences" enterkeyhint="${i < 3 ? 'next' : 'done'}" aria-label="Line ${i + 1}" data-testid="sign-line-${i}" value="${esc(lines[i] ?? '')}">`).join('')}</div>
      ${s.hanging || s.on === 'wall' ? '' : `<div class="sign-post" style="background-image:url(${tileDataUrl(`${s.wood === 'crimson' || s.wood === 'warped' ? `${s.wood}_stem` : `${s.wood}_log`}`, 1)})"></div>`}
      <button class="btn" data-testid="sign-done">Done</button>`;
    this.root.style.setProperty('--letter', String(SIGN_FONT));
    this.root.classList.remove('hidden');
    const inputs = this.inputs();
    inputs.forEach((el, i) => {
      el.addEventListener('input', () => {
        const v = fitLine(cleanLine(el.value), this.hanging);
        if (v !== el.value) { const c = Math.min(el.selectionStart ?? v.length, v.length); el.value = v; el.setSelectionRange(c, c); }
      });
      el.addEventListener('keydown', (e) => {
        e.stopPropagation();
        const step = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (e.key === 'Escape') { e.preventDefault(); this.finish(); return; }
        if (!step) return;
        e.preventDefault();
        if (e.key === 'Enter' && i === 3 && matchMedia('(pointer: coarse)').matches) { this.finish(); return; }
        this.focus((i + step + 4) % 4);
      });
      el.addEventListener('keyup', (e) => e.stopPropagation());
    });
    this.root.querySelector('button')!.addEventListener('click', () => this.finish());
    this.focus(0);
  }

  private inputs(): HTMLInputElement[] { return [...this.root.querySelectorAll('input')]; }
  private focus(i: number): void { const el = this.inputs()[i]; el.focus(); el.setSelectionRange(el.value.length, el.value.length); }

  /** Send what is there and close. */
  finish(): void {
    const at = this.at;
    if (!at) return;
    const lines = this.inputs().map((el) => cleanLine(el.value));
    this.hide();
    this.done(at, lines);
  }
  hide(): void {
    this.at = null;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
  }
}
export { signWidth };
