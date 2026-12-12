/**
 * "You died!" screen (vanilla DeathScreen): a red gradient over the world,
 * the death message and Respawn / Title Screen buttons, enabled after one
 * second so a click meant for the game cannot skip it.
 */
export class DeathScreen {
  readonly root: HTMLDivElement;
  private message: HTMLDivElement;
  private buttons: HTMLButtonElement[];
  private enableTimer = 0;

  constructor(parent: HTMLElement, actions: { respawn(): void; title(): void }) {
    this.root = document.createElement('div');
    this.root.className = 'screen death-screen hidden';
    this.root.dataset.testid = 'death-screen';
    this.root.innerHTML = `
      <h1 class="death-title">You died!</h1>
      <div class="death-message mc-text" data-testid="death-message"></div>
      <button class="btn" data-respawn data-testid="respawn">Respawn</button>
      <button class="btn" data-title>Title Screen</button>`;
    parent.appendChild(this.root);
    this.message = this.root.querySelector('.death-message')!;
    const respawn = this.root.querySelector<HTMLButtonElement>('[data-respawn]')!;
    const title = this.root.querySelector<HTMLButtonElement>('[data-title]')!;
    respawn.addEventListener('click', () => actions.respawn());
    title.addEventListener('click', () => actions.title());
    this.buttons = [respawn, title];
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(message: string): void {
    this.message.textContent = message;
    this.root.classList.remove('hidden');
    this.root.classList.remove('in');
    void this.root.offsetWidth;
    this.root.classList.add('in');
    for (const b of this.buttons) b.disabled = true;
    clearTimeout(this.enableTimer);
    this.enableTimer = window.setTimeout(() => { for (const b of this.buttons) b.disabled = false; }, 1000);
  }

  hide(): void {
    clearTimeout(this.enableTimer);
    this.root.classList.add('hidden');
  }
}
