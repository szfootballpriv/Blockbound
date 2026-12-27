import { sameSkin, type Skin } from '../skin/skin';
import { packSkin, unpackSkin } from '../skin/pack';
import type { Kept, Wardrobe } from '../skin/wardrobe';
import { NetError } from './connection';
import type { Online } from './Online';
import type { OwnProfile, OwnSkin } from './wire';

/** Seconds until it is tried again when the server was too busy to answer, or the line was down; the last one over and over. */
const AGAIN = [2, 4, 8, 15, 30, 60];
/** (Anything else it said it meant.) */
const passing = (e: unknown): boolean => e instanceof NetError && (e.code === 'timeout' || e.code === 'offline' || e.code === 'slow' || e.code === 'busy' || e.code === 'error');
const lost = (e: unknown): boolean => e instanceof NetError && e.code === 'missing';

/** Whether others see the skin one wears: 'seen' only once the server has handed it back whole, as it would to them. */
export type SkinNews = 'alone' | 'plain' | 'sending' | 'waiting' | 'seen' | 'refused';

/** Skins to and from the multiplayer server: one's own goes along to every device, and others are asked for once. */
export class NetSkins {
  private had = new Map<string, Skin | Promise<Skin | null>>();
  private busy: Promise<void> | null = null;
  private again = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** How long a second is, for tests. */
  second = 1000;
  /** Something for the player to read. */
  onTrouble: (text: string) => void = () => undefined;
  /** `news` is another. */
  onNews: () => void = () => undefined;
  private how: 'sending' | 'waiting' | 'refused' | null = null;
  /** What the server has handed back whole since logging in, and what it had lost and was given again. */
  private sure = '';
  private mended = '';

  constructor(private online: Online, private wardrobe: Wardrobe) {
    wardrobe.onWorn(() => void this.sync());
  }

  get news(): SkinNews {
    const { worn } = this.wardrobe;
    if (!this.online.loggedIn) return 'alone';
    if (!worn) return 'plain';
    return worn.net && worn.net === this.sure ? 'seen' : this.how ?? 'sending';
  }
  private tell(how: NetSkins['how']): void { this.how = how; this.onNews(); }

  /** Someone's skin: at once if it is here already. (However long it takes: whoever joins does so while the server is busiest.) */
  get(own: OwnSkin): Skin | null | Promise<Skin | null> {
    if (!own.id) return null;
    const id = own.id, mine = this.wardrobe.list.find((k) => k.net === id);
    if (mine) return this.wardrobe.skin(mine);
    const had = this.had.get(id);
    if (had) return had;
    if (this.had.size > 200) this.had.delete(this.had.keys().next().value!);
    const p = this.fetch(id).then((s) => { if (s) this.had.set(id, s); else this.had.delete(id); return s; });
    this.had.set(id, p);
    return p;
  }

  private async fetch(id: string): Promise<Skin | null> {
    // (One that is missing may be on its way here again: see `check`.)
    for (let i = 0, gone = 0; ; i++) {
      try {
        const r = await this.online.ask<{ data: string; slim: boolean }>('skinOf', { id });
        return unpackSkin(r.data, r.slim);
      } catch (e) { if (i >= 20 || (!passing(e) && !(lost(e) && gone++ < 3))) return null; }
      await new Promise((go) => setTimeout(go, AGAIN[Math.min(i, AGAIN.length - 1)] * this.second));
    }
  }

  /** Logged in: the server may be another one than last time, or have lost something. */
  enter(): Promise<void> { this.sure = this.mended = ''; return this.sync(); }

  /** What was put on last counts, here or on another device. */
  sync(): Promise<void> {
    this.again = true;
    clearTimeout(this.timer);
    this.tell('sending');
    return this.busy ??= (async () => { while (this.again) { this.again = false; await this.once(); if (!this.again) await this.check(); } this.tries = 0; this.tell(null); })().catch((e) => {
      this.tell(passing(e) ? 'waiting' : 'refused');
      // (Without a line there is nothing to do: it is seen to on logging in again.)
      if (passing(e)) { if (this.online.loggedIn) this.timer = setTimeout(() => void this.sync(), AGAIN[Math.min(this.tries++, AGAIN.length - 1)] * this.second); return; }
      this.onTrouble(e instanceof Error ? e.message : String(e));
    }).finally(() => { this.busy = null; });
  }
  private async once(): Promise<void> {
    const { online, wardrobe: w } = this, me = online.me;
    if (!online.loggedIn || !me) return;
    const own = me.outfit.own, worn = w.worn;
    if ((own?.id ?? null) === (worn?.net ?? null) && (own?.id || !worn)) { if (own && own.at !== w.at) w.known(worn?.id ?? null, own.id, own.at); return; }
    if (own && own.at > w.at) {
      // Another device was the last one.
      const here = w.list.find((k) => k.net === own.id);
      if (!own.id || here) { w.wear(here?.id ?? null, own.at); return; }
      const skin = await this.get(own);
      if (!skin) return;
      const k = w.keep(skin, `${me.username}'s Skin`.slice(0, 24));
      w.known(k.id, own.id, own.at);
      w.wear(k.id, own.at);
      return;
    }
    await this.send(worn);
  }
  private async send(worn: Kept | null): Promise<void> {
    const { online, wardrobe: w } = this, at = w.at, now = await online.ask<OwnProfile>('skin', worn ? { data: packSkin(w.skin(worn)), slim: worn.slim } : { data: null });
    online.changed(now);
    const got = now.outfit.own?.at ?? at;
    // Changed again meanwhile: then that is next, and it is the later one whatever the clocks say.
    w.known(worn && w.list.includes(worn) ? worn.id : null, now.outfit.own?.id ?? null, w.at === at ? got : Math.max(w.at, got + 1));
  }

  /** Does the server really have it? It is asked for as others ask for it; what was lost there is sent again, once. */
  private async check(): Promise<void> {
    const { worn } = this.wardrobe, net = worn?.net;
    if (!this.online.loggedIn || !worn || !net || this.sure === net) return;
    const back = await this.online.ask<{ data: string; slim: boolean }>('skinOf', { id: net }).then((r) => unpackSkin(r.data, r.slim), (e) => { if (lost(e)) return null; throw e; });
    if (back && sameSkin(back, this.wardrobe.skin(worn))) { this.sure = net; return; }
    if (this.mended === net) throw new Error('The server does not keep it.');
    this.mended = net;
    await this.send(worn);
    this.again = true;
  }
}
