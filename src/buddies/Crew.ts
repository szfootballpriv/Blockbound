import { Inventory, type InventorySnapshot, type ItemStack } from '../inventory/Inventory';
import type { GameMode } from '../game/protocol';
import type { Outfit } from '../net/wire';
import { PlayerStats, type SavedStats } from '../server/PlayerStats';
import type { Dimensions } from '../server/Dimensions';
import { createServerPlayer, savedEnder, type ServerPlayer, type SpawnPoint } from '../server/GameServer';
import type { Rich } from '../commands/rich';
import { BUILDINGS } from './plans';
import { getItem } from '../inventory/items';
import type { ItemEntity } from '../server/entities';
import { MOST_BUDDIES, USUAL_NAMES, tidyName } from './names';
import { Buddy, type Stance } from './Buddy';
import type { Site, Spot } from './jobs';
import { display } from './know';
import { Clock, footing } from './route';
import { any, hear, type Order } from './talk';

const LOOKS: { outfit: Outfit; colour: string }[] = [
  { outfit: { shirt: 'red', hair: 'black', skin: 'fair' }, colour: '#ff9a8a' },
  { outfit: { shirt: 'green', hair: 'blond', skin: 'light' }, colour: '#9be88a' },
  { outfit: { shirt: 'purple', hair: 'brown', skin: 'brown' }, colour: '#d3a6ff' },
];

/** One companion as it is kept with the world. */
export interface SavedBuddy {
  name: string;
  /** Which clothes it wears: 0 to 2. */
  look: number;
  /** As it was when last seen; missing: it has yet to come. */
  x?: number; y?: number; z?: number; yaw?: number;
  dimension?: string;
  inventory?: InventorySnapshot;
  stats?: SavedStats;
  spawnPoint?: SpawnPoint | null;
  ender?: (ItemStack | null)[];
  stance?: Stance;
}
export interface SavedCrew { buddies: SavedBuddy[]; home?: Spot & { dimension: string } }

/** The companions of a world of one's own: who they are, what they are told, and what they say. */
export class Crew {
  readonly buddies: Buddy[] = [];
  readonly clock = new Clock();
  ticks = 0;
  home: (Spot & { dimension: string }) | null;
  /** What they built, the latest last. */
  readonly sites: Site[] = [];
  /** Those who are to come as soon as there is ground to stand on. */
  private readonly coming: SavedBuddy[] = [];
  /** Said to them before all had come. */
  private readonly unheard: string[] = [];
  private question: { by: Buddy; until: number; yes(): void; no(): void } | null = null;
  private last: { buddy: Buddy; tick: number } | null = null;
  private readonly later: { tick: number; run(): void }[] = [];
  private readonly thrown = new Map<number, { tick: number; item: string; count: number; e: ItemEntity }>();
  private readonly knew = new Set<number>();
  private readonly taken = new Set<number>();
  private turn = 0;
  /** Somebody was added, renamed, or is gone. */
  onChange: (() => void) | null = null;

  /** `tell`: write a line for the player to read. */
  constructor(readonly dims: Dimensions, private readonly ownerId: string, saved: SavedCrew | undefined, readonly hardcore: boolean, private readonly tell: (line: Rich) => void) {
    this.home = saved?.home ?? null;
    this.coming.push(...(saved?.buddies ?? []).slice(0, MOST_BUDDIES).map((b) => ({ ...b })));
  }

  get owner(): ServerPlayer | undefined { return this.dims.player(this.ownerId); }
  get keeps(): boolean { return this.dims.main.server.keepInventory; }
  /** The player and all of them, as far as they are in the same world as somebody asks for. */
  everyone(): ServerPlayer[] { const o = this.owner; return [...(o ? [o] : []), ...this.buddies.map((b) => b.player)]; }
  /** Its place in the row: they do not all stand on one spot. */
  place(b: Buddy): number { return Math.max(0, this.buddies.indexOf(b)); }
  get names(): string[] { return [...this.buddies.map((b) => b.name), ...this.coming.map((b) => b.name)]; }

