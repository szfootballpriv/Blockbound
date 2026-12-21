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
  | 'glass.break' | 'pop' | 'hurt' | 'hurt.fire' | 'hurt.drown' | 'fall.small' | 'fall.big' | 'eat' | 'burp'
  | 'fire' | 'fire.ignite' | 'fizz' | 'lava' | 'lava.pop' | 'furnace'
  | 'splash' | 'bucket.fill' | 'bucket.empty' | 'bucket.fill_lava' | 'bucket.empty_lava'
  | 'thunder' | 'lightning.impact' | 'rain' | 'tool.break' | 'click' | 'bonemeal' | 'milk' | 'drink'
  | `${Animal | Monster}.say` | `${Animal | Monster}.hurt` | `${Animal | Monster}.death` | `${Animal | Monster}.step`
  | 'chicken.egg' | 'sheep.shear' | 'bow.shoot' | 'arrow.hit' | 'dye.use'
  | 'attack.strong' | 'attack.weak' | 'attack.crit' | 'attack.sweep' | 'attack.knockback' | 'attack.nodamage'
  | `armor.equip_${ArmorSound}`
  | 'door.open' | 'door.close' | 'door.bang' | 'door.break';

/** Armor materials with their own equip sound (vanilla item.armor.equip_*). */
export type ArmorSound = 'leather' | 'chain' | 'iron' | 'gold' | 'diamond';
export const ARMOR_SOUNDS: ArmorSound[] = ['leather', 'chain', 'iron', 'gold', 'diamond'];

/** Animals with their own voices. */
export type Animal = 'pig' | 'cow' | 'sheep' | 'chicken';
export const ANIMALS: Animal[] = ['pig', 'cow', 'sheep', 'chicken'];
/** Monsters with their own voices. */
export type Monster = 'zombie' | 'skeleton' | 'spider' | 'drowned';
export const MONSTERS: Monster[] = ['zombie', 'skeleton', 'spider', 'drowned'];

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

/** Highest harmonic a voice keeps: above this a real throat has little energy, and it is where buzz turns harsh. */
const VOICE_TOP = 4200;

/**
 * A band-limited glottal source (additive: harmonics up to VOICE_TOP with a
 * natural spectral tilt), so voices never alias into a digital buzz however
 * high they go. `tilt` is the roll-off per harmonic (1 is a bright buzz,
 * 2 a soft hum). A slow random wander in pitch and loudness (jitter and
 * shimmer) keeps it from sounding like a machine.
 */
function glottal(r: Rng, n: number, pitch: (t: number) => number, tilt: number, breath: number): Float32Array {
  const out = new Float32Array(n);
  let phase = 0;
  let jit = 0, jitTarget = 0, shim = 1, shimTarget = 1;
  const amps: number[] = [];
  for (let k = 1; k <= 64; k++) amps.push(1 / Math.pow(k, tilt));
  for (let i = 0; i < n; i++) {
    if (i % 441 === 0) { jitTarget = r.range(-0.012, 0.012); shimTarget = r.range(0.88, 1); }
    jit += (jitTarget - jit) * 0.004;
    shim += (shimTarget - shim) * 0.004;
    const f = Math.max(20, pitch(i / n) * (1 + jit));
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
    const K = Math.min(64, Math.floor(VOICE_TOP / f));
    // sin(k x) by the Chebyshev recurrence: s(k) = 2 cos(x) s(k-1) - s(k-2).
    const c2 = 2 * Math.cos(phase);
    let s0 = 0, s1 = Math.sin(phase), sum = 0;
    for (let k = 1; k <= K; k++) {
      sum += s1 * amps[k - 1];
      const s2 = c2 * s1 - s0;
      s0 = s1; s1 = s2;
    }
    out[i] = sum * 0.6 * shim + r.noise() * breath * 0.5;
  }
  // The breath is kept below the hiss region.
  if (breath > 0) biquad(out, 'lowpass', 3500, 0.6);
  return out;
}

