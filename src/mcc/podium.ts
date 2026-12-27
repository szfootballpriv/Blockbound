import { blockByName } from '../world/blocks';
import { launch } from '../server/fireworks';
import type { ServerPlayer } from '../server/GameServer';
import { TEAMS } from './games';
import { dress, type MccMatch, type Seat } from './match';

/** So high over the middle of every map. */
export const PODIUM_Y = 170;
const HIGH = [3, 2, 1], AT = [0, -5, 5];
const id = (n: string): number => blockByName(`blockbound:${n}`)!.id;
/** A rocket goes up every so many ticks. */
const ROCKETS = 26;

/**
 * The end of every match: a stage high over the map, the best three on
 * their steps under a wall in the colour of whoever won, everybody else in
 * front of it, and fireworks. It is put there when it is needed and swept
 * away with whatever else has changed on the map.
 */
export class Podium {
  private readonly spots = new Map<Seat, { x: number; y: number; z: number; yaw: number }>();
  /** Where those stand who only look on. */
  readonly view: { x: number; y: number; z: number };
  /** From where everybody sees it. */
  readonly stage: { x: number; y: number; z: number; yaw: number; pitch: number };

  constructor(private readonly m: MccMatch, order: readonly { seat: Seat; place: number }[]) {
    const { ox, oz } = m, y = PODIUM_Y;
    this.view = { x: ox + 0.5, y: y + 5, z: oz + 7.5 };
    this.stage = { x: ox + 1.6, y: y + 5.4, z: oz + 9.6, yaw: -0.13, pitch: -0.13 };
    // Who stands together: sides, or each alone. The best three get a step each; two in the first place both get the highest.
    const groups: { place: number; all: Seat[] }[] = [];
    for (const { seat, place } of order) { const g = m.mode.size > 1 ? groups.find((o) => o.all[0].team === seat.team) : undefined; if (g) g.all.push(seat); else groups.push({ place, all: [seat] }); }
    const best = groups.slice(0, 3), first = TEAMS[best[0]?.all[0].team ?? 'white'];
    this.build(ox, y, oz, best.map((g) => ({ high: HIGH[g.place - 1] ?? 1, wool: TEAMS[g.all[0].team].wool })), first.wool);
    best.forEach((g, i) => g.all.forEach((s, k) => this.spots.set(s, { x: ox + 0.5 + AT[i] + (k - (g.all.length - 1) / 2), y: y + 1 + (HIGH[g.place - 1] ?? 1), z: oz - 1.5, yaw: Math.PI })));
    groups.slice(3).flatMap((g) => g.all).forEach((s, k, all) => this.spots.set(s, { x: ox + 0.5 + (k - (all.length - 1) / 2) * Math.min(1.4, 14 / all.length), y: y + 1, z: oz + 4.5, yaw: 0 }));
    this.colours = [parseInt(first.css.slice(1), 16), first.dye, 0xffffff];
    for (const s of this.spots.keys()) { const p = m.body(s); if (p) this.stand(s, p); }
  }
  private readonly colours: number[];

  private build(ox: number, y: number, oz: number, steps: { high: number; wool: string }[], wool: string): void {
    const s = this.m.server, set = (x: number, h: number, z: number, b: string) => s.setQuietly(ox + x, y + h, oz + z, id(b));
    for (let z = -5; z <= 8; z++) for (let x = -9; x <= 9; x++) {
      const rim = Math.abs(x) === 9 || z === -5 || z === 8;
      set(x, 0, z, rim ? 'gold_block' : (x + z) & 1 ? 'smooth_quartz' : wool);
      if (rim) for (let h = 1; h <= (z === -5 ? 0 : 3); h++) set(x, h, z, 'barrier');
    }
    // The wall behind them.
    for (let x = -9; x <= 9; x++) for (let h = 1; h <= 8; h++) set(x, h, -5, Math.abs(x) === 9 || h === 8 ? 'gold_block' : Math.abs(x) % 4 === 2 && h % 3 === 2 ? 'sea_lantern' : (Math.abs(x) + h) % 6 < 3 ? wool : 'white_wool');
    const fronts = ['gold_block', 'iron_block', 'waxed_copper_block'];
    steps.forEach((o, i) => { for (let h = 1; h <= o.high; h++) for (let x = -2; x <= 2; x++) for (let z = -3; z <= -1; z++) set(AT[i] + x, h, z, h === o.high ? (z === -1 ? fronts[3 - o.high] : o.wool) : z === -1 && x === 0 ? fronts[3 - o.high] : 'smooth_quartz'); });
  }

  /** Up to their place, with empty hands. */
  stand(s: Seat, p: ServerPlayer): void {
    const at = this.spots.get(s) ?? { ...this.view, y: PODIUM_Y + 1, z: this.view.z - 3, yaw: 0 };
    s.up = true;
    if (p.gameMode !== 'survival') this.m.server.setGameMode(p, 'survival');
    p.inventory.load({ slots: [], selected: 0, cursor: null });
    for (let k = 0; k < 4; k++) p.inventory.armor[k] = null;
    p.inventory.offhand = null;
    dress(p.inventory, s.team);
    this.m.server.renew(p, at.x, at.y, at.z, at.yaw);
    if (!s.bot) { p.send({ t: 'hold', on: true }); this.m.server.playerSync.mirror(p, at.x, at.y, at.z, at.yaw); }
  }

  tick(left: number): void {
    const { server: s, ox, oz } = this.m;
    if (left % ROCKETS === 0 && left > 30) {
      const i = Math.floor(left / ROCKETS), r = Math.random;
      launch(s, { flight: 1, stars: [{ shape: i % 3 === 0 ? 'large_ball' : i % 3 === 1 ? 'star' : 'burst', colours: [this.colours[i % 2]], fades: [this.colours[2]], ...(i % 2 ? { twinkle: true } : { trail: true }) }] }, ox + (i % 2 ? -7.5 : 8.5) + r(), PODIUM_Y + 1, oz - 6.5);
    }
    // The winners are glad of it.
    if (left % 9 === 0) for (const [q] of this.spots) if (q.bot && Math.random() < 0.3) { const p = this.m.body(q); if (p) s.playerSync.event(p, 'swing'); }
  }
}
