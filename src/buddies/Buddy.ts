import type { ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { MOBS, type MobType } from '../mobs/defs';
import type { ServerPlayer } from '../server/GameServer';
import type { Mob } from '../server/mobs/Mob';
import * as B from '../world/blocks';
import { Battle, alive } from './battle';
import { Body, type Doing } from './Body';
import type { Crew } from './Crew';
import { digOf, display, goodness, pick, prefer, type Dig } from './know';
import { Site, Worker, type Spot } from './jobs';
import { BUILDINGS, draw, placed, type Cell } from './plans';
import { FREE, FULL, NATURAL, WATER, WAY, footing, near, type Goal } from './route';
import { any, type Order } from './talk';

const { abs, floor, hypot, max, min, round, PI } = Math;
const at = (s: Spot): string => `${floor(s.x)} ${floor(s.y)} ${floor(s.z)}`;

/** What it does while nobody asks anything of it. */
export type Stance = { kind: 'follow' } | { kind: 'stay' | 'guard'; x: number; y: number; z: number; dimension: string };

const ORES = ['coal', 'raw_iron', 'raw_copper', 'raw_gold', 'redstone', 'lapis_lazuli', 'diamond', 'emerald'].map((n) => `blockbound:${n}`);
const gear = (s: ItemStack): boolean => { const d = getItem(s.item)!; return !!d.tool || !!d.armor || !!d.food || /:(shield|bow|crossbow|arrow|torch|water_bucket|totem_of_undying|crafting_table)$/.test(s.item); };

/** One companion: a body, somebody who knows how to do things, and a mind that decides which. */
export class Buddy {
  readonly body: Body;
  readonly work: Worker;
  readonly battle: Battle;
  stance: Stance = { kind: 'follow' };
  /** What it was told to do and has not begun, and what it is at. */
  readonly queue: Order[] = [];
  order: Order | null = null;
  private job: Doing<unknown> | null = null;
  /** What cannot wait: to eat, to get out of a fire, to run. */
  private reflex: Doing<unknown> | null = null;
  /** Out of air. */
  private gasping: Doing<unknown> | null = null;
  private foe: Mob | null = null;
  private readonly spared = new Map<number, number>();
  private cooled = new Map<string, number>();
  /** Where it fell last, and when. */
  private fell: (Spot & { dimension: string; tick: number }) | null = null;
  private deadFor = 0;
  site: Site | null = null;
  /** It said it is on its way with something. */
  busySince = 0;

  constructor(readonly crew: Crew, readonly player: ServerPlayer) {
    this.body = new Body(crew.dims, player, crew.clock);
    this.battle = new Battle(this.body, () => crew.everyone());
    this.work = new Worker(this.body, this.battle);
    this.work.beg = (item, n) => this.beg(item, n);
    this.body.onHurt = (n) => this.hurt(n);
  }

  get name(): string { return this.player.name; }
  get id(): string { return this.player.id; }
  get busy(): boolean { return !!this.order || this.queue.length > 0; }
  private get owner(): ServerPlayer | undefined { return this.crew.owner; }
  say(text: string): void { this.crew.say(this, text); }
  /** Say something unprompted, but not again before so many ticks. */
  private now(key: string, wait: number): boolean { const t = this.crew.ticks; if ((this.cooled.get(key) ?? 0) > t) return false; this.cooled.set(key, t + wait); return true; }
  private mention(key: string, wait: number, text: string): void { if (this.now(key, wait)) this.say(text); }

  // --- Orders ------------------------------------------------------------------------------

  /** Told to do something. `after`: once it is done with what it is at. */
  take(o: Order, after = false): void {
    if (after && this.busy) { this.queue.push(o); this.say(any(['ok, after this', 'sure, right after this', 'on my list'])); return; }
    this.drop();
    this.queue.push(o);
  }
  /** Leave off whatever it is at. */
  drop(): void {
    this.queue.length = 0;
    this.job?.return(undefined); this.job = null; this.order = null; this.reflex = this.gasping = null;
    this.site = null;
    if (this.body.here) {
      if (this.player.menu) this.body.say({ t: 'closeInventory' });
      this.body.say({ t: 'abortBreak' });
      this.battle.rest();
    }
    this.foe = null;
  }

  private distance(p: Spot): number { return hypot(p.x - this.body.x, p.y - this.body.y, p.z - this.body.z); }
  private get apart(): boolean { const o = this.owner; return !o || o.dimension !== this.player.dimension; }

  /** Be beside the owner, wherever that is. */
  join(): boolean {
    const o = this.owner, { dims } = this.crew;
    if (!o || o.stats.dead || dims.travelling(o.id) || dims.travelling(this.id)) return false;
    const realm = dims.of(o.id);
    if (!realm) return false;
    const spot = (w = realm.server.world) => { const a = Math.random() * PI * 2, f = footing(w, o.x + Math.cos(a) * 2, o.y, o.z + Math.sin(a) * 2, 5, (x, _y, z) => hypot(x + 0.5 - o.x, z + 0.5 - o.z) > 1.2); return f ? { x: f.x + 0.5, y: f.y, z: f.z + 0.5 } : null; };
    const fly = this.body.creative && o.flying;
    if (o.dimension === this.player.dimension) {
      const s = spot() ?? (fly ? { x: o.x + 1.5, y: o.y, z: o.z } : null);
      if (!s) return false;
      this.body.server.teleport(this.player, s.x, s.y, s.z);
      this.body.physics.flying = fly;
      return true;
    }
    this.battle.rest();
    return dims.travel(this.player, { to: realm.server.world.dimension.id, x: o.x, y: o.y, z: o.z, reach: 1, arrive: () => spot() ?? { x: o.x, y: o.y, z: o.z } });
  }

  /** Go with the owner. For ever. */
  private *follow(): Doing<unknown> {
    const { body } = this;
    let lost = 0;
    for (;;) {
      const o = this.owner;
      this.work.doing = 'following you';
      if (!o || o.stats.dead || this.crew.dims.travelling(o.id)) { yield; continue; }
      if (this.apart) { if (++lost > 60 && this.join()) lost = 0; yield; continue; }
      const d = this.distance(o), side = this.crew.place(this);
      if (body.creative) { if (o.flying && d > 3) body.physics.flying = true; else if (!o.flying && body.physics.flying && this.over()) body.physics.flying = false; }
      if (d > 44 || lost > 5 || (o.gliding && d > 24)) { if (this.join()) { lost = 0; yield; continue; } }
      if (d > 4.5 + side) {
        const { x, y, z } = o, ok = yield* body.go(near(x, y, z, 2.6 + side), { dig: 'soft', tries: 2, most: 4000, until: () => { const p = this.owner; return !p || this.distance(p) < 3 + side || hypot(p.x - x, p.y - y, p.z - z) > max(3, this.distance(p) * 0.35); } });
        lost = ok || this.distance(this.owner ?? o) < d - 2 ? 0 : lost + 1;
        if (!ok) yield* this.work.wait(6);
        continue;
      }
      lost = 0;
      if (this.player.stats.health > 10) yield* this.idle(o);
      yield;
    }
  }
  private over(): boolean { const b = this.body, w = b.world; for (let k = 0; k < 4; k++) if (B.IS_SOLID[w.getBlock(floor(b.x), floor(b.y) - k, floor(b.z))]) return true; return false; }
  /** Look about, at the owner or where they look; now and then a step aside. */
  private *idle(o: ServerPlayer): Doing {
    const { body } = this, r = Math.random();
    if (hypot(o.x - body.x, o.z - body.z) < 1.1 && abs(o.y - body.y) < 1.5) { for (let i = 0; i < 6; i++) { body.steer(body.x - o.x || 0.1, body.z - o.z, 0.7); yield; } return true; }
    if (r < 0.03) body.lookTo(Math.random() * PI * 2 - PI, Math.random() * 0.5 - 0.25);
    else if (r < 0.2 || !this.gazing) { this.gazing = 30; }
    if (this.gazing-- > 0) body.lookAt(o.x, o.y + 1.5, o.z);
    return true;
  }
  private gazing = 0;

  /** Keep to a spot. */
  private *keep(s: Exclude<Stance, { kind: 'follow' }>): Doing<unknown> {
    const { body } = this;
    for (;;) {
      this.work.doing = s.kind === 'guard' ? 'standing guard' : 'waiting here';
      if (s.dimension === this.player.dimension && this.distance(s) > 2.5) yield* body.go(near(s.x, s.y, s.z, 1), { dig: 'soft', tries: 3 });
      if (Math.random() < 0.02) body.lookTo(Math.random() * PI * 2 - PI, Math.random() * 0.3 - 0.15);
      yield;
    }
  }

  // --- A tick --------------------------------------------------------------------------------

  tick(): void {
    const { body, player: p } = this, { dims } = this.crew;
    if (dims.travelling(this.id) || !dims.of(this.id)) return;
    if (p.stats.dead) { this.dying(); return; }
    this.deadFor = 0;
    if (!body.here) return;
    body.begin();
    try { this.act(); } catch (e) { console.error(`${this.name} got muddled`, e); this.drop(); }
    if (!dims.travelling(this.id) && !p.stats.dead && body.here) body.end();
  }

  private act(): void {
    const { body, player: p } = this, st = p.stats;
    if (p.sleeping) { if (!this.job || this.queue.length) body.say({ t: 'leaveBed' }); else if (this.job.next().done) { this.job = null; this.order = null; } return; }
    if (body.ticks % 40 === 0 && !body.creative && !(this.order?.do === 'get' && !this.order.self) && this.order?.do !== 'give') this.battle.dress();
    if (this.gasping) { if (this.gasping.next().done) this.gasping = null; return; }
    if (!body.creative && body.wetEyes && st.air < 300 && st.air < this.climbTime()) {
      this.reflex?.return(undefined); this.reflex = null;
      this.gasping = this.surface(); this.gasping.next();
      return;
    }
    if (this.reflex) { if (this.reflex.next().done) this.reflex = null; return; }
    if (!body.creative && body.burning && this.now('burn', 40)) {
      const f = footing(body.world, body.x, body.y, body.z, 5);
      if (f) { this.reflex = body.go(near(f.x, f.y, f.z, 0.5), { dig: 'none', tries: 2, most: 1500 }); this.reflex.next(); return; }
    }
    this.watch();
    const { foe } = this;
    if (foe && !(this.order?.do === 'hunt' || this.order?.do === 'get' && body.creative)) {
      if (!body.creative && foe.target === this.id && this.battle.outmatched(foe) && this.now('escape', 200)) {
        this.mention('beast', 900, any([`${this.a(foe)} is after me, getting away!`, `nope, not fighting ${this.a(foe)} like this`]));
        this.reflex = this.battle.escape(foe, this.apart ? null : this.owner ?? null, () => (st.food < 20 && this.work.food() >= 0 ? this.work.eat() : null));
        this.reflex.next();
        return;
      }
      if (st.health <= 7 && !body.creative && this.now('flee', 160)) {
        this.mention('help', 500, any([`help! ${this.a(foe)} is killing me at ${at(body)}`, `i'm almost dead, ${this.a(foe)} is on me! help!`, `low hp!! need help with ${this.a(foe)}`]));
        const heal = this.work.food(true), golden = heal >= 0 && /golden_apple/.test(body.inv.slots[heal]!.item);
        this.reflex = this.retreat(foe, golden);
        this.reflex.next();
        return;
      }
      if (!this.battle.fight(foe)) { this.spared.set(foe.id, body.ticks + 300); this.battle.rest(); this.foe = null; }
      return;
    }
    if (!body.creative && !p.using && (st.food <= 14 || (st.health < st.maxHealth - 5 && st.food < 18)) && this.work.food() >= 0 && this.now('eat', 30)) { this.reflex = this.work.eat(); this.reflex.next(); return; }
    if (!body.creative && st.food <= 5 && this.work.food() < 0) this.crew.plead(this, 'food', any(["i'm starving, do you have any food?", 'got any food? my hunger is really low', 'can you spare some food? i have none left']), 2400);
    const gift = this.crew.gift(this);
    if (gift && !this.busy) { this.reflex = this.accept(gift); this.reflex.next(); return; }
    // (What it does when there is nothing to do has no end of its own.)
    if (this.job && !this.order && this.queue.length) { this.job.return(undefined); this.job = null; }
    if (!this.job) this.job = this.nextJob();
    if (this.job.next().done) { this.job = null; this.order = null; }
  }

  private a(m: Mob): string { const n = MOBS[m.type as MobType].displayName.toLowerCase(); return `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`; }

  /** Look out for whoever means harm. */
  private watch(): void {
    const { body } = this;
    if (this.foe && (!alive(this.foe) || this.distance(this.foe) > 30)) { this.foe = null; this.battle.rest(); }
    if ((body.ticks + this.crew.place(this) * 2) % 5 || body.server.difficulty === 'peaceful') return;
    const o = this.owner, s = this.stance, places: (Spot & { r: number })[] = [];
    if (o && !this.apart && this.distance(o) < 26 && o.gameMode !== 'creative' && o.gameMode !== 'spectator') places.push({ x: o.x, y: o.y, z: o.z, r: 9 });
    if (s.kind === 'guard' && s.dimension === this.player.dimension) places.push({ x: s.x, y: s.y, z: s.z, r: 14 });
    if (body.creative && !places.length) { this.foe = null; return; }
    const f = this.battle.threat(places, !body.creative);
    if (f && (this.spared.get(f.id) ?? 0) < body.ticks && f !== this.foe) {
      if (this.foe && this.distance(this.foe) < this.distance(f) + 2) return;
      this.foe = f;
      if (this.player.using) body.say({ t: 'stopUse' });
    }
  }

  /** How much air it takes to get up from here, with some to spare. */
  private climbTime(): number {
    const { body } = this, c = body.cell(), w = body.world;
    let k = 1; while (k < 20 && WAY[w.getBlock(c.x, c.y + k, c.z)] === WATER) k++;
    // (With a roof over the water there is a way to be found first.)
    return 50 + k * 10 + (WAY[w.getBlock(c.x, c.y + k, c.z)] === FREE ? 0 : 90);
  }
  /** Up to where there is air: by the way it can swim, or else dig. */
  private *surface(): Doing {
    const { body } = this, w = body.world;
    this.battle.rest();
    const up: Goal = { guess: () => 0, test: (x, y, z) => WAY[w.getBlock(x, y + 1, z)] === FREE };
    const spent = () => this.player.stats.air <= 0 && body.wetEyes;
    if (body.wetEyes) for (const dig of ['none', 'land', undefined] as const) if ((yield* body.go(up, { dig, tries: 1, most: 700, until: spent })) || spent()) break;
    // Shut in under rock with no breath left: to the player's side, as a pet comes, rather than drown.
    if (spent() && this.join()) { yield; return true; }
    // The head stays out until it has its breath back: whoever goes under again after one gasp gets nowhere.
    for (let i = 0, under = 0; i < 160 && this.player.stats.air < 290 && under < 30; i++) { under = body.wetEyes ? under + 1 : 0; if (body.physics.inWater) body.want.jump = true; yield; }
    return true;
  }

  private *retreat(foe: Mob, golden: boolean): Doing {
    const { work, body } = this;
    if (golden && this.distance(foe) > 2.5) { yield* work.eat(true); return true; }
    yield* this.battle.escape(foe, this.apart ? null : this.owner ?? null, () => (this.player.stats.food < 20 && work.food() >= 0 ? work.eat() : null));
    if (golden) yield* work.eat(true);
    else for (let i = 0; i < 3 && work.food() >= 0 && this.player.stats.food < 20 && (!alive(foe) || this.distance(foe) > 7); i++) yield* work.eat();
    // Give the wounds a while.
    for (let i = 0; i < 160 && this.player.stats.health < 13 && (!alive(foe) || this.distance(foe) > 8); i++) { body.lookAt(foe.x, foe.y + 1, foe.z); yield; }
    return true;
  }

  private hurt(n: number): void {
    const p = this.player, o = this.owner;
    if (!o || n <= 0 || p.stats.dead) return;
    if (p.foe && p.foe.name === o.name && this.crew.dims.main.server.tickCount - p.foe.tick < 3) this.mention('ow', 160, any(['ow! that was me', "hey, i'm on your side!", 'ouch, watch it', 'bro stop hitting me']));
  }

  private dying(): void {
    const { player: p, crew } = this;
    if (this.deadFor === 0) {
      this.drop();
      this.fell = { x: p.x, y: p.y, z: p.z, dimension: p.dimension, tick: crew.ticks };
      if (crew.hardcore) this.say(any(["that's it for me. good luck, finish it for me", "one life, and it's gone. gg", 'gg... go on without me']));
      else this.say(any([`i died at ${at(p)}, going back for my stuff`, `rip me. my stuff is at ${at(p)}`]));
    }
    this.deadFor++;
    if (crew.hardcore) { if (this.deadFor > 60) crew.lose(this); return; }
    if (this.deadFor === 40) this.body.say({ t: 'respawn' });
  }

  // --- What to do next --------------------------------------------------------------------------

  private *nextJob(): Doing<unknown> {
    if (this.fell && !this.queue.length) { const f = this.fell; this.fell = null; if (!this.crew.keeps && f.dimension === this.player.dimension && this.distance(f) < 160) { this.order = { do: 'explore' }; yield* this.fetch(f); this.order = null; } }
    const o = this.queue.shift();
    if (o) { this.order = o; this.busySince = this.crew.ticks; this.work.why = ''; yield* this.perform(o); if (!this.queue.length && this.body.here && this.body.creative && !this.owner?.flying) this.body.physics.flying = this.over() ? false : this.body.physics.flying; return; }
    this.order = null;
    const s = this.stance;
    yield* s.kind === 'follow' ? this.follow() : this.keep(s);
  }
  private *fetch(f: Spot): Doing {
    this.work.doing = 'going back for my things';
    if (yield* this.body.go(near(f.x, f.y, f.z, 2), { dig: 'soft', tries: 10 })) { yield* this.work.collect(10); this.battle.dress(); this.say(any(['got my stuff back', 'ok i have my things again'])); }
    return true;
  }

  /** Take what was thrown to it. */
  private *accept(id: number): Doing {
    const e = this.body.server.entities.items.get(id);
    if (!e) return true;
    yield* this.work.collect(9, (x) => x.id === id, 100);
    return e.removed;
  }

  /** What was thrown to it is in its bag. */
  thank(item: string, count: number): void { this.battle.dress(); this.mention(`thanks${item}`, 200, any([`thanks for the ${display(item, count)}!`, `ty for the ${display(item, count)}`, `oh nice, ${count > 1 ? `${count} ${display(item, count)}` : display(item)}, thanks!`])); }

  /** At its wits' end: ask the owner for it, and wait a little. */
  private *beg(item: string, n: number): Doing {
    const o = this.owner, before = this.body.count(item);
    if (!o || this.apart || !this.now(`beg${item}`, 6000)) return false;
    yield* this.body.go(near(o.x, o.y, o.z, 4), { tries: 3, until: () => this.distance(o) < 5 });
    let answer: boolean | null = null;
    this.crew.ask(this, any([`${this.work.why || `i can't find any ${display(item, 2)}`}. could you give me ${n > 1 ? n : 'one'} ${n > 1 ? display(item, n) : ''}?`, `i'm stuck, i need ${n} ${display(item, n)}. do you have some?`]).replace(/ \?/, '?'), () => { answer = true; }, () => { answer = false; });
    for (let i = 0; i < 900; i++) {
      if (answer === false) return false;
      if (this.body.count(item) >= before + n) { this.say(any(['perfect, thanks! carrying on', "that's it, thank you!"])); return true; }
      if (this.owner && !this.apart) { this.body.lookAt(o.x, o.y + 1.5, o.z); if (this.distance(o) > 7) { const { x, y, z } = o; yield* this.body.go(near(x, y, z, 4), { tries: 1 }); } yield* this.work.collect(6, undefined, 40); }
      yield;
    }
    return this.body.count(item) > before;
  }

  // --- Doing as told -------------------------------------------------------------------------------

  private *perform(o: Order): Doing<unknown> {
    const { work, body, crew } = this, own = this.owner;
    const home = crew.home;
    switch (o.do) {
      case 'follow': this.stance = { kind: 'follow' }; return;
      case 'stay': this.stance = { kind: 'stay', x: body.x, y: body.y, z: body.z, dimension: this.player.dimension }; return;
      case 'guard': this.stance = { kind: 'follow' }; return;
      case 'come': {
        if (!own) return;
        work.doing = 'coming to you';
        if (this.apart || this.distance(own) > 90) { yield* work.wait(30); this.join(); }
        else if (!(yield* body.go(near(own.x, own.y, own.z, 2.5), { dig: 'soft', tries: 8, until: () => this.distance(own) < 3 })) && this.distance(own) > 6) this.join();
        if (this.stance.kind !== 'follow') this.stance = { kind: 'stay', x: body.x, y: body.y, z: body.z, dimension: this.player.dimension };
        return;
      }
      case 'home': {
        if (!home || home.dimension !== this.player.dimension) { this.say("we don't have a home yet. stand there and tell me \"this is home\""); return; }
        work.doing = 'going home';
        const ok = yield* body.go(near(home.x, home.y, home.z, 2), { dig: 'soft', tries: 14 });
        this.stance = { kind: 'stay', x: body.x, y: body.y, z: body.z, dimension: this.player.dimension };
        this.say(ok ? any(["i'm home", 'home']) : "i can't find a way home from here");
        return;
      }
      case 'goto': {
        work.doing = `going to ${o.x} ${o.z}`;
        const y = o.y ?? body.y, ok = yield* body.go({ test: (x, ay, z) => hypot(x - o.x, z - o.z) <= 2 && (o.y === null || abs(ay - y) <= 3), guess: (x, ay, z) => max(0, hypot(x - o.x, z - o.z) - 2) + (o.y === null ? 0 : max(0, abs(ay - y) - 3)) }, { dig: o.y === null ? 'soft' : 'land', tries: 20 });
        this.stance = { kind: 'stay', x: body.x, y: body.y, z: body.z, dimension: this.player.dimension };
        this.say(ok ? `i'm at ${at(body)}` : `i can't get there, i'm at ${at(body)}`);
        return;
      }
      case 'get': yield* this.bring(o.item, o.n, !!o.self); return;
      case 'give': yield* this.hand(o.item, o.n); return;
      case 'dropall': if (own) { const n = yield* work.give(own, () => true); this.say(n ? "that's everything i had" : 'i have nothing'); } return;
      case 'mine': yield* this.mine(o.item, o.n); return;
      case 'chop': { yield* this.near(); const n0 = this.logs(); yield* work.gather(this.logDig(), '', 1, () => this.logs() - n0 >= 24); const n = this.logs() - n0; this.say(n > 0 ? any([`got ${n} logs`, `${n} logs, that's enough for now`]) : "there are no trees around here"); return; }
      case 'hunt': yield* this.hunt(o.mobs, o.n); return;
      case 'fight': {
        let n = 0;
        work.doing = 'fighting';
        for (let quiet = 0; quiet < 40;) { const f = this.battle.threat([{ x: own?.x ?? body.x, y: own?.y ?? body.y, z: own?.z ?? body.z, r: 24 }], true); if (!f) { quiet++; yield; continue; } quiet = 0; if (yield* work.kill(f)) n++; else this.spared.set(f.id, body.ticks + 200); }
        this.say(n ? any([`${n} down, all clear`, `all clear, got ${n}`]) : any(["i don't see anything to fight", 'nothing here right now']));
        return;
      }
      case 'build': yield* this.build(o.words); return;
      case 'undo': {
        const s = crew.sites.pop();
        if (!s) { this.say("i haven't built anything to take down"); return; }
        work.doing = `taking the ${s.name} down`;
        yield* work.undo(s);
        this.say(`the ${s.name} is gone`);
        return;
      }
      case 'harvest': { work.doing = 'harvesting'; const n = yield* work.harvest(); this.say(n ? `harvested ${n} crops and planted again` : 'nothing is ripe around here yet'); return; }
      case 'breed': { work.doing = `breeding ${o.mob}s`; this.say((yield* work.breed(o.mob)) ? any(['done, there should be a baby', 'they are in love, a baby is coming']) : `couldn't get two ${MOBS[o.mob as MobType]?.displayName.toLowerCase() ?? o.mob}s together here`); return; }
      case 'store': { work.doing = 'putting things in a chest'; const n = yield* work.stash(gear); this.say(n < 0 ? 'i have no chest and no wood for one' : n ? `put ${n} things in the chest` : 'i have nothing to put away'); return; }
      case 'sleep': { work.doing = 'going to bed'; const no = yield* work.sleep(); this.say(no ?? any(['good morning', 'morning! slept well'])); return; }
      case 'light': { work.doing = 'placing torches'; const n = yield* work.lightUp(own && !this.apart ? own : body); this.say(n > 0 ? `placed ${n} torches` : n < 0 ? 'i have no torches and no coal' : "it's bright enough here"); return; }
      case 'clear': yield* this.clear(o.w, o.d); return;
      case 'dig': {
        const c = body.cell(), yaw = own?.yaw ?? 0, dx = round(-Math.sin(yaw)), dz = dx ? 0 : round(-Math.cos(yaw)) || -1, cells: Spot[] = [];
        if (o.way === 'down') { for (let k = 1; k <= o.n; k++) for (const [ax, az] of [[0, 0], [1, 0], [0, 1], [1, 1]]) cells.push({ x: c.x + ax, y: c.y - k, z: c.z + az }); }
        else {
          // Into the rock ahead; in the open there is none, and it goes down a stair to where there is.
          let rock = 0;
          for (let k = 2; k < 8; k++) if (WAY[body.world.getBlock(c.x + dx * k, c.y + 1, c.z + dz * k)] === FULL) rock++;
          const sink = rock > 3 ? 0 : 8;
          for (let k = 1; k <= o.n; k++) for (const [s, h] of [[0, 2], [1, 2], [0, 1], [1, 1], [0, 0], [1, 0]]) cells.push({ x: c.x + dx * k + (dx ? 0 : s), y: c.y + h - min(k, sink), z: c.z + dz * k + (dx ? s : 0) });
        }
        work.doing = 'digging';
        if (!body.creative) yield* work.tool('pickaxe', 0);
        let n = 0;
        if (o.way === 'down') n = yield* work.excavate(cells);
        else for (let i = 0; i < cells.length; i += 6) {
          // Water has broken in: whoever goes on digs with their head under it.
          if (!body.creative && cells.slice(max(0, i - 6), i + 6).filter((s) => WAY[body.world.getBlock(s.x, s.y, s.z)] === WATER).length > 4) { this.say(`${n ? `dug ${n} blocks, then ` : ''}water came in, so i stopped`); return; }
          n += yield* work.excavate(cells.slice(i, i + 6)); if (i % 36 === 0) yield* work.light();
        }
        this.say(n ? `dug ${n} blocks` : "i can't dig here");
        return;
      }
      case 'gear': case 'survive': yield* this.progress(o.do === 'survive' ? 40 : 14); return;
      case 'eat': { const f = work.food(); if (f < 0) this.say('i have no food'); else { yield* work.eat(); this.say(any(['yum', 'needed that'])); } return; }
      case 'equip': this.battle.dress(); this.say(any(['wearing the best i have', 'all geared up'])); return;
      case 'explore': { work.doing = 'scouting'; const b = { x: body.x, z: body.z }; for (let k = 0; k < 4; k++) { yield* work.explore(48); this.report(); } this.say(`scouted ${round(hypot(body.x - b.x, body.z - b.z))} blocks out, i'm at ${at(body)}. coming back`); return; }
      case 'materials': yield* this.bring('#logs', 16); yield* this.bring('blockbound:cobblestone', 32); return;
      default: return;
    }
  }
  private report(): void {
    const { body } = this, see = [...new Set([...body.server.mobs.mobs.values()].filter((m) => this.distance(m) < 48 && !m.lifeless && m.def.category === 'creature').map((m) => m.def.displayName.toLowerCase()))].slice(0, 3);
    const there = body.server.mobs.haunts?.where(body.x, body.y, body.z)?.toLowerCase();
    if (there) this.mention(`see${there}`, 6000, `found ${/^[aeiou]/.test(there) ? 'an' : 'a'} ${there} at ${at(body)}!`);
    else if (see.length) this.mention(`see${see.join()}`, 3000, `there are ${see.join('s, ')}s at ${at(body)}`);
  }

  private logs(): number { return this.body.count((i) => /_log$/.test(i)); }
  private logDig(): Dig { const all = new Set<number>(); for (const w of B.WOOD_KINDS) for (const b of digOf(`blockbound:${w}_log`)!.blocks) all.add(b); return { blocks: all, tool: null, level: 0, each: 1, where: 'trees', cost: 8 }; }
  /** Which trees stand here: what is made of wood is made of theirs. */
  private *near(far = false): Doing {
    if (this.body.creative) return true;
    const s = yield* this.work.tree(this.logDig().blocks, far);
    prefer(s ? B.getBlock(this.body.world.getBlock(s.x, s.y, s.z)).name.replace(/^blockbound:|_log.*$/g, '') : null);
    return true;
  }

  /** What exactly is meant by a kind of thing, and how many. */
  private *means(item: string, n: number | null): Doing<{ item: string; n: number }[]> {
    const { work, body } = this, have = (i: string) => body.count(i);
    // (Asked for wood of any kind, it takes the kind it comes to first.)
    if (item === '#logs' && !body.creative) work.doing = 'looking for trees';
    yield* this.near(item === '#logs');
    if (item === '#logs' || item === '#planks') return [{ item: pick(item, 1, item === '#logs' ? () => 0 : have) ?? 'blockbound:oak_log', n: n ?? (item === '#logs' ? 16 : 32) }];
    if (item === '#wool') return [{ item: 'blockbound:white_wool', n: n ?? 3 }];
    if (item.startsWith('tool:')) { const k = item.slice(5), better = body.creative ? 'diamond' : ['diamond', 'iron', 'stone'].find((t) => have(`blockbound:${t}_${k}`)) ?? (have('blockbound:diamond') >= 3 ? 'diamond' : have('blockbound:iron_ingot') + have('blockbound:raw_iron') >= 3 || work.toolOf('pickaxe', 1) ? 'iron' : 'stone'); return [{ item: `blockbound:${better}_${k}`, n: n ?? 1 }]; }
    const parts = ['helmet', 'chestplate', 'leggings', 'boots'];
    if (item === 'wear:all') return parts.map((p) => ({ item: `blockbound:${body.creative ? 'diamond' : 'iron'}_${p}`, n: 1 }));
    if (item.startsWith('wear:')) return [{ item: `blockbound:${body.creative ? 'diamond' : 'iron'}_${item.slice(5)}`, n: 1 }];
    if (item.startsWith('set:')) return parts.map((p) => ({ item: `blockbound:${item.slice(4)}_${p}`, n: 1 }));
    const d = getItem(item);
    return [{ item, n: n ?? (d && d.maxStack === 1 ? 1 : /ingot|raw_|coal|redstone|lapis/.test(item) ? 8 : /diamond|emerald|pearl|blaze|obsidian/.test(item) ? 3 : /cobblestone|dirt|sand|stone$|glass$/.test(item) ? 32 : /torch|arrow/.test(item) ? 16 : /table|furnace|chest|bed|door/.test(item) ? 1 : 8) }];
  }

  /** Come by something, and take it to whoever asked. */
  private *bring(item: string, n: number | null, self = false): Doing {
    const { work, body } = this, start = this.crew.ticks;
    if (item === '#meal') {
      const k = n ?? 8;
      if (!body.creative) { work.doing = 'getting food'; if (!(yield* work.meals(k))) { this.say(`${work.why || 'i found no animals'}, no food`); return false; } } else body.hold('blockbound:cooked_beef');
      if (self) return true;
      const got = this.owner ? yield* work.give(this.owner, (s) => /cooked_|bread|baked/.test(s.item), k) : 0;
      this.say(got ? any([`here, ${got} meals`, 'food!']) : 'i lost the food on the way');
      return true;
    }
    for (const w of yield* this.means(item, n)) {
      const extra = self || body.creative ? 0 : body.count(w.item);
      let ok = body.creative;
      if (!ok) {
        // What it has already counts; its own last tool does not.
        const had = getItem(w.item)?.tool && extra <= 1 && !self ? 0 : extra, need = max(0, w.n - had) + extra;
        const boxes = work.fromChests(w.item, w.n - had, 12);
        if (had < w.n && (yield* boxes)) ok = body.count(w.item) >= need;
        ok ||= yield* work.obtain(w.item, need);
      }
      const got = body.creative ? w.n : min(w.n, body.count(w.item));
      if (!got) { this.say(`${work.why || `i couldn't get ${display(w.item, w.n)}`}${/^i /.test(work.why) || !work.why ? '' : ''}, sorry`); return false; }
      if (self) { this.battle.dress(); this.say(any([`got my ${display(w.item, w.n)}`, `i have ${got > 1 ? `${got} ${display(w.item, got)}` : `a ${display(w.item)}`} now`])); continue; }
      if (!this.owner) return true;
      if (this.crew.ticks - start > 600) this.mention('back', 400, any([`got ${got > 1 ? got : 'the'} ${display(w.item, got)}, coming back`, `${got} ${display(w.item, got)}, on my way back`]));
      const back = this.owner;
      if (this.apart || this.distance(back) > 48 || abs(back.y - body.y) > 10) { yield* body.go(near(back.x, back.y, back.z, 6), { dig: 'soft', tries: 5 }); if (this.apart || this.distance(back) > 12) { this.join(); yield* work.wait(10); } }
      let given = 0;
      if (body.creative) { for (let left = w.n; left > 0 && given < w.n;) { const k = min(left, getItem(w.item)?.maxStack ?? 64); if (!body.hold(w.item)) break; const i = body.inv.selected; body.say({ t: 'creativeSetSlot', slot: i, stack: { item: w.item, count: k } }); body.aim(back.x, back.y + 1.2, back.z); yield* work.wait(3); if (this.distance(back) > 5) yield* body.go(near(back.x, back.y, back.z, 3), { tries: 3 }); Object.assign(this.player, { yaw: body.yaw, pitch: body.pitch }); body.say({ t: 'drop', all: true }); given += k; left -= k; } }
      else for (let k = 0; k < 2 && !given; k++) {
        if (k) { if (this.owner !== back || !this.join()) break; yield* work.wait(10); }
        given = yield* work.give(back, (s) => s.item === w.item, got);
      }
      this.say(given ? any([`here you go, ${given > 1 ? `${given} ` : ''}${display(w.item, given)}`, `${given > 1 ? given : 'one'} ${display(w.item, given)} for you`, `here's your ${display(w.item, given)}`]) : `i can't get to you, i have your ${display(w.item, got)}`);
      if (given && given < w.n && !ok) this.say(`that's all i could find of ${w.n}`);
    }
    return true;
  }

  private *hand(item: string | null, n: number | null): Doing {
    const { body, work } = this, o = this.owner;
    if (!o) return false;
    const kind = (s: ItemStack): boolean => !item ? !gear(s) : item === '#meal' ? !!getItem(s.item)?.food && !getItem(s.item)!.food!.effects?.length : item === '#logs' ? /_log$/.test(s.item) : item === '#planks' ? /_planks$/.test(s.item) : item === '#wool' ? /_wool$/.test(s.item)
      : item.startsWith('tool:') ? getItem(s.item)?.tool?.kind === item.slice(5) : item === 'wear:all' ? !!getItem(s.item)?.armor : item.startsWith('wear:') ? s.item.endsWith(`_${item.slice(5)}`) : item.startsWith('set:') ? s.item.startsWith(`blockbound:${item.slice(4)}_`) && !!getItem(s.item)?.armor : s.item === item;
    if (body.creative || !body.inv.slots.some((s) => s && kind(s))) {
      if (!item) { this.say(any(["i don't have anything spare", 'my bag is empty'])); return false; }
      // It has none: then it will see to it that it has.
      if (!body.creative) this.say(any([`i have none, let me get some`, "don't have any, i'll go get it"]));
      return yield* this.bring(item, n);
    }
    const got = yield* work.give(o, kind, n ?? (item?.startsWith('tool:') ? 1 : Infinity));
    this.say(got ? any(['here', 'there you go', 'all yours']) : "i can't reach you");
    return got > 0;
  }

  private *mine(item: string | null, n: number | null): Doing {
    const { work, body } = this;
    if (item && item !== 'blockbound:stone') { return yield* this.bring(item, n ?? (digOf(item) ? null : n)); }
    if (item) return yield* this.bring('blockbound:cobblestone', n ?? 64);
    if (body.creative) { this.say("we're in creative, just tell me what you need"); return false; }
    yield* this.near();
    if (!(yield* work.tool('pickaxe', 1))) { this.say("i can't make a pickaxe here"); return false; }
    const before = ORES.map((o) => body.count(o)), deep = work.toolOf('pickaxe', 2), blocks = new Set<number>();
    for (const o of ORES) { const d = digOf(o)!; if (deep || d.level <= 1) for (const b of d.blocks) blocks.add(b); }
    work.doing = 'mining';
    const end = this.crew.ticks + 7200;
    let gems = 0;
    yield* work.gather({ blocks, tool: 'pickaxe', level: 1, each: 1, where: deep ? -54 : 16, cost: 1 }, '', 1, () => { const d = body.count('blockbound:diamond'); if (d > gems) { gems = d; this.mention('gems', 600, `diamonds! at ${at(body)}`); } return this.crew.ticks > end || body.free <= 2; });
    const got = ORES.map((o, i) => [body.count(o) - before[i], o] as const).filter(([k]) => k > 0).map(([k, o]) => `${k} ${display(o, k)}`);
    this.say(got.length ? `mined ${got.join(', ')}. say "give" and i hand it over` : "didn't find any ore");
    return true;
  }

  private *hunt(mobs: string[], n: number | null): Doing {
    const { work } = this, name = MOBS[mobs[0] as MobType]?.displayName.toLowerCase() ?? mobs[0], many = n ?? (mobs.length > 8 ? 5 : 1), all = n !== null && n >= 90;
    if (mobs[0] === 'ender_dragon' && !this.body.server.world.dimension.id.includes('end')) { this.say("the dragon is in the End. lead the way and i'm with you"); return false; }
    work.doing = `hunting ${mobs.length > 8 ? 'monsters' : `${name}s`}`;
    const ok = yield* work.hunt(mobs, () => work.kills >= many || (all && work.kills > 0 && !work.findMob(mobs, 40)), many), k = work.kills;
    this.say(ok || k ? any([`done, killed ${max(k, 1)}`, 'got it', 'dealt with']) : `${work.why || `i can't find a ${name}`}`);
    return ok;
  }

  /** The ground a building stands on, and the building. */
  private lay(words: string): Site | null {
    const { body, crew } = this, o = this.owner, plan = draw(words, !body.creative, this.wood());
    if (!plan) return null;
    const who = o && !this.apart ? o : { x: body.x, y: body.y, z: body.z, yaw: body.yaw, onGround: true }, w = body.world;
    let q = round(-who.yaw / (PI / 2)) % 4; if (q < 0) q += 4;
    const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][q], front = plan.cells.reduce((m, c) => max(m, c.z), 0), gap = 5 + front;
    let x = floor(who.x) + dir[0] * gap, z = floor(who.z) + dir[1] * gap;
    // On the ground as it mostly lies there.
    const top = (ax: number, az: number): number => { let y = min(floor(who.y) + 16, w.getHeight(ax, az) + 2); for (let i = 0; i < 48; i++, y--) { const id = w.getBlock(ax, y, az); if (B.IS_SOLID[id] && !B.ANY_LEAF_KIND[id] && !B.IS_LOG[id] || B.FLUID_KIND[id]) return y; } return floor(who.y) - 1; };
    // The spot itself if it is any good, else better ground near by: level, dry, and nobody's.
    if (!/bridge|road|portal|platform/.test(plan.name) && !/\b(here|this spot|right there)\b/.test(words)) {
      const foot0 = placed(plan, 0, 0, 0, q).filter((c, i, a) => a.findIndex((o) => o.x === c.x && o.z === c.z) === i), some = foot0.filter((_, i) => i % max(1, floor(foot0.length / 40)) === 0);
      let least = Infinity, bx = x, bz = z;
      for (let r = 0; r <= 44; r += 4) for (let a = 0; a < (r ? 8 + r / 4 : 1); a++) {
        const cx = x + round(Math.cos(a / (8 + r / 4) * 2 * PI) * r), cz = z + round(Math.sin(a / (8 + r / 4) * 2 * PI) * r);
        let bad = r * 0.25, mean = 0;
        const hs = some.map((c) => { const h = top(cx + c.x, cz + c.z), id = w.getBlock(cx + c.x, h, cz + c.z); if (B.FLUID_KIND[id]) bad += 6 * 40 / some.length; else if (!NATURAL[id]) bad += 40; if (!w.isLoadedAt(cx + c.x, cz + c.z)) bad += 99; mean += h / some.length; return h; });
        if (hypot(cx - who.x, cz - who.z) < 3 + front) bad += 30;
        for (const h of hs) bad += max(h - mean, (mean - h) * 0.6) * (40 + some.length) / some.length;
        bad += abs(mean + 1 - who.y) * 0.5;
        if (bad < least - 0.01) { least = bad; bx = cx; bz = cz; }
        if (!r && bad < 14) break;
      }
      x = bx; z = bz;
    }
    const cells0 = placed(plan, x, 0, z, q), base = new Map<string, Cell>();
    for (const c of cells0) { const k = `${c.x},${c.z}`, b = base.get(k); if (!b || c.y < b.y) base.set(k, c); }
    const heights = [...base.values()].map((c) => top(c.x, c.z)).sort((a, b) => a - b), usual = heights[floor(heights.length * (body.creative ? 0.75 : 0.5))] ?? floor(who.y) - 1;
    const y = plan.name === 'bridge' || plan.name === 'road' || abs(usual - (floor(who.y) - 1)) <= 1 ? floor(who.y + 0.01) - 1 : usual;
    const cells = placed(plan, x, y, z, q), taken = new Set(cells.map((c) => `${c.x},${c.y},${c.z}`));
    // Room for it: hills and trees in the way go; and where the ground falls off, something to stand on.
    const foot = plan.cells.find((c) => c.y === 0 && c.item)?.item ?? 'blockbound:cobblestone', solid = body.creative ? (/planks|wool|hay|water|farmland|glass|log/.test(foot) ? 'blockbound:cobblestone' : foot) : 'blockbound:cobblestone';
    const footprint = !/fence|pen|wall|bridge|arch|road/.test(plan.name);
    for (const c of base.values()) {
      if (footprint && plan.name !== 'pool') for (let k = 1; k <= plan.height + 1; k++) { const key = `${c.x},${y + k},${c.z}`, id = w.getBlock(c.x, y + k, c.z); if (!taken.has(key) && B.IS_SOLID[id] && (NATURAL[id] || B.IS_LOG[id])) { taken.add(key); cells.push({ x: c.x, y: y + k, z: c.z, item: null }); } }
      if (plan.name === 'bridge' || plan.name === 'portal') continue;
      const low = plan.cells.reduce((m, p) => min(m, p.y), 0);
      for (let k = 1; k <= (body.creative ? 6 : 3); k++) { const ay = y + min(0, low) - k; if (B.IS_SOLID[w.getBlock(c.x, ay, c.z)]) break; if (!taken.has(`${c.x},${ay},${c.z}`)) cells.push({ x: c.x, y: ay, z: c.z, item: solid }); }
    }
    const s = new Site(plan.name, cells, { x, y, z });
    crew.sites.push(s);
    if (crew.sites.length > 12) crew.sites.shift();
    return s;
  }
  private wood(): string { return pick('#logs', 1, () => 0)?.replace(/^blockbound:|_log$/g, '') ?? 'oak'; }

  private *build(words: string): Doing {
    const { work, body, crew } = this;
    yield* this.near();
    let s = this.site, first = false;
    if (!s) {
      s = this.lay(words);
      first = true;
      if (!s) { this.say(`i don't know how to build that. i can do: ${BUILDINGS}`); return false; }
      this.site = s;
      crew.share(this, s, words);
      const n = s.left.filter((c) => c.item).length;
      this.say(any([`ok, building a ${s.name} at ${at(s.at)}, about ${n} blocks`, `${s.name} coming up at ${at(s.at)} (${n} blocks)`]));
      if (!body.creative) crew.request(this, s);
    }
    work.doing = `building the ${s.name}`;
    const t0 = crew.ticks;
    yield* work.build(s);
    if (first) {
      for (let i = 0; i < 1200 && s.left.length; i++) { if (i % 60 === 0 && s.left.some((c) => !s!.taken.has(c))) yield* work.build(s); yield; }
      const secs = round((crew.ticks - t0) / 20), miss = [...s.missing.keys()].map((i) => display(i, 2));
      this.say(`${any(['done!', 'finished!', 'all done'])} the ${s.name} is ready${secs > 20 ? ` (${secs >= 90 ? `${round(secs / 60)} min` : `${secs} s`})` : ''}${miss.length ? `. i couldn't get ${miss.join(', ')}, so that part is missing` : s.skipped > 0 ? `, except ${s.skipped} blocks i couldn't reach` : ''}`);
      if (/house|hut|mansion|castle/.test(s.name) && !crew.home) { crew.home = { ...s.at, y: s.at.y + 1, dimension: this.player.dimension }; }
      if (s.name === 'portal') { const i = s.at; if (body.creative || body.count('blockbound:flint_and_steel') || (yield* work.obtain('blockbound:flint_and_steel', 1))) { yield* body.go(near(i.x, i.y + 1, i.z, 3), { tries: 3 }); if (body.hold('blockbound:flint_and_steel')) { body.aim(i.x + 0.5, i.y + 1, i.z + 0.5); body.say({ t: 'placeBlock', x: i.x, y: i.y, z: i.z, face: 2 }); this.say('and lit it'); } } }
    }
    this.site = null;
    return true;
  }

  private *clear(wide: number, deep: number): Doing {
    const { work, body } = this, o = this.owner && !this.apart ? this.owner : body, y = floor(o.y + 0.01), cells: Spot[] = [], x0 = floor(o.x) - floor(wide / 2), z0 = floor(o.z) - floor(deep / 2);
    for (let z = z0; z < z0 + deep; z++) for (let x = x0; x < x0 + wide; x++) for (let k = 0; k < 16; k++) if (body.world.getBlock(x, y + k, z) !== B.AIR) cells.push({ x, y: y + k, z });
    work.doing = `clearing ${wide}x${deep}`;
    if (!body.creative && cells.length > 40) yield* work.tool('shovel', 0);
    const n = yield* work.excavate(cells);
    this.say(n ? `cleared ${wide}x${deep}, ${n} blocks` : "it's flat already");
    return true;
  }

  /** Get on in the world, step by step. */
  private *progress(steps: number): Doing {
    const { work, body } = this;
    if (body.creative) { this.say("we're in creative, i have everything. want me to build something?"); return false; }
    let fails = 0;
    for (let i = 0; i < steps; i++) {
      yield* this.near();
      const s = work.next();
      if (!s) { this.say("i have full diamond gear, there's nothing left for me to get"); return true; }
      if (work.doing !== s.say) this.mention(s.say, 1200, s.say);
      work.doing = s.say; work.why = '';
      const ok = yield* s.how();
      this.battle.dress();
      if (!ok && ++fails > 2) { this.say(`${work.why || "i'm stuck"}. i'll come back to you`); return false; }
    }
    this.say(`geared up: ${this.wearing() || 'tools ready'}`);
    return true;
  }

  // --- Answers -----------------------------------------------------------------------------------

  private wearing(): string { return [...this.body.inv.armor, ...['pickaxe', 'sword'].map((k) => this.body.inv.slots.filter((s) => s && getItem(s.item)?.tool?.kind === k).sort((a, b) => goodness(b!.item) - goodness(a!.item))[0] ?? null)].filter((s): s is ItemStack => !!s).map((s) => display(s.item)).join(', '); }
  answer(o: Order & { do: 'ask' }): string {
    const { body, player: p, work } = this;
    switch (o.about) {
      case 'can': return `tell me things like: follow me, stay, come, get 10 iron, make a sword, mine diamonds, chop trees, kill the zombie, build a big stone house, farm, breed cows, light this up, clear 10x10, store your stuff, give me food, sleep, gear up, what are you doing. i can build: ${BUILDINGS}`;
      case 'doing': return this.busy || this.stance.kind !== 'follow' ? `${work.doing || 'thinking'}${this.queue.length ? `, then ${this.queue.length} more thing${this.queue.length > 1 ? 's' : ''}` : ''}` : any(['following you', 'just hanging around with you, give me something to do']);
      case 'where': return `at ${at(body)}${this.apart ? ` in another dimension` : this.owner ? `, ${round(this.distance(this.owner))} blocks from you` : ''}`;
      case 'health': return `${round(p.stats.health / 2 * 10) / 10}/${p.stats.maxHealth / 2} hearts, ${p.stats.food / 2}/10 food${p.stats.health < 10 ? ', not great' : ''}`;
      case 'how': return p.stats.health < 10 ? 'been better, i need to heal' : p.stats.food < 8 ? 'hungry' : any(['good! you?', 'doing great', 'all good here']);
      case 'time': { const t = body.server.sim.time.day % 24000; return t < 12000 ? `it's day, about ${round((12500 - t) / 1200)} minutes until dark` : `it's night, about ${round((24000 - t) / 1200)} minutes until morning`; }
      case 'who': return `i'm ${this.name}`;
      case 'have': { const it = o.item!, n = body.count((i) => (it === '#logs' ? /_log$/.test(i) : it === '#planks' ? /_planks$/.test(i) : it === '#wool' ? /_wool$/.test(i) : it === '#meal' ? !!getItem(i)?.food : it.startsWith('tool:') ? getItem(i)?.tool?.kind === it.slice(5) : i === it)); return n ? `yes, ${n}. want ${n > 1 ? 'them' : 'it'}?` : 'no, i have none. i can get some'; }
      case 'bag': {
        const m = new Map<string, number>();
        for (const s of body.inv.slots) if (s) m.set(s.item, (m.get(s.item) ?? 0) + s.count);
        const l = [...m].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([i, n]) => `${n > 1 ? `${n} ` : ''}${display(i, n)}`), w = body.inv.armor.filter(Boolean).map((s) => display(s!.item));
        return `${l.length ? l.join(', ') : 'nothing'}${m.size > 9 ? ` and ${m.size - 9} more kinds` : ''}${w.length ? `. wearing ${w.join(', ')}` : ''}`;
      }
    }
  }
}
