import type { EffectId } from '../inventory/items';
import type { StatsSnapshot } from './protocol';

export interface ActiveEffect { id: EffectId; duration: number; amplifier: number }

/**
 * The local player's status effects. The server says when one comes, goes
 * or changes; in between the client counts the ticks down by itself.
 */
export class ActiveEffects {
  private list: ActiveEffect[] = [];
  private version = -1;

  /** Something changed when this says so. */
  sync(stats: StatsSnapshot): boolean {
    if (stats.effectsVersion === undefined || stats.effectsVersion === this.version) return false;
    this.version = stats.effectsVersion;
    this.list = (stats.active ?? []).map((e) => ({ ...e }));
    return true;
  }

  tick(): void { for (const e of this.list) if (e.duration > 0) e.duration--; }

  get all(): readonly ActiveEffect[] { return this.list; }
  get(id: EffectId): ActiveEffect | undefined { return this.list.find((e) => e.id === id); }
  /** Levels of an effect (0: none). */
  level(id: EffectId): number { const e = this.get(id); return e ? e.amplifier + 1 : 0; }

  /** How much Night Vision lights things up, 0 to 1: it flickers in its last ten seconds (vanilla GameRenderer.getNightVisionScale). */
  nightVision(a: number): number {
    const e = this.get('night_vision');
    if (!e) return 0;
    return e.duration < 0 || e.duration > 200 ? 1 : 0.7 + Math.sin((e.duration - a) * Math.PI * 0.2) * 0.3;
  }

  /** How far Blindness has closed in, 0 to 1: it lifts in its last second (vanilla BlindnessFogEnvironment). */
  blindness(a: number): number {
    const e = this.get('blindness');
    return !e ? 0 : e.duration < 0 ? 1 : Math.max(0, Math.min(1, (e.duration - a) / 20));
  }
}