/** Scale to a peak of `peak`, with a few samples of fade at both ends so nothing clicks. */
function finish(buf: Float32Array, peak = 0.9): Float32Array {
  // Every sound loses its harshest top end (the synthetic fizz above ~9 kHz that tires the ear).
  biquad(buf, 'lowpass', 9000, 0.6);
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
      biquad(buf, 'lowpass', r.range(2000, 2800), 0.7);
      biquad(buf, 'highpass', 250);
      return finish(buf);
    }
    case 'grass': {
      // A soft rustle: lots of faint grains through a high band, gently faded in.
      // A soft, leafy crunch: grains through a warm mid band over a faint footfall, not a hiss.
      const buf = crunch(r, step ? 0.22 : 0.34, step ? 12 : 22, step ? 0.13 : 0.22, [0.004, 0.014], [0.2, 0.8]);
      biquad(buf, 'highpass', 450);
      biquad(buf, 'bandpass', r.range(1300, 2100), 0.55);
      biquad(buf, 'lowpass', 4200, 0.6);
      const thud = new Float32Array(buf.length);
      grain(thud, r, 0, 0.004, 0.025, 0.5);
      biquad(thud, 'lowpass', 300);
      for (let i = 0; i < buf.length; i++) buf[i] += thud[i];
      return finish(buf, 0.7);
    }
    case 'sand': {
      // A dry hiss with a little grit.
      const buf = crunch(r, step ? 0.24 : 0.36, step ? 10 : 20, step ? 0.16 : 0.26, [0.008, 0.03], [0.3, 0.8]);
      biquad(buf, 'highpass', 400);
      biquad(buf, 'lowpass', 3200, 0.6);
      return finish(buf, 0.65);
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
  const src = glottal(r, n, (t) => f0 * Math.pow(f0End / f0, t), 1.25, breath);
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

/** Hurt by fire (vanilla player.hurt_on_fire): a sharper, strained grunt over a sizzle. */
function hurtFire(r: Rng): Float32Array {
  const f = r.range(185, 220);
  const buf = voice(r, 0.28, f * 1.2, f * 0.85, [[750, 4, 1], [1300, 5, 0.7], [2700, 6, 0.3]], 0.22);
  const sizzle = new Float32Array(buf.length);
  grain(sizzle, r, 0, 0.004, 0.2, 0.5);
  for (let k = 0; k < 9; k++) grain(sizzle, r, r.range(0.01, 0.24), 0.0003, 0.0015, r.range(0.15, 0.35));
  biquad(sizzle, 'highpass', 3000);
  for (let i = 0; i < buf.length; i++) buf[i] += sizzle[i];
  return finish(buf, 0.85);
}

/** Hurt by drowning (vanilla player.hurt_drown): a muffled, choked grunt with bubbles. */
function hurtDrown(r: Rng): Float32Array {
  const f = r.range(140, 170);
  const buf = voice(r, 0.3, f * 1.05, f * 0.75, [[480, 4, 1], [900, 5, 0.5]], 0.12);
  biquad(buf, 'lowpass', 1100);
  for (let i = 0; i < buf.length; i++) buf[i] *= 0.75 + 0.25 * Math.sin(i / 90);
  bubbles(buf, r, 7, 0.26, 300, 700, 0.35);
  return finish(buf, 0.85);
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

/** Bone meal (vanilla item.bone_meal.use): a dry, gritty crunch of powder. */
function boneMeal(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.28));
  for (let g = 0; g < 40; g++) grain(buf, r, r.range(0, 0.16) * r.range(0.4, 1), 0.0006, r.range(0.002, 0.008), r.range(0.15, 0.6));
  biquad(buf, 'highpass', 1800);
  biquad(buf, 'lowpass', 9000);
  return finish(buf, 0.6);
}

/** Dyeing a sheep (vanilla item.dye.use): a soft, wet brush stroke through wool. */
function dyeUse(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.32));
  const n = buf.length;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // A swell and fade of breathy noise, with a little flutter like bristles.
    buf[i] = r.noise() * Math.sin(Math.PI * Math.min(1, t * 1.6)) ** 1.5 * (1 - t) * (0.75 + 0.25 * Math.sin(t * 90 + r.range(0, 6)));
  }
  biquad(buf, 'bandpass', r.range(1300, 1700), 0.9);
  for (let g = 0; g < 10; g++) grain(buf, r, r.range(0.03, 0.22), 0.004, r.range(0.004, 0.01), r.range(0.1, 0.3));
  biquad(buf, 'lowpass', 5200);
  return finish(buf, 0.55);
}

/** Milking (vanilla entity.cow.milk): two squirts of milk ringing into a pail. */
function milk(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.5));
  for (const at of [0.02, 0.24 + r.range(0, 0.04)]) {
    const s = Math.round(at * SAMPLE_RATE), n = len(0.16);
    for (let i = 0; i < n && s + i < buf.length; i++) {
      const t = i / n;
      buf[s + i] += r.noise() * Math.sin(Math.PI * t) * (1 - t * 0.5) * 0.6;
    }
    ring(buf, at + 0.05, r.range(620, 760), 0.06, 0.35, 1.15);
  }
  biquad(buf, 'bandpass', 2400, 0.7);
  bubbles(buf, r, 5, 0.5, 500, 900, 0.15);
  return finish(buf, 0.7);
}

/** Drinking (vanilla entity.generic.drink): a gulp, a throat bubble rising in pitch. */
function drink(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.24));
  ring(buf, 0.01, r.range(180, 240), 0.05, 0.8, 1.9);
  ring(buf, 0.06, r.range(320, 420), 0.03, 0.4, 1.6);
  grain(buf, r, 0, 0.004, 0.02, 0.25);
  biquad(buf, 'lowpass', 1600);
  return finish(buf, 0.75);
}

