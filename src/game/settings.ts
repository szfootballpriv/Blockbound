import type { MusicFrequency } from '../audio/MusicPlayer';
import { CLIP_LENGTHS } from '../clips/lengths';
import { readKeys, type Keys } from '../input/bindings';

/** From where one looks at the game: from the eyes, from behind, or from ahead (vanilla CameraType). */
export const VIEWS = ['first', 'back', 'front'] as const;
export type View = (typeof VIEWS)[number];

/**
 * User settings, persisted in localStorage. Everything has a sane default so
 * missing or corrupt stored values never break the game.
 */
export interface Settings {
  renderDistance: number; // chunks
  fov: number; // degrees
  sensitivity: number; // 0..1, vanilla default 0.5
  scrollSensitivity: number; // hotbar steps per click of the wheel, 0 = the wheel does nothing
  invertY: boolean;
  fancyLeaves: boolean;
  smoothLighting: boolean;
  clouds: boolean;
  viewBobbing: boolean;
  entityShadows: boolean;
  damageTilt: number; // 0 (off) to 1: how far the view tilts when hurt (vanilla damageTiltStrength)
  fovEffects: boolean;
  brightness: number; // 0 (moody) .. 1 (bright)
  fullbright: boolean; // no darkness anywhere: caves and nights look like day
  showFps: boolean;
  renderScale: number; // 0.5 .. 1
  dynamicResolution: boolean; // fewer pixels while the graphics card cannot keep up (engine/Pace.ts)
  fullscreen: boolean; // while playing; on by default on phones and tablets
  guiScale: number; // 0 = auto, 1..4
  touchControls: 'auto' | 'on' | 'off';
  touchSensitivity: number; // 0..1
  gamepadSensitivity: number; // 0..1
  touchButtonSize: number; // 0.6..1.6, scale of the touch buttons
  volume: number; // master volume 0..1
  muted: boolean;
  /** Each kind of sound by itself, 0..1 (audio/SoundEngine.ts). */
  musicVolume: number;
  effectsVolume: number; // blocks, doors, machines, explosions
  ambientVolume: number;
  weatherVolume: number;
  playerVolume: number;
  hostileVolume: number;
  friendlyVolume: number;
  uiVolume: number;
  musicFrequency: MusicFrequency;
  view: View; // from the eyes, from behind, or from ahead (vanilla cameraType)
  autoJump: boolean; // walking against a step jumps up it (vanilla autoJump, off)
  mainHand: 'right' | 'left';
  attackIndicator: 'off' | 'crosshair' | 'hotbar'; // where the strength of the next hit is shown
  subtitles: boolean; // what is heard, written at the side
  narrator: 'off' | 'all' | 'chat' | 'system'; // the browser reads out what is written
  toggleSneak: boolean; // a press starts it and another ends it; else while held (vanilla toggleCrouch). On by default on phones and tablets
  toggleSprint: boolean;
  showCoords: boolean;
  showEffectTimes: boolean; // how long each effect still lasts, under its picture
  showArmor: boolean; // what is left of the armor worn, on the left
  showCombat: boolean; // the clock after a fight with a player, where a server has one
  waypoints: 'beams' | 'signs' | 'off'; // what stands over the places one has marked
  lowFire: boolean; // flames that stay at the bottom of the view
  clips: number; // seconds of the game that can be saved as film, 0 = nothing is recorded (clips/ClipRecorder.ts)
  clipDownload: boolean; // a saved clip goes to the downloads as well as to the gallery
  recipeBook: boolean; // the recipe book is open beside the crafting grid
  recipesMakeable: boolean; // and shows only what can be made
  keys: Keys; // the keys the player has changed
}