  // --- Who is there ------------------------------------------------------------------------

  add(name: string): boolean {
    if (this.names.length >= MOST_BUDDIES) return false;
    const looks = [...this.buddies.map((b) => LOOKS.findIndex((l) => l.outfit === b.player.outfit)), ...this.coming.map((b) => b.look)], look = [0, 1, 2].find((k) => !looks.includes(k)) ?? 0;
    this.coming.push({ name: tidyName(name, [...this.names, this.owner?.name ?? ''], USUAL_NAMES[look]), look });
    this.onChange?.();
    return true;
  }
  remove(name: string): void {
    const c = this.coming.findIndex((b) => b.name === name), b = this.buddies.find((x) => x.name === name);
    if (c >= 0) this.coming.splice(c, 1);
    if (b) this.part(b, true);
    this.onChange?.();
  }
  /** It goes. What it carries stays here, when it is sent away in the middle of the game. */
  private part(b: Buddy, leaves: boolean): void {
    b.drop();
    const { server } = b.body.here ? b.body : { server: null };
    if (leaves && server && !b.body.creative && !b.player.stats.dead) { const inv = b.player.inventory; for (const s of [...inv.slots.splice(0), ...inv.armor, inv.offhand]) if (s) server.throwItem(b.player, s, true); inv.slots = new Array(36).fill(null); }
    this.dims.of(b.id)?.chunks.letGo(`buddy:${b.id}`);
    this.dims.leave(b.id);
    this.buddies.splice(this.buddies.indexOf(b), 1);
    if (this.question?.by === b) this.question = null;
    if (this.last?.buddy === b) this.last = null;
  }
  /** One whose only life is over. */
  lose(b: Buddy): void { const n = b.name; this.part(b, false); this.tell([{ s: `${n} is gone for good`, c: '#ff8080' }]); this.onChange?.(); }
  rename(from: string, to: string): string | null {
    const others = this.names.filter((n) => n !== from), name = tidyName(to, [...others, this.owner?.name ?? ''], from), b = this.buddies.find((x) => x.name === from), c = this.coming.find((x) => x.name === from);
    if (c) c.name = name;
    if (b) {
      b.player.name = name;
      // Whoever sees it learns the name anew.
      for (const o of this.dims.players()) if (o.others.delete(b.player.entityId)) o.send({ t: 'playerRemove', id: b.player.entityId });
    }
    this.onChange?.();
    return b || c ? name : null;
  }

