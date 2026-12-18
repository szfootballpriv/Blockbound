/**
 * Procedural sound synthesis. Every sound in the game is built here from
 * noise, filters and damped oscillators into a mono sample array at start-up
 * (a few tens of milliseconds for the whole set), so there are no audio
 * files. Each sound has several variants made from different seeds, which
 * the engine picks between at random, as vanilla does with its numbered
 * sound files, and plays at a randomised pitch.
 *
 * Pure: no Web Audio here, so it runs (and is tested) in Node.
 */

export const SAMPLE_RATE = 44100;

/** Block material groups (vanilla SoundType). */
export type Material = 'stone' | 'wood' | 'gravel' | 'grass' | 'sand' | 'snow' | 'glass' | 'wool';
export const MATERIALS: Material[] = ['stone', 'wood', 'gravel', 'grass', 'sand', 'snow', 'glass', 'wool'];

export type SoundName =
  | `dig.${Material}` | `step.${Material}`
  | 'glass.break' | 'pop' | 'hurt' | 'fall.small' | 'fall.big' | 'eat' | 'burp'
  | 'fire' | 'fire.ignite' | 'fizz' | 'lava' | 'lava.pop' | 'furnace'
  | 'splash' | 'bucket.fill' | 'bucket.empty' | 'bucket.fill_lava' | 'bucket.empty_lava'
  | 'thunder' | 'lightning.impact' | 'rain' | 'tool.break' | 'click';

/** Small deterministic random stream (so the same seed always gives the same variant). */
class Rng {
  constructor(private s: number) { if (!this.s) this.s = 0x9e3779b9; }
  next(): number {
    let x = this.s;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    this.s = x;
    return x / 4294967296;
  }
  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  /** White noise in [-1, 1). */
  noise(): number { return this.next() * 2 - 1; }
}

/** RBJ biquad filter, run in place over a buffer. */
type FilterKind = 'lowpass' | 'highpass' | 'bandpass';
function biquad(buf: Float32Array, kind: FilterKind, freq: number, q = 0.707, from = 0, to = buf.length): void {
  const w = (2 * Math.PI * Math.min(freq, SAMPLE_RATE * 0.45)) / SAMPLE_RATE;
  const cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (kind === 'lowpass') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
  else if (kind === 'highpass') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
  else { b0 = alpha; b1 = 0; b2 = -alpha; }
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = from; i < to; i++) {
    const x = buf[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    buf[i] = y;
  }
}

/** A filter whose cutoff glides from f0 to f1 (exponentially), applied in short blocks. */
function sweep(buf: Float32Array, kind: FilterKind, f0: number, f1: number, q = 0.707): void {
  const out = new Float32Array(buf.length);
  const block = 256;
  // Run one long filter state by filtering a copy per block with the block's cutoff (cheap and smooth enough at 256 samples).
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let start = 0; start < buf.length; start += block) {
    const t = start / Math.max(1, buf.length - 1);
    const freq = f0 * Math.pow(f1 / f0, t);
    const w = (2 * Math.PI * Math.min(freq, SAMPLE_RATE * 0.45)) / SAMPLE_RATE;
    const cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    let b0: number, b1: number, b2: number;
    if (kind === 'lowpass') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
    else if (kind === 'highpass') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
    for (let i = start; i < Math.min(buf.length, start + block); i++) {
      const x = buf[i];
      const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      out[i] = y;
    }
  }
  buf.set(out);
}

const len = (seconds: number) => Math.max(1, Math.round(seconds * SAMPLE_RATE));

/** Add a burst of noise starting at `at` seconds: attack, then exponential decay with time constant `tau`. */
function grain(buf: Float32Array, r: Rng, at: number, attack: number, tau: number, amp: number): void {
  const s = Math.round(at * SAMPLE_RATE), a = Math.max(1, len(attack)), n = len(attack + tau * 6);
  for (let i = 0; i < n && s + i < buf.length; i++) {
    const env = i < a ? i / a : Math.exp(-(i - a) / (tau * SAMPLE_RATE));
    buf[s + i] += r.noise() * env * amp;
  }
}

