import { mend } from './mend';

/** What is known of a clip without opening it. */
export interface ClipCard {
  id: number;
  /** What the player calls it; empty until they give it a name. */
  name: string;
  /** Where it was played: a world, a server, a match. */
  where: string;
  /** When it was saved (Date.now()). */
  at: number;
  seconds: number;
  bytes: number;
  /** Its last picture, small, as a data address. */
  picture: string;
}

export const CLIP_NAME_MAX = 40;
const DB = 'blockbound-clips';
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('The clips could not be read.')); });

/**
 * The saved clips, kept in this browser in a database of their own: the
 * worlds' one is copied and upgraded with every update, and films are large.
 * The cards and the films lie apart, so that the list opens at once however
 * many there are. Nothing is ever thrown away here but by the player.
 */
export class Gallery {
  private db: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    return (this.db ??= new Promise<IDBDatabase>((ok, no) => {
      if (typeof indexedDB === 'undefined') { no(new Error('no IndexedDB')); return; }
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('cards', { keyPath: 'id', autoIncrement: true }); r.result.createObjectStore('films'); };
      r.onsuccess = () => {
        const db = r.result, gone = () => { this.db = null; };
        db.onclose = gone; // (Safari shuts databases of a page long in the background)
        db.onversionchange = () => { db.close(); gone(); };
        ok(db);
      };
      r.onerror = () => no(r.error ?? new Error('The clips could not be opened.'));
    }).catch((e) => { this.db = null; throw e; }));
  }

  private async with<T>(stores: string[], mode: IDBTransactionMode, what: (t: IDBTransaction) => Promise<T>): Promise<T> {
    let t: IDBTransaction;
    try { t = (await this.open()).transaction(stores, mode); } catch (e) {
      if ((e as DOMException)?.name !== 'InvalidStateError') throw e;
      this.db = null;
      t = (await this.open()).transaction(stores, mode);
    }
    const end = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error ?? new Error('The clip could not be kept.')); });
    end.catch(() => undefined);
    // (What fails half way is taken back whole: no card without its film.)
    const v = await what(t).catch((e) => { try { t.abort(); } catch { /* it has already */ } throw e; });
    await end;
    return v;
  }

  /** The newest first. */
  async list(): Promise<ClipCard[]> {
    const all = await this.with(['cards'], 'readonly', (t) => done<ClipCard[]>(t.objectStore('cards').getAll()));
    return all.sort((a, b) => b.at - a.at || b.id - a.id);
  }

  /** Keep a film. Either all of it is kept or nothing (a full disk: it throws). */
  async add(film: Blob, card: Omit<ClipCard, 'id' | 'bytes' | 'name'>): Promise<number> {
    return this.with(['cards', 'films'], 'readwrite', async (t) => {
      const id = await done(t.objectStore('cards').add({ ...card, name: '', bytes: film.size })) as number;
      await done(t.objectStore('films').put(film, id));
      return id;
    });
  }

  async film(id: number): Promise<Blob | null> {
    const f = await this.with(['films'], 'readonly', async (t) => (await done<Blob | undefined>(t.objectStore('films').get(id))) ?? null);
    return f && mend(f).catch(() => f);
  }

  async rename(id: number, name: string): Promise<void> {
    await this.with(['cards'], 'readwrite', async (t) => {
      const s = t.objectStore('cards'), c = await done<ClipCard | undefined>(s.get(id));
      if (c) await done(s.put({ ...c, name: cleanName(name) }));
    });
  }

  async remove(id: number): Promise<void> {
    await this.with(['cards', 'films'], 'readwrite', async (t) => { await Promise.all([done(t.objectStore('cards').delete(id)), done(t.objectStore('films').delete(id))]); });
  }

  /** How many bytes more this browser would keep, or null where it does not say. */
  async room(): Promise<number | null> {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    return e?.quota ? Math.max(0, e.quota - (e.usage ?? 0)) : null;
  }
}

export const cleanName = (s: string): string => [...s.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim()].slice(0, CLIP_NAME_MAX).join('').trim();

const two = (n: number) => String(n).padStart(2, '0');
/** The name of the file it is given out as: its own, or the day and time. */
export function fileName(c: Pick<ClipCard, 'name' | 'at'>): string {
  // (What no system takes in a file's name, and dots in front, which hide it.)
  const own = c.name.replace(/[\\/:*?"<>|]/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').replace(/\s+/g, ' ');
  if (own) return `${own}.mp4`;
  const d = new Date(c.at);
  return `Blockbound ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.mp4`;
}

export const clock = (s: number): string => { const n = Math.max(1, Math.round(s)); return `${Math.floor(n / 60)}:${two(n % 60)}`; };
export const size = (b: number): string => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : b < 1e9 ? `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB` : `${(b / 1e9).toFixed(1)} GB`);
