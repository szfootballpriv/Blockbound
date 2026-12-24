import { BINDS, clashes, isChanged, keyName, keyOf, withKey, type BindId, type Keys } from '../input/bindings';

/** The hotbar's keys in a few words. */
export function hotbarKeys(keys: Keys): string {
  const ids = Array.from({ length: 9 }, (_, i) => `hotbar${i + 1}` as BindId);
  return ids.some((id) => isChanged(keys, id)) ? 'a hotbar key' : '1-9';
}

export const KEY_BINDS_HTML = `
  <h2>Key Binds</h2>
  <div class="bind-list" data-binds></div>
  <p class="mc-text bind-tip" data-tip></p>
  <div class="btn-row">
    <button class="btn half" data-action="reset">Reset Keys</button>
    <button class="btn half" data-action="done">Done</button>
  </div>`;

const TIP = 'Click a key to change it: any key or mouse button will do, those at the side too.';

/**
 * Vanilla's Key Binds screen: every action with its key. Click one, then press
 * the key or mouse button it shall have; Escape leaves it without one. Keys
 * that do more than one thing are red and say what else they do.
 */
export function bindKeys(el: HTMLElement, keys: () => Keys, set: (k: Keys) => void, back: () => void): void {
  const list = el.querySelector<HTMLElement>('[data-binds]')!, tip = el.querySelector<HTMLElement>('[data-tip]')!, all = el.querySelector<HTMLButtonElement>('[data-action=reset]')!;
  const rows = new Map<BindId, { key: HTMLButtonElement; reset: HTMLButtonElement }>();
  const nameOf = (id: BindId) => BINDS.find((b) => b.id === id)!.name;
  let choosing: BindId | null = null;

  const draw = () => {
    const now = keys();
    for (const [id, r] of rows) {
      const name = keyName(keyOf(now, id)), others = clashes(now, id);
      r.key.textContent = choosing === id ? `> ${name} <` : others.length ? `[ ${name} ]` : name;
      r.key.classList.toggle('choosing', choosing === id);
      r.key.classList.toggle('clash', choosing !== id && others.length > 0);
      r.key.title = others.length ? `Also: ${others.map(nameOf).join(', ')}` : '';
      r.key.setAttribute('aria-label', `${nameOf(id)}: ${name}${others.length ? `, also ${others.map(nameOf).join(', ')}` : ''}`);
      r.reset.disabled = !isChanged(now, id);
    }
    all.disabled = !BINDS.some((b) => isChanged(now, b.id));
    const twice = BINDS.filter((b) => clashes(now, b.id).length);
    tip.textContent = choosing ? `Press a key or mouse button for "${nameOf(choosing)}". Escape: no key.` : twice.length ? `${keyName(keyOf(now, twice[0].id))} does more than one thing: ${[twice[0].id, ...clashes(now, twice[0].id)].map(nameOf).join(', ')}.` : TIP;
    tip.classList.toggle('clash', !choosing && twice.length > 0);
  };

  let group = '';
  for (const b of BINDS) {
    if (b.group !== group) {
      group = b.group;
      const h = document.createElement('div');
      h.className = 'bind-group mc-text';
      h.textContent = group;
      list.appendChild(h);
    }
    const row = document.createElement('div');
    row.className = 'bind-row';
    row.innerHTML = '<span class="mc-text"></span><button class="btn bind-key"></button><button class="btn bind-reset">Reset</button>';
    row.firstElementChild!.textContent = b.name;
    const [key, reset] = row.querySelectorAll('button');
    key.dataset.bind = b.id;
    reset.dataset.resetBind = b.id;
    reset.setAttribute('aria-label', `Reset ${b.name}`);
    key.addEventListener('click', () => { choosing = b.id; draw(); });
    reset.addEventListener('click', () => { choosing = null; set(withKey(keys(), b.id, null)); draw(); });
    rows.set(b.id, { key, reset });
    list.appendChild(row);
  }

  const take = (code: string | null) => { if (choosing) { if (code !== null) set(withKey(keys(), choosing, code)); choosing = null; draw(); } };
  const swallow = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  let pressed = false;
  const listen = (e: Event) => {
    if (!el.isConnected) { for (const t of TYPES) window.removeEventListener(t, listen, true); return; }
    if (e.type === 'keydown' && choosing) { swallow(e); if (!(e as KeyboardEvent).repeat) take((e as KeyboardEvent).code === 'Escape' ? '' : (e as KeyboardEvent).code || null); return; }
    if (e.type === 'pointerdown') {
      const p = e as PointerEvent;
      // A finger is no button of the mouse: touching something else gives up the choice.
      if (p.pointerType !== 'mouse') { if (choosing && !(p.target as HTMLElement).closest('[data-bind]')) take(null); return; }
      pressed = !!choosing;
      // Not prevented here: the browser would then tell nothing of the release, which is where a button at the side leaves the page.
      if (choosing) { e.stopImmediatePropagation(); take(`Mouse${p.button}`); }
      return;
    }
    // The rest of the click that chose the button, which would otherwise press what is under the pointer.
    if (pressed || (e as MouseEvent).button > 2) swallow(e);
    if (pressed && (e.type === 'click' || e.type === 'contextmenu' || e.type === 'auxclick')) pressed = false;
  };
  const TYPES = ['keydown', 'pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu'];
  for (const t of TYPES) window.addEventListener(t, listen, true);

  all.addEventListener('click', () => { choosing = null; set({}); draw(); });
  el.querySelector('[data-action=done]')!.addEventListener('click', back);
  draw();
}
