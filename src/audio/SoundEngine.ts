import INDEX_JSON from './bank/index.json';
import type { SoundName } from './names';

/** What a sound belongs to: each has its own slider in Music & Sounds. */
export type SoundCategory = 'effects' | 'ambient' | 'weather' | 'player' | 'hostile' | 'friendly' | 'ui';
export const SOUND_CATEGORIES: readonly SoundCategory[] = ['effects', 'ambient', 'weather', 'player', 'hostile', 'friendly', 'ui'];

export interface PlayOptions {
  /** World position; omitted for sounds heard "in the head" (UI, the player's own body). */
  x?: number; y?: number; z?: number;
  /** Vanilla volume: above 1 it carries further (16 blocks per unit), not louder. */
  volume?: number;
  pitch?: number;
  /** Under another slider than its own (a player's footsteps are the player's, not the block's). */
  category?: SoundCategory;
  /** Milliseconds a sound that is not decoded yet may be late (long ones that need not be in time). */
  patience?: number;
}

interface Index {
  groups: string[];
  categories: SoundCategory[];
  /** [group, category, offset, bytes and seconds of each variant, 1 for a loop]. */
  events: Record<string, [number, number, number[], 1?]>;
  /** Events that are another one at another pitch and volume. */
  same: Record<string, [string, number, number]>;
}
const INDEX = INDEX_JSON as unknown as Index;
const BANKS = import.meta.glob<string>('./bank/*.mp3', { eager: true, query: '?url', import: 'default' });

export const ALL_SOUNDS: readonly SoundName[] = [...Object.keys(INDEX.events), ...Object.keys(INDEX.same)].sort() as SoundName[];
const KNOWN: ReadonlySet<string> = new Set(ALL_SOUNDS);
export const hasSound = (name: string): name is SoundName => KNOWN.has(name);
export const categoryOf = (name: SoundName): SoundCategory => INDEX.categories[INDEX.events[INDEX.same[name]?.[0] ?? name][1]];
export const variantCount = (name: SoundName): number => INDEX.events[INDEX.same[name]?.[0] ?? name][2].length / 3;

/** How many sounds may be heard at once; past that, less important and fainter ones give way (vanilla has 247 channels, a phone does not). */
export const MAX_VOICES = 56, MAX_VOICES_TOUCH = 32;
/** The same sound at most this often at once, and at most twice within 35 ms: ten arrows landing together are not ten times one arrow. */
export const MAX_SAME = 7;
const BURST_MS = 35;
/** How much of one side is heard on the other: some 11 dB less. */
const LEAK = 0.26;
/** A sound that is not decoded yet may start this late (on a slow phone it may take that); later it would no longer belong to what is seen. */
const LATE_MS = 450;
/** Decoded sounds kept: 32 MB is about three minutes. What lives and lies about must all fit, or it is thrown out and unpacked again and again, and comes late each time. */
const CACHE_BYTES = 110e6, CACHE_BYTES_TOUCH = 48e6;
/** So many sounds are unpacked ahead of time at once; one that is needed now does not stand in that line. */
const AHEAD = 2;
const PRIORITY: Record<SoundCategory, number> = { ui: 5, player: 4, hostile: 3, effects: 2, friendly: 2, weather: 1, ambient: 1 };

/** What each slider lets one hear. */
const PREVIEW: Record<SoundCategory, [SoundName, number, number?]> = {
  effects: ['block.wood.break', 1, 0.8], ambient: ['ambient.cave', 0.8], weather: ['weather.rain', 0.7], player: ['entity.player.attack.strong', 1], hostile: ['entity.zombie.ambient', 1], friendly: ['entity.cow.ambient', 0.8], ui: ['ui.button.click', 0.6],
};

interface Voice { cat: SoundCategory; name: string; score: number; src: AudioBufferSourceNode; gain: GainNode; at: number; world: boolean }
interface Clip { buffer: AudioBuffer; lead: number; bytes: number; used: number }
interface Loop { name: SoundName; volume: number; pitch: number; gain: GainNode | null; src: AudioBufferSourceNode | null }

