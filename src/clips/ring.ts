import type { Sample, Track } from './mp4';

interface Group { samples: Sample[]; data: Uint8Array[]; blob: Blob | null }

/**
 * The last stretch of a track, in groups that each start with a whole
 * picture: a clip can only begin at one of those. A finished group goes into
 * a blob, which the browser is free to keep on disk.
 */
export class Ring {
  private groups: Group[] = [];
  bytes = 0;
  constructor(/** Seconds to keep. */ public seconds: number) {}

  add(data: Uint8Array, at: number, key: boolean): void {
    if (key) this.close();
    // What comes before the first whole picture shows nothing.
    if (!this.groups.length && !key) return;
    if (key) this.groups.push({ samples: [], data: [], blob: null });
    const g = this.groups[this.groups.length - 1];
    g.samples.push({ size: data.length, at, key }); g.data.push(data);
    this.bytes += data.length;
    if (key) this.drop(at);
  }

  private close(): void {
    const g = this.groups[this.groups.length - 1];
    if (g && !g.blob) { g.blob = new Blob(g.data as BlobPart[]); g.data = []; }
  }

  /** Let go of what no clip up to `now` can reach any more. */
  private drop(now: number): void {
    const from = now - this.seconds * 1e6;
    while (this.groups.length > 1 && this.groups[1].samples[0].at <= from) for (const s of this.groups.shift()!.samples) this.bytes -= s.size;
  }

  clear(): void { this.groups = []; this.bytes = 0; }
  get empty(): boolean { return !this.groups.length; }

  /** Everything from the last start at or before `from` on (or the first there is). */
  since(from: number, last: number): Track | null {
    if (!this.groups.length) return null;
    let i = this.groups.length - 1;
    while (i > 0 && this.groups[i].samples[0].at > from) i--;
    const g = this.groups.slice(i);
    return { samples: g.flatMap((x) => x.samples), data: g.map((x) => x.blob ?? new Blob(x.data as BlobPart[])), last };
  }
}
