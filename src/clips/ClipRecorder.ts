import { Fragments, aacConfig } from './fragments';
import { paintHud } from './hudPainter';
import { mp4, type AudioTrack } from './mp4';
import { Ring } from './ring';

const FPS = 30, HEIGHT = 720, KEY_EVERY = 2e6;
/** Bits a second: less for the long ones, which would grow too large to pass on. */
const rate = (s: number) => (s <= 60 ? 8e6 : s <= 180 ? 6e6 : 4.5e6);
/** H.264 at 720p, best profile first. */
const VIDEO = ['avc1.640028', 'avc1.4d0028', 'avc1.420028'];
const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);

/** Hands on what the speakers are given, in pieces, each with the time it was made: the page itself may hear of it late. */
const TAP = `registerProcessor('clip-tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process([i]) {
    const l = i[0], r = i[1] ?? l;
    for (let k = 0; k < 128; k++) { this.b[this.n + k] = l ? l[k] : 0; this.b[2048 + this.n + k] = r ? r[k] : 0; }
    this.n += 128;
    if (this.n === 2048) { this.port.postMessage({ b: this.b, t: Date.now() }, [this.b.buffer]); this.b = new Float32Array(4096); this.n = 0; }
    return true;
  }
});`;

/**
 * Keeps the last stretch of the game as film, so that something that has
 * just happened can be saved. The encoding is done by the graphics card or
 * on other threads; this takes thirty pictures a second at most, and leaves
 * some out sooner than hold the game up.
 */
export class ClipRecorder {
  private video: VideoEncoder | null = null;
  private audio: AudioEncoder | null = null;
  private pictures = new Ring(16);
  private sound = new Ring(16);
  private config: Uint8Array | null = null;
  private voice: Pick<AudioTrack, 'rate' | 'channels' | 'codec' | 'config'> | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private c: CanvasRenderingContext2D | null = null;
  private hud: CanvasRenderingContext2D | null = null;
  private hudAt = 0;
  private next = 0;
  private lastKey = -Infinity;
  private tap: AudioWorkletNode | null = null;
  private recorder: MediaRecorder | null = null;
  private ear: AudioNode | null = null;
  /** Not yet tried to hear anything: there is no sound before the first press of a key or button. */
  private deaf = true;
  /** How the sound is got: for the tests, and for whoever wonders why there is none. */
  hears: 'encoder' | 'recorder' | null = null;
  private packet = 21_333;
  private starting = false;
  private turn = 0;
  seconds = 0;
  /** Why it does not record, for whoever switched it on. */
  trouble: string | null = null;

  constructor(private source: HTMLCanvasElement, private overlays: () => HTMLElement[], private output: () => { ctx: AudioContext; master: AudioNode } | null) {}

  static get possible(): boolean { return typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'; }

  set(seconds: number): void {
    if (seconds === this.seconds) return;
    const was = this.seconds;
    this.seconds = this.pictures.seconds = this.sound.seconds = seconds;
    // Another rate, or none at all: it begins again.
    if (!seconds || (was && rate(was) !== rate(seconds))) this.stop();
  }

  private stop(): void {
    this.turn++;
    for (const e of [this.video, this.audio]) if (e && e.state !== 'closed') e.close();
    this.video = this.audio = null;
    this.tap?.port.close(); this.tap?.disconnect(); this.tap = null;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    if (this.ear) try { this.output()?.master.disconnect(this.ear); } catch { /* it was not joined on */ }
    this.recorder = this.ear = this.hears = null; this.deaf = true;
    this.pictures.clear(); this.sound.clear();
    this.config = this.voice = null;
    this.canvas = this.c = this.hud = null;
    this.starting = false;
  }

  private fail(why: string): void { this.trouble = why; this.stop(); this.seconds = 0; }

  private async start(): Promise<void> {
    this.starting = true;
    const turn = this.turn, h = HEIGHT, w = even(Math.min(1720, h * this.source.width / Math.max(1, this.source.height)));
    let found: VideoEncoderConfig | null = null;
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) for (const codec of VIDEO) {
      const config: VideoEncoderConfig = { codec, width: w, height: h, bitrate: rate(this.seconds), framerate: FPS, latencyMode: 'realtime', hardwareAcceleration, avc: { format: 'avc' } };
      if (!found && (await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) found = config;
    }
    if (turn !== this.turn) return;
    if (!found) return this.fail('This browser cannot record clips.');
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h;
    this.c = this.canvas.getContext('2d', { alpha: false });
    const over = document.createElement('canvas'); over.width = w; over.height = h;
    this.hud = over.getContext('2d');
    const v = new VideoEncoder({
      output: (chunk, meta) => {
        if (v !== this.video) return;
        const d = meta?.decoderConfig?.description;
        if (d) this.config = d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array((d as Uint8Array).slice());
        const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b);
        this.pictures.add(b, chunk.timestamp, chunk.type === 'key');
      },
      error: (e) => { if (v === this.video) { console.error('Recording clips failed:', e); this.fail('Recording clips failed.'); } },
    });
    v.configure(found);
    this.video = v;
    this.starting = false;
  }