/** Add a damped sine (a struck resonance), with an optional pitch glide. */
function ring(buf: Float32Array, at: number, freq: number, tau: number, amp: number, glide = 1): void {
  const s = Math.round(at * SAMPLE_RATE), n = len(tau * 6);
  let phase = 0;
  for (let i = 0; i < n && s + i < buf.length; i++) {
    const t = i / n;
    phase += (2 * Math.PI * freq * Math.pow(glide, t)) / SAMPLE_RATE;
    buf[s + i] += Math.sin(phase) * Math.exp(-i / (tau * SAMPLE_RATE)) * amp * Math.min(1, i / 32);
  }
}

/** Scale to a peak of `peak`, with a few samples of fade at both ends so nothing clicks. */
function finish(buf: Float32Array, peak = 0.9): Float32Array {
  let m = 0;
  for (const v of buf) m = Math.max(m, Math.abs(v));
  const k = m > 0 ? peak / m : 0;
  const fade = Math.min(64, buf.length >> 2);
  for (let i = 0; i < buf.length; i++) {
    let e = 1;
    if (i < fade) e = i / fade;
    else if (i >= buf.length - fade) e = (buf.length - 1 - i) / fade;
    buf[i] *= k * e;
  }
  return buf;
}

/** A sequence of `count` grains spread over `spread` seconds, for crunchy material sounds. */
function crunch(r: Rng, seconds: number, count: number, spread: number, tau: [number, number], amp: [number, number]): Float32Array {
  const buf = new Float32Array(len(seconds));
  for (let k = 0; k < count; k++) grain(buf, r, r.range(0, spread) * (k === 0 ? 0 : 1), 0.001, r.range(tau[0], tau[1]), r.range(amp[0], amp[1]));
  return buf;
}

// --- Block materials -----------------------------------------------------------

