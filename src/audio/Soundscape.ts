import type { SoundEngine } from './SoundEngine';
import { hasSound } from './SoundEngine';
import type { SoundName } from './names';

/** What the ears are in, once a tick. */
export interface Surroundings {
  x: number; y: number; z: number;
  /** Short name of the biome at the head, and whether this is the Nether. */
  biome: string; nether: boolean;
  underwater: boolean;
  /** How hard it rains here, 0 to 1, and how much open sky there is over the head, 0 to 1. */
  rain: number; sky: number;
  /** Light at a spot, 0 to 15 each. */
  light(x: number, y: number, z: number): { sky: number; block: number };
  solid(x: number, y: number, z: number): boolean;
  /** What stands about: 'fortress', 'bastion' or neither, counted from the blocks around. */
  masonry: 'nether_fortress' | 'bastion_remnant' | null;
}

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
    const snd = this.sound, biome = s.nether ? NETHER.find((n) => n === s.biome) ?? 'nether_wastes' : null;
    snd.setLoop('biome', biome && `ambient.${biome}.loop`, s.underwater ? 0.35 : 1, 2.5);
    snd.setLoop('masonry', s.masonry && `ambient.${s.masonry}.loop`, 0.8, 3);
    if (biome && this.rand() < ADDITION_CHANCE) this.about(s, `ambient.${biome}.additions`, 1, 9);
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
  private dark(s: Surroundings, biome: (typeof NETHER)[number] | null): void {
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