  /** The owner is there: the others arrive beside them, or where they were. */
  private arrive(): void {
    const o = this.owner, realm = this.dims.of(this.ownerId);
    if (!this.coming.length || !o || !realm || this.dims.travelling(this.ownerId) || !realm.server.world.settled(o.x, o.z, 16) || (!o.onGround && !o.flying && o.gameMode !== 'spectator')) return;
    const s = this.coming[0], fresh = s.x === undefined || (s.stance?.kind ?? 'follow') === 'follow' || s.dimension !== o.dimension;
    let at = { x: s.x ?? o.x, y: s.y ?? o.y, z: s.z ?? o.z };
    if (fresh || !realm.server.world.settled(at.x, at.z, 8)) {
      // (One that waits somewhere far off is there when its ground is.)
      if (!fresh) { realm.chunks.hold(`buddy:wait${s.look}`, at.x, at.z, 1); if (++this.waited < 400) return; }
      const near = Math.hypot(at.x - o.x, at.z - o.z) < 24 && s.dimension === o.dimension && s.x !== undefined, a = Math.PI * 2 * (this.buddies.length / 3) + 0.6;
      const f = near ? { ...at } : footing(realm.server.world, o.x + Math.cos(a) * 2.5, o.y, o.z + Math.sin(a) * 2.5, 6, (x, _y, z) => Math.hypot(x + 0.5 - o.x, z + 0.5 - o.z) > 1.2);
      at = near ? at : f ? { x: f.x + 0.5, y: f.y, z: f.z + 0.5 } : { x: o.x, y: o.y, z: o.z };
    }
    this.waited = 0;
    realm.chunks.letGo(`buddy:wait${s.look}`);
    this.coming.shift();
    const inv = new Inventory(), stats = new PlayerStats();
    if (s.inventory) inv.load(s.inventory);
    if (s.stats) stats.load(s.stats);
    const mode: GameMode = o.gameMode === 'creative' ? 'creative' : 'survival';
    const p = createServerPlayer({ id: `buddy-${s.look}`, name: s.name, ...at, yaw: s.yaw, gameMode: mode, inventory: inv, stats, send: () => undefined, ender: s.ender, spawnPoint: s.spawnPoint ?? null, dimension: o.dimension });
    p.outfit = LOOKS[s.look].outfit;
    p.helper = true;
    const b = new Buddy(this, p);
    if (s.stance) b.stance = s.stance;
    this.dims.join(p);
    this.buddies.push(b);
    if (s.x === undefined) this.at(20 + this.buddies.length * 25, () => b.say(any(mode === 'creative' ? ['hey! what are we building?', "hi, i'm ready to build", 'yo, tell me what to build'] : ["hey! i'm with you, what should i do?", "hi! let's survive this. want me to get wood?", 'yo, ready when you are'])));
    this.onChange?.();
  }
  private waited = 0;

  save(): SavedCrew {
    const look = (b: Buddy) => Math.max(0, LOOKS.findIndex((l) => l.outfit === b.player.outfit));
    return {
      buddies: [...this.buddies.filter((b) => !(this.hardcore && b.player.stats.dead)).map((b): SavedBuddy => {
        const p = b.player, dead = p.stats.dead;
        return { name: p.name, look: look(b), x: p.x, y: p.y, z: p.z, yaw: p.yaw, dimension: p.dimension, inventory: b.body.here ? b.body.server.savedInventory(p) : p.inventory.snapshot(), ...(dead ? {} : { stats: p.stats.save() }), spawnPoint: p.spawnPoint, ender: savedEnder(p), stance: b.stance };
      }), ...this.coming.map((b) => ({ ...b }))],
      ...(this.home ? { home: this.home } : {}),
    };
  }

  // --- A tick ----------------------------------------------------------------------------------

  tick(): void {
    this.ticks++;
    const main = this.dims.main.server;
    if (this.ticks % 10 === 0) this.arrive();
    if (!this.coming.length && this.unheard.length) for (const t of this.unheard.splice(0)) this.heard(t);
    for (let i = 0; i < this.later.length; i++) if (this.later[i].tick <= this.ticks) this.later.splice(i--, 1)[0].run();
    if (this.question && this.question.until < this.ticks) this.question = null;
    if (!this.buddies.length) return;
    this.presents();
    // What they think in a tick is little, whoever it is that thinks: they take turns at being first.
    this.clock.begin(2.5);
    const all = [...this.buddies], n = all.length;
    for (let i = 0; i < n; i++) {
      const b = all[(i + this.turn) % n];
      this.hold(b);
      b.tick();
    }
    this.turn++;
    if (this.ticks % 20 === 0) { this.modes(); this.mind(); }
    void main;
  }
  private readonly held = new Map<string, string>();
  /** The land around each of them is there. */
  private hold(b: Buddy): void {
    const r = this.dims.of(b.id);
    if (!r) return;
    const x = Math.floor(b.player.x / 16), z = Math.floor(b.player.z / 16), key = `${r.server.world.dimension.id}|${x},${z}`, was = this.held.get(b.id);
    if (was === key) return;
    if (was) this.dims.get(was.split('|')[0])?.chunks.letGo(`buddy:${b.id}`);
    r.chunks.hold(`buddy:${b.id}`, x * 16 + 8, z * 16 + 8, 3);
    this.held.set(b.id, key);
  }
  /** They play as the player does. */
  private modes(): void {
    const m = this.owner?.gameMode;
    if (m !== 'creative' && m !== 'survival') return;
    for (const b of this.buddies) if (b.player.gameMode !== m && b.player.gameMode !== 'spectator' && b.body.here) { b.drop(); b.body.server.setGameMode(b.player, m); b.body.physics.flying = false; }
  }

