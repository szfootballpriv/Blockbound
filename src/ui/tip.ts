/** Put a tooltip beside the pointer, or above the finger, and never off the screen. */
export function placeTip(tip: HTMLElement, px: number, py: number, touch: boolean): void {
  const w = tip.offsetWidth, h = tip.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
  let x = px + 14, y = py - 20;
  if (touch) { x = px - w / 2; y = py - h - 36; if (y < 4) { y = 4; x = px < vw / 2 ? px + 44 : px - w - 44; } }
  else if (x + w > vw - 4) x = px - w - 12;
  tip.style.left = `${Math.max(4, Math.min(vw - w - 4, x))}px`;
  tip.style.top = `${Math.max(4, Math.min(vh - h - 4, y))}px`;
}

/** A tooltip over a screen: `show` it with what to say (HTML; '' hides it) at an event of the pointer. */
export function tipFor(screen: HTMLElement): (html: string, e: PointerEvent) => void {
  const tip = document.createElement('div');
  tip.className = 'tooltip hidden';
  screen.appendChild(tip);
  return (html, e) => {
    if (tip.innerHTML !== html) tip.innerHTML = html;
    tip.classList.toggle('hidden', !html);
    if (html) placeTip(tip, e.clientX, e.clientY, e.pointerType !== 'mouse');
  };
}
