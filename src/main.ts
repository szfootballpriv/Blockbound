import './styles.css';
import { App } from './game/App';
import { WorldStorage } from './save/WorldStorage';

declare global {
  interface Window {
    /** Exposed for debugging and automated browser tests. */
    __blockbound?: App;
  }
}

function fatal(message: string): void {
  document.body.innerHTML = `<div style="color:#fff;font-family:monospace;padding:24px;max-width:640px;margin:auto">
    <h2>BLOCKBOUND could not start</h2><p>${message}</p></div>`;
}

async function main(): Promise<void> {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) {
    fatal('Your browser or device does not support WebGL 2, which BLOCKBOUND requires.');
    return;
  }
  if (!('indexedDB' in window)) {
    fatal('Your browser does not support IndexedDB, which BLOCKBOUND uses to save worlds.');
    return;
  }
  const storage = await WorldStorage.open();
  const app = new App(document.getElementById('game-canvas') as HTMLCanvasElement, document.getElementById('ui-root')!, storage);
  window.__blockbound = app;
}

main().catch((e) => {
  console.error(e);
  fatal(String(e instanceof Error ? e.message : e));
});
