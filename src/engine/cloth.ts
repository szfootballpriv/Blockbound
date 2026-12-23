import { CLOTH_H, CLOTH_W, clothPixels } from '../inventory/bannerPatterns';
import { CLOTH } from './craftTiles';

/** The cloth of a banner as a picture. */
export function clothCanvas(colour: string, patterns: readonly (readonly [string, string])[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CLOTH_W; c.height = CLOTH_H;
  const g = c.getContext('2d')!, img = g.createImageData(CLOTH_W, CLOTH_H);
  img.data.set(clothPixels(CLOTH[colour] as [number, number, number], patterns.map(([p, d]) => [p, CLOTH[d] as [number, number, number]] as const)));
  g.putImageData(img, 0, 0);
  return c;
}