/**
 * How loud a sound is at a distance (vanilla: linear, silent at 16 blocks
 * times its volume, never louder than its volume).
 */
export function heard(volume: number, distance: number): number {
  return Math.min(1, volume) * Math.max(0, 1 - distance / (16 * Math.max(1, volume)));
}

/**
 * Plays the game's recordings (built by tools/sounds) through Web Audio.
 *
 * - The audio context starts on the first key press, click or touch
 *   (browsers refuse sound before that) and suspends while the tab is hidden.
 * - The recordings come in one file per group: blocks and the player first,
 *   the rest once those are here. They stay compressed; what is likely to
 *   be heard soon is decoded ahead of time and kept while there is room.
 *   Of a sound in several takes, one that is ready is played rather than
 *   one that would have to be waited for.
 * - Every sound goes through the gain of its category, then through the water
 *   when the ears are under it, then a limiter, then the master volume.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muffle: BiquadFilterNode | null = null;
  private buses = new Map<SoundCategory, GainNode>();
  private banks = new Map<number, ArrayBuffer>();
  private fetching = new Map<number, Promise<void>>();
  private clips = new Map<string, Clip>();
  private decoding = new Map<string, Promise<Clip | null>>();
  /** What is to be decoded ahead of time, and how many are at it. */
  private queue = new Set<string>();
  /** The other takes of those: once there is one of each. */
  private spare = new Set<string>();
  private ahead = 0;
  private cached = 0;
  private voices = new Set<Voice>();
  private loops = new Map<string, Loop>();
  private lastVariant = new Map<string, number>();
  private burst = new Map<string, number[]>();
  private volume = 1;
  private levels = Object.fromEntries(SOUND_CATEGORIES.map((c) => [c, 1])) as Record<SoundCategory, number>;
  private ears = { x: 0, y: 0, z: 0 };
  private waiting: (() => void)[] = [];
  /** Rises when the world's sounds are all stopped: what is still being decoded then is not played any more. */
  private era = 0;
  readonly maxVoices: number;
  private readonly room: number;
  /** How many times each sound was asked for (for tests and the debug screen), and what became of them. */
  readonly played: Record<string, number> = {};
  readonly stats = { started: 0, /** Had to be waited for, and the longest of it in ms. */ waited: 0, worst: 0, late: 0, faint: 0, crowded: 0, failed: 0, peak: 0 };

  constructor() {
    const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    this.maxVoices = touch ? MAX_VOICES_TOUCH : MAX_VOICES;
    this.room = touch ? CACHE_BYTES_TOUCH : CACHE_BYTES;
    if (typeof window === 'undefined') return;
    const unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend().catch(() => undefined);
      else void this.ctx.resume().catch(() => undefined);
    });
    void this.load();
  }

  get started(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** The context and where music joins the mix, once there is one. */
  get output(): { ctx: AudioContext; master: AudioNode } | null {
    return this.ctx && this.master ? { ctx: this.ctx, master: this.master } : null;
  }

  /** Call when there is a context to play with. */
  onStart(f: () => void): void { if (this.ctx) f(); else this.waiting.push(f); }

  /** Create or resume the audio context (must run inside a user gesture). */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        const ctx = this.ctx = new Ctx({ latencyHint: 'interactive' });
        this.master = ctx.createGain();
        this.master.gain.value = this.volume;
        // Only there for the crowd and the explosion: one sound alone passes untouched.
        const lim = ctx.createDynamicsCompressor();
        lim.threshold.value = -7; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.16;
        this.muffle = ctx.createBiquadFilter();
        this.muffle.type = 'lowpass';
        this.muffle.frequency.value = 20000;
        this.muffle.connect(lim).connect(this.master).connect(ctx.destination);
        // Some of what one ear hears reaches the other, as it does around a head: without that, a sound at the side is in one earphone only.
        const world = ctx.createGain(), sides = ctx.createChannelSplitter(2), both = ctx.createChannelMerger(2);
        world.channelCount = 2; world.channelCountMode = 'explicit'; world.channelInterpretation = 'speakers';
        world.connect(sides);
        for (const from of [0, 1]) for (const to of [0, 1]) {
          const g = ctx.createGain();
          g.gain.value = from === to ? 0.92 : LEAK;
          sides.connect(g, from).connect(both, 0, to);
        }
        both.connect(this.muffle);
        for (const c of SOUND_CATEGORIES) {
          const g = ctx.createGain();
          g.gain.value = this.levels[c];
          g.connect(c === 'ui' ? lim : world);
          this.buses.set(c, g);
        }
        for (const f of this.waiting.splice(0)) f();
        this.warm();
      }
      if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => undefined);
    } catch { /* no audio on this device */ }
  }

  // ---- Getting the recordings ----

  /** Every bank, the ones needed at once first; a failed one is tried again when a sound of it is asked for. */
  private async load(): Promise<void> {
    const order = ['blocks', 'player'];
    const id = (g: string) => INDEX.groups.indexOf(g);
    await Promise.all(order.map((g) => this.bank(id(g))));
    for (const g of INDEX.groups) if (!order.includes(g)) await this.bank(id(g));
  }

  /** All banks are here (for tests). */
  get loaded(): boolean { return this.banks.size === INDEX.groups.length; }

  private bank(i: number): Promise<void> {
    if (this.banks.has(i)) return Promise.resolve();
    let p = this.fetching.get(i);
    if (!p) {
      p = (async () => {
        for (let tries = 0; tries < 3; tries++) {
          try {
            const r = await fetch(BANKS[`./bank/${INDEX.groups[i]}.mp3`]);
            if (!r.ok) throw new Error(String(r.status));
            this.banks.set(i, await r.arrayBuffer());
            this.warm();
            return;
          } catch { await new Promise((ok) => setTimeout(ok, 700 * 3 ** tries)); }
        }
        this.stats.failed++;
      })().finally(() => this.fetching.delete(i));
      this.fetching.set(i, p);
    }
    return p;
  }

  /** What is heard in the first minute is decoded before it is asked for. */
  private warm(): void {
    if (!this.ctx) return;
    for (const n of ['ui.button.click', 'ui.hotbar.select', 'ui.screen.open', 'ui.screen.close', 'entity.player.hurt', 'entity.player.attack.strong', 'entity.player.attack.weak', 'entity.player.attack.crit', 'entity.item.pickup',
      'block.grass.step', 'block.grass.break', 'block.gravel.step', 'block.gravel.break', 'block.stone.step', 'block.stone.break', 'block.wood.step', 'block.wood.break', 'block.sand.step']) if (hasSound(n)) this.ready(n);
  }

  /** Decode a sound ahead of time, when nothing more urgent is to be done; one that is here already is kept longer. */
  ready(name: SoundName): void {
    const of = INDEX.same[name]?.[0] ?? name, ev = INDEX.events[of];
    if (!this.ctx || !this.banks.has(ev[0])) return;
    const missing: string[] = [], n = ev[2].length / 3;
    for (let v = 0; v < n; v++) {
      const key = `${of}/${v}`, have = this.clips.get(key);
      if (have) have.used = performance.now();
      else if (!this.decoding.has(key)) missing.push(key);
    }
    if (!missing.length) return;
    const none = missing.length === n && !missing.some((k) => this.queue.has(k));
    missing.forEach((k, i) => { if (none && i === 0) this.queue.add(k); else if (!this.queue.has(k)) this.spare.add(k); });
    this.pump();
  }

  private pump(): void {
    for (const from of [this.queue, this.spare]) for (const key of from) {
      if (this.ahead >= AHEAD) return;
      from.delete(key);
      if (this.clips.has(key) || this.decoding.has(key)) continue;
      const cut = key.lastIndexOf('/');
      this.ahead++;
      void Promise.resolve(this.clip(key.slice(0, cut), Number(key.slice(cut + 1)))).finally(() => { this.ahead--; this.pump(); });
    }
  }

  private clip(of: string, variant: number): Clip | Promise<Clip | null> {
    const key = `${of}/${variant}`, have = this.clips.get(key);
    if (have) { have.used = performance.now(); return have; }
    let p = this.decoding.get(key);
    if (!p) {
      p = this.decode(of, variant).then((c) => {
        this.decoding.delete(key);
        if (c) { this.clips.set(key, c); this.cached += c.bytes; this.trim(); }
        return c;
      });
      this.decoding.set(key, p);
    }
    return p;
  }

  private async decode(of: string, variant: number): Promise<Clip | null> {
    const [group, , cuts, loop] = INDEX.events[of];
    if (!this.banks.has(group)) await this.bank(group);
    const all = this.banks.get(group);
    if (!all || !this.ctx) return null;
    try {
      const at = cuts[variant * 3];
      const buffer = await this.ctx.decodeAudioData(all.slice(at, at + cuts[variant * 3 + 1]));
      // The coder puts a few hundredths of a second of silence in front; a footstep must not wait for that.
      let lead = 0;
      if (!loop) {
        const d = buffer.getChannelData(0), most = Math.min(d.length, Math.floor(buffer.sampleRate * 0.06));
        while (lead < most && Math.abs(d[lead]) < 0.0015) lead++;
        lead = Math.max(0, lead / buffer.sampleRate - 0.001);
      }
      return { buffer, lead, bytes: buffer.length * buffer.numberOfChannels * 4, used: performance.now() };
    } catch { this.stats.failed++; return null; }
  }

  /** Forget the sounds longest unheard when there are too many. */
  private trim(): void {
    if (this.cached <= this.room) return;
    const looping = new Set([...this.loops.values()].map((l) => INDEX.same[l.name]?.[0] ?? l.name));
    for (const [key, c] of [...this.clips].sort((a, b) => a[1].used - b[1].used)) {
      if (looping.has(key.slice(0, key.lastIndexOf('/')))) continue;
      this.clips.delete(key);
      this.cached -= c.bytes;
      if (this.cached <= this.room * 0.8) break;
    }
  }

  /** Voices sounding now, decoded bytes kept (for the debug screen and tests). */
  get usage(): { voices: number; bytes: number; loops: string[] } {
    return { voices: this.voices.size, bytes: this.cached, loops: [...this.loops.values()].filter((l) => l.volume > 0).map((l) => l.name) };
  }

  // ---- Volumes ----

  private static level(v: number): number { return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; }

  /** The master volume. */
  setVolume(v: number): void {
    this.volume = SoundEngine.level(v);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
  }

  setLevel(category: SoundCategory, v: number): void {
    this.levels[category] = SoundEngine.level(v);
    const g = this.buses.get(category);
    if (g && this.ctx) g.gain.setTargetAtTime(this.levels[category], this.ctx.currentTime, 0.015);
  }

  /** Where the listener is and which way they face (radians, as the camera). */
  setListener(x: number, y: number, z: number, yaw: number, pitch: number): void {
    this.ears = { x, y, z };
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
    const ux = Math.sin(yaw) * Math.sin(pitch), uy = Math.cos(pitch), uz = Math.cos(yaw) * Math.sin(pitch);
    if (l.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz;
      l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz;
    } else {
      const old = l as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(...v: number[]): void };
      old.setPosition(x, y, z);
      old.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  /** Muffle everything while the camera is under water. */
  setUnderwater(under: boolean): void {
    if (!this.ctx || !this.muffle) return;
    this.muffle.frequency.setTargetAtTime(under ? 650 : 20000, this.ctx.currentTime, 0.05);
  }

  // ---- Playing ----

  /** Told of everything there is to hear, for the subtitles. */
  onHeard: ((name: string, at: readonly [number, number, number] | null) => void) | null = null;
  play(name: SoundName, o: PlayOptions = {}): void {
    if (!hasSound(name)) { this.stats.failed++; return; }
    this.played[name] = (this.played[name] ?? 0) + 1;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const [of, pitch, loud] = INDEX.same[name] ?? [name, 1, 1];
    const cat = o.category ?? categoryOf(name), volume = (o.volume ?? 1) * loud;
    if (this.volume <= 0 || this.levels[cat] <= 0 || volume <= 0) return;
    const placed = o.x !== undefined && o.y !== undefined && o.z !== undefined;
    const near = placed ? heard(volume, Math.hypot(o.x! - this.ears.x, o.y! - this.ears.y, o.z! - this.ears.z)) : Math.min(1, volume);
    if (near < 0.004) { this.stats.faint++; return; }
    this.onHeard?.(name, placed ? [o.x!, o.y!, o.z!] : null);
    const now = performance.now(), just = (this.burst.get(of) ?? []).filter((t) => now - t < BURST_MS);
    if (just.length >= 2) { this.stats.crowded++; return; }
    just.push(now);
    this.burst.set(of, just);
    // Any variant but the last one.
    const n = INDEX.events[of][2].length / 3, last = this.lastVariant.get(of);
    let v = Math.floor(Math.random() * (last === undefined || n < 2 ? n : n - 1));
    if (last !== undefined && n > 1 && v >= last) v++;
    if (!this.clips.has(`${of}/${v}`)) {
      // Another take that is ready beats the right one a moment too late; the others are got ready meanwhile.
      const have: number[] = [];
      for (let i = 0; i < n; i++) if (this.clips.has(`${of}/${i}`)) have.push(i);
      const fresh = have.filter((i) => i !== last), from = fresh.length ? fresh : have;
      if (from.length) v = from[Math.floor(Math.random() * from.length)];
    }
    this.lastVariant.set(of, v);
    const go = (c: Clip) => this.start(of, c, cat, volume, (o.pitch ?? 1) * pitch, near, placed ? [o.x!, o.y!, o.z!] : null);
    const c = this.clip(of, v), era = this.era;
    if (n > 1) this.ready(of as SoundName);
    if (!(c instanceof Promise)) { go(c); return; }
    void c.then((r) => {
      if (!r || era !== this.era) return;
      const ms = performance.now() - now;
      this.stats.waited++;
      this.stats.worst = Math.max(this.stats.worst, Math.round(ms));
      if (ms > (o.patience ?? LATE_MS)) { this.stats.late++; return; }
      go(r);
    });
  }

  /** A taste of a category, for its slider: at most a second and a half of it, and the one before it stops. */
  preview(category: SoundCategory): void {
    const ctx = this.ctx, [name, volume, pitch = 1] = PREVIEW[category];
    this.played[name] = (this.played[name] ?? 0) + 1;
    if (!ctx || ctx.state !== 'running') return;
    const mine = ++this.tasting;
    void Promise.resolve(this.clip(name, Math.floor(Math.random() * variantCount(name)))).then((c) => {
      if (!c || mine !== this.tasting) return;
      for (const v of [...this.voices]) if (v.name === 'preview') this.stop(v);
      const before = new Set(this.voices);
      this.start('preview', c, category, volume, pitch, 9, null);
      for (const v of this.voices) if (!before.has(v)) { v.world = false; const t = ctx.currentTime + 1.3; v.gain.gain.setTargetAtTime(0, t, 0.08); v.src.stop(t + 0.5); }
    });
  }
  private tasting = 0;

  private start(of: string, clip: Clip, cat: SoundCategory, volume: number, pitch: number, near: number, at: [number, number, number] | null): void {
    const ctx = this.ctx!, score = PRIORITY[cat] + near * 2;
    let same = 0, weakest: Voice | null = null, twin: Voice | null = null;
    for (const v of this.voices) {
      if (v.name === of) { same++; if (!twin || v.score < twin.score) twin = v; }
      if (!weakest || v.score < weakest.score) weakest = v;
    }
    if (same >= MAX_SAME || this.voices.size >= this.maxVoices) {
      const out = same >= MAX_SAME ? twin! : weakest!;
      this.stats.crowded++;
      if (out.score > score) return;
      this.stop(out);
    }
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = clip.buffer;
    src.playbackRate.value = Math.max(0.5 / 2, Math.min(4, pitch));
    gain.gain.value = Math.min(1, volume);
    src.connect(gain);
    let tail: AudioNode = gain;
    if (at) {
      const p = ctx.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'linear';
      p.refDistance = 0;
      p.maxDistance = 16 * Math.max(1, volume);
      p.rolloffFactor = 1;
      if (p.positionX) { p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2]; }
      else (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(...at);
      gain.connect(p);
      tail = p;
    }
    tail.connect(this.buses.get(cat)!);
    const voice: Voice = { cat, name: of, score, src, gain, at: ctx.currentTime, world: cat !== 'ui' };
    this.voices.add(voice);
    this.stats.started++;
    this.stats.peak = Math.max(this.stats.peak, this.voices.size);
    src.onended = () => { this.voices.delete(voice); src.disconnect(); gain.disconnect(); tail.disconnect(); };
    src.start(0, clip.lead);
  }

  private stop(v: Voice, fade = 0.02): void {
    const t = this.ctx!.currentTime;
    this.voices.delete(v);
    v.gain.gain.setTargetAtTime(0, t, fade);
    try { v.src.stop(t + fade * 5); } catch { /* over already */ }
  }

  /**
   * A sound that goes on: `key` names the place it has (rain, the air of a
   * biome, water about the ears). Another name in the same place melts into
   * it; no name, or no volume, fades it out.
   */
  setLoop(key: string, name: SoundName | null, volume = 1, fade = 1.2, pitch = 1): void {
    const ctx = this.ctx, old = this.loops.get(key);
    if (!ctx || (ctx.state !== 'running' && !old)) return;
    if (old && (old.name !== name || volume <= 0)) {
      this.loops.delete(key);
      old.volume = 0;
      if (old.gain && old.src) {
        old.gain.gain.cancelScheduledValues(ctx.currentTime);
        old.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
        old.src.stop(ctx.currentTime + fade * 2);
      }
    }
    if (!name || volume <= 0) return;
    const now = this.loops.get(key);
    if (now) {
      if (Math.abs(now.volume - volume) > 0.004) { now.volume = volume; now.gain?.gain.setTargetAtTime(volume, ctx.currentTime, fade / 3); }
      if (now.pitch !== pitch) { now.pitch = pitch; now.src?.playbackRate.setTargetAtTime(pitch, ctx.currentTime, fade / 3); }
      return;
    }
    const loop: Loop = { name, volume, pitch, gain: null, src: null };
    this.loops.set(key, loop);
    this.played[name] = (this.played[name] ?? 0) + 1;
    const of = INDEX.same[name]?.[0] ?? name;
    void Promise.resolve(this.clip(of, 0)).then((c) => {
      if (this.loops.get(key) !== loop) return;
      if (!c) { this.loops.delete(key); return; }
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = c.buffer;
      src.playbackRate.value = loop.pitch;
      src.loop = true;
      // It begins a tenth of a second into the file and wraps there: the file goes on a little past both ends.
      src.loopStart = 0.1;
      src.loopEnd = 0.1 + INDEX.events[of][2][2];
      gain.gain.value = 0;
      src.connect(gain).connect(this.buses.get(categoryOf(loop.name))!);
      gain.gain.setTargetAtTime(loop.volume, ctx.currentTime, fade / 3);
      src.onended = () => { src.disconnect(); gain.disconnect(); };
      src.start(0, 0.1 + Math.random() * INDEX.events[of][2][2] * 0.8);
      loop.gain = gain;
      loop.src = src;
    });
  }

  /** Silence the world (leaving it, or going through a portal): its loops fade, and what still sounds with them. */
  /** Silence: all of the world's sounds, or one, or those of one kind (the `/stopsound` command). */
  hush(name?: string, category?: SoundCategory): void {
    for (const v of [...this.voices]) if (v.world && (!name || v.name === name || v.name === INDEX.same[name as SoundName]?.[0]) && (!category || v.cat === category)) this.stop(v);
  }

  stopWorld(fade = 0.6): void {
    this.era++;
    for (const key of [...this.loops.keys()]) this.setLoop(key, null, 0, fade);
    for (const v of [...this.voices]) if (v.world) this.stop(v, fade / 5);
  }
}