  private async listen(turn: number): Promise<void> {
    const out = this.output();
    if (!out) return;
    this.deaf = false;
    if (typeof AudioEncoder === 'function') await this.encode(turn, out).catch((e) => console.warn('Clips: no sound by an encoder:', e));
    if (!this.audio && turn === this.turn) this.record(turn, out);
  }

  /** By the browser's own recorder (Safari had no other way before version 26). */
  private record(turn: number, { ctx, master }: { ctx: AudioContext; master: AudioNode }): void {
    const type = typeof MediaRecorder === 'function' ? ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/mp4;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t)) : undefined;
    if (!type) return;
    const to = ctx.createMediaStreamDestination(), film = new Fragments(), r = new MediaRecorder(to.stream, { mimeType: type, audioBitsPerSecond: 128_000 });
    master.connect(to);
    this.ear = to; this.recorder = r;
    let began = performance.now() * 1000, least = Infinity, usual = NaN, n = 0, key = -Infinity, queue = Promise.resolve();
    r.onstart = () => { began = performance.now() * 1000; };
    r.onerror = (e) => console.warn('Clips go on without sound:', e);
    r.ondataavailable = (e) => {
      const came = performance.now() * 1000;
      queue = queue.then(async () => {
        if (!e.data.size) return;
        const all = film.push(new Uint8Array(await e.data.arrayBuffer()));
        if (turn !== this.turn || !all.length || !film.voice) return;
        // The recorder has a clock of its own, and stands still when the sound does: how late its pieces come tells of it.
        const last = all[all.length - 1];
        let late = came - began - (last.at + last.long) * 1e6;
        // (Nothing comes before it was heard: so it began sooner than it said.)
        if (late < 0) { began += late; least -= late; usual -= late; late = 0; }
        least = Math.min(least, late);
        if (++n % 16 === 0) { if (Number.isNaN(usual)) usual = least; else began += least - usual; least = Infinity; } else if (!Number.isNaN(usual) && late - usual > 400_000) { began += late - usual; least = Infinity; }
        this.voice ??= film.voice; this.hears = 'recorder'; this.packet = last.long * 1e6;
        for (const p of all) {
          const at = Math.round(began + p.at * 1e6), whole = this.sound.empty || at - key >= 1e6;
          if (whole) key = at;
          this.sound.add(p.data, at, whole);
        }
      }).catch((err) => console.warn('Clips: a piece of sound could not be read:', err));
    };
    r.start(500);
  }

  private async encode(turn: number, { ctx, master }: { ctx: AudioContext; master: AudioNode }): Promise<void> {
    const rateNow = ctx.sampleRate, base = { sampleRate: rateNow, numberOfChannels: 2, bitrate: 128_000 };
    let codec: 'aac' | 'opus' | null = null;
    for (const [name, id] of [['aac', 'mp4a.40.2'], ['opus', 'opus']] as const) if (!codec && (await AudioEncoder.isConfigSupported({ ...base, codec: id }).catch(() => null))?.supported) codec = name;
    if (!codec || turn !== this.turn) return;
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    if (turn !== this.turn) return;
    /** Samples given to the encoder, and how far its time is from the page's from which moment of its own on (µs). */
    let coded = 0, waited = 0;
    const shifts: { from: number; by: number }[] = [];
    const a = new AudioEncoder({
      output: (chunk, meta) => {
        if (a !== this.audio) return;
        const d = meta?.decoderConfig?.description;
        const said = d ? new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : (d as Uint8Array).slice()) : new Uint8Array();
        this.voice ??= { rate: rateNow, channels: 2, codec, config: codec === 'aac' ? aacConfig(said, rateNow, 2) : said };
        const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b);
        // (Every packet stands by itself; a group of them is a second or so.)
        while (shifts.length > 1 && shifts[1].from <= chunk.timestamp + 1000) shifts.shift();
        const at = Math.round(chunk.timestamp + shifts[0].by);
        this.sound.add(b, at, this.sound.empty || Math.floor(at / 1e6) !== Math.floor((at - 25_000) / 1e6));
      },
      error: (e) => other(e),
    });
    /** It said it could, and can not: then the browser's own recorder. */
    const other = (why: unknown) => {
      if (a !== this.audio) return;
      console.warn('Clips: no sound by an encoder:', why);
      this.audio = this.hears = this.voice = null;
      if (a.state !== 'closed') a.close();
      tap.port.close(); tap.disconnect(); try { master.disconnect(tap); } catch { /* it was not joined on */ }
      this.tap = this.ear = null;
      this.sound.clear();
      this.record(turn, { ctx, master });
    };
    a.configure({ ...base, codec: codec === 'aac' ? 'mp4a.40.2' : 'opus' });
    this.audio = a; this.hears = 'encoder';
    // (What leads nowhere some browsers never ask for sound: so it leads to the speakers, with nothing in it.)
    const tap = this.tap = new AudioWorkletNode(ctx, 'clip-tap', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    master.connect(tap).connect(ctx.destination);
    this.ear = tap;
    const long = (n: number) => n / rateNow * 1e6;
    const code = (data: Float32Array<ArrayBuffer>, n: number) => { const d = new AudioData({ format: 'f32-planar', sampleRate: rateNow, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(long(coded)), data }); a.encode(d); d.close(); coded += n; };
    tap.port.onmessage = (e: MessageEvent<{ b: Float32Array<ArrayBuffer>; t: number }>) => {
      if (a !== this.audio) return;
      // (Three seconds and not one packet: there will be none.)
      if (!this.voice && ++waited * 2048 > rateNow * 3) return other('nothing came of it');
      if (a.state !== 'configured' || a.encodeQueueSize > 20) return;
      const made = (e.data.t - Date.now() + performance.now()) * 1000 - long(2048);
      // The sound card has a clock of its own: it is followed, unless it stood still or something was left out.
      const off = shifts.length ? made - long(coded) - shifts[shifts.length - 1].by : Infinity;
      if (off < -120_000) return;
      // (An encoder counts samples and knows of no gaps, and so do many players: a short one is filled with silence.)
      try {
        if (off > 2e6) shifts.push({ from: long(coded), by: made - long(coded) });
        else if (off > 120_000) { const n = Math.round(off / 1e6 * rateNow); code(new Float32Array(n * 2), n); }
        code(e.data.b, 2048);
      } catch (why) { other(why); }
    };
  }

  /** Right after a picture of the world was drawn, before the browser takes it away. */
  frame(): void {
    if (!this.seconds || this.starting) return;
    if (!this.video) { void this.start().catch((e) => { console.error(e); this.fail('Recording clips failed.'); }); return; }
    const now = performance.now();
    if (this.deaf) void this.listen(this.turn).catch((e) => console.warn('Clips have no sound here:', e));
    if (now < this.next - 4 || !this.c || !this.hud || this.video.encodeQueueSize > 2) return;
    this.next = Math.max(now, this.next + 1000 / FPS);
    const { c, hud } = this, { width: w, height: h } = c.canvas, s = this.source, k = Math.min(w / s.width, h / s.height), dw = s.width * k, dh = s.height * k;
    if (dw < w - 1 || dh < h - 1) { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); }
    c.drawImage(s, (w - dw) / 2, (h - dh) / 2, dw, dh);
    if (now - this.hudAt > 150) { this.hudAt = now; paintHud(this.overlays(), hud); }
    c.drawImage(hud.canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const at = Math.round(now * 1000), key = at - this.lastKey >= KEY_EVERY || this.pictures.empty, f = new VideoFrame(c.canvas, { timestamp: at });
    if (key) this.lastKey = at;
    this.video.encode(f, { keyFrame: key });
    f.close();
  }

  /** What was seen last, small, to know the clip by. */
  private picture(): string {
    const from = this.canvas!, k = Math.max(320 / from.width, 180 / from.height), to = document.createElement('canvas');
    to.width = 320; to.height = 180;
    const c = to.getContext('2d', { alpha: false })!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(from, (320 - from.width * k) / 2, (180 - from.height * k) / 2, from.width * k, from.height * k);
    return to.toDataURL('image/jpeg', 0.85);
  }

  /** The last stretch as a file, or null when there is nothing yet. */
  async clip(): Promise<{ file: Blob; seconds: number; picture: string; /** When its first picture was taken (ms, performance.now). */ start: number } | null> {
    const now = performance.now() * 1000, from = now - this.seconds * 1e6;
    // (The recorder hands out what it has; its last half second would be missing.)
    if (this.recorder?.state === 'recording') { this.recorder.requestData(); await new Promise((go) => setTimeout(go, 150)); }
    await Promise.all([this.video, this.audio].map((e) => (e?.state === 'configured' ? e.flush() : undefined)));
    const v = this.pictures.since(from, 1e6 / FPS);
    if (!v || !this.config || !this.canvas) return null;
    const start = v.samples[0].at, all = this.voice && this.sound.since(start, this.packet);
    // Sound from before the first picture is left out.
    let a: AudioTrack | null = null;
    if (all && this.voice) {
      let skip = 0, bytes = 0;
      while (skip < all.samples.length && all.samples[skip].at < start) bytes += all.samples[skip++].size;
      if (skip < all.samples.length) a = { ...this.voice, last: all.last, samples: all.samples.slice(skip), data: [new Blob(all.data).slice(bytes)] };
    }
    this.lastKey = -Infinity;
    return { start: start / 1000, picture: this.picture(), file: mp4({ ...v, width: this.canvas.width, height: this.canvas.height, config: this.config }, a), seconds: (v.samples[v.samples.length - 1].at - start) / 1e6 };
  }
}

/** Can this device pass a film on to its other apps? */
export const canShare = (f: File): boolean => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };
/**
 * The device's own share sheet: AirDrop, Photos, Messages, whatever it has.
 * To be called straight from a press. False when it did not come up.
 */
export async function share(f: File): Promise<boolean> {
  try { await navigator.share({ files: [f] }); return true; } catch (e) { return (e as Error).name === 'AbortError'; }
}

/** Into the player's downloads. */
export function download(f: File): void {
  const url = URL.createObjectURL(f), a = document.createElement('a');
  a.href = url; a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
