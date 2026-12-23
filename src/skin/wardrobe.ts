import { packSkin, unpackSkin } from './pack';
import { sameSkin, type Skin } from './skin';

/** A skin put by. `net`: what the multiplayer server calls it, once it has it. */
export interface Kept { id: string; name: string; slim: boolean; data: string; net?: string }
interface Stored { list: Kept[]; worn: string | null; at: number; others: boolean }

const KEY = 'blockbound.skins';
export const MOST_SKINS = 40;
export const SKIN_NAME = 24;

/** The player's skins, kept by the browser, and the one they wear. (None: the game's own character.) */
export class Wardrobe {
  private s: Stored = { list: [], worn: null, at: 0, others: true };
  private open = new Map<string, Skin>();
  /** Another one is worn, or the one worn has changed. */
  private heard: (() => void)[] = [];

  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage) {
    try {
      const o = JSON.parse(this.store?.getItem(KEY) ?? '{}') as Partial<Stored> | null;
      const list = Array.isArray(o?.list) ? o.list.filter((k) => k && typeof k.id === 'string' && typeof k.name === 'string' && unpackSkin(k.data, !!k.slim)) : [];
      this.s = { list, worn: list.some((k) => k.id === o?.worn) ? o!.worn! : null, at: Number(o?.at) || 0, others: o?.others !== false };
    } catch { /* start with none */ }
  }

  onWorn(f: () => void): void { this.heard.push(f); }
  /** Throws if the browser will not keep them. */
  private save(): void { this.store?.setItem(KEY, JSON.stringify(this.s)); }
  private told(): void { for (const f of this.heard) f(); }

  get list(): readonly Kept[] { return this.s.list; }
  get worn(): Kept | null { return this.s.list.find((k) => k.id === this.s.worn) ?? null; }
  /** When something was last put on or taken off here. */
  get at(): number { return this.s.at; }
  get wornSkin(): Skin | null { const k = this.worn; return k && this.skin(k); }
  /** Whether the skins of others are shown. */
  get others(): boolean { return this.s.others; }
  set others(on: boolean) { this.s.others = on; try { this.save(); } catch { /* until the page closes, then */ } this.told(); }

  /** (The same object as long as the skin stays the same.) */
  skin(k: Kept): Skin {
    let s = this.open.get(k.id);
    if (!s) this.open.set(k.id, s = unpackSkin(k.data, k.slim)!);
    return s;
  }

  /** Keep a skin: a new one, or `id` over again. Throws words for the player if there is no room. */
  keep(skin: Skin, name: string, id?: string): Kept {
    const before = this.s.list, old = before.find((k) => k.id === id), clean = name.replace(/\s+/g, ' ').trim().slice(0, SKIN_NAME) || 'My Skin';
    if (!old && before.length >= MOST_SKINS) throw new Error(`You have ${MOST_SKINS} skins. Delete one to make room.`);
    const changed = !old || !sameSkin(this.skin(old), skin), k: Kept = changed ? { id: old?.id ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, name: clean, slim: skin.slim, data: packSkin(skin) } : { ...old!, name: clean };
    this.s.list = old ? before.map((o) => (o === old ? k : o)) : [k, ...before];
    try { this.save(); } catch { this.s.list = before; throw new Error('This browser has no room left to keep skins.'); }
    this.open.delete(k.id);
    if (changed && this.s.worn === k.id) this.wear(k.id);
    return k;
  }
  /** `at`: when, if it was not just now. (Always later than the last time, also by a clock that is slow.) */
  wear(id: string | null, at = Math.max(Date.now(), this.s.at + 1)): void {
    this.s.worn = this.s.list.some((k) => k.id === id) ? id : null;
    this.s.at = at;
    try { this.save(); } catch { /* until the page closes, then */ }
    this.told();
  }
  drop(id: string): void {
    const was = this.s.worn === id;
    this.s.list = this.s.list.filter((k) => k.id !== id);
    this.open.delete(id);
    if (was) this.wear(null); else try { this.save(); } catch { /* it is less than before */ }
  }
  /** The server has it under this name, since then. */
  known(id: string | null, net: string | null, at: number): void {
    const k = this.s.list.find((o) => o.id === id);
    if (k && net) k.net = net;
    this.s.at = at;
    try { this.save(); } catch { /* it will be sent again some time */ }
  }
}
