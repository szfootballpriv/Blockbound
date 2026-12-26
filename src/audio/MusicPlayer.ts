import type { SoundEngine } from './SoundEngine';
import { MUSIC, type Piece } from './music';

const FILES = import.meta.glob<string>('./music/*.mp3', { eager: true, query: '?url', import: 'default' });
const fileOf = (id: string): string => FILES[`./music/${id}.mp3`];
/** The shortest of silences, to let a player element speak once while a finger is on the glass (phones ask for that). */
const HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';

/** Where the player is, as far as the music cares; null: nowhere in particular (loading). */
export type Mood = 'menu' | 'overworld' | 'nether' | 'end' | 'dragon' | null;
/** Seconds without music between two pieces: how often is a setting, as in Java (Music Frequency). */
export type MusicFrequency = 'constant' | 'frequent' | 'default';
const PAUSES: Record<MusicFrequency, readonly [number, number]> = { constant: [2, 6], frequent: [60, 180], default: [180, 480] };
const FIRST: Record<'menu' | 'world' | 'dragon', readonly [number, number]> = { menu: [0.8, 2], world: [8, 25], dragon: [0, 0.5] };
export const FADE_IN = 2.5, FADE_OUT = 2.5;
const LEVEL = 0.5, DISC_LEVEL = 1;
/** vanilla: a record is heard for 64 blocks (its volume is 4). */
export const DISC_RANGE = 64;

/**
 * One stream of music. A piece is fetched whole (two megabytes or so, packed) and
 * played from there: some hosts, Cloudflare's among them, never send a part of a
 * file, and without parts Safari plays nothing and no browser can start in the
 * middle of a record.
 */
class Deck {
  readonly el = new Audio();
  gain: GainNode | null = null;
  out: AudioNode | null = null;
  piece: Piece | null = null;
  /** Where in the piece to begin, and whether it is held, by the time it has arrived. */
  private from = 0;
  private held = false;
  private begun: (() => void) | undefined;
  /** On its way: what to call off if something else is wanted. */
  private coming: AbortController | null = null;
  private local = '';
  constructor() {
    this.el.preload = 'none';
    // A page that may not play from memory gets the file itself, as well as its host can.
    this.el.addEventListener('error', () => { if (this.piece && this.local) this.start(fileOf(this.piece.id), false); });
  }
  wire(ctx: AudioContext, to: AudioNode, between?: AudioNode): void {
    if (this.gain) return;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    const src = ctx.createMediaElementSource(this.el).connect(this.gain);
    this.out = (between ? src.connect(between) : src).connect(to);
    this.el.src = HUSH;
    void this.el.play().catch(() => undefined);
  }
  /** It has come to its end, or cannot be played. */
  get over(): boolean { return !this.coming && (this.el.ended || (!!this.el.error && !this.local)); }
  /** `begun`: called when it can be heard. */
  play(p: Piece, from = 0, begun?: () => void): void {
    this.stop();
    this.piece = p; this.from = from; this.held = false; this.begun = begun;
    const mine = this.coming = new AbortController(), file = fileOf(p.id);
    const here = (src: string, local: boolean) => { if (this.coming === mine) { this.coming = null; this.start(src, local); } else if (local) URL.revokeObjectURL(src); };
    fetch(file, { signal: mine.signal }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then((b) => here(URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })), true)).catch(() => here(file, false));
  }
  private start(src: string, local: boolean): void {
    this.forget();
    if (local) this.local = src;
    const { el, from } = this;
    // (Safari forgets a place it is given before it knows how long the piece is.)
    el.onloadedmetadata = from > 0.5 ? () => { el.onloadedmetadata = null; el.currentTime = from; } : null;
    el.src = src;
    if (this.held) el.load(); else void el.play().catch(() => undefined);
    this.begun?.();
    this.begun = undefined;
  }
  /** Keep to a record that is `seconds` in, or held. */
  follow(seconds: number, held: boolean): void {
    this.held = held;
    if (this.coming) { this.from = seconds; return; }
    const el = this.el;
    if (held === el.paused || el.ended) return;
    if (held) { el.pause(); return; }
    if (Math.abs(el.currentTime - seconds) > 1.5) el.currentTime = seconds;
    void el.play().catch(() => undefined);
  }
  private forget(): void { if (this.local) URL.revokeObjectURL(this.local); this.local = ''; }
  stop(): void {
    this.piece = null; this.begun = undefined;
    this.coming?.abort(); this.coming = null;
    this.el.onloadedmetadata = null; this.el.pause(); this.forget(); this.el.removeAttribute('src'); this.el.load();
  }
}

/**
 * The music: one piece at a time, chosen for where the player is, with quiet
 * between them. When they go somewhere else, or put a record on, the piece
 * fades out before another may begin; never do two overlap. Records come
 * from their jukebox, quieter with distance.
 */
export class MusicPlayer {
  private deck = new Deck();
  private disc = new Deck();
  private panner: PannerNode | null = null;
  private bus: GainNode | null = null;
  private mood: Mood = null;
  /** Seconds of quiet left, and what was heard of late. */
  private rest = 1;
  private recent: string[] = [];
  /** Fading out: seconds left. */
  private leaving = 0;
  private level = 1;
  private at: { key: string; piece: Piece } | null = null;
  frequency: MusicFrequency = 'default';
  /** How often each piece began (for tests). */
  readonly played: Record<string, number> = {};