function material(m: Material, step: boolean, r: Rng): Float32Array {
  const quiet = step ? 0.6 : 1;
  switch (m) {
    case 'stone': {
      // A sharp knock: a few hard grains through a mid band, plus a dull thump.
      const buf = crunch(r, step ? 0.16 : 0.28, step ? 2 : 4, step ? 0.02 : 0.06, [0.006, 0.02], [0.6, 1]);
      biquad(buf, 'bandpass', r.range(1500, 2300), 0.9);
      const body = new Float32Array(buf.length);
      ring(body, 0, r.range(150, 210), 0.03, 0.8 * quiet, 0.8);
      for (let i = 0; i < buf.length; i++) buf[i] = buf[i] * 2.2 + body[i];
      return finish(buf);
    }
    case 'wood': {
      // A hollow knock: noise exciting a few wooden resonances.
      const buf = new Float32Array(len(step ? 0.18 : 0.3));
      grain(buf, r, 0, 0.001, 0.008, 1);
      if (!step) grain(buf, r, r.range(0.03, 0.06), 0.001, 0.01, 0.6);
      biquad(buf, 'bandpass', r.range(700, 1100), 1.2);
      const f = r.range(190, 260);
      ring(buf, 0, f, 0.05, 0.5);
      ring(buf, 0, f * 2.32, 0.03, 0.3);
      ring(buf, 0, f * 4.1, 0.015, 0.15);
      return finish(buf);
    }
    case 'gravel': {
      // Many small stones shifting: dense short grains, bright then darker.
      const buf = crunch(r, step ? 0.22 : 0.38, step ? 8 : 18, step ? 0.12 : 0.24, [0.002, 0.008], [0.3, 1]);
      biquad(buf, 'lowpass', r.range(2800, 3800), 0.8);
      biquad(buf, 'highpass', 300);
      return finish(buf);
    }
    case 'grass': {
      // A soft rustle: lots of faint grains through a high band, gently faded in.
      const buf = crunch(r, step ? 0.22 : 0.34, step ? 14 : 26, step ? 0.14 : 0.24, [0.004, 0.015], [0.2, 0.8]);
      biquad(buf, 'highpass', 1400);
      biquad(buf, 'bandpass', r.range(3200, 4800), 0.6);
      return finish(buf, 0.75);
    }
    case 'sand': {
      // A dry hiss with a little grit.
      const buf = crunch(r, step ? 0.24 : 0.36, step ? 10 : 20, step ? 0.16 : 0.26, [0.008, 0.03], [0.3, 0.8]);
      biquad(buf, 'highpass', 900);
      biquad(buf, 'lowpass', 6000);
      return finish(buf, 0.7);
    }
    case 'snow': {
      // A squeaky crunch: grains through a narrow upper-mid band.
      const buf = crunch(r, step ? 0.24 : 0.34, step ? 9 : 16, step ? 0.15 : 0.22, [0.003, 0.012], [0.3, 1]);
      biquad(buf, 'bandpass', r.range(1800, 2600), 1.6);
      return finish(buf, 0.75);
    }
    case 'glass': {
      // Glass taps like stone but brighter and with a short ring.
      const buf = crunch(r, step ? 0.16 : 0.24, step ? 2 : 3, 0.03, [0.004, 0.012], [0.6, 1]);
      biquad(buf, 'bandpass', 3200, 1);
      ring(buf, 0, r.range(2400, 3200), 0.04, 0.3);
      return finish(buf);
    }
    case 'wool': {
      // A muffled, cushioned thump.
      const buf = new Float32Array(len(step ? 0.2 : 0.3));
      grain(buf, r, 0, 0.012, step ? 0.03 : 0.05, 1);
      if (!step) grain(buf, r, r.range(0.05, 0.09), 0.01, 0.03, 0.5);
      biquad(buf, 'lowpass', r.range(500, 800), 0.8);
      return finish(buf, 0.8);
    }
  }
}

// --- Everything else -----------------------------------------------------------

function glassBreak(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.9));
  grain(buf, r, 0, 0.001, 0.03, 1);
  biquad(buf, 'highpass', 1800);
  // Shards: many short high rings scattered over the first half second.
  for (let k = 0; k < 26; k++) ring(buf, r.range(0, 0.45) ** 1.6, r.range(2200, 7800), r.range(0.01, 0.06), r.range(0.1, 0.4));
  return finish(buf);
}

/** A rising blip (item pickup). */
function pop(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.12));
  ring(buf, 0, r.range(500, 560), 0.025, 1, 1.9);
  grain(buf, r, 0, 0.0005, 0.002, 0.15);
  return finish(buf, 0.8);
}

/** A glottal pulse train through vowel formants: the basis of the player's hurt and burp sounds. */
function voice(r: Rng, seconds: number, f0: number, f0End: number, formants: [number, number, number][], breath = 0.1): Float32Array {
  const n = len(seconds);
  const src = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = f0 * Math.pow(f0End / f0, t) * (1 + 0.02 * Math.sin(i / 300));
    phase += f / SAMPLE_RATE;
    if (phase >= 1) phase -= 1;
    // A sharp sawtooth-like pulse rich in harmonics, plus a little breath.
    src[i] = (1 - 2 * phase) ** 3 + r.noise() * breath;
  }
  const out = new Float32Array(n);
  for (const [freq, q, gain] of formants) {
    const band = src.slice();
    biquad(band, 'bandpass', freq, q);
    for (let i = 0; i < n; i++) out[i] += band[i] * gain;
  }
  // Envelope: quick attack, held, then a fall.
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out[i] *= Math.min(1, t * 25) * (t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45) ** 1.5);
  }
  return out;
}