function fire(r: Rng): Float32Array {
  // A soft roar with crackles and pops through it.
  const buf = new Float32Array(len(1.6));
  for (let i = 0; i < buf.length; i++) buf[i] = r.noise() * 0.25;
  biquad(buf, 'lowpass', 500);
  const crackles = new Float32Array(buf.length);
  for (let k = 0; k < 22; k++) grain(crackles, r, r.range(0, 1.5), 0.0003, r.range(0.0008, 0.003), r.range(0.3, 1));
  biquad(crackles, 'bandpass', 1800, 0.7);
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
  biquad(buf, 'bandpass', r.range(2800, 3600), 1.5);
  for (let k = 0; k < 3; k++) grain(buf, r, r.range(0.02, 0.12), 0.0003, 0.001, 0.5);
  return finish(buf, 0.8);
}

function fizz(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.6));
  grain(buf, r, 0, 0.01, 0.09, 1);
  for (let k = 0; k < 10; k++) grain(buf, r, r.range(0.02, 0.4), 0.0005, 0.002, 0.3);
  sweep(buf, 'bandpass', 2200, 3600, 0.7);
  return finish(buf, 0.6);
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

// --- Animals -------------------------------------------------------------------

/**
 * A voiced source: a pulse train whose pitch follows `pitch(t)` (t from 0
 * to 1), shaped by `shape` (higher is buzzier) with some breath noise.
 */
function source(r: Rng, seconds: number, pitch: (t: number) => number, breath: number, shape = 3): Float32Array {
  // Buzzier shapes keep more of their upper harmonics.
  return glottal(r, len(seconds), pitch, shape >= 5 ? 1.05 : shape >= 4 ? 1.2 : 1.35, breath);
}

/** Sum of formant bands, each gliding from one centre frequency to another over the sound. */
function formants(src: Float32Array, bands: [number, number, number, number][]): Float32Array {
  const out = new Float32Array(src.length);
  for (const [f0, f1, q, gain] of bands) {
    const band = src.slice();
    sweep(band, 'bandpass', f0, f1, q);
    for (let i = 0; i < out.length; i++) out[i] += band[i] * gain;
  }
  return out;
}

/** Attack, hold and release envelope (fractions of the length), with an optional tremolo. */
function envelope(buf: Float32Array, attack: number, release: number, tremolo = 0, rate = 0): void {
  for (let i = 0; i < buf.length; i++) {
    const t = i / buf.length;
    let e = Math.min(1, t / attack) * (t < 1 - release ? 1 : Math.max(0, (1 - t) / release) ** 1.5);
    if (tremolo) e *= 1 - tremolo * (0.5 + 0.5 * Math.sin((i / SAMPLE_RATE) * rate * 2 * Math.PI));
    buf[i] *= e;
  }
}

/** Mix `part` into `buf` starting at `at` seconds. */
function place(buf: Float32Array, part: Float32Array, at: number, gain = 1): void {
  const s = Math.round(at * SAMPLE_RATE);
  for (let i = 0; i < part.length && s + i < buf.length; i++) buf[s + i] += part[i] * gain;
}

function oink(r: Rng, seconds: number): Float32Array {
  // A nasal grunt: low buzz through closed, nasal formants, chopped by a fast flutter, plus a snort of breath.
  const f = r.range(95, 125);
  const src = source(r, seconds, (t) => f * (1.25 - 0.4 * t), 0.25, 5);
  const v = formants(src, [[300, 380, 3, 1], [950, 800, 5, 0.7], [2400, 2200, 6, 0.2]]);
  envelope(v, 0.08, 0.5, 0.3, r.range(18, 24));
  const snort = new Float32Array(v.length);
  grain(snort, r, 0, 0.01, seconds * 0.25, 0.25);
  biquad(snort, 'bandpass', 700, 1.5);
  for (let i = 0; i < v.length; i++) v[i] += snort[i];
  return v;
}

function squeal(r: Rng, seconds: number, from: number, to: number): Float32Array {
  const src = source(r, seconds, (t) => from + (to - from) * t + 40 * Math.sin(t * 9), 0.2, 3);
  const v = formants(src, [[1000, 850, 4, 1], [2000, 1700, 5, 0.6], [3200, 3000, 6, 0.3]]);
  envelope(v, 0.05, 0.45);
  return v;
}

function moo(r: Rng, seconds: number, f: number, rise: number): Float32Array {
  // "Mmm-ooo-aaw": the mouth opens while the pitch rises a little and then sags.
  const src = source(r, seconds, (t) => f * (1 + rise * Math.sin(Math.min(1, t * 1.6) * Math.PI) - 0.15 * t), 0.08, 3);
  const v = formants(src, [[260, 700, 4, 1], [800, 1150, 5, 0.55], [2300, 2500, 6, 0.15]]);
  // A closed-mouth hum at the start.
  const hum = src.slice();
  biquad(hum, 'lowpass', 280);
  for (let i = 0; i < v.length; i++) v[i] += hum[i] * 0.6 * Math.max(0, 1 - (i / v.length) * 5);
  envelope(v, 0.12, 0.35, 0.08, 5);
  return v;
}

