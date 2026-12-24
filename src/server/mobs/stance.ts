import { familyOf } from '../../mobs/defs';
import type { Mob } from './Mob';

/** Ticks to kneel and to get back up (vanilla SITDOWN_DURATION_TICKS and STANDUP_DURATION_TICKS). */
export const KNEEL_TICKS = 40;
export const RISE_TICKS = 52;

export function kneelTo(m: Mob, down: boolean): void {
  if (m.sitting === down || (m.kneel > 0 && m.kneel < 1)) return;
  m.sitting = down;
  m.poseSince = m.age;
  m.stopNavigation();
}

/** Pain, or a sudden pool of water, has it on its feet at once (vanilla standUpInstantly). */
export function standAtOnce(m: Mob): void {
  if (!m.sitting && m.kneel === 0) return;
  m.sitting = false;
  m.kneel = 0;
  m.poseSince = m.age;
}

/** Kneeling and getting up, and catching its breath. */
export function tickGait(m: Mob): void {
  m.kneel = m.sitting ? Math.min(1, m.kneel + 1 / KNEEL_TICKS) : Math.max(0, m.kneel - 1 / RISE_TICKS);
  if (m.sitting && m.inWater) standAtOnce(m);
  if (m.dashWait > 0) {
    m.dashWait--;
    // Clients count along; they need only the start and the end.
    if (m.dashWait === 0) m.extraVersion++;
  }
}

/** Rear up on its hind legs for a second (vanilla standIfPossible); `slide`: it was told to jump and keeps going. */
export function rear(m: Mob, slide = false): void {
  if (m.baby || !m.alive || familyOf(m.type) !== 'horse') return;
  if (slide) m.rearSlide = true;
  if (m.standing) return;
  m.eating = false;
  m.standing = true;
  m.rearTime = 1;
}

/** Up on its hind legs, and down again. */
export function tickRear(m: Mob): void {
  if (m.standing) {
    if (m.rearTime > 0 && ++m.rearTime > 20) { m.standing = false; m.rearTime = 0; }
    m.rear = Math.min(1, m.rear + (1 - m.rear) * 0.4 + 0.05);
  } else {
    m.rearSlide = false;
    m.rear = Math.max(0, m.rear + (0.8 * m.rear ** 3 - m.rear) * 0.6 - 0.05);
  }
}
