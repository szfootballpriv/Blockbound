/** Full screen, where the browser allows it: iPhones and some pages that embed the game do not. */
export const canFullscreen = (): boolean => !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;
export const isFullscreen = (): boolean => !!document.fullscreenElement;

/** Needs a click, a tap or a key press; a refusal leaves everything as it is. True when it is on in the end. */
export async function setFullscreen(on: boolean): Promise<boolean> {
  try {
    if (on && !isFullscreen()) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    else if (!on && isFullscreen()) await document.exitFullscreen();
  } catch { /* refused */ }
  return isFullscreen();
}