function bleat(r: Rng, seconds: number, f: number): Float32Array {
  // "Baa": a quavering pitch (the bleat's goat-like vibrato) through an open "ae".
  const rate = r.range(7, 9);
  const src = source(r, seconds, (t) => f * (1 + 0.09 * Math.sin(t * seconds * rate * 2 * Math.PI)) * (1 - 0.12 * t), 0.15, 3);
  const v = formants(src, [[500, 820, 4, 1], [1300, 1750, 5, 0.7], [2600, 2700, 6, 0.3]]);
  envelope(v, 0.06, 0.4, 0.15, rate);
  return v;
}

function cluck(r: Rng, seconds: number, f: number): Float32Array {
  const src = source(r, seconds, (t) => f * (1.1 - 0.25 * t), 0.3, 5);
  const v = formants(src, [[900, 800, 4, 1], [2300, 2100, 6, 0.6]]);
  envelope(v, 0.1, 0.6);
  return v;
}

function animal(name: Animal, kind: 'say' | 'hurt' | 'death', r: Rng): Float32Array {
  switch (name) {
    case 'pig': {
      if (kind === 'say') {
        const buf = new Float32Array(len(0.7));
        place(buf, oink(r, r.range(0.22, 0.3)), 0);
        if (r.next() < 0.5) place(buf, oink(r, r.range(0.18, 0.24)), r.range(0.3, 0.36), 0.8);
        return finish(buf, 0.85);
      }
      return finish(squeal(r, kind === 'hurt' ? 0.3 : 0.75, r.range(560, 640), kind === 'hurt' ? 700 : 320), 0.85);
    }
    case 'cow':
      if (kind === 'say') return finish(moo(r, r.range(1, 1.3), r.range(105, 125), 0.12), 0.85);
      return finish(moo(r, kind === 'hurt' ? 0.45 : 0.9, r.range(150, 175), kind === 'hurt' ? 0.05 : -0.1), 0.85);
    case 'sheep':
      if (kind === 'say') return finish(bleat(r, r.range(0.6, 0.8), r.range(290, 340)), 0.85);
      return finish(bleat(r, kind === 'hurt' ? 0.3 : 0.6, r.range(380, 430)), 0.85);
    case 'chicken': {
      if (kind === 'say') {
        // A run of quick clucks, each a little different.
        const buf = new Float32Array(len(0.8));
        let t = 0;
        const n = 2 + Math.floor(r.next() * 3);
        for (let k = 0; k < n; k++) {
          place(buf, cluck(r, r.range(0.05, 0.08), r.range(520, 720) * (k === n - 1 ? 1.25 : 1)), t, k === n - 1 ? 1 : 0.8);
          t += r.range(0.09, 0.15);
        }
        return finish(buf, 0.8);
      }
      // A squawk: high, rough and rising.
      const src = source(r, kind === 'hurt' ? 0.22 : 0.4, (t) => 850 + 400 * t, 0.6, 5);
      const v = formants(src, [[1200, 1500, 3, 1], [2800, 3200, 5, 0.6]]);
      envelope(v, 0.05, 0.4, 0.15, 30);
      return finish(v, 0.85);
    }
  }
}

function animalStep(name: Animal, r: Rng): Float32Array {
  if (name === 'chicken') {
    // Little scratchy toes.
    const buf = crunch(r, 0.12, 4, 0.05, [0.002, 0.006], [0.3, 0.7]);
    biquad(buf, 'bandpass', 1500, 0.8);
    return finish(buf, 0.45);
  }
  // A soft hoof or trotter on the ground: a muffled knock and a brush of grass.
  const buf = new Float32Array(len(0.2));
  const knock = name === 'cow' ? r.range(85, 110) : r.range(120, 160);
  ring(buf, 0, knock, 0.03, 0.9, 0.8);
  grain(buf, r, 0, 0.002, 0.02, 0.5);
  const brush = crunch(r, 0.2, 6, 0.06, [0.004, 0.012], [0.1, 0.25]);
  biquad(brush, 'bandpass', 2500, 0.8);
  biquad(buf, 'lowpass', 900);
  for (let i = 0; i < buf.length; i++) buf[i] += brush[i];
  return finish(buf, 0.7);
}

// --- Monsters ------------------------------------------------------------------

/** A throaty groan: a low, rough voice through slack "uh-oh" formants, wavering. */
function groan(r: Rng, seconds: number, f0: number, f1: number, rough: number): Float32Array {
  const wob = r.range(3, 5);
  const src = source(r, seconds, (t) => (f0 + (f1 - f0) * t) * (1 + 0.06 * Math.sin(t * seconds * wob * 2 * Math.PI)), rough, 4);
  const v = formants(src, [[420, 330, 4, 1], [880, 650, 5, 0.6], [2300, 2000, 6, 0.18]]);
  // Gravel in the throat: slow amplitude flutter.
  envelope(v, 0.15, 0.4, 0.2, r.range(8, 12));
  return v;
}

/** A hollow bone knock: a few short wooden resonances. */
function clack(buf: Float32Array, r: Rng, at: number, amp: number): void {
  const f = r.range(650, 1300);
  ring(buf, at, f, 0.012, amp);
  ring(buf, at, f * r.range(1.9, 2.4), 0.007, amp * 0.5);
  grain(buf, r, at, 0.0004, 0.003, amp * 0.5);
}

