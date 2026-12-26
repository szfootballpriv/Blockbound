/**
 * The page is never zoomed: the game fills it, and once zoomed in there would
 * be nothing to take hold of to get out again. The letters of all text boxes
 * are large enough that Safari does not zoom into them (see the end of
 * styles.css); this is for whatever else does, pinching and double taps
 * among them.
 */
export function noZoom(): void {
  for (const e of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(e, (g) => g.preventDefault(), { passive: false });
  const view = window.visualViewport, meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (!view || !meta) return;
  const usual = meta.content;
  let at = 0;
  const back = () => {
    clearTimeout(at);
    at = window.setTimeout(() => {
      if (view.scale > 1.01) {
        // (Told anew how large the page is, the browser goes back to it.)
        meta.content = usual.replace('initial-scale=1,', 'initial-scale=1, minimum-scale=1,');
        requestAnimationFrame(() => { meta.content = usual; });
      }
      // The keyboard may have pushed the page up; without it, it belongs where it was.
      const on = document.activeElement;
      if (!(on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement) && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
    }, 120);
  };
  view.addEventListener('resize', back);
  document.addEventListener('focusout', back);
}
