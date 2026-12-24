import type { SoundCategory } from './SoundEngine';

/** Kinds of sounds as Java's commands name them, and which slider of ours each belongs to. */
export const SOURCES: Record<string, SoundCategory> = {
  master: 'effects', music: 'effects', record: 'effects', weather: 'weather', block: 'effects', hostile: 'hostile', neutral: 'friendly', player: 'player', ambient: 'ambient', voice: 'effects', ui: 'ui',
};
