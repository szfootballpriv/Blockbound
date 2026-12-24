import type { Rich } from '../../commands/rich';
import type { GameServer } from '../GameServer';
import type { Being } from './beings';
import type { Commands } from './Commands';

export type Tone = 'ok' | 'bad';
/** On whose behalf a command runs, where, and looking which way (vanilla CommandSourceStack). */
export interface Source {
  readonly commands: Commands;
  /** The dimension it runs in. */
  readonly server: GameServer;
  readonly being: Being | null;
  /** Who says it, where there is nobody to be seen: `@` for a command block. */
  readonly name: string;
  readonly x: number; readonly y: number; readonly z: number;
  /** Radians, as the game has them. */
  readonly yaw: number; readonly pitch: number;
  /** Local coordinates and `facing` go from the eyes, not the feet. */
  readonly eyes: boolean;
  /** 0 everyone, 2 command blocks and those who may cheat, 3 administrators, 4 owners. */
  readonly level: number;
  /** Where its answers go. */
  readonly out: ((text: Rich, tone: Tone) => void) | null;
  /** It is not told of to other operators. */
  readonly quiet: boolean;
  /** Waiting to hear how it went (`execute store`). */
  readonly back: readonly ((ok: boolean, value: number) => void)[];
  /** The command block it comes from, by place. */
  readonly block?: string;
}
export const change = (s: Source, more: Partial<Source>): Source => ({ ...s, ...more });

const DEG = 180 / Math.PI;
/** Degrees as Java counts them (0 south, 90 west; down is above 0), and back. */
export const javaYaw = (yaw: number): number => { const d = (180 - yaw * DEG) % 360; return d >= 180 ? d - 360 : d < -180 ? d + 360 : d; };
export const javaPitch = (pitch: number): number => -pitch * DEG || 0;
export const ourYaw = (deg: number): number => { const y = (180 - deg) / DEG; return Math.atan2(Math.sin(y), Math.cos(y)); };
export const ourPitch = (deg: number): number => Math.max(-90, Math.min(90, -deg)) / DEG;