export const DEFAULT_SETTINGS: Settings = {
  renderDistance: 8,
  fov: 70,
  sensitivity: 0.5,
  scrollSensitivity: 1,
  invertY: false,
  fancyLeaves: true,
  smoothLighting: true,
  clouds: true,
  viewBobbing: true,
  entityShadows: true,
  damageTilt: 1,
  fovEffects: true,
  brightness: 0.5,
  fullbright: false,
  recipeBook: false,
  recipesMakeable: false,
  showFps: false,
  renderScale: 1,
  dynamicResolution: true,
  fullscreen: false,
  guiScale: 0,
  touchControls: 'auto',
  touchSensitivity: 0.5,
  gamepadSensitivity: 0.5,
  touchButtonSize: 1,
  volume: 1,
  muted: false,
  musicVolume: 0.6,
  effectsVolume: 1,
  ambientVolume: 1,
  weatherVolume: 1,
  playerVolume: 1,
  hostileVolume: 1,
  friendlyVolume: 1,
  uiVolume: 1,
  musicFrequency: 'default',
  view: 'first',
  autoJump: false,
  mainHand: 'right',
  attackIndicator: 'crosshair',
  subtitles: false,
  narrator: 'off',
  toggleSneak: false,
  toggleSprint: false,
  showCoords: true,
  showEffectTimes: true,
  showArmor: true,
  showCombat: true,
  waypoints: 'beams',
  lowFire: false,
  clips: 0,
  clipDownload: false,
  keys: {},
};

export const SETTING_LIMITS = {
  renderDistance: [2, 16],
  fov: [30, 110],
  sensitivity: [0, 1],
  scrollSensitivity: [0, 3],
  brightness: [0, 1],
  damageTilt: [0, 1],
  renderScale: [0.5, 1],
  guiScale: [0, 4],
  touchSensitivity: [0, 1],
  gamepadSensitivity: [0, 1],
  touchButtonSize: [0.6, 1.6],
  volume: [0, 1],
  musicVolume: [0, 1],
  effectsVolume: [0, 1],
  ambientVolume: [0, 1],
  weatherVolume: [0, 1],
  playerVolume: [0, 1],
  hostileVolume: [0, 1],
  friendlyVolume: [0, 1],
  uiVolume: [0, 1],
} as const;

const KEY = 'blockbound.settings';
export const MOBILE_RENDER_DISTANCE = 6;

/** The defaults on this device. */
export const defaultSettings = (): Settings => ({ ...DEFAULT_SETTINGS, fullscreen: isTouchDevice(), toggleSneak: isTouchDevice() });

export function loadSettings(): Settings {
  const s = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    // First run on a phone or tablet: a lighter default view distance (the
    // player can raise it in Options; vanilla also scales this by device).
    if (!raw && isTouchDevice()) s.renderDistance = MOBILE_RENDER_DISTANCE;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
        if (parsed[k] !== undefined && typeof parsed[k] === typeof DEFAULT_SETTINGS[k]) (s as unknown as Record<string, unknown>)[k] = parsed[k];
      }
    }
  } catch { /* use defaults */ }
  s.keys = readKeys(s.keys);
  if (!(CLIP_LENGTHS as readonly number[]).includes(s.clips)) s.clips = 0;
  if (!['beams', 'signs', 'off'].includes(s.waypoints)) s.waypoints = 'beams';
  if (!VIEWS.includes(s.view)) s.view = 'first';
  if (!['right', 'left'].includes(s.mainHand)) s.mainHand = 'right';
  if (!['off', 'crosshair', 'hotbar'].includes(s.attackIndicator)) s.attackIndicator = 'crosshair';
  if (!['off', 'all', 'chat', 'system'].includes(s.narrator)) s.narrator = 'off';
  if (!['constant', 'frequent', 'default'].includes(s.musicFrequency)) s.musicFrequency = 'default';
  for (const [k, [lo, hi]] of Object.entries(SETTING_LIMITS)) {
    const key = k as keyof typeof SETTING_LIMITS;
    const v = Number(s[key]);
    s[key] = Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : DEFAULT_SETTINGS[key])) as never;
  }
  return s;
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full / disabled */ }
}

/** How far dynamic resolution had to go on this device (Pace.kept): nobody's choice, so not among the settings. */
const PACE = 'blockbound.pace';
export function keptPace(): string | null { try { return localStorage.getItem(PACE); } catch { return null; } }
export function keepPace(kept: string): void { try { localStorage.setItem(PACE, kept); } catch { /* as above */ } }

/** Vanilla mouse sensitivity curve: degrees per pixel of mouse movement. */
export function degreesPerPixel(sensitivity: number): number {
  const f = sensitivity * 0.6 + 0.2;
  return f * f * f * 8 * 0.15;
}

export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
}
