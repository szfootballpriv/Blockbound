import type { ClientMessage } from '../game/protocol';
import { newCraft, tickCraft, type CraftEnv } from '../server/mobs/craft';
import { Mob, type MountData } from '../server/mobs/Mob';
import { isCraft, led, RIDE_NUMBERS, setRideState, takeInput, tickPose, type ReinInput } from '../server/mobs/reins';
import type { MobType } from '../mobs/defs';
import type { World } from '../world/World';

type Ride = Extract<ClientMessage, { t: 'ride' }>;
/** With so many ticks unanswered the line is dead: the mount waits. */
const MOST = 60;
/** Further off than this it is put right at once; else it slides there, this much of the way a tick. */
const JUMP = 3, SLIDE = 0.15;
const turned = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const GEAR = { item: 'blockbound:saddle', count: 1 };

/**
 * The mount one steers on a server far away, moved at once on this page by
 * the server's own rules. The server does the same when the keys reach it,
 * and says where that led: from there, what it has not seen yet is done
 * again, and should the two differ the mount slides over to the truth.
 */
export class Saddle {
  private m: Mob | null = null;
  private sent: ReinInput[] = [];
  private n = 0;
  /** What is shown, less what is worked out. */
  private off = { x: 0, y: 0, z: 0, yaw: 0 };
  /** What the hull ran down, which the server is yet to say. */
  private cleared = new Map<string, { into: number; n: number }>();
  /** How far the last word of the server was from what was shown (for the tests). */
  lastSlip = 0;

  constructor(readonly id: number, private type: MobType, private world: () => World) {}

  /** The keys of this tick are on their way: the mount does them now. */
  send(m: Ride): Ride {
    const out = { ...m, n: ++this.n };
    this.sent.push({ n: out.n, forward: m.forward, strafe: m.strafe, yaw: m.yaw, pitch: m.pitch, sprint: m.sprint, jump: m.jump, down: m.down, ...(m.leap !== undefined ? { leap: m.leap } : {}) });
    if (this.sent.length > MOST * 2) this.sent.shift();
    if (this.m && this.sent.length <= MOST) this.step(this.sent[this.sent.length - 1]);
    const o = this.off;
    for (const k of ['x', 'y', 'z', 'yaw'] as const) o[k] = Math.abs(o[k]) < 1e-4 ? 0 : o[k] * (1 - SLIDE);
    return out;
  }

  /** What the server says of it. */
  truth(n: number, s: number[] | undefined): void {
    while (this.sent.length && this.sent[0].n! <= n) this.sent.shift();
    for (const [k, c] of this.cleared) if (c.n < n) this.cleared.delete(k);
    if (!s || s.length !== RIDE_NUMBERS) { this.m = null; return; }
    const was = this.m && this.shown();
    this.m ??= this.make(s);
    setRideState(this.m, s);
    for (const i of this.sent.slice(0, MOST)) this.step(i);
    const m = this.m, o = this.off;
    if (!was) { o.x = o.y = o.z = o.yaw = 0; return; }
    o.x = was.x - m.x; o.y = was.y - m.y; o.z = was.z - m.z; o.yaw = turned(was.yaw - m.yaw);
    this.lastSlip = Math.hypot(o.x, o.y, o.z);
    if (this.lastSlip > JUMP) o.x = o.y = o.z = o.yaw = 0;
  }

  /** Where it is shown now, or null while the server alone knows. */
  shown(): { x: number; y: number; z: number; yaw: number; headYaw: number; pitch: number } | null {
    const m = this.m, o = this.off;
    return m && { x: m.x + o.x, y: m.y + o.y, z: m.z + o.z, yaw: m.yaw + o.yaw, headYaw: m.headYaw + o.yaw, pitch: m.pitch };
  }

  private make(s: number[]): Mob {
    const m = new Mob(this.id, this.type, s[1], s[2], s[3]);
    if (isCraft(this.type)) m.craft = newCraft(this.type);
    else m.steed = { temper: 0, health: 20, speed: 0, jump: 0, saddle: GEAR, body: GEAR, strength: 0, chest: null, version: 0 } satisfies MountData;
    m.riders.push('');
    return m;
  }

  private step(i: ReinInput): void {
    const m = this.m!;
    takeInput(m, i);
    if (!led(m)) return;
    if (m.craft) tickCraft(m, this.env(i.n!));
    else { tickPose(m); m.travel(this.world()); }
  }

  /** The world as it is once what the hull has run down is gone. */
  private env(n: number): CraftEnv {
    const { cleared } = this, w = this.world();
    const world: World = cleared.size ? Object.create(w, { getBlockOr: { value: (x: number, y: number, z: number, or: number) => cleared.get(`${x},${y},${z}`)?.into ?? w.getBlockOr(x, y, z, or) } }) : w;
    return { world, sound: () => {}, runDown: (x, y, z, into) => { cleared.set(`${x},${y},${z}`, { into, n }); } };
  }
}
