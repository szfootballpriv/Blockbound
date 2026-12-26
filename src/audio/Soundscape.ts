import type { SoundEngine } from './SoundEngine';
import { hasSound } from './SoundEngine';
import type { SoundName } from './names';

/** What the ears are in, once a tick. */
export interface Surroundings {
  x: number; y: number; z: number;
  /** Short name of the biome at the head, and whether this is the Nether. */
  biome: string; nether: boolean; end?: boolean;
  underwater: boolean;
  /** How hard it rains here, 0 to 1, and how much open sky there is over the head, 0 to 1. */
  rain: number; sky: number;
  /** Light at a spot, 0 to 15 each. */
  light(x: number, y: number, z: number): { sky: number; block: number };
  solid(x: number, y: number, z: number): boolean;
  /** What stands about: in the Nether counted from the blocks around, in the Overworld as the server says. */
  masonry: Hall | null;
}

/** Places with an air of their own. */
export type Hall = 'nether_fortress' | 'bastion_remnant' | 'ancient_city' | 'trial_chambers' | 'stronghold' | 'monument' | 'mansion' | 'temple' | 'mineshaft' | 'end_city';
/** The air of a structure of the land, by its name; the others sound like the land they stand in. */
export const HALLS: Record<string, Hall> = {
  ancient_city: 'ancient_city', trial_chambers: 'trial_chambers', stronghold: 'stronghold', ocean_monument: 'monument',
  mansion: 'mansion', desert_pyramid: 'temple', jungle_temple: 'temple', old_vault: 'temple', mineshaft: 'mineshaft', end_city: 'end_city',
};
/** What is heard now and then in some of them: how likely in a tick, and from how far. */
const STIRS: Partial<Record<Hall, [SoundName, number, number]>> = {
  ancient_city: ['ambient.ancient_city.additions', 0.004, 14], trial_chambers: ['ambient.trial_chambers.additions', 0.004, 12], mineshaft: ['ambient.mineshaft.additions', 0.003, 12],
};
const NETHER = ['nether_wastes', 'crimson_forest', 'warped_forest', 'soul_sand_valley', 'basalt_deltas'] as const;
/** vanilla AmbientMoodSettings.LEGACY_CAVE_SETTINGS and the Nether's: how long the dark takes to make itself heard. */
const MOOD_TICKS = 6000, MOOD_REACH = 8;
/** vanilla AmbientAdditionsSettings: 0.0111 a tick. */
const ADDITION_CHANCE = 0.0111;

/**
 * The air itself: the hum of each part of the Nether and what stirs in it,
 * the voice of dark places (vanilla BiomeAmbientSoundsHandler), the sea
 * about the ears (UnderwaterAmbientSoundHandler) and the rain.
 */
export class Soundscape {
  /** 0 to 1: how long it has been dark around (vanilla moodiness). */
  mood = 0;
  private under = false;
  private depth = 0;
  constructor(private sound: SoundEngine, private rand: () => number = Math.random) {}

  /** One tick somewhere. */
  tick(s: Surroundings): void {
    const snd = this.sound, biome = s.nether ? NETHER.find((n) => n === s.biome) ?? 'nether_wastes' : s.end ? 'the_end' : null;
    snd.setLoop('biome', biome && `ambient.${biome}.loop`, s.underwater ? 0.35 : 1, 2.5);
    // (An old mine has no hum of its own: only what creaks in it.)
    snd.setLoop('masonry', s.masonry && s.masonry !== 'mineshaft' ? `ambient.${s.masonry}.loop` : null, 0.8, 3);
    const stir = s.masonry && STIRS[s.masonry];
    if (stir && this.rand() < stir[1]) this.about(s, stir[0], 0.8, stir[2]);
    if (biome && this.rand() < (s.end ? ADDITION_CHANCE / 4 : ADDITION_CHANCE)) this.about(s, `ambient.${biome}.additions`, 1, 9);
    this.dark(s, biome);
    this.sea(s);
    this.weather(s);
  }

  /** Nobody hears anything any more. */
  hush(): void {
    for (const k of ['biome', 'masonry', 'sea', 'rain', 'roof']) this.sound.setLoop(k, null, 0, 0.6);
    this.under = false;
  }

  /** A sound from somewhere about. */
  private about(s: Surroundings, name: SoundName, volume: number, far: number): void {
    if (!hasSound(name)) return;
    const a = this.rand() * Math.PI * 2, d = 2 + this.rand() * (far - 2);
    this.sound.play(name, { x: s.x + Math.cos(a) * d, y: s.y + (this.rand() - 0.3) * 4, z: s.z + Math.sin(a) * d, volume: volume * 1.4, pitch: 0.95 + this.rand() * 0.1 });
  }

  /** vanilla: one spot a tick within 8 blocks is looked at; the darker it is the sooner something is heard from there. */
  private dark(s: Surroundings, biome: (typeof NETHER)[number] | 'the_end' | null): void {
    const at = (v: number) => Math.floor(v - MOOD_REACH + this.rand() * (MOOD_REACH * 2 + 1));
    const x = at(s.x), y = at(s.y), z = at(s.z), l = s.light(x, y, z);
    if (l.sky > 0) this.mood -= l.sky / 15 * 0.001; else this.mood -= (l.block - 1) / MOOD_TICKS;
    if (this.mood >= 1) {
      const dx = x + 0.5 - s.x, dy = y + 0.5 - s.y, dz = z + 0.5 - s.z, d = Math.hypot(dx, dy, dz) || 1, f = (d + 2) / d;
      const name: SoundName = biome ? `ambient.${biome}.mood` : 'ambient.cave';
      this.sound.play(name, { x: s.x + dx * f, y: s.y + dy * f, z: s.z + dz * f, volume: 0.9 });
      this.mood = 0;
    } else this.mood = Math.max(0, this.mood);
  }

  private sea(s: Surroundings): void {
    if (s.underwater !== this.under) {
      this.under = s.underwater;
      this.depth = 0;
      this.sound.play(s.underwater ? 'ambient.underwater.enter' : 'ambient.underwater.exit', { volume: 0.5 });
    }
    this.sound.setLoop('sea', s.underwater ? 'ambient.underwater.loop' : null, 0.7, s.underwater ? 2 : 0.5);
    // vanilla: 1 in 100 a tick, 1 in 1000 and 1 in 10000 for the rarer ones.
    if (s.underwater && ++this.depth > 60 && this.rand() < 0.0085) this.sound.play('ambient.underwater.additions', { volume: 0.6, pitch: 0.9 + this.rand() * 0.2 });
  }

  /** Out in it, the rain itself; under a roof, the drumming overhead, fainter the farther in. */
  private weather(s: Surroundings): void {
    const open = Math.max(0, Math.min(1, (s.sky - 0.75) * 4)), near = Math.max(0, Math.min(1, (s.sky - 0.15) / 0.6));
    const wet = s.underwater ? 0.25 : 1;
    this.sound.setLoop('rain', s.rain > 0.05 ? 'weather.rain' : null, s.rain * (0.12 + 0.88 * open) * near * 0.55 * wet, 0.8);
    this.sound.setLoop('roof', s.rain > 0.05 && !s.underwater ? 'weather.rain.above' : null, s.rain * (1 - open) * near * 0.5, 0.8);
  }
}
