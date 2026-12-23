import type { SoundEngine } from './SoundEngine';
import { MUSIC, type Piece } from './music';

const FILES = import.meta.glob<string>('./music/*.mp3', { eager: true, query: '?url', import: 'default' });
const fileOf = (id: string): string => FILES[`./music/${id}.mp3`];
/** The shortest of silences, to let a player element speak once while a finger is on the glass (phones ask for that). */
const HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';

/** Where the player is, as far as the music cares; null: nowhere in particular (loading). */
export type Mood = 'menu' | 'overworld' | 'nether' | null;
/** Seconds without music between two pieces: how often is a setting, as in Java (Music Frequency). */
export type MusicFrequency = 'constant' | 'frequent' | 'default';
const PAUSES: Record<MusicFrequency, readonly [number, number]> = { constant: [2, 6], frequent: [60, 180], default: [180, 480] };
const FIRST: Record<'menu' | 'world', readonly [number, number]> = { menu: [0.8, 2], world: [8, 25] };
export const FADE_IN = 2.5, FADE_OUT = 2.5;
const LEVEL = 0.5, DISC_LEVEL = 1;
/** vanilla: a record is heard for 64 blocks (its volume is 4). */
export const DISC_RANGE = 64;

/** One stream of music: an audio element, so that a long piece is never held in memory whole. */
class Deck {
  readonly el = new Audio();
  gain: GainNode | null = null;
  out: AudioNode | null = null;
  piece: Piece | null = null;
  constructor() { this.el.preload = 'none'; }
  wire(ctx: AudioContext, to: AudioNode, between?: AudioNode): void {
    if (this.gain) return;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    const src = ctx.createMediaElementSource(this.el).connect(this.gain);
    this.out = (between ? src.connect(between) : src).connect(to);
    this.el.src = HUSH;
    void this.el.play().catch(() => undefined);
  }
  play(p: Piece, from = 0): void {
    this.piece = p;
    this.el.src = fileOf(p.id);
    if (from > 0.5) this.el.currentTime = from;
    void this.el.play().catch(() => undefined);
  }
  stop(): void { this.piece = null; this.el.pause(); this.el.removeAttribute('src'); this.el.load(); }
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
    if (m) { const [a, b] = FIRST[m === 'menu' ? 'menu' : 'world']; this.rest = a + this.rand() * (b - a) + (was ? FADE_OUT : 0); }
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
      if (d.el.ended || d.el.error) { d.stop(); const [a, b] = PAUSES[this.frequency]; this.rest = this.mood === 'menu' ? 4 + this.rand() * 12 : a + this.rand() * (b - a); }
      return;
    }
    if (!this.mood || this.at || this.level <= 0) return;
    if (this.frequency === 'constant') this.rest = Math.min(this.rest, PAUSES.constant[1]);
    if ((this.rest -= dt) > 0) return;
    const all = MUSIC.filter((p) => p.group === this.mood), fresh = all.filter((p) => !this.recent.includes(p.id)), from = fresh.length ? fresh : all.slice(0, -1);
    const p = from[Math.floor(this.rand() * from.length)];
    this.recent = [p.id, ...this.recent].slice(0, Math.max(1, Math.floor(all.length / 2)));
    this.played[p.id] = (this.played[p.id] ?? 0) + 1;
    d.play(p);
    const g = d.gain!.gain, t = this.sound.output!.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(LEVEL, t + FADE_IN);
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
      const el = this.disc.el;
      if (paused !== el.paused && !el.ended) { if (paused) el.pause(); else { if (Math.abs(el.currentTime - j.seconds) > 1.5) el.currentTime = j.seconds; void el.play().catch(() => undefined); } }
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
