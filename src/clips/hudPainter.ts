/**
 * What lies over the world is made of elements of the page, which no picture
 * of the canvas has in it. This paints them as they stand: fills, pictures
 * and words, which is all the hotbar, hearts and their like are made of.
 */
const pictures = new Map<string, HTMLImageElement>();
function picture(url: string): HTMLImageElement | null {
  let i = pictures.get(url);
  if (!i) { i = new Image(); i.src = url; pictures.set(url, i); if (pictures.size > 200) pictures.delete(pictures.keys().next().value!); }
  return i.complete && i.naturalWidth ? i : null;
}
const clear = (colour: string) => colour === 'transparent' || /, 0\)$/.test(colour);

export function paintHud(roots: Iterable<HTMLElement>, c: CanvasRenderingContext2D): void {
  const { width, height } = c.canvas, k = width / Math.max(1, window.innerWidth), ky = height / Math.max(1, window.innerHeight);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, width, height);
  c.setTransform(k, 0, 0, ky, 0, 0);
  c.imageSmoothingEnabled = false;
  const paint = (el: Element, seen: number) => {
    const s = getComputedStyle(el), alpha = seen * Number(s.opacity);
    if (s.display === 'none' || s.visibility === 'hidden' || alpha < 0.02) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      c.globalAlpha = alpha;
      if (!clear(s.backgroundColor)) { c.fillStyle = s.backgroundColor; c.fillRect(r.x, r.y, r.width, r.height); }
      const url = /^url\("?(data:[^")]+)"?\)$/.exec(s.backgroundImage)?.[1], back = url && picture(url);
      // (The bar of experience shows as much of its picture as it is wide.)
      if (back) { const w = parseFloat(s.backgroundSize) || r.width, part = Math.min(1, r.width / w); c.drawImage(back, 0, 0, back.naturalWidth * part, back.naturalHeight, r.x, r.y, r.width, r.height); }
      if (el instanceof HTMLImageElement) { if (el.complete && el.naturalWidth) c.drawImage(el, r.x, r.y, r.width, r.height); } else if (el instanceof HTMLCanvasElement) c.drawImage(el, r.x, r.y, r.width, r.height);
      const line = parseFloat(s.outlineWidth);
      if (s.outlineStyle === 'solid' && line > 0) { c.strokeStyle = s.outlineColor; c.lineWidth = line; const o = parseFloat(s.outlineOffset) + line / 2; c.strokeRect(r.x - o, r.y - o, r.width + 2 * o, r.height + 2 * o); }
    }
    for (const n of el.childNodes) {
      if (n instanceof Element) { paint(n, alpha); continue; }
      const words = n.nodeType === Node.TEXT_NODE ? n.textContent!.trim() : '';
      if (!words) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const t = range.getBoundingClientRect(), size = parseFloat(s.fontSize);
      if (!t.width) continue;
      c.globalAlpha = alpha; c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; c.textBaseline = 'middle';
      const y = t.y + t.height / 2, off = Math.max(1, size / 9);
      c.fillStyle = 'rgba(0,0,0,0.75)'; c.fillText(words, t.x + off, y + off, t.width + 1);
      c.fillStyle = s.color; c.fillText(words, t.x, y, t.width + 1);
    }
  };
  for (const r of roots) paint(r, 1);
  c.globalAlpha = 1;
}
