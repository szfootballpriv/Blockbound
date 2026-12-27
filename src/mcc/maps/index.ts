import type { GameId } from '../games';
import type { Canvas } from './Canvas';
import { drawLobby } from './lobby';
import { drawCrossfire, drawOvergrown } from './battleBox';
import { drawFoundry, drawIcecap, drawSakura, drawSunken } from './battleBox2';

/** A map as it is known before it is drawn. */
export interface MapPlan {
  id: string;
  game: GameId | 'lobby';
  /** Whoever gets below this has fallen off it. */
  kill: number;
  /** Chunks from its middle that belong to it. */
  chunks: number;
  /** The time of day on it (6000: noon). */
  hour?: number;
  draw(c: Canvas): void;
}

/** Every map, in the order they lie in the world. New ones go at the end. */
export const PLANS: readonly MapPlan[] = [
  { id: 'lobby', game: 'lobby', kill: 40, chunks: 5, draw: drawLobby },
  { id: 'crossfire', game: 'battle_box', kill: 58, chunks: 3, draw: drawCrossfire },
  { id: 'overgrown', game: 'battle_box', kill: 40, chunks: 3, draw: drawOvergrown },
  { id: 'sakura', game: 'battle_box', kill: 40, chunks: 3, draw: drawSakura },
  { id: 'foundry', game: 'battle_box', kill: 50, chunks: 3, draw: drawFoundry },
  { id: 'icecap', game: 'battle_box', kill: 50, chunks: 3, draw: drawIcecap },
  { id: 'sunken', game: 'battle_box', kill: 50, chunks: 3, draw: drawSunken },
];

export const planOf = (id: string): MapPlan => { const p = PLANS.find((m) => m.id === id); if (!p) throw new Error(`No map ${id}`); return p; };
export const plotFor = (id: string): number => PLANS.findIndex((m) => m.id === id);
