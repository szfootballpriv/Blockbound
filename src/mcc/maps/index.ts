import type { GameId } from '../games';
import type { Canvas } from './Canvas';
import { drawLobby } from './lobby';
import { drawCrossfire, drawFoundry, drawOvergrown } from './boxHigh';
import { drawIceGarden } from './tagPalace';
import { drawHarbour } from './tagHarbour';
import { drawLanternStreet } from './tagStreet';
import { drawCanopy } from './tagJungle';
import { drawObelisks } from './tagDesert';
import { drawRooftops } from './tagTown';
import { drawCrossroads } from './landA';
import { drawHarvest } from './landB';
import { drawDowntown } from './landC';
import { drawBonefield, drawFrostpeak } from './landD';
import { drawBlossom, drawCopperworks, drawFrostfall } from './skyA';
import { drawCastaway, drawGlowcap, drawKingdom } from './skyB';
import { drawCliffs, drawGlacier, drawSiege, drawTreetops } from './raceA';
import { drawRainbow, drawSevenWalls, drawSpan, drawWell } from './raceB';
import { drawAscent, drawDepths, drawFunfair, drawPlayroom } from './wayCourses';
import { drawIcecap, drawSakura, drawSunken } from './boxLow';
import { drawArcade, drawCoralLagoon, drawMagmaHeart } from './holeA';
import { drawMoonTemple, drawOrbit, drawSugarRush } from './holeB';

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
  { id: 'crossfire', game: 'battle_box', kill: 48, chunks: 4, draw: drawCrossfire },
  { id: 'overgrown', game: 'battle_box', kill: 48, chunks: 4, draw: drawOvergrown },
  { id: 'sakura', game: 'battle_box', kill: 48, chunks: 4, draw: drawSakura },
  { id: 'foundry', game: 'battle_box', kill: 48, chunks: 4, draw: drawFoundry },
  { id: 'icecap', game: 'battle_box', kill: 48, chunks: 4, draw: drawIcecap },
  { id: 'sunken', game: 'battle_box', kill: 48, chunks: 4, draw: drawSunken },
  { id: 'rooftops', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawRooftops },
  { id: 'canopy', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawCanopy },
  { id: 'ice_garden', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawIceGarden },
  { id: 'obelisks', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawObelisks },
  { id: 'harbour', game: 'parkour_tag', kill: 52, chunks: 5, draw: drawHarbour },
  { id: 'lantern_street', game: 'parkour_tag', kill: 52, chunks: 5, hour: 13000, draw: drawLanternStreet },
  { id: 'blossom', game: 'sky_battle', kill: 40, chunks: 5, draw: drawBlossom },
  { id: 'copperworks', game: 'sky_battle', kill: 40, chunks: 5, hour: 11200, draw: drawCopperworks },
  { id: 'frostfall', game: 'sky_battle', kill: 40, chunks: 5, draw: drawFrostfall },
  { id: 'castaway', game: 'sky_battle', kill: 40, chunks: 5, draw: drawCastaway },
  { id: 'kingdom', game: 'sky_battle', kill: 40, chunks: 5, hour: 3000, draw: drawKingdom },
  { id: 'glowcap', game: 'sky_battle', kill: 40, chunks: 5, hour: 14200, draw: drawGlowcap },
  { id: 'ascent', game: 'parkour_warrior', kill: 30, chunks: 5, hour: 2500, draw: drawAscent },
  { id: 'depths', game: 'parkour_warrior', kill: 30, chunks: 5, draw: drawDepths },
  { id: 'playroom', game: 'parkour_warrior', kill: 30, chunks: 5, draw: drawPlayroom },
  { id: 'funfair', game: 'parkour_warrior', kill: 30, chunks: 5, hour: 12900, draw: drawFunfair },
  { id: 'cliffs', game: 'tgttos', kill: 57, chunks: 5, hour: 9500, draw: drawCliffs },
  { id: 'treetops', game: 'tgttos', kill: 52, chunks: 5, hour: 4200, draw: drawTreetops },
  { id: 'glacier', game: 'tgttos', kill: 50, chunks: 5, draw: drawGlacier },
  { id: 'siege', game: 'tgttos', kill: 50, chunks: 5, hour: 7500, draw: drawSiege },
  { id: 'span', game: 'tgttos', kill: 42, chunks: 5, hour: 11600, draw: drawSpan },
  { id: 'rainbow', game: 'tgttos', kill: 74, chunks: 5, hour: 6000, draw: drawRainbow },
  { id: 'well', game: 'tgttos', kill: 34, chunks: 5, hour: 8000, draw: drawWell },
  { id: 'walls', game: 'tgttos', kill: 52, chunks: 5, hour: 5000, draw: drawSevenWalls },
  { id: 'crossroads', game: 'survival_games', kill: 44, chunks: 5, hour: 4000, draw: drawCrossroads },
  { id: 'harvest', game: 'survival_games', kill: 44, chunks: 5, hour: 9800, draw: drawHarvest },
  { id: 'downtown', game: 'survival_games', kill: 44, chunks: 5, hour: 12300, draw: drawDowntown },
  { id: 'frostpeak', game: 'survival_games', kill: 44, chunks: 5, hour: 1500, draw: drawFrostpeak },
  { id: 'bonefield', game: 'survival_games', kill: 44, chunks: 5, hour: 8200, draw: drawBonefield },
  { id: 'arcade', game: 'hole_in_the_wall', kill: 62, chunks: 5, hour: 15500, draw: drawArcade },
  { id: 'magma_heart', game: 'hole_in_the_wall', kill: 68, chunks: 5, hour: 12400, draw: drawMagmaHeart },
  { id: 'coral_lagoon', game: 'hole_in_the_wall', kill: 72, chunks: 5, hour: 5200, draw: drawCoralLagoon },
  { id: 'moon_temple', game: 'hole_in_the_wall', kill: 69, chunks: 5, hour: 14400, draw: drawMoonTemple },
  { id: 'sugar_rush', game: 'hole_in_the_wall', kill: 66, chunks: 5, hour: 7000, draw: drawSugarRush },
  { id: 'orbit', game: 'hole_in_the_wall', kill: 54, chunks: 5, hour: 18000, draw: drawOrbit },
];

export const planOf = (id: string): MapPlan => { const p = PLANS.find((m) => m.id === id); if (!p) throw new Error(`No map ${id}`); return p; };
export const plotFor = (id: string): number => PLANS.findIndex((m) => m.id === id);