  constructor(private sound: SoundEngine, private rand: () => number = Math.random) {
    sound.onStart(() => {
      const { ctx, master } = sound.output!;
      this.bus = ctx.createGain();
      this.bus.gain.value = this.level;
      this.bus.connect(master);
      this.deck.wire(ctx, this.bus);
      const p = this.panner = ctx.createPanner();
      p.panningModel = 'equalpower'; p.distanceModel = 'linear'; p.refDistance = 0; p.maxDistance = DISC_RANGE; p.rolloffFactor = 1;
      this.disc.wire(ctx, this.bus, p);
    });
  }

  /** What is playing now: a piece of music, and a record. */
  get now(): { music: Piece | null; disc: Piece | null; mood: Mood; rest: number } { return { music: this.leaving > 0 ? null : this.deck.piece, disc: this.at?.piece ?? null, mood: this.mood, rest: this.rest }; }

  setLevel(v: number): void {
    this.level = Math.max(0, Math.min(1, v));
    const o = this.sound.output;
    if (this.bus && o) this.bus.gain.setTargetAtTime(this.level, o.ctx.currentTime, 0.02);
  }

  /** Do not wait any longer (a slider asks what it sounds like). */
  soon(): void { if (!this.deck.piece && this.mood) this.rest = 0; }

  /** The player is somewhere else now. */
  setMood(m: Mood): void {
    if (m === this.mood) return;
    const was = this.mood;
    this.mood = m;
    this.leave();
    if (m) { const [a, b] = FIRST[m === 'menu' || m === 'dragon' ? m : 'world']; this.rest = a + this.rand() * (b - a) + (was ? FADE_OUT : 0); }
  }

  /** Let the piece that plays fade away. */
  private leave(): void {
    if (!this.deck.piece || this.leaving > 0) return;
    this.leaving = FADE_OUT;
    const o = this.sound.output;
    if (o && this.deck.gain) { const g = this.deck.gain.gain, t = o.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + FADE_OUT); }
  }

  /** Several times a second: `dt` seconds have gone by. */
  update(dt: number): void {
    if (!this.sound.started || !this.bus) return;
    if (this.leaving > 0) { if ((this.leaving -= dt) <= 0) { this.leaving = 0; this.deck.stop(); } return; }
    const d = this.deck;
    if (d.piece) {
      if (d.over) { d.stop(); const [a, b] = PAUSES[this.frequency]; this.rest = this.mood === 'dragon' ? 0.5 : this.mood === 'menu' ? 4 + this.rand() * 12 : a + this.rand() * (b - a); }
      return;
    }
    if (!this.mood || this.at || this.level <= 0) return;
    if (this.frequency === 'constant') this.rest = Math.min(this.rest, PAUSES.constant[1]);
    if ((this.rest -= dt) > 0) return;
    const all = MUSIC.filter((p) => p.group === this.mood), fresh = all.filter((p) => !this.recent.includes(p.id)), from = fresh.length ? fresh : all.length > 1 ? all.slice(0, -1) : all;
    const p = from[Math.floor(this.rand() * from.length)];
    this.recent = [p.id, ...this.recent].slice(0, Math.max(1, Math.floor(all.length / 2)));
    this.played[p.id] = (this.played[p.id] ?? 0) + 1;
    d.play(p, 0, () => {
      if (this.leaving > 0) return;
      const g = d.gain!.gain, t = this.sound.output!.ctx.currentTime;
      g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(LEVEL, t + FADE_IN);
    });
  }

  /** The jukebox to listen to (the nearest that plays), how far into its record it is; or none. */
  record(j: { key: string; piece: string; seconds: number; x: number; y: number; z: number } | null, paused = false): void {
    const o = this.sound.output, g = this.disc.gain?.gain;
    if (!o || !g || !this.sound.started) return;
    if (!j) {
      if (this.at) { this.at = null; g.setTargetAtTime(0, o.ctx.currentTime, 0.04); setTimeout(() => { if (!this.at) this.disc.stop(); }, 250); this.rest = Math.max(this.rest, 10); }
      return;
    }
    const p = this.panner!;
    if (p.positionX) { p.positionX.value = j.x; p.positionY.value = j.y; p.positionZ.value = j.z; }
    else (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(j.x, j.y, j.z);
    if (this.at?.key === j.key && this.at.piece.id === j.piece) {
      this.disc.follow(j.seconds, paused);
      return;
    }
    const piece = MUSIC.find((m) => m.id === j.piece);
    if (!piece) return;
    this.at = { key: j.key, piece };
    this.leave();
    this.played[piece.id] = (this.played[piece.id] ?? 0) + 1;
    this.disc.play(piece, j.seconds);
    g.cancelScheduledValues(o.ctx.currentTime);
    g.setTargetAtTime(DISC_LEVEL, o.ctx.currentTime, 0.05);
  }
}