function hurt(r: Rng): Float32Array {
  // A short grunt ("uh"): a falling pitch through an open vowel.
  const f = r.range(150, 190);
  return finish(voice(r, 0.24, f * 1.15, f * 0.8, [[650, 4, 1], [1150, 5, 0.6], [2500, 6, 0.25]], 0.18));
}

function burp(r: Rng): Float32Array {
  const f = r.range(70, 90);
  const buf = voice(r, 0.42, f, f * 0.85, [[420, 3, 1], [900, 4, 0.5], [2200, 5, 0.15]], 0.3);
  // A rough flutter.
  for (let i = 0; i < buf.length; i++) buf[i] *= 0.7 + 0.3 * Math.sin(i / 260);
  return finish(buf, 0.8);
}

function fall(r: Rng, big: boolean): Float32Array {
  const buf = new Float32Array(len(big ? 0.4 : 0.25));
  grain(buf, r, 0, 0.002, big ? 0.06 : 0.03, 1);
  biquad(buf, 'lowpass', big ? 380 : 650);
  ring(buf, 0, big ? 70 : 110, big ? 0.08 : 0.04, big ? 0.9 : 0.6, 0.7);
  return finish(buf);
}

function eat(r: Rng): Float32Array {
  // Two or three quick crunchy bites.
  const buf = new Float32Array(len(0.26));
  const bites = 2 + Math.floor(r.range(0, 2));
  for (let k = 0; k < bites; k++) {
    const at = k * 0.06 + r.range(0, 0.02);
    for (let g = 0; g < 6; g++) grain(buf, r, at + r.range(0, 0.03), 0.001, r.range(0.002, 0.006), r.range(0.4, 1));
  }
  biquad(buf, 'bandpass', r.range(2000, 3200), 0.8);
  return finish(buf, 0.8);
}

function fire(r: Rng): Float32Array {
  // A soft roar with crackles and pops through it.
  const buf = new Float32Array(len(1.6));
  for (let i = 0; i < buf.length; i++) buf[i] = r.noise() * 0.25;
  biquad(buf, 'lowpass', 500);
  const crackles = new Float32Array(buf.length);
  for (let k = 0; k < 22; k++) grain(crackles, r, r.range(0, 1.5), 0.0003, r.range(0.0008, 0.003), r.range(0.3, 1));
  biquad(crackles, 'highpass', 1500);
  for (let i = 0; i < buf.length; i++) {
    const t = i / buf.length;
    buf[i] = (buf[i] * Math.sin(Math.PI * t) + crackles[i]);
  }
  return finish(buf, 0.7);
}

function ignite(r: Rng): Float32Array {
  // Flint on steel: a bright scrape and a couple of sparks.
  const buf = new Float32Array(len(0.22));
  grain(buf, r, 0, 0.004, 0.02, 1);
  biquad(buf, 'bandpass', r.range(4200, 5600), 2);
  for (let k = 0; k < 3; k++) grain(buf, r, r.range(0.02, 0.12), 0.0003, 0.001, 0.5);
  return finish(buf, 0.8);
}

function fizz(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.6));
  grain(buf, r, 0, 0.01, 0.09, 1);
  for (let k = 0; k < 10; k++) grain(buf, r, r.range(0.02, 0.4), 0.0005, 0.002, 0.3);
  sweep(buf, 'highpass', 2600, 4800);
  return finish(buf, 0.7);
}

/** Bubbles: short sine chirps rising in pitch, as in water and lava. */
function bubbles(buf: Float32Array, r: Rng, count: number, spread: number, lo: number, hi: number, amp: number): void {
  for (let k = 0; k < count; k++) {
    const f = r.range(lo, hi);
    ring(buf, r.range(0, spread), f, r.range(0.012, 0.03), amp * r.range(0.5, 1), r.range(1.5, 2.4));
  }
}