/** Hiss with a chitter of mandible clicks. */
function hiss(r: Rng, seconds: number, clicks: number, fall: number): Float32Array {
  const n = len(seconds);
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) buf[i] = r.noise();
  // A breathy hiss low in the upper mids (a high one reads as static), fluttering gently.
  sweep(buf, 'bandpass', r.range(2200, 2800), r.range(2200, 2800) * fall, 0.9);
  biquad(buf, 'lowpass', 4500, 0.6);
  envelope(buf, 0.15, 0.45, 0.25, r.range(10, 14));
  for (let k = 0; k < clicks; k++) {
    const at = r.range(0, seconds * 0.8);
    ring(buf, at, r.range(1800, 2600), 0.004, r.range(0.3, 0.6));
  }
  return buf;
}

function monster(name: Monster, kind: 'say' | 'hurt' | 'death', r: Rng): Float32Array {
  switch (name) {
    case 'zombie':
      if (kind === 'say') return finish(groan(r, r.range(0.85, 1.1), r.range(88, 100), r.range(70, 80), 0.35), 0.85);
      if (kind === 'hurt') return finish(groan(r, 0.32, r.range(150, 165), 105, 0.5), 0.85);
      return finish(groan(r, 1.15, 120, 52, 0.45), 0.85);
    case 'skeleton': {
      const seconds = kind === 'say' ? 0.55 : kind === 'hurt' ? 0.3 : 0.9;
      const buf = new Float32Array(len(seconds));
      const count = kind === 'say' ? 5 + Math.floor(r.next() * 4) : kind === 'hurt' ? 7 : 16;
      for (let k = 0; k < count; k++) {
        // The death clatter tumbles faster and quieter as the bones settle.
        const t = kind === 'death' ? (1 - Math.pow(1 - k / count, 1.6)) * seconds * 0.85 : r.range(0, seconds * 0.8);
        clack(buf, r, t, kind === 'death' ? 1 - k / count * 0.6 : r.range(0.5, 1));
      }
      if (kind !== 'say') {
        // A dry, hollow exhale behind the rattle.
        const air = new Float32Array(buf.length);
        grain(air, r, 0, 0.02, seconds * 0.3, 0.35);
        biquad(air, 'bandpass', 900, 1.2);
        for (let i = 0; i < buf.length; i++) buf[i] += air[i];
      }
      return finish(buf, 0.8);
    }
    case 'drowned': {
      // A waterlogged groan: the zombie's throat, muffled and bubbling.
      const seconds = kind === 'say' ? r.range(0.8, 1) : kind === 'hurt' ? 0.32 : 1.05;
      const g = kind === 'say' ? groan(r, seconds, r.range(80, 92), r.range(64, 72), 0.3)
        : kind === 'hurt' ? groan(r, seconds, r.range(140, 155), 100, 0.4) : groan(r, seconds, 110, 50, 0.4);
      biquad(g, 'lowpass', 1300, 0.8);
      for (let i = 0; i < g.length; i++) g[i] *= 0.8 + 0.2 * Math.sin(i / 120);
      bubbles(g, r, kind === 'death' ? 10 : 5, seconds * 0.9, 250, 600, 0.3);
      return finish(g, 0.85);
    }
    case 'spider':
      if (kind === 'say') return finish(hiss(r, r.range(0.55, 0.75), 6, 0.8), 0.75);
      if (kind === 'hurt') return finish(hiss(r, 0.3, 4, 1.2), 0.8);
      return finish(hiss(r, 0.95, 12, 0.45), 0.8);
  }
}

function monsterStep(name: Monster, r: Rng): Float32Array {
  if (name === 'spider') {
    // Many small feet: a quick patter of soft ticks.
    const buf = crunch(r, 0.15, 6, 0.1, [0.002, 0.005], [0.3, 0.7]);
    biquad(buf, 'bandpass', 2200, 0.9);
    return finish(buf, 0.45);
  }
  if (name === 'skeleton') {
    const buf = new Float32Array(len(0.15));
    clack(buf, r, 0, 1);
    clack(buf, r, r.range(0.02, 0.04), 0.4);
    return finish(buf, 0.55);
  }
  // A heavy, dragging foot.
  const buf = new Float32Array(len(0.26));
  ring(buf, 0, r.range(70, 90), 0.035, 1, 0.8);
  grain(buf, r, 0, 0.003, 0.03, 0.4);
  biquad(buf, 'lowpass', 700);
  const scuff = crunch(r, 0.26, 10, 0.16, [0.004, 0.015], [0.1, 0.25]);
  biquad(scuff, 'bandpass', 1800, 0.7);
  for (let i = 0; i < buf.length; i++) buf[i] += scuff[i];
  return finish(buf, 0.7);
}

