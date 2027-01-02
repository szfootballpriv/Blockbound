/**
 * Device-independent input state. Keyboard/mouse and touch controllers write
 * into it; the game reads it. Edge-triggered actions are queued as "presses"
 * so none are lost between frames.
 */
export type PressAction =
  | 'attack' | 'use' | 'tap' | 'pick' | 'jump' | 'inventory' | 'pause' | 'debug' | 'dropFocus' | 'drop' | 'dropAll' | 'swapHands' | 'chat' | 'command' | 'clip' | 'waypoints' | 'hunt' | 'perspective' | 'hideHud' | 'screenshot' | 'pickAll';

export class InputState {
  forward = 0;
  strafe = 0;
  jump = false;
  descend = false;
  sprint = false;
  /** Sprint is held with a Control key (Ctrl+W would close the browser tab). */
  sprintHeldWithCtrl = false;
  /** Sneak held (Shift; the touch sneak toggle). */
  sneak = false;
  /** Set by a key that toggles: they last until the next press, through menus too (vanilla ToggleKeyMapping). */
  sneakOn = false;
  sprintOn = false;
  /** The list of players is held open (Tab). */
  list = false;
  attack = false;
  use = false;
  /** Looking through a spyglass: every turn is an eighth of what it was. */
  scoped = false;
  /** Accumulated look deltas in degrees since last consumed. */
  lookYaw = 0;
  lookPitch = 0;
  hotbarSelect: number | null = null;
  /** The key to save or to load a hotbar is held with it. */
  hotbarWith: 'save' | 'load' | null = null;
  hotbarScroll = 0;
  private presses: { a: PressAction; t: number }[] = [];


  /**
   * Queue an edge-triggered action. `at` is when it happened: pass the input
   * event's timeStamp (same clock as performance.now()), so a busy main thread
   * delaying event delivery cannot stretch a double tap.
   */
  press(a: PressAction, at = performance.now()): void {
    this.presses.push({ a, t: at });
  }

  consume(a: PressAction): boolean {
    return this.consumeTime(a) !== null;
  }

  /** Is a press of `a` still to be handled? */
  waiting(a: PressAction): boolean { return this.presses.some((p) => p.a === a); }

  /**
   * Take the oldest queued press of `a` and return when it happened
   * (performance.now() at the press), or null. Double-tap detection uses the
   * press times, so slow frames cannot stretch or merge the taps.
   */
  consumeTime(a: PressAction): number | null {
    const i = this.presses.findIndex((p) => p.a === a);
    if (i < 0) return null;
    return this.presses.splice(i, 1)[0].t;
  }

  takeLook(): [number, number] {
    const k = this.scoped ? 1 / 8 : 1, r: [number, number] = [this.lookYaw * k, this.lookPitch * k];
    this.lookYaw = 0;
    this.lookPitch = 0;
    return r;
  }

  /** On coming to life, nothing is switched on (vanilla KeyMapping.resetToggleKeys). */
  resetToggles(): void { this.sneakOn = this.sprintOn = this.sneak = this.sprint = false; }

  /** Release everything (used when a menu opens or focus is lost). */
  releaseAll(): void {
    this.forward = this.strafe = 0;
    this.jump = this.descend = this.attack = this.use = false;
    this.sneak = this.sneakOn;
    this.sprint = this.sprintOn;
    this.lookYaw = this.lookPitch = 0;
    this.presses.length = 0;
    this.hotbarSelect = null;
    this.hotbarScroll = 0;
  }
}
