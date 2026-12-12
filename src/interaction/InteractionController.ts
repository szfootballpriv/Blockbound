import { isWater } from '../world/blocks';
import { raycast, type RayHit } from './raycast';
import { breakTicks, reachFor } from './breaking';
import type { ClientMessage, GameMode } from '../game/protocol';
import type { InputState } from '../input/InputState';
import type { World } from '../world/World';
import type { InventorySnapshot } from '../inventory/Inventory';
import { getItem } from '../inventory/items';

export interface InteractionContext {
  world: World;
  send(msg: ClientMessage): void;
  mode(): GameMode;
  onGround(): boolean;
  inWater(): boolean;
  inventory(): InventorySnapshot;
}

const BREAK_DELAY = 5; // ticks between consecutive breaks while holding
const PLACE_DELAY = 4; // ticks between repeated placements while holding

/**
 * Client side of block interaction: keeps the crosshair target, accumulates
 * survival breaking progress and turns input into protocol messages. The
 * server re-validates everything it receives.
 */
export class InteractionController {
  target: RayHit | null = null;
  breaking: { x: number; y: number; z: number; progress: number } | null = null;
  private attackCooldown = 0;
  private useCooldown = 0;

  constructor(private ctx: InteractionContext) {}

  private lastRay: [number, number, number, number, number, number] | null = null;

  updateTarget(ex: number, ey: number, ez: number, dx: number, dy: number, dz: number): void {
    this.lastRay = [ex, ey, ez, dx, dy, dz];
    this.target = raycast(this.ctx.world, ex, ey, ez, dx, dy, dz, reachFor(this.ctx.mode()));
  }

  /** Crack overlay stage 0-9, or -1. */
  crackStage(): number {
    const b = this.breaking;
    if (!b || b.progress <= 0) return -1;
    return Math.min(9, Math.floor(b.progress * 10));
  }

  private selectedPlacesBlock(): boolean {
    const inv = this.ctx.inventory();
    const s = inv.slots[inv.selected];
    return !!s && (getItem(s.item)?.block ?? null) !== null;
  }

  /** Edge-triggered actions, handled every frame for minimum latency. */
  frame(input: InputState): void {
    if (input.consume('pick') && this.target) {
      const t = this.target;
      this.ctx.send({ t: 'pickBlock', x: t.x, y: t.y, z: t.z });
    }
    if (input.consume('tap')) {
      if (this.selectedPlacesBlock()) this.use();
      else this.attackPress();
    }
    if (input.consume('attack')) this.attackPress();
    if (input.consume('use')) this.use();
  }

  private attackPress(): void {
    const t = this.target;
    if (!t) return;
    const ticks = breakTicks(t.block, this.ctx.mode(), this.ctx.onGround(), this.ctx.inWater());
    if (ticks === 0) {
      this.ctx.send({ t: 'breakBlock', x: t.x, y: t.y, z: t.z });
      this.attackCooldown = BREAK_DELAY;
      this.breaking = null;
    } else if (!this.breaking || this.breaking.x !== t.x || this.breaking.y !== t.y || this.breaking.z !== t.z) {
      this.breaking = { x: t.x, y: t.y, z: t.z, progress: 0 };
      this.ctx.send({ t: 'startBreak', x: t.x, y: t.y, z: t.z });
    }
  }

  private use(): void {
    let t = this.target;
    this.useCooldown = PLACE_DELAY;
    // Lily pads target the water surface (vanilla uses a fluid-aware ray for them).
    const inv = this.ctx.inventory();
    const held = inv.slots[inv.selected];
    if (held?.item === 'blockbound:lily_pad' && this.lastRay) {
      const [ex, ey, ez, dx, dy, dz] = this.lastRay;
      const w = raycast(this.ctx.world, ex, ey, ez, dx, dy, dz, reachFor(this.ctx.mode()), true);
      if (w && isWater(w.block) && (!t || w.distance < t.distance)) t = w;
    }
    if (!t) return;
    this.ctx.send({ t: 'placeBlock', x: t.x, y: t.y, z: t.z, face: t.face });
  }

  /** Held actions, advanced at 20 ticks per second. */
  tick(input: InputState): void {
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (input.attack) {
      const t = this.target;
      if (!t) {
        if (this.breaking) { this.ctx.send({ t: 'abortBreak' }); this.breaking = null; }
      } else if (this.attackCooldown === 0) {
        const ticks = breakTicks(t.block, this.ctx.mode(), this.ctx.onGround(), this.ctx.inWater());
        if (!Number.isFinite(ticks)) {
          this.breaking = null;
        } else if (ticks === 0) {
          this.ctx.send({ t: 'breakBlock', x: t.x, y: t.y, z: t.z });
          this.attackCooldown = BREAK_DELAY;
          this.breaking = null;
        } else {
          const b = this.breaking;
          if (!b || b.x !== t.x || b.y !== t.y || b.z !== t.z) {
            this.breaking = { x: t.x, y: t.y, z: t.z, progress: 0 };
            this.ctx.send({ t: 'startBreak', x: t.x, y: t.y, z: t.z });
          }
          this.breaking!.progress += 1 / ticks;
          if (this.breaking!.progress >= 1) {
            this.ctx.send({ t: 'breakBlock', x: t.x, y: t.y, z: t.z });
            this.breaking = null;
            this.attackCooldown = BREAK_DELAY;
          }
        }
      }
    } else if (this.breaking) {
      this.ctx.send({ t: 'abortBreak' });
      this.breaking = null;
    }
    if (input.use) {
      if (this.useCooldown > 0) this.useCooldown--;
      if (this.useCooldown === 0) this.use();
    } else this.useCooldown = 0;
  }

  reset(): void {
    this.breaking = null;
    this.attackCooldown = 0;
    this.useCooldown = 0;
  }
}