  /** What the player has just thrown: it may be meant for one of them. */
  private presents(): void {
    const o = this.owner, r = this.dims.of(this.ownerId);
    if (!o || !r || !this.buddies.length) return;
    if (this.knew.size > 300) { this.knew.clear(); this.taken.clear(); }
    for (const e of r.server.entities.items.values()) {
      if (this.knew.has(e.id)) continue;
      this.knew.add(e.id);
      if (e.age > 3 || e.pickupDelay < 30 || o.stats.dead) continue;
      const d = (p: Spot) => Math.hypot(e.x - p.x, e.z - p.z);
      if (d(o) < 1.6 && !this.buddies.some((b) => b.player.dimension === o.dimension && d(b.player) < d(o))) this.thrown.set(e.id, { tick: this.ticks, item: e.stack.item, count: e.stack.count, e });
    }
    for (const [id, t] of this.thrown) {
      if (r.server.entities.items.has(id)) { if (this.ticks - t.tick > 300) this.thrown.delete(id); continue; }
      this.thrown.delete(id);
      const b = [...this.buddies].sort((p, q) => Math.hypot(t.e.x - p.player.x, t.e.z - p.player.z) - Math.hypot(t.e.x - q.player.x, t.e.z - q.player.z))[0];
      if (Math.hypot(t.e.x - b.player.x, t.e.z - b.player.z) < 2.6 && b.body.count(t.item)) b.thank(t.item, t.count);
    }
  }
  /** Something that was thrown to this one: it lies nearer to it than to any other, and has come to rest. */
  gift(b: Buddy): number | null {
    for (const [id, t] of this.thrown) {
      const e = b.body.server.entities.items.get(id);
      if (!e || this.ticks - t.tick < 12 || this.taken.has(id)) continue;
      const d = (x: Buddy) => Math.hypot(e.x - x.player.x, e.y - x.player.y, e.z - x.player.z);
      if (d(b) > 7 || this.buddies.some((o) => o !== b && !o.busy && d(o) < d(b))) continue;
      this.taken.add(id);
      return id;
    }
    return null;
  }

  private at(ticks: number, run: () => void): void { this.later.push({ tick: this.ticks + ticks, run }); }

  // --- Talking ------------------------------------------------------------------------------------

  say(b: Buddy, text: string): void { this.tell([{ s: `<${b.name}> `, c: LOOKS.find((l) => l.outfit === b.player.outfit)?.colour }, { s: text.replace(/\bI\b/g, 'i') }]); }
  /** Ask the player something that takes a yes or a no. */
  ask(b: Buddy, text: string, yes: () => void, no: () => void = () => undefined): void { this.say(b, text); this.question = { by: b, until: this.ticks + 1200, yes, no }; this.last = { buddy: b, tick: this.ticks }; }
  private pleaded = new Map<string, number>();
  plead(b: Buddy, key: string, text: string, wait: number): void { const k = `${b.id}${key}`; if ((this.pleaded.get(k) ?? 0) > this.ticks) return; this.pleaded.set(k, this.ticks + wait); this.say(b, text); }

