import { MAX_NAME } from '../inventory/Inventory';

/**
 * Writing a name on name tags. Minecraft does this at an anvil, which this
 * game does not have yet: using a tag on nothing in particular asks for the
 * name here instead. An empty name wipes it off.
 */
export class NameTagScreen {
  readonly root: HTMLDivElement;
  private input: HTMLInputElement;

  constructor(parent: HTMLElement, private actions: { done(name: string | null): void }) {
    this.root = document.createElement('div');
    this.root.className = 'screen dim name-screen hidden';
    this.root.dataset.testid = 'name-screen';
    this.root.innerHTML = `
      <form>
        <h2>Name Tag</h2>
        <div class="field">
          <label for="tag-name">Name</label>
          <input id="tag-name" type="text" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false" data-testid="tag-name">
          <div class="hint">Then use the tag on a mob: it keeps the name and never despawns.</div>
        </div>
        <div class="btn-row"><button class="btn half" type="submit" data-testid="tag-done">Done</button><button class="btn half" type="button" data-cancel>Cancel</button></div>
      </form>`;
    parent.appendChild(this.root);
    this.input = this.root.querySelector('input')!;
    this.root.querySelector('form')!.addEventListener('submit', (e) => { e.preventDefault(); this.actions.done(this.input.value); });
    this.root.querySelector('[data-cancel]')!.addEventListener('click', () => this.actions.done(null));
    this.input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.actions.done(null); }); // letters must not move the player
  }

  get visible(): boolean { return !this.root.classList.contains('hidden'); }

  open(name: string): void {
    this.input.value = name;
    this.root.classList.remove('hidden');
    this.input.focus();
    this.input.select();
  }

  hide(): void { this.input.blur(); this.root.classList.add('hidden'); }
}
