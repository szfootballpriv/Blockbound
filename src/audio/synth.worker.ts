import { synthesize, type SoundName } from './synth';

/**
 * Builds sound samples off the main thread: the whole set takes about half
 * a second of CPU, and the longest sounds tens of milliseconds each, which
 * would stall frames. Requests are answered in order, samples transferred.
 */
self.onmessage = (e: MessageEvent<{ name: SoundName; variant: number }[]>) => {
  for (const { name, variant } of e.data) {
    const data = synthesize(name, variant);
    (self as unknown as Worker).postMessage({ name, variant, data }, [data.buffer]);
  }
};
