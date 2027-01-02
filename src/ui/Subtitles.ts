import { captionOf } from '../audio/captions';

/** How long a line stays (vanilla: 3 seconds). */
const STAYS = 3000;
interface Line { el: HTMLElement; text: string; at: number; x: number; y: number; z: number; placed: boolean }

/**
 * The list at the lower right of what can be heard, and from which side
 * (vanilla SubtitleOverlay).
 */
export class Subtitles {
  readonly root = document.createElement('div');
  private readonly lines = new Map<string, Line>();
  on = false;
  constructor(parent: HTMLElement) { this.root.className = 'subtitles hidden'; parent.append(this.root); }

  heard(name: string, at: readonly [number, number, number] | null): void {
    const text = this.on ? captionOf(name) : null;
    if (!text) return;
    let l = this.lines.get(text);
    if (!l) {
      const el = document.createElement('div');
      el.innerHTML = '<i>&lt;</i><span></span><i>&gt;</i>';
      el.querySelector('span')!.textContent = text;
      this.root.append(el);
      this.lines.set(text, l = { el, text, at: 0, x: 0, y: 0, z: 0, placed: false });
    }
    l.at = performance.now(); l.placed = !!at;
    if (at) [l.x, l.y, l.z] = at;
  }

  /** Once a picture: older lines fade, and arrows say which side each comes from. */
  update(x: number, y: number, z: number, yaw: number): void {
    this.root.classList.toggle('hidden', !this.on || !this.lines.size);
    if (!this.lines.size) return;
    const now = performance.now(), rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (const [k, l] of this.lines) {
      const old = (now - l.at) / STAYS;
      if (old >= 1 || !this.on) { l.el.remove(); this.lines.delete(k); continue; }
      l.el.style.opacity = String(1 - 0.7 * old);
      const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.hypot(dx, dy, dz) || 1, side = (dx * rx + dz * rz) / d, ahead = (dx * fx + dz * fz) / d, [left, , right] = l.el.children as unknown as HTMLElement[];
      const shown = l.placed && d > 0.5 && ahead < 0.5; // (vanilla: nothing for what is within 60 degrees ahead)
      left.style.visibility = shown && side < 0 ? 'visible' : 'hidden';
      right.style.visibility = shown && side > 0 ? 'visible' : 'hidden';
    }
  }
  clear(): void { for (const l of this.lines.values()) l.el.remove(); this.lines.clear(); }
}

/** Reads out what is written, in the browser's voice (vanilla's Narrator). */
export function narrate(text: string): void {
  const say = globalThis.speechSynthesis;
  if (!say || !text.trim()) return;
  const u = new SpeechSynthesisUtterance(text.replace(/<([^>]*)>/, '$1 says').slice(0, 300));
  if (say.pending) say.cancel();
  say.speak(u);
}
export const canNarrate = (): boolean => typeof globalThis.speechSynthesis !== 'undefined';
