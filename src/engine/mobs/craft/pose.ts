import type { CraftDef, CraftType } from '../../../mobs/crafts';
import type { Pose } from '../model';

/** How a craft moves on the screen besides where it goes: heel, trim, helm, propeller, and the shudder of a blow. */
export interface Sway {
  prop: number; helm: number; heel: number; trim: number; speed: number; radar: number; dry: number; dive: number;
  o: { prop: number; helm: number; heel: number; trim: number; radar: number; dry: number; dive: number };
  /** Way made last tick, ahead (astern: negative). */
  was: number;
}
export const newSway = (): Sway => ({ prop: 0, helm: 0, heel: 0, trim: 0, speed: 0, radar: 0, dry: 0, dive: 0, was: 0, o: { prop: 0, helm: 0, heel: 0, trim: 0, radar: 0, dry: 0, dive: 0 } });

/** Once a tick: `ahead` is the way made along the bow, `spin` how far it turned, both this tick. */
export function tickSway(s: Sway, d: CraftDef, at: { ahead: number; spin: number; rise: number; wet: boolean; crewed: boolean }): void {
  const o = s.o;
  o.prop = s.prop; o.helm = s.helm; o.heel = s.heel; o.trim = s.trim; o.radar = s.radar; o.dry = s.dry; o.dive = s.dive;
  const part = at.ahead / d.top, gain = at.ahead - s.was;
  s.was = at.ahead;
  s.speed += (Math.abs(part) - s.speed) * 0.3;
  s.prop += at.crewed ? 0.25 + part * 1.7 : part * 0.7;
  const ease = (a: number, b: number, k: number) => a + (b - a) * k;
  s.helm = ease(s.helm, Math.max(-1, Math.min(1, at.spin / d.turn)), 0.3);
  // It leans into a turn, the more the faster; the bow comes up as it gathers way.
  s.heel = ease(s.heel, s.helm * Math.min(1, Math.abs(part)) * (d.dives ? 0.13 : d.length > 4 ? 0.07 : 0.24), 0.2);
  s.trim = ease(s.trim, at.wet && !d.dives ? Math.max(-0.05, Math.min(0.16, part * (d.length > 4 ? 0.02 : 0.075) + gain * (d.length > 4 ? 1.2 : 2.4))) : 0, 0.15);
  s.dive = ease(s.dive, Math.max(-1, Math.min(1, at.rise / (d.dives || 1))), 0.2);
  s.radar += at.crewed ? 0.12 : 0;
  s.dry = ease(s.dry, at.wet ? 0 : 1, 0.2);
}

export function poseCraft(p: Pose, type: CraftType, s: Sway, at: { a: number; age: number; id: number; hurt: number; wet: boolean; under: boolean }): void {
  const m = (k: keyof Sway['o']) => s.o[k] + (s[k] - s.o[k]) * at.a, t = at.age + at.id * 13, body = p.get('body');
  const helm = m('helm'), calm = 1 - m('dry'), big = type === 'expedition_boat' ? 0.5 : 1;
  // The swell under it: slow, and less for the heavy one.
  body.oy = Math.sin(t * 0.09) * 0.5 * calm * big;
  body.rz = m('heel') + Math.sin(t * 0.07 + 1) * 0.016 * calm * big;
  body.rx = m('trim') + Math.sin(t * 0.083) * 0.012 * calm * big;
  if (type === 'submarine') { body.rx += m('dive') * 0.17; p.get('planes').rx = m('dive') * 0.6; if (at.under) { body.oy *= 1.6; } }
  if (at.hurt > 0) body.rz += Math.sin(at.hurt * 2.4) * at.hurt * 0.012;
  p.get('prop').rz = m('prop');
  p.get('wheel').rz = helm * 1.7;
  if (type === 'motor_boat') { const e = p.get('engine'); e.ry = -helm * 0.5; e.rx = m('dry') * 0.75; }
  else p.get('rudder').ry = -helm * 0.55;
  if (type === 'expedition_boat') p.get('radar').ry = m('radar');
}
