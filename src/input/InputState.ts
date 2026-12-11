/**
 * Device-independent input state. Keyboard/mouse and touch controllers write
 * into it; the game reads it. Edge-triggered actions are queued as "presses"
 * so none are lost between frames.
 */
export type PressAction =
  | 'attack' | 'use' | 'tap' | 'pick' | 'jump' | 'inventory' | 'pause' | 'debug' | 'dropFocus';

export class InputState {
  forward = 0;
  strafe = 0;
  jump = false;
  descend = false;
  sprint = false;
  attack = false;
  use = false;
  /** Accumulated look deltas in degrees since last consumed. */
  lookYaw = 0;
  lookPitch = 0;
  hotbarSelect: number | null = null;
  hotbarScroll = 0;
  private presses: PressAction[] = [];

  press(a: PressAction): void {
    this.presses.push(a);
  }

  consume(a: PressAction): boolean {
    const i = this.presses.indexOf(a);
    if (i < 0) return false;
    this.presses.splice(i, 1);
    return true;
  }

  takeLook(): [number, number] {
    const r: [number, number] = [this.lookYaw, this.lookPitch];
    this.lookYaw = 0;
    this.lookPitch = 0;
    return r;
  }

  /** Release everything (used when a menu opens or focus is lost). */
  releaseAll(): void {
    this.forward = this.strafe = 0;
    this.jump = this.descend = this.sprint = this.attack = this.use = false;
    this.lookYaw = this.lookPitch = 0;
    this.presses.length = 0;
    this.hotbarSelect = null;
    this.hotbarScroll = 0;
  }
}