/** A bow loosing: the string's low twang and the arrow's whoosh. */
function bowShoot(r: Rng): Float32Array {
  const buf = whoosh(r, 0.45, 600, 2400, 1.2);
  for (let i = 0; i < buf.length; i++) buf[i] *= 0.35;
  ring(buf, 0, r.range(180, 210), 0.06, 1, 0.92);
  ring(buf, 0, r.range(410, 450), 0.03, 0.4);
  grain(buf, r, 0, 0.0005, 0.004, 0.5);
  return finish(buf, 0.85);
}

/** An arrow thunking into something: a woody knock with a short shaft quiver. */
function arrowHit(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.25));
  ring(buf, 0, r.range(180, 240), 0.02, 1, 0.85);
  grain(buf, r, 0, 0.0005, 0.006, 0.7);
  const f = r.range(90, 120);
  for (let i = 0; i < buf.length; i++) buf[i] += Math.sin(i / SAMPLE_RATE * f * 2 * Math.PI) * Math.sin(i / SAMPLE_RATE * 1100 * 2 * Math.PI) * 0.2 * Math.exp(-i / (0.05 * SAMPLE_RATE));
  biquad(buf, 'lowpass', 3000);
  return finish(buf, 0.75);
}

function eggPlop(r: Rng): Float32Array {
  const buf = new Float32Array(len(0.18));
  ring(buf, 0, r.range(380, 460), 0.025, 1, 0.45);
  grain(buf, r, 0, 0.001, 0.008, 0.3);
  biquad(buf, 'lowpass', 2500);
  return finish(buf, 0.8);
}

function shear(r: Rng): Float32Array {
  // Two quick snips of steel blades.
  const buf = new Float32Array(len(0.3));
  for (const at of [0, r.range(0.1, 0.14)]) {
    grain(buf, r, at, 0.0004, 0.004, 0.8);
    ring(buf, at, r.range(3200, 3800), 0.012, 0.35);
    ring(buf, at, r.range(5200, 6000), 0.008, 0.25);
  }
  biquad(buf, 'highpass', 1500);
  // The tuft of wool being cut.
  const cut = crunch(r, 0.3, 8, 0.16, [0.003, 0.01], [0.1, 0.2]);
  biquad(cut, 'bandpass', 1200, 0.7);
  for (let i = 0; i < buf.length; i++) buf[i] += cut[i];
  return finish(buf, 0.75);
}

// --- Combat --------------------------------------------------------------------

/** Air rushing past a swung weapon: band-passed noise whose centre glides, under a swell. */
function whoosh(r: Rng, seconds: number, f0: number, f1: number, q: number): Float32Array {
  const buf = new Float32Array(len(seconds));
  for (let i = 0; i < buf.length; i++) buf[i] = r.noise();
  sweep(buf, 'bandpass', f0, f1, q);
  for (let i = 0; i < buf.length; i++) {
    const t = i / buf.length;
    buf[i] *= Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 2;
  }
  return buf;
}

/** A blow landing on a body: a low knock and a dull slap. */
function thump(buf: Float32Array, r: Rng, at: number, weight: number): void {
  ring(buf, at, r.range(70, 95) / Math.sqrt(weight), 0.04 * weight, 1, 0.7);
  const slap = new Float32Array(buf.length);
  grain(slap, r, at, 0.0005, 0.012 * weight, 0.9);
  biquad(slap, 'lowpass', 1400);
  for (let i = 0; i < buf.length; i++) buf[i] += slap[i];
}

function attack(kind: 'strong' | 'weak' | 'crit' | 'sweep' | 'knockback' | 'nodamage', r: Rng): Float32Array {
  switch (kind) {
    case 'strong': {
      const buf = whoosh(r, 0.3, 500, 1800, 1.2);
      for (let i = 0; i < buf.length; i++) buf[i] *= 0.35;
      thump(buf, r, 0.07, 1);
      return finish(buf, 0.85);
    }
    case 'weak': {
      const buf = new Float32Array(len(0.2));
      thump(buf, r, 0, 0.6);
      return finish(buf, 0.6);
    }
    case 'crit': {
      const buf = whoosh(r, 0.3, 900, 2600, 1.4);
      for (let i = 0; i < buf.length; i++) buf[i] *= 0.3;
      thump(buf, r, 0.06, 1.1);
      const crack = new Float32Array(buf.length);
      grain(crack, r, 0.06, 0.0002, 0.006, 1);
      biquad(crack, 'highpass', 2500);
      ring(crack, 0.06, r.range(2400, 2900), 0.03, 0.35);
      for (let i = 0; i < buf.length; i++) buf[i] += crack[i];
      return finish(buf, 0.9);
    }
    case 'sweep': {
      const buf = whoosh(r, 0.45, 2400, 500, 0.9);
      thump(buf, r, 0.12, 0.7);
      return finish(buf, 0.85);
    }
    case 'knockback': {
      const buf = whoosh(r, 0.35, 400, 1400, 1.1);
      for (let i = 0; i < buf.length; i++) buf[i] *= 0.4;
      thump(buf, r, 0.07, 1.5);
      return finish(buf, 0.9);
    }
    case 'nodamage': {
      const buf = new Float32Array(len(0.12));
      ring(buf, 0, r.range(160, 200), 0.015, 0.8);
      grain(buf, r, 0, 0.0005, 0.006, 0.4);
      biquad(buf, 'lowpass', 1200);
      return finish(buf, 0.45);
    }
  }
}

