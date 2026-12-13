/**
 * In bed (vanilla InBedChatScreen and Gui.renderSleepOverlay): the view
 * darkens to a deep blue-black while asleep, and a "Leave Bed" button sits
 * at the bottom of the screen. The overlay outlives the button: after a
 * night's sleep it fades back out over half a second.
 */
export class SleepScreen {
  readonly root: HTMLDivElement;
  private overlay: HTMLDivElement;
  private lastAlpha = -1;

  constructor(parent: HTMLElement, actions: { leave(): void }) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'sleep-overlay';
    this.overlay.dataset.testid = 'sleep-overlay';
    parent.appendChild(this.overlay);
    this.root = document.createElement('div');
    this.root.className = 'screen sleep-screen hidden';
    this.root.dataset.testid = 'sleep-screen';
    this.root.innerHTML = `<button class="btn" data-leave data-testid="leave-bed">Leave Bed</button>`;
    parent.appendChild(this.root);
    this.root.querySelector('[data-leave]')!.addEventListener('click', () => actions.leave());
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  /** Overlay opacity, 0..1 (set every frame). */
  setDarkness(alpha: number): void {
    const a = Math.round(alpha * 1000) / 1000;
    if (a === this.lastAlpha) return;
    this.lastAlpha = a;
    this.overlay.style.opacity = String(a);
    this.overlay.style.display = a > 0 ? 'block' : 'none';
  }
}
