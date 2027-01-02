import type { MenuSnapshot } from '../game/protocol';
import { EFFECTS } from '../mobs/effects';
import { BEACON_LIST, BEACON_POWERS } from '../world/beacon';
import type { EffectId } from '../inventory/items';
import { effectIcon } from './effectIcons';
import { arrowIcon, sprite } from './hudIcons';
import { itemIcon } from './icons';

/** The crafter's and the beacon's panels (vanilla CrafterScreen, BeaconScreen). */

const CROSS = ['.KK....KK.', 'KRRK..KRRK', 'KRRRKKRRRK', '.KRRRRRRK.', '..KRRRRK..', '..KRRRRK..', '.KRRRRRRK.', 'KRRRKKRRRK', 'KRRK..KRRK', '.KK....KK.'];
const TICK = ['.........KK.', '........KGGK', '.......KGGK.', 'KK....KGGK..', 'KGK..KGGK...', 'KGGKKGGK....', '.KGGGGK.....', '..KGGK......', '...KK.......'];
const DUST = ['....LL....', '..LRRRRL..', '.LRRWWRRL.', '.RRWWWWRR.', 'LRRWWWWRRL', 'LRRWWWWRRL', '.RRWWWWRR.', '.LRRWWRRL.', '..LRRRRL..', '....LL....'];
const signal = (on: boolean) => sprite(`crafter-signal-${on}`, DUST, on ? { L: '#7a0000', R: '#e01000', W: '#ffb09a' } : { L: '#5a5a5a', R: '#3c0a06', W: '#5a1a14' });

export function crafterPanel(): string {
  return `
    <div class="title">Crafter</div>
    <div class="craft-area crafter-area" data-testid="crafter">
      <div class="craft-grid g3" data-menu-grid="0-8"></div>
      <div class="crafter-mid"><img class="crafter-signal" data-signal alt=""><img class="arrow" src="${arrowIcon(false)}" alt=""></div>
      <div class="inv-slot result crafter-makes" data-menu-slot="9" data-testid="crafter-result"></div>
    </div>`;
}
export function renderCrafter(root: HTMLElement, m: MenuSnapshot): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-menu-slot]')) {
    const i = Number(el.dataset.menuSlot);
    if (i < 9) el.classList.toggle('shut', !!((m.off ?? 0) >> i & 1));
  }
  const s = root.querySelector<HTMLImageElement>('[data-signal]');
  if (s && s.dataset.on !== String(!!m.on)) { s.dataset.on = String(!!m.on); s.src = signal(!!m.on); s.alt = m.on ? 'Powered' : 'Not powered'; }
}

const PAY = ['netherite_ingot', 'emerald', 'diamond', 'gold_ingot', 'iron_ingot'];
const power = (id: string, n: number, second = false) => `<button class="beacon-power" data-power="${n}" data-second="${second ? 1 : ''}" data-testid="beacon-${second ? 'second-' : ''}${id}" aria-label="${EFFECTS[id as EffectId].name}"><img src="${effectIcon(id as EffectId)}" alt=""></button>`;

export function beaconPanel(): string {
  return `
    <div class="beacon-area" data-testid="beacon">
      <div class="beacon-sides">
        <div class="beacon-side"><div class="title">Primary Power</div>
          ${BEACON_POWERS.slice(0, 3).map((t, i) => `<div class="beacon-row"><span class="beacon-step" data-step="${i + 1}"><i></i><i></i><i></i><i></i></span>${t.map((p) => power(p, BEACON_LIST.indexOf(p) + 1)).join('')}</div>`).join('')}
        </div>
        <div class="beacon-side"><div class="title">Secondary Power</div>
          <div class="beacon-row two"><span class="beacon-step" data-step="4"><i></i><i></i><i></i><i></i></span>${power('regeneration', BEACON_LIST.indexOf('regeneration') + 1, true)}<button class="beacon-power twice" data-power="0" data-second="1" data-testid="beacon-twice" aria-label="Level II"><img alt=""><b>II</b></button></div>
        </div>
      </div>
      <div class="beacon-pay">
        <span class="beacon-takes">${PAY.map((p) => `<img src="${itemIcon(`blockbound:${p}`)}" alt="">`).join('')}</span>
        <div class="inv-slot" data-menu-slot="0" data-testid="beacon-pay"></div>
        <button class="beacon-go" data-beacon="done" data-testid="beacon-done" aria-label="Done"><img src="${sprite('beacon-tick', TICK, { K: '#1d3a08', G: '#74d42e' })}" alt=""></button>
        <button class="beacon-go" data-beacon="cancel" data-testid="beacon-cancel" aria-label="Cancel"><img src="${sprite('beacon-cross', CROSS, { K: '#4a0a0a', R: '#e03a3a' })}" alt=""></button>
      </div>
    </div>`;
}

/** What is chosen on the screen of a beacon until it is paid for. */
export class BeaconChoice {
  private first = '';
  private second = '';
  private last = '';
  private menu: MenuSnapshot | null = null;

  constructor(private root: HTMLElement, act: { button: (index: number) => void; close: () => void; tip: (html: string | null) => void }) {
    for (const el of root.querySelectorAll<HTMLButtonElement>('.beacon-power')) {
      const id = () => (Number(el.dataset.power) ? BEACON_LIST[Number(el.dataset.power) - 1] : this.first);
      el.addEventListener('click', () => { if (el.classList.contains('off')) return; if (el.dataset.second) this.second = id(); else { if (this.second === this.first) this.second = ''; this.first = id(); } this.show(); });
      el.addEventListener('mouseenter', () => { const p = id(); if (p) act.tip(`${EFFECTS[p as EffectId].name}${el.classList.contains('twice') ? ' II' : ''}`); });
      el.addEventListener('mouseleave', () => act.tip(null));
    }
    root.querySelector('[data-beacon=done]')!.addEventListener('click', () => {
      if (!this.ready()) return;
      act.button(BEACON_LIST.indexOf(this.first) + 1 + 10 * (BEACON_LIST.indexOf(this.second) + 1));
      act.close();
    });
    root.querySelector('[data-beacon=cancel]')!.addEventListener('click', () => act.close());
  }
  private ready(): boolean { return !!this.menu?.slots[0] && !!this.first; }

  update(m: MenuSnapshot): void {
    this.menu = m;
    const now = (m.powers ?? ['', '']).join();
    if (now !== this.last) { this.last = now; [this.first, this.second] = m.powers ?? ['', '']; }
    this.show();
  }
  private show(): void {
    const steps = this.menu?.level ?? 0;
    for (const el of this.root.querySelectorAll<HTMLElement>('.beacon-step')) el.classList.toggle('on', steps >= Number(el.dataset.step));
    for (const el of this.root.querySelectorAll<HTMLElement>('.beacon-power')) {
      const p = Number(el.dataset.power) ? BEACON_LIST[Number(el.dataset.power) - 1] : this.first, second = !!el.dataset.second, tier = second ? 4 : BEACON_POWERS.findIndex((t) => t.includes(p)) + 1;
      el.classList.toggle('off', steps < tier || (second && !this.first));
      el.classList.toggle('picked', !!p && (second ? this.second : this.first) === p);
      if (el.classList.contains('twice')) { el.classList.toggle('hidden', !p); const img = el.querySelector('img')!, src = p ? effectIcon(p as EffectId) : ''; if (src && img.getAttribute('src') !== src) img.src = src; }
    }
    this.root.querySelector('[data-beacon=done]')!.classList.toggle('off', !this.ready());
  }
}