function lava(r: Rng): Float32Array {
  // A slow, heavy churn: low rumble with deep bubbles.
  const buf = new Float32Array(len(2.2));
  for (let i = 0; i < buf.length; i++) buf[i] = r.noise();
  biquad(buf, 'lowpass', 180);
  biquad(buf, 'lowpass', 180);
  for (let i = 0; i < buf.length; i++) buf[i] *= Math.sin((Math.PI * i) / buf.length) * 3;
  bubbles(buf, r, 6, 2, 60, 160, 0.4);
  return finish(buf, 0.7);
}

function lavaPop(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.18));
  ring(buf, 0, r.range(110, 170), 0.03, 1, 2.6);
  grain(buf, r, 0.005, 0.0005, 0.004, 0.3);
  biquad(buf, 'lowpass', 1600);
  return finish(buf, 0.8);
}

function furnace(r: Rng): Float32Array {
  // Wood burning behind a door: a few muffled crackles.
  const buf = new Float32Array(len(0.9));
  for (let k = 0; k < 8; k++) grain(buf, r, r.range(0, 0.8), 0.0004, r.range(0.002, 0.006), r.range(0.3, 1));
  biquad(buf, 'lowpass', 1800);
  return finish(buf, 0.6);
}

function splash(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.7));
  grain(buf, r, 0, 0.004, 0.12, 1);
  sweep(buf, 'lowpass', 5000, 700);
  bubbles(buf, r, 14, 0.5, 400, 1200, 0.25);
  return finish(buf);
}

function bucket(r: Rng, fill: boolean, lavaKind: boolean): Float32Array {
  const buf = new Float32Array(len(0.75));
  // Water sloshing: a filtered swell, plus bubbles (lower and thicker for lava).
  for (let i = 0; i < buf.length; i++) {
    const t = i / buf.length;
    const env = fill ? Math.sin(Math.PI * Math.min(1, t * 1.4)) : Math.exp(-t * 4) * Math.min(1, t * 30);
    buf[i] = r.noise() * env * 0.5;
  }
  biquad(buf, 'lowpass', lavaKind ? 500 : 1400);
  bubbles(buf, r, lavaKind ? 7 : 16, 0.6, lavaKind ? 90 : 350, lavaKind ? 260 : 1000, lavaKind ? 0.5 : 0.3);
  return finish(buf, 0.8);
}

/** Brown (integrated) noise: a deep rumble. */
function brown(r: Rng, n: number): Float32Array {
  const buf = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) { v = (v + r.noise() * 0.04) * 0.996; buf[i] = v; }
  return buf;
}

function thunder(r: Rng): Float32Array {
  const n = len(5);
  const buf = brown(r, n);
  biquad(buf, 'lowpass', 220);
  // Rolling swells: a few slow peaks after the first crack.
  const peaks = [0, r.range(0.4, 0.9), r.range(1.2, 2), r.range(2.2, 3)];
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let env = 0;
    for (let k = 0; k < peaks.length; k++) {
      const d = t - peaks[k];
      if (d >= 0) env += (k === 0 ? 1 : 0.6) * Math.min(1, d * 20) * Math.exp(-d / (0.6 + k * 0.3));
    }
    buf[i] *= env * Math.exp(-t / 2.6);
  }
  return finish(buf, 0.95);
}

function impact(r: Rng): Float32Array {
  // A close strike: a violent white crack falling into a low boom.
  const buf = new Float32Array(len(1.6));
  grain(buf, r, 0, 0.0005, 0.03, 1);
  for (let k = 0; k < 18; k++) grain(buf, r, r.range(0, 0.15), 0.0003, r.range(0.002, 0.01), r.range(0.4, 1));
  sweep(buf, 'lowpass', 9000, 300);
  const boom = brown(r, buf.length);
  biquad(boom, 'lowpass', 120);
  for (let i = 0; i < buf.length; i++) buf[i] += boom[i] * 6 * Math.exp(-i / (0.5 * SAMPLE_RATE));
  return finish(buf, 0.95);
}

/**
 * A seamless 4-second loop of rain: a steady wash plus scattered drops. The
 * end is cross-faded into the start so it loops without a seam.
 */
