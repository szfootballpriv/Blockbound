import { CLIP_LENGTHS, clipName } from '../clips/lengths';
import type { Settings } from '../game/settings';
import { itemIcon } from './icons';
import { esc } from './Menus';

/** The small helpers people would otherwise fetch as mods: all built in, each switched on or off by itself. */
interface Mod<K extends keyof Settings = keyof Settings> {
  key: K;
  name: string;
  what: string;
  icon: string;
  /** What it is set to, in a word or two; and what a press makes of it. */
  now(v: Settings[K]): string;
  next(v: Settings[K]): Settings[K];
}
const mod = <K extends keyof Settings>(m: Mod<K>): Mod => m as unknown as Mod;
type Switch = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
const onOff = (key: Switch, name: string, what: string, icon: string): Mod => mod({ key, name, what, icon, now: (v) => (v ? 'ON' : 'OFF'), next: (v) => !v });

export const MODS: readonly Mod[] = [
  onOff('fullbright', 'Fullbright', 'No darkness: caves and nights look like day.', 'glowstone'),
  onOff('lowFire', 'Low Fire', 'Flames stay low, so you can see while you burn.', 'flint_and_steel'),
  onOff('showArmor', 'Armor Durability', 'What is left of each piece you wear.', 'diamond_chestplate'),
  onOff('showEffectTimes', 'Potion Timers', 'How long each effect still lasts.', 'brewing_stand'),
  onOff('showCombat', 'Combat Timer', 'When it is safe to leave after a fight, on servers.', 'iron_sword'),
  onOff('showCoords', 'Coordinates', 'Where you stand, in the corner.', 'compass'),
  onOff('showFps', 'FPS Counter', 'How many pictures a second you get.', 'clock'),
  mod({ key: 'waypoints', name: 'Waypoints', what: 'What stands over the places you marked.', icon: 'lodestone', now: (v) => (v === 'beams' ? 'Beams' : v === 'signs' ? 'Signs' : 'OFF'), next: (v) => (v === 'beams' ? 'signs' : v === 'signs' ? 'off' : 'beams') }),
  mod({ key: 'clips', name: 'Clips', what: 'Keeps the last moments ready to save as a video.', icon: 'observer', now: (v) => (v ? clipName(v) : 'OFF'), next: (v) => CLIP_LENGTHS[(CLIP_LENGTHS.indexOf(v as 0) + 1) % CLIP_LENGTHS.length] }),
];

/** The cards of the Mods screen, each a switch. `off`: those this browser cannot do. */
export function modCards(grid: HTMLElement, s: Settings, changed: (key: keyof Settings) => void, off: ReadonlySet<keyof Settings>): void {
  for (const m of MODS) {
    const b = document.createElement('button');
    b.className = 'btn mod';
    b.dataset.setting = m.key;
    b.disabled = off.has(m.key);
    b.innerHTML = `<img src="${itemIcon(`blockbound:${m.icon}`)}" alt=""><span><b>${esc(m.name)}</b><small>${esc(m.what)}</small></span><em></em>`;
    const draw = () => {
      const t = b.disabled ? 'N/A' : m.now(s[m.key]);
      b.querySelector('em')!.textContent = t;
      b.classList.toggle('on', !b.disabled && t !== 'OFF');
      b.setAttribute('aria-label', `${m.name}: ${b.disabled ? 'Not Available' : t}`);
    };
    b.addEventListener('click', () => { (s as unknown as Record<string, unknown>)[m.key] = m.next(s[m.key]); draw(); changed(m.key); });
    draw();
    grid.appendChild(b);
  }
}
