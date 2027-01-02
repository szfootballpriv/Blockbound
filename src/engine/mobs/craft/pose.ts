import { boatOf, type CraftDef, type CraftType } from '../../../mobs/crafts';
import type { Pose } from '../model';

/** How a craft moves on the screen besides where it goes: heel, trim, helm, propeller, and the shudder of a blow. */
export interface Sway {
  prop: number; helm: number; heel: number; trim: number; speed: number; radar: number; dry: number; dive: number;
  o: { prop: number; helm: number; heel: number; trim: number; radar: number; dry: number; dive: number };
  /** Way made last tick, ahead (astern: negative). */
  was: number;
  /** How far each oar has come round, left and right, and a tick ago. */
  oar: [number, number]; oOar: [number, number];
}
export const newSway = (): Sway => ({ prop: 0, helm: 0, heel: 0, trim: 0, speed: 0, radar: 0, dry: 0, dive: 0, was: 0, oar: [0, 0], oOar: [0, 0], o: { prop: 0, helm: 0, heel: 0, trim: 0, radar: 0, dry: 0, dive: 0 } });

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

/** A tick of the oars (vanilla AbstractBoat.tick): an eighth of half a turn while they move, and back to rest. `stroke`: one of them goes into the water. */
export function tickOars(s: Sway, oars: number, stroke: (side: 0 | 1) => void): void {
  for (const i of [0, 1] as const) {
    s.oOar[i] = s.oar[i];
    if (!(oars >> i & 1)) { s.oar[i] = s.oOar[i] = 0; continue; }
    const at = s.oar[i] % (Math.PI * 2);
    if (at <= Math.PI / 4 && at + Math.PI / 8 >= Math.PI / 4) stroke(i);
    s.oar[i] += Math.PI / 8;
  }
}

/** vanilla AbstractBoatModel.animatePaddle and AbstractBoatRenderer: how the oars lie, and the shudder of a blow. */
function poseRowed(p: Pose, s: Sway, at: { a: number; hurt: number; hull?: number; way?: number }): void {
  const body = p.get('body');
  if (at.hurt > 0) body.rz = Math.sin(at.hurt) * at.hurt * Math.min(40, at.hull ?? 12) / 10 * (at.way ?? 1) * Math.PI / 180;
  for (const i of [0, 1] as const) {
    const f = s.oOar[i] + (s.oar[i] - s.oOar[i]) * at.a, e = p.get(i ? 'right' : 'left'), out = i ? 1 : -1;
    const dip = Math.PI / 3 - (Math.PI / 3 - Math.PI / 12) * (Math.sin(-f) + 1) / 2, sweep = -Math.PI / 4 + Math.PI / 2 * (Math.sin(-f + 1) + 1) / 2;
    e.rz = -out * dip;
    e.ry = out * sweep;
  }
}

export function poseCraft(p: Pose, type: CraftType, s: Sway, at: { a: number; age: number; id: number; hurt: number; wet: boolean; under: boolean }): void {
  if (boatOf(type)) { poseRowed(p, s, at); return; }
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
