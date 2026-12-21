import { synthesize, variantCount, SAMPLE_RATE, ALL_SOUNDS, type SoundName } from './synth';

export interface PlayOptions {
  /** World position; omitted for sounds heard "in the head" (UI, the player's own voice). */
  x?: number; y?: number; z?: number;
  /** Vanilla volume: above 1 it carries further (16 blocks per unit), not louder. */
  volume?: number;
  pitch?: number;
}

/** At most this many sounds play at once; extra ones are skipped (vanilla caps channels too). */
const MAX_VOICES = 40;

/**
 * Plays the synthesized sounds through Web Audio.
 *
 * - The audio context starts on the first key press, click or touch
 *   (browsers refuse sound before that) and suspends while the tab is hidden.
 * - Samples are synthesized in a worker from page load, the most frequent
 *   sounds first, so building them never stalls a frame. A sound needed
 *   before its samples arrive is made on the spot (one variant).
 * - Positional sounds fade out linearly to silence at 16 blocks times their
 *   volume (vanilla attenuation) and are panned by the listener's facing.
 * - Rain is a loop whose level follows the weather and how open the sky is
 *   above the player (indoors it is quieter and duller). Underwater, every
 *   sound is muffled.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muffle: BiquadFilterNode | null = null;
  /** Decoded variants per sound (holes until they arrive), and raw samples waiting for the context. */
  private buffers = new Map<SoundName, (AudioBuffer | undefined)[]>();
  private samples: { name: SoundName; variant: number; data: Float32Array }[] = [];
  private worker: Worker | null = null;
  private voices = 0;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private volume = 1;
  /** How many times each sound was played (for tests and the debug screen). */
  readonly played: Record<string, number> = {};

  constructor() {
    if (typeof window === 'undefined') return;
    this.startWorker();
    const unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get started(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Create or resume the audio context (must run inside a user gesture). */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        this.ctx = new Ctx({ latencyHint: 'interactive' });
        this.muffle = this.ctx.createBiquadFilter();
        this.muffle.type = 'lowpass';
        this.muffle.frequency.value = 20000;
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.muffle.connect(this.mastering(this.ctx)).connect(this.master).connect(this.ctx.destination);
        for (const s of this.samples) this.store(s.name, s.variant, s.data);
        this.samples = [];
      }
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
    } catch { /* no audio on this device */ }
  }

  /**
   * The mix bus every sound goes through: a gentle cut of the top end (the
   * synthetic fizz above ~5 kHz that tires the ear), a little room - a
   * short, dark reverb so sounds sit in a space instead of buzzing dry
   * against the ear - and a soft limiter so a crowd of sounds at once
   * squeezes together instead of clipping. Returns the node to feed.
   */
  private mastering(ctx: AudioContext): AudioNode {
    const input = ctx.createGain();
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 5000;
    shelf.gain.value = -5;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.knee.value = 12;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.2;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    input.connect(shelf).connect(limiter).connect(out);
    // Room: a procedural impulse (decaying, darkening noise, a touch different per ear).
    const seconds = 0.9, n = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      const pre = Math.floor(ctx.sampleRate * 0.012);
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / ctx.sampleRate;
        // Darker as it decays, like real air and walls absorbing the highs.
        const k = 0.5 * Math.exp(-t * 5);
        lp += (Math.random() * 2 - 1 - lp) * (0.08 + k);
        d[i] = lp * Math.exp(-t / 0.22);
      }
    }
    const room = ctx.createConvolver();
    room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    input.connect(room).connect(wet).connect(limiter);
    return input;
  }

  /** Ask the worker for every variant, footsteps, digging and the UI click first. */
  private startWorker(): void {
    try {
      this.worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return; // made on demand instead
    }
    this.worker.onmessage = (e: MessageEvent<{ name: SoundName; variant: number; data: Float32Array }>) => {
      if (this.ctx) this.store(e.data.name, e.data.variant, e.data.data);
      else this.samples.push(e.data);
    };
    this.worker.onerror = () => { this.worker = null; };
    const first = (n: SoundName) => /^(click|step\.|dig\.|pop|hurt|glass)/.test(n) ? 0 : 1;
    const order = [...ALL_SOUNDS].sort((a, b) => first(a) - first(b));
    this.worker.postMessage(order.flatMap((name) => Array.from({ length: variantCount(name) }, (_, variant) => ({ name, variant }))));
  }

  private store(name: SoundName, variant: number, data: Float32Array): AudioBuffer {
    const buf = this.ctx!.createBuffer(1, data.length, SAMPLE_RATE);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    let list = this.buffers.get(name);
    if (!list) this.buffers.set(name, (list = []));
    list[variant] = buf;
    return buf;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }

  /** The variants ready to play; if none has arrived yet, make the first one now. */
  private variants(name: SoundName): AudioBuffer[] {
    const ready = (this.buffers.get(name) ?? []).filter((b): b is AudioBuffer => !!b);
    if (ready.length) return ready;
    return [this.store(name, 0, synthesize(name, 0))];
  }

  /** Where the listener is and which way they face (radians, as the camera). */
  setListener(x: number, y: number, z: number, yaw: number, pitch: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
    const ux = Math.sin(yaw) * Math.sin(pitch), uy = Math.cos(pitch), uz = Math.cos(yaw) * Math.sin(pitch);
    if (l.positionX) {
      const t = ctx.currentTime;
      l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t);
      l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(ux, t); l.upY.setValueAtTime(uy, t); l.upZ.setValueAtTime(uz, t);
    } else {
      const old = l as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(...v: number[]): void };
      old.setPosition(x, y, z);
      old.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  play(name: SoundName, o: PlayOptions = {}): void {
    this.played[name] = (this.played[name] ?? 0) + 1;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.volume <= 0 || this.voices >= MAX_VOICES) return;
    const list = this.variants(name);
    const src = ctx.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = Math.max(0.25, Math.min(4, o.pitch ?? 1));
    const vol = o.volume ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = Math.min(1, vol);
    let tail: AudioNode = gain;
    src.connect(gain);
    if (o.x !== undefined && o.y !== undefined && o.z !== undefined) {
      const p = ctx.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'linear';
      p.refDistance = 1;
      p.maxDistance = 16 * Math.max(1, vol);
      p.rolloffFactor = 1;
      if (p.positionX) { p.positionX.value = o.x; p.positionY.value = o.y; p.positionZ.value = o.z; }
      else (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(o.x, o.y, o.z);
      gain.connect(p);
      tail = p;
    }
    tail.connect(this.muffle!);
    this.voices++;
    src.onended = () => { this.voices--; src.disconnect(); tail.disconnect(); };
    src.start();
  }

  /**
   * Rain loop: `level` 0..1 from the weather, `open` 0..1 for how much sky is
   * above (sky light at the head), so a roof makes it quieter and duller.
   */
  setRain(level: number, open: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.rainGain && level > 0) {
      const src = ctx.createBufferSource();
      src.buffer = this.variants('rain')[0];
      src.loop = true;
      this.rainFilter = ctx.createBiquadFilter();
      this.rainFilter.type = 'lowpass';
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      src.connect(this.rainFilter).connect(this.rainGain).connect(this.muffle!);
      src.start();
    }
    if (!this.rainGain || !this.rainFilter) return;
    const t = ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(level * (0.08 + 0.32 * open), t, 0.4);
    this.rainFilter.frequency.setTargetAtTime(700 + 7300 * open * open, t, 0.4);
  }

  /** Muffle everything while the camera is under water. */
  setUnderwater(under: boolean): void {
    if (!this.ctx || !this.muffle) return;
    this.muffle.frequency.setTargetAtTime(under ? 520 : 20000, this.ctx.currentTime, 0.05);
  }

  /** Stop looping sounds (leaving a world). */
  stopLoops(): void {
    if (this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }
}