function rain(r: Rng): Float32Array {
  const n = len(4), xf = len(0.25);
  const buf = new Float32Array(n + xf);
  for (let i = 0; i < buf.length; i++) buf[i] = r.noise() * 0.35;
  biquad(buf, 'highpass', 500);
  biquad(buf, 'lowpass', 7000);
  const drops = new Float32Array(buf.length);
  for (let k = 0; k < 900; k++) grain(drops, r, r.range(0, (n + xf) / SAMPLE_RATE - 0.01), 0.0002, r.range(0.0006, 0.002), r.range(0.1, 0.6));
  biquad(drops, 'bandpass', 3500, 0.7);
  for (let i = 0; i < buf.length; i++) buf[i] += drops[i];
  const out = buf.slice(0, n);
  for (let i = 0; i < xf; i++) {
    const k = i / xf;
    out[i] = out[i] * k + buf[n + i] * (1 - k);
  }
  return finish(out, 0.6);
}

function toolBreak(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.5));
  grain(buf, r, 0, 0.0005, 0.01, 0.8);
  biquad(buf, 'highpass', 2000);
  const f = r.range(1900, 2300);
  ring(buf, 0, f, 0.08, 0.6);
  ring(buf, 0, f * 1.47, 0.06, 0.4);
  ring(buf, 0, f * 2.09, 0.04, 0.3);
  return finish(buf);
}

function click(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.05));
  ring(buf, 0, 1000, 0.006, 1);
  grain(buf, r, 0, 0.0003, 0.0015, 0.4);
  return finish(buf, 0.6);
}

/** How many variants each sound has. */
export function variantCount(name: SoundName): number {
  if (name === 'rain' || name === 'click') return 1;
  if (name === 'thunder' || name === 'lightning.impact') return 3;
  return 4;
}

/** Build one variant of a sound. Deterministic for a given name and variant. */
export function synthesize(name: SoundName, variant: number): Float32Array {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0;
  const r = new Rng((h ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0);
  const [group, sub] = name.split('.') as [string, string | undefined];
  if ((group === 'dig' || group === 'step') && sub && (MATERIALS as string[]).includes(sub)) return material(sub as Material, group === 'step', r);
  switch (name) {
    case 'glass.break': return glassBreak(r);
    case 'pop': return pop(r);
    case 'hurt': return hurt(r);
    case 'fall.small': return fall(r, false);
    case 'fall.big': return fall(r, true);
    case 'eat': return eat(r);
    case 'burp': return burp(r);
    case 'fire': return fire(r);
    case 'fire.ignite': return ignite(r);
    case 'fizz': return fizz(r);
    case 'lava': return lava(r);
    case 'lava.pop': return lavaPop(r);
    case 'furnace': return furnace(r);
    case 'splash': return splash(r);
    case 'bucket.fill': return bucket(r, true, false);
    case 'bucket.empty': return bucket(r, false, false);
    case 'bucket.fill_lava': return bucket(r, true, true);
    case 'bucket.empty_lava': return bucket(r, false, true);
    case 'thunder': return thunder(r);
    case 'lightning.impact': return impact(r);
    case 'rain': return rain(r);
    case 'tool.break': return toolBreak(r);
    case 'click': return click(r);
  }
  return new Float32Array(1);
}

/** Every sound the game uses. */
export const ALL_SOUNDS: SoundName[] = [
  ...MATERIALS.flatMap((m) => [`dig.${m}`, `step.${m}`] as SoundName[]),
  'glass.break', 'pop', 'hurt', 'fall.small', 'fall.big', 'eat', 'burp', 'fire', 'fire.ignite', 'fizz', 'lava', 'lava.pop',
  'furnace', 'splash', 'bucket.fill', 'bucket.empty', 'bucket.fill_lava', 'bucket.empty_lava', 'thunder', 'lightning.impact',
  'rain', 'tool.break', 'click',
];