/**
 * Putting armor on (vanilla item.armor.equip_*): a cloth rustle for leather,
 * a jingle of links for chainmail, and metal plates settling for the rest,
 * brighter for gold and glassier for diamond.
 */
function armorEquip(kind: ArmorSound, r: Rng): Float32Array {
  const buf = new Float32Array(len(0.4));
  // Every kind starts with the rustle of the piece being pulled on.
  for (let i = 0; i < buf.length; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.min(1, t / 0.04) * Math.exp(-t / 0.09) + 0.5 * Math.exp(-Math.abs(t - 0.16) / 0.03);
    buf[i] = r.noise() * env * (kind === 'leather' ? 0.6 : 0.25);
  }
  biquad(buf, 'bandpass', kind === 'leather' ? 1300 : 2200, 0.6);
  if (kind === 'leather') {
    // A second soft flap as it settles.
    grain(buf, r, 0.2 + r.range(0, 0.04), 0.01, 0.03, 0.35);
    biquad(buf, 'lowpass', 3200);
    return finish(buf, 0.7);
  }
  if (kind === 'chain') {
    // Dozens of small rings tinkling against each other.
    for (let k = 0; k < 26; k++) {
      const at = r.range(0, 0.3) * r.range(0.3, 1);
      ring(buf, at, r.range(3200, 6800), r.range(0.006, 0.02), r.range(0.05, 0.16));
    }
    biquad(buf, 'highpass', 1500);
    return finish(buf, 0.65);
  }
  // Plates: two knocks (on, then settling), each a cluster of inharmonic partials.
  const base = kind === 'gold' ? r.range(1500, 1800) : kind === 'diamond' ? r.range(1900, 2300) : r.range(900, 1100);
  const tau = kind === 'gold' ? 0.05 : kind === 'diamond' ? 0.07 : 0.06;
  for (const [at, amp] of [[0.012, 0.55], [0.15 + r.range(0, 0.04), 0.4]] as const) {
    grain(buf, r, at, 0.0008, 0.006, amp * 0.6);
    ring(buf, at, base, tau, amp);
    ring(buf, at, base * 1.53, tau * 0.7, amp * 0.5);
    ring(buf, at, base * 2.31, tau * 0.5, amp * 0.3);
    if (kind === 'diamond') ring(buf, at, base * 3.4, tau * 0.6, amp * 0.25);
  }
  biquad(buf, 'highpass', 300);
  return finish(buf, 0.65);
}

/** How many variants each sound has. */
export function variantCount(name: SoundName): number {
  if (name === 'rain' || name === 'click') return 1;
  if (name === 'bonemeal' || name === 'milk' || name === 'drink' || name === 'hurt.fire' || name === 'hurt.drown') return 2;
  if (name === 'thunder' || name === 'lightning.impact') return 3;
  // Long ambient loops: vanilla has a single lava and fire ambience; two fire takes avoid an obvious repeat.
  if (name === 'lava' || name === 'bow.shoot' || name === 'zombie.death' || name === 'skeleton.death' || name === 'spider.death') return 1;
  if (name === 'door.break') return 1;
  if (name === 'dye.use') return 2;
  if (name.startsWith('door.')) return 3;
  if (name === 'fire') return 2;
  // Mob voices: about as many takes as vanilla has (pig death 1, cow moo 4, the rest 2-3).
  if (name === 'pig.death') return 1;
  if (name.endsWith('.death') || name.endsWith('.hurt') || name.startsWith('armor.')) return 2;
  if (name === 'cow.say') return 4;
  if (name.endsWith('.say') || name.startsWith('attack.') || name === 'chicken.egg' || name === 'sheep.shear') return 3;
  return 4;
}

