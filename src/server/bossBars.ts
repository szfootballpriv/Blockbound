import type { BossBar } from '../game/protocol';
import type { GameServer } from './GameServer';
import type { Mob } from './mobs/Mob';
import { CHARGE_TICKS } from './mobs/wither';

/** From how far a boss shows its bar (vanilla: from as far as one is told of it at all). */
const SEEN = 128;

/** The bars of the bosses that are about, but for the dragon, whose fight tells of hers itself (see dragonFight.ts). */
export class BossBars {
  /** What each player was told last, by boss. */
  private readonly told = new Map<string, Map<number, string>>();
  constructor(private s: GameServer) {}

  tick(): void {
    const bosses: Mob[] = [];
    for (const m of this.s.mobs.mobs.values()) if (m.wither && m.alive) bosses.push(m);
    if (!bosses.length && !this.told.size) return;
    for (const p of this.s.players.values()) {
      const known = this.told.get(p.id) ?? new Map<number, string>(), now = new Set<number>();
      for (const m of bosses) {
        if (Math.abs(m.x - p.x) > SEEN || Math.abs(m.z - p.z) > SEEN) continue;
        now.add(m.id);
        const bar = this.bar(m), say = JSON.stringify(bar);
        if (known.get(m.id) !== say) { known.set(m.id, say); p.send({ t: 'boss', id: `mob:${m.id}`, bar }); }
      }
      for (const id of known.keys()) if (!now.has(id)) { known.delete(id); p.send({ t: 'boss', id: `mob:${id}`, bar: null }); }
      if (known.size) this.told.set(p.id, known); else this.told.delete(p.id);
    }
  }

  private bar(m: Mob): BossBar {
    const share = m.wither!.charge > 0 ? 1 - m.wither!.charge / CHARGE_TICKS : m.health / m.maxHealth;
    return { name: m.customName ?? m.displayName, health: Math.max(0, Math.round(share * 200) / 200), colour: 'purple', dark: true };
  }
  /** A new client, or one that comes back, knows nothing yet. */
  forget(id: string): void { this.told.delete(id); }
}