  /** Others who have nothing to do take part in a building. */
  share(b: Buddy, s: Site, words: string): void { if (this.together) for (const o of this.buddies) if (o !== b && !o.order && !o.queue.length && !o.body.dead) { o.site = s; o.queue.push({ do: 'build', words }); this.at(15, () => this.say(o, any(["i'll help", 'helping', 'on it too']))); } this.together = false; }
  private together = false;
  /** In survival a building takes a lot: the player may bring some of it. */
  request(b: Buddy, s: Site): void {
    const want = new Map<string, number>();
    for (const c of s.left) if (c.item) want.set(c.item, (want.get(c.item) ?? 0) + 1);
    const l = [...want].filter(([i]) => getItem(i)?.block !== null).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([i, n]) => `${n} ${display(i, n)}`);
    if (l.length) this.at(40, () => this.say(b, `we need ${l.join(', ')}. i'll get it, but it goes faster if you bring some and throw it to me`));
  }

  /** The player wrote something. */
  heard(text: string): void {
    const h = hear(text, this.buddies.map((b) => b.name)), all = [...this.buddies];
    // What is said while somebody is still on the way waits until all are there to hear it.
    if (this.coming.length) { if (!all.length && !this.unheard.length) this.tell([{ s: 'They are on their way', c: '#aaaaaa' }]); if (this.unheard.length < 8) this.unheard.push(text); return; }
    if (!all.length) { this.tell([{ s: 'Nobody is here to answer. Bots can be added in the game menu.', c: '#aaaaaa' }]); return; }
    const o = this.owner, by = (l: Buddy[]) => [...l].sort((a, b) => this.far(a) - this.far(b)), named = h.to && h.to !== 'all' ? all.filter((b) => (h.to as string[]).includes(b.name)) : null;
    const recent = this.last && this.ticks - this.last.tick < 500 && all.includes(this.last.buddy) ? this.last.buddy : null, one = named?.[0] ?? recent ?? by(all)[0];
    if (!o) return;
    if (h.lost || !h.orders.length) {
      if (named && !h.lost) { this.say(one, any(['yeah?', "what's up?", 'yes?'])); this.last = { buddy: one, tick: this.ticks }; return; }
      if (/\b(build|construct|create|make)\b/i.test(text)) { this.say(one, `i don't know how to build that. i can build a ${BUILDINGS}`); return; }
      this.say(one, any(["i didn't get that. ask \"what can you do\"", "not sure what you mean. try \"what can you do\"", 'hm? say it another way']));
      return;
    }
    const later = /\b(then|after|afterwards|also|next|when (you|u)r?e? ?(are )?done)\b/i.test(text) && !/^\s*then\b.*,/i.test(text);
    h.orders.forEach((order, i) => this.pass(order, h.to === 'all' ? all : named, one, all, i > 0 || later, i));
  }
  private far(b: Buddy): number { const o = this.owner!; return b.player.dimension === o.dimension ? Math.hypot(b.player.x - o.x, b.player.y - o.y, b.player.z - o.z) : 9999; }

  private pass(o: Order, to: Buddy[] | null, one: Buddy, all: Buddy[], after: boolean, i: number): void {
    const reply = (b: Buddy, text: string, k = 0) => this.at(6 + k * 14 + i * 8, () => { if (this.buddies.includes(b)) this.say(b, text); });
    const q = this.question;
    if (o.do === 'yes' || o.do === 'no') {
      if (q) { this.question = null; if (o.do === 'yes') q.yes(); else { q.no(); reply(q.by, any(['ok, no problem', 'alright', 'ok then'])); } } else if (o.do === 'no') reply(one, any(['ok', 'alright']));
      return;
    }
    if (o.do === 'social') {
      const lines: Record<typeof o.kind, string[]> = {
        hello: ['hey!', 'hi!', 'yo'], bye: ['see you!', 'bye!', 'later'], thanks: ['no problem', 'np', 'anytime', 'yw'], praise: ['thanks!', 'we make a good team', 'hehe thanks'], insult: ["ouch. i'm trying my best", 'ok i deserved that', "tell me what to do better"], sorry: ['all good', 'no worries', "it's fine"],
        joke: ['why did the skeleton stay home? he had no body to go with', 'what is a sheep in a volcano? cooked mutton', "i told a zombie a joke. it was over its head, that's why it has none", 'what do you call a cow that mines? ground beef'], laugh: ['haha', 'lol', 'xd'], love: ['aw, you too', '<3'], ok: ['ok'],
      };
      (to ?? (o.kind === 'hello' ? all : [one])).forEach((b, k) => reply(b, any(lines[o.kind]), k));
      return;
    }
    if (o.do === 'ask') { (to ?? (['where', 'health', 'doing', 'bag'].includes(o.about) && all.length > 1 && !this.last ? all : [one])).forEach((b, k) => reply(b, b.answer(o), k)); for (const b of to ?? [one]) this.last = { buddy: b, tick: this.ticks }; return; }
    if (o.do === 'rename') { const b = to?.[0] ?? one, name = this.rename(b.name, o.name.replace(/\b\p{L}/gu, (c) => c.toUpperCase())); if (name) reply(b, any([`i'm ${name} now`, `${name}, i like it`, `ok, call me ${name}`])); return; }
    if (o.do === 'sethome') { const p = this.owner!; this.home = { x: p.x, y: p.y, z: p.z, dimension: p.dimension }; reply(one, any(['got it, this is home', 'ok, home is here'])); return; }
    if (o.do === 'stop') { this.question = null; (to ?? all).forEach((b, k) => { const was = b.busy; b.drop(); if (!was && b.stance.kind === 'follow') b.take({ do: 'stay' }); reply(b, was ? any(['ok, stopped', 'stopping']) : any(['ok, waiting here', 'staying here']), k); }); return; }
    const move = ['follow', 'stay', 'come', 'home', 'guard', 'sleep', 'equip', 'eat', 'store', 'dropall', 'fight', 'gear', 'survive'].includes(o.do);
    let who = to ?? (move ? all : null);
    if (!who) {
      // Whoever was spoken to last, or else the nearest who is free.
      const free = all.filter((b) => !b.busy).sort((a, b) => this.far(a) - this.far(b));
      who = [free.includes(one) || after ? one : free[0] ?? one];
      if (o.do === 'build') this.together = true;
    } else if (o.do === 'build' && who.length > 1) { this.together = true; who = [who[0]]; }
    // What is counted is shared out among those it was said to.
    const share = who.length > 1 && 'n' in o && o.n ? { ...o, n: Math.ceil(o.n / who.length) } as Order : o;
    who.forEach((b, k) => {
      const again = after && b.busy;
      if (o.do === 'guard') { const p = this.owner!; b.drop(); b.stance = o.here ? { kind: 'guard', x: p.x, y: p.y, z: p.z, dimension: p.dimension } : { kind: 'follow' }; }
      else b.take(share, after);
      this.last = { buddy: b, tick: this.ticks };
      if (again) return;
      const lines: Partial<Record<Order['do'], string[]>> = {
        follow: ['following you', 'right behind you', 'coming with you'], stay: ['ok, waiting here', "i'll stay here", 'staying'], come: ['coming', 'omw', 'on my way'], guard: ["i've got your back", "i'll keep you safe", 'nobody gets past me'], home: ['heading home', 'going home'], fight: ['on it!', 'where are they', "let's go"], sleep: ['good idea', 'going to bed'],
        hunt: ['on it', 'consider it dead', "it won't know what hit it"], chop: ['going for wood', 'ok, chopping'], harvest: ['on it', 'going to the farm'], gear: ['ok, getting better gear', 'time to gear up'], survive: ["ok, i'll get us going", "i'm on it, i'll start with the basics"], undo: ['ok, taking it down', 'removing it'], mine: ['off to the mines', 'going mining'], light: ['on it, lighting this up'], clear: ['clearing it', 'on it'], dig: ['digging'], goto: ['on my way'], explore: ['going to have a look around'], store: ['ok'], breed: ['ok, looking for a pair'], materials: ['ok, wood and stone first'],
      };
      const l = o.do === 'get' ? any(['ok, getting', "i'll get", 'on it,']) + ` ${o.n ? `${(share as { n: number }).n} ` : ''}${this.word(o.item, o.n ?? 2)}` : lines[o.do] && any(lines[o.do]!);
      if (l) reply(b, l, k);
    });
  }
  private word(item: string, n: number): string { return item === '#logs' ? 'wood' : item === '#planks' ? 'planks' : item === '#wool' ? 'wool' : item === '#meal' ? 'food' : item.startsWith('tool:') ? `a ${item.slice(5)}` : item === 'wear:all' ? 'armor' : item.startsWith('wear:') ? item.slice(5) : item.startsWith('set:') ? `${item.slice(4)} armor` : display(item, getItem(item)?.maxStack === 1 && n === 2 ? 1 : n); }

  // --- Thinking of the player ----------------------------------------------------------------------

  private quiet = 0;
  private nights = -1;
  /** Once a second: does anybody need something, or have an idea? */
  private mind(): void {
    const o = this.owner, main = this.dims.main.server;
    if (!o || o.stats.dead || this.dims.travelling(o.id)) return;
    const near = this.buddies.filter((b) => !b.player.stats.dead && b.body.here && b.player.dimension === o.dimension && this.far(b) < 14).sort((a, b) => this.far(a) - this.far(b)), idle = near.filter((b) => !b.busy), b = idle[0];
    if (this.buddies.some((x) => x.busy) || this.question) this.quiet = 0; else this.quiet++;
    if (!b) return;
    const survival = o.gameMode === 'survival', time = main.sim.time.day % 24000, day = Math.floor(main.sim.time.day / 24000);
    if (survival) {
      // Hungry or hurt: share what there is to eat.
      const meal = b.work.food() >= 0;
      if ((o.stats.food <= 8 || (o.stats.health <= 8 && o.stats.food < 18)) && meal && !this.has(o)) { this.once('feed', 3000, () => { this.say(b, any(['you look hungry, take this', 'here, eat something'])); b.take({ do: 'give', item: '#meal', n: 3 }); }); return; }
      if (time > 11600 && time < 12800 && this.nights !== day && o.dimension.includes('overworld') && main.world.dimension.natural) {
        this.nights = day;
        const home = this.home;
        if (home && home.dimension === o.dimension) this.say(b, Math.hypot(home.x - o.x, home.z - o.z) > 24 ? "it's getting dark, let's go home" : "it's getting dark, stay close");
        else this.ask(b, any(["it's getting dark. should i build us a small house?", "night is coming and we have no house. want me to build one?"]), () => { this.together = true; b.take({ do: 'build', words: 'build a small house' }); });
        return;
      }
      if (this.quiet > 200) { this.quiet = 0; const next = b.work.next(); if (next) this.once('idea', 4800, () => this.ask(b, any([`nothing to do? i could go on with ${next.say}. ok?`, `should i start ${next.say}?`]), () => b.take({ do: 'gear' }))); }
    } else if (this.quiet > 150 && o.gameMode === 'creative') { this.quiet = 0; const what = any(['a tower', 'a castle', 'a house', 'a lighthouse', 'a fountain', 'a bridge']); this.once('idea', 6000, () => this.ask(b, `want me to build ${what} here?`, () => { this.together = true; b.take({ do: 'build', words: `build ${what}` }); })); }
  }
  private has(o: ServerPlayer): boolean { return o.inventory.slots.some((s) => s && (getItem(s.item)?.food?.nutrition ?? 0) >= 5); }
  private readonly did = new Map<string, number>();
  private once(key: string, wait: number, run: () => void): void { if ((this.did.get(key) ?? 0) > this.ticks) return; this.did.set(key, this.ticks + wait); run(); }

  /** They are not here any more (the world is closed). */
  leave(): void { for (const b of [...this.buddies]) { this.dims.of(b.id)?.chunks.letGo(`buddy:${b.id}`); this.dims.leave(b.id); } this.buddies.length = 0; }
}