/** Build one variant of a sound. Deterministic for a given name and variant. */
export function synthesize(name: SoundName, variant: number): Float32Array {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0;
  const r = new Rng((h ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0);
  const [group, sub] = name.split('.') as [string, string | undefined];
  if ((group === 'dig' || group === 'step') && sub && (MATERIALS as string[]).includes(sub)) return material(sub as Material, group === 'step', r);
  if ((ANIMALS as string[]).includes(group)) {
    if (sub === 'step') return animalStep(group as Animal, r);
    if (sub === 'say' || sub === 'hurt' || sub === 'death') return animal(group as Animal, sub, r);
  }
  if ((MONSTERS as string[]).includes(group)) {
    if (sub === 'step') return monsterStep(group as Monster, r);
    if (sub === 'say' || sub === 'hurt' || sub === 'death') return monster(group as Monster, sub, r);
  }
  if (group === 'attack' && sub) return attack(sub as Parameters<typeof attack>[0], r);
  if (group === 'armor' && sub?.startsWith('equip_')) return armorEquip(sub.slice(6) as ArmorSound, r);
  switch (name) {
    case 'glass.break': return glassBreak(r);
    case 'pop': return pop(r);
    case 'hurt': return hurt(r);
    case 'hurt.fire': return hurtFire(r);
    case 'hurt.drown': return hurtDrown(r);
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
    case 'bonemeal': return boneMeal(r);
    case 'milk': return milk(r);
    case 'drink': return drink(r);
    case 'chicken.egg': return eggPlop(r);
    case 'dye.use': return dyeUse(r);
    case 'sheep.shear': return shear(r);
    case 'bow.shoot': return bowShoot(r);
    case 'arrow.hit': return arrowHit(r);
    case 'door.open': return door(r, true);
    case 'door.close': return door(r, false);
    case 'door.bang': return doorBang(r, false);
    case 'door.break': return doorBang(r, true);
  }
  return new Float32Array(1);
}

/** Every sound the game uses. */
export const ALL_SOUNDS: SoundName[] = [
  ...MATERIALS.flatMap((m) => [`dig.${m}`, `step.${m}`] as SoundName[]),
  'glass.break', 'pop', 'hurt', 'hurt.fire', 'hurt.drown', 'fall.small', 'fall.big', 'eat', 'burp', 'fire', 'fire.ignite', 'fizz', 'lava', 'lava.pop',
  'furnace', 'splash', 'bucket.fill', 'bucket.empty', 'bucket.fill_lava', 'bucket.empty_lava', 'thunder', 'lightning.impact',
  'rain', 'tool.break', 'click', 'bonemeal', 'milk', 'drink',
  ...ANIMALS.flatMap((a) => [`${a}.say`, `${a}.hurt`, `${a}.death`, `${a}.step`] as SoundName[]),
  'chicken.egg', 'sheep.shear', 'dye.use',
  ...MONSTERS.flatMap((m) => [`${m}.say`, `${m}.hurt`, `${m}.death`, `${m}.step`] as SoundName[]),
  'bow.shoot', 'arrow.hit',
  'attack.strong', 'attack.weak', 'attack.crit', 'attack.sweep', 'attack.knockback', 'attack.nodamage',
  ...ARMOR_SOUNDS.map((a) => `armor.equip_${a}` as SoundName),
  'door.open', 'door.close', 'door.bang', 'door.break',
];

/**
 * A wooden door (vanilla block.wooden_door.open / close): opening is a short
 * hinge creak - a scraped, rising squeak - then a soft knock; closing is the
 * knock of the door meeting its frame and the latch clicking.
 */
function door(r: Rng, open: boolean): Float32Array {
  const buf = new Float32Array(len(open ? 0.42 : 0.3));
  if (open) {
    // Creak: a train of tiny grains whose rate glides up, through a resonant band.
    const n = len(0.26);
    let next = 0, rate = r.range(140, 180);
    for (let i = 0; i < n; i++) {
      if (i >= next) {
        const t = i / SAMPLE_RATE;
        grain(buf, r, t, 0.0004, 0.0018, 0.5 * Math.sin(Math.PI * i / n));
        rate *= 1.004;
        next = i + Math.round(SAMPLE_RATE / rate);
      }
    }
    biquad(buf, 'bandpass', r.range(900, 1200), 3.5);
    ring(buf, 0.27, r.range(150, 190), 0.05, 0.7);
    grain(buf, r, 0.27, 0.001, 0.01, 0.4);
  } else {
    ring(buf, 0.005, r.range(110, 140), 0.07, 1);
    ring(buf, 0.005, r.range(260, 320), 0.03, 0.5);
    grain(buf, r, 0.005, 0.001, 0.012, 0.7);
    // The latch.
    ring(buf, 0.09, r.range(2200, 2600), 0.008, 0.3);
    grain(buf, r, 0.09, 0.0003, 0.002, 0.25);
    biquad(buf, 'lowpass', 3800);
  }
  return finish(buf, 0.75);
}

/**
 * A zombie pounding on a door (vanilla entity.zombie.attack_wooden_door) and
 * the door splintering (entity.zombie.break_wooden_door): a heavy, boomy
 * thump; breaking adds a crack and falling splinters.
 */
function doorBang(r: Rng, broken: boolean): Float32Array {
  const buf = new Float32Array(len(broken ? 0.9 : 0.45));
  ring(buf, 0.004, r.range(70, 90), 0.12, 1, 0.8);
  ring(buf, 0.004, r.range(180, 220), 0.06, 0.6, 0.85);
  grain(buf, r, 0.003, 0.001, 0.03, 0.9);
  biquad(buf, 'lowpass', 1400);
  if (broken) {
    const crack = new Float32Array(buf.length);
    grain(crack, r, 0.02, 0.0005, 0.04, 1);
    for (let k = 0; k < 14; k++) grain(crack, r, 0.06 + r.range(0, 0.6), 0.0005, r.range(0.004, 0.012), r.range(0.2, 0.5));
    biquad(crack, 'bandpass', 1800, 0.8);
    for (let i = 0; i < buf.length; i++) buf[i] += crack[i];
  }
  return finish(buf, 0.85);
}
