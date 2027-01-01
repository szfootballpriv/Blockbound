import type { GameId } from '../games';
import type { Canvas } from './Canvas';
import { drawLobby } from './lobby';
import { drawCrossfire, drawOvergrown } from './battleBox';
import { drawIceGarden } from './tagPalace';
import { drawHarbour } from './tagHarbour';
import { drawLanternStreet } from './tagStreet';
import { drawCanopy } from './tagJungle';
import { drawObelisks } from './tagDesert';
import { drawRooftops } from './tagTown';
import { drawBlossom, drawCastaway, drawCopperworks, drawFrostfall, drawGlowcap, drawKingdom } from './skyBattle';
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
  { id: 'rooftops', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawRooftops },
  { id: 'canopy', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawCanopy },
  { id: 'ice_garden', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawIceGarden },
  { id: 'obelisks', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawObelisks },
  { id: 'harbour', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawHarbour },
  { id: 'lantern_street', game: 'parkour_tag', kill: 52, chunks: 5, hour: 13000, draw: drawLanternStreet },
  { id: 'blossom', game: 'sky_battle', kill: 44, chunks: 5, draw: drawBlossom },
  { id: 'copperworks', game: 'sky_battle', kill: 44, chunks: 5, hour: 11200, draw: drawCopperworks },
  { id: 'frostfall', game: 'sky_battle', kill: 44, chunks: 5, draw: drawFrostfall },
  { id: 'castaway', game: 'sky_battle', kill: 44, chunks: 5, draw: drawCastaway },
  { id: 'kingdom', game: 'sky_battle', kill: 44, chunks: 5, hour: 3000, draw: drawKingdom },
  { id: 'glowcap', game: 'sky_battle', kill: 44, chunks: 5, hour: 14200, draw: drawGlowcap },
];

export const planOf = (id: string): MapPlan => { const p = PLANS.find((m) => m.id === id); if (!p) throw new Error(`No map ${id}`); return p; };
export const plotFor = (id: string): number => PLANS.findIndex((m) => m.id === id);
