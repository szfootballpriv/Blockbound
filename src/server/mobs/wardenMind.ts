import type { Mob } from './Mob';

/** What a warden knows and how angry it is (vanilla AngerManagement): apart from what it does (warden.ts), for what tells it of noises. */
export const ANGRY = 80, MOST_ANGER = 150, IN_PEACE = 1200, WARDEN_HEARS = 16;
export const HEARD = 35, SHOT = 10;
/** Ticks between two things it hears. */
const DEAF = 40;
type Act = 'emerge' | 'dig' | 'sniff' | 'roar' | 'boom' | null;

interface Mind {
  /** How angry it is at each, by id. */
  anger: Map<string, number>;
  /** Where the last stir came from, until it has been there. */
  at: { x: number; y: number; z: number } | null;
  deaf: number;
  /** Ticks until it has had enough of nothing. */
  peace: number;
  act: Act;
  time: number;
  lastShot: number;
  boomWait: number;
  sniffWait: number;
}
const minds = new WeakMap<Mob, Mind>();
export function mindOf(m: Mob): Mind {
  let v = minds.get(m);
  if (!v) minds.set(m, v = { anger: new Map(), at: null, deaf: 0, peace: IN_PEACE, act: null, time: 0, lastShot: -1000, boomWait: 0, sniffWait: 100 });
  return v;
}
export const isWarden = (m: Mob): boolean => m.type === 'warden';
/** Coming out of the ground or going into it: nothing reaches it then. */
export const busy = (m: Mob): boolean => { const a = mindOf(m).act; return a === 'emerge' || a === 'dig'; };
export function stir(m: Mob, act: Act): void { const v = mindOf(m); v.act = act; v.time = 0; m.setAct(act); }

export function anger(m: Mob, who: string, by: number): number {
  const v = mindOf(m), n = Math.min(MOST_ANGER, (v.anger.get(who) ?? 0) + by);
  v.anger.set(who, n);
  return n;
}
/** It heard something (vanilla Warden.VibrationUser.onReceiveVibration). `who`: their id, if it was somebody. */
export function perceives(m: Mob, at: { x: number; y: number; z: number }, who: string | null, shot: boolean): void {
  if (busy(m)) return;
  const v = mindOf(m);
  v.deaf = DEAF; v.peace = IN_PEACE; v.sniffWait = Math.max(v.sniffWait, 100);
  if (shot) {
    // What was shot comes down somewhere else; only a second one soon after gives them away.
    const again = m.age - v.lastShot < 100;
    v.lastShot = m.age;
    if (who && again) anger(m, who, SHOT);
  } else if (who) anger(m, who, HEARD);
  v.at = { ...at };
}

