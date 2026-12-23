import type { Skin } from '../skin/skin';
import { packSkin, unpackSkin } from '../skin/pack';
import type { Wardrobe } from '../skin/wardrobe';
import type { Online } from './Online';
import type { OwnProfile, OwnSkin } from './wire';

/** Skins to and from the multiplayer server: one's own goes along to every device, and others are asked for once. */
export class NetSkins {
  private had = new Map<string, Skin | Promise<Skin | null>>();
  private busy: Promise<void> | null = null;
  private again = false;
  /** Something for the player to read. */
  onTrouble: (text: string) => void = () => undefined;

  constructor(private online: Online, private wardrobe: Wardrobe) {
    wardrobe.onWorn(() => void this.sync());
  }

  /** Someone's skin: at once if it is here already. */
  get(own: OwnSkin): Skin | null | Promise<Skin | null> {
    if (!own.id) return null;
    const id = own.id, mine = this.wardrobe.list.find((k) => k.net === id);
    if (mine) return this.wardrobe.skin(mine);
    const had = this.had.get(id);
    if (had) return had;
    if (this.had.size > 200) this.had.delete(this.had.keys().next().value!);
    const p = this.online.ask<{ data: string; slim: boolean }>('skinOf', { id }).then((r) => {
      const s = unpackSkin(r.data, r.slim);
      if (s) this.had.set(id, s); else this.had.delete(id);
      return s;
    }, () => { this.had.delete(id); return null; });
    this.had.set(id, p);
    return p;
  }

  /** What was put on last counts, here or on another device. */
  sync(): Promise<void> {
    this.again = true;
    return this.busy ??= (async () => { while (this.again) { this.again = false; await this.once(); } })().catch((e) => { this.onTrouble(e instanceof Error ? e.message : String(e)); }).finally(() => { this.busy = null; });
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
    const at = w.at, now = await online.ask<OwnProfile>('skin', worn ? { data: packSkin(w.skin(worn)), slim: worn.slim } : { data: null });
    online.changed(now);
    const got = now.outfit.own?.at ?? at;
    // Changed again meanwhile: then that is next, and it is the later one whatever the clocks say.
    w.known(worn && w.list.includes(worn) ? worn.id : null, now.outfit.own?.id ?? null, w.at === at ? got : Math.max(w.at, got + 1));
  }
}
