import type { ChunkUniforms } from '../engine/materials';
import { PlayerRenderer } from '../engine/player/PlayerRenderer';
import { collectCollisions, type BlockSource, type Box } from '../player/physics';
import { rayBox } from '../interaction/raycast';
import { getBlock } from '../world/blocks';
import type { Skin } from '../skin/skin';
import type { Outfit } from '../net/wire';
import type { PlayerLook } from './protocol';

const ME = -1;
/** What one sees through: no camera stops at it (vanilla getVisualShape). */
const clear = new Map<number, boolean>();
const seenThrough = (id: number): boolean => {
  let c = clear.get(id);
  if (c === undefined) clear.set(id, c = /glass|copper_grate|barrier|powder_snow/.test(getBlock(id).name));
  return c;
};

/** How far back from the eye a camera gets before one of eight points about it meets something (vanilla Camera.getMaxZoom). */
export function roomBehind(world: BlockSource, x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): number {
  const r = 0.1, lo = (o: number, d: number) => Math.floor(o + Math.min(0, d * far) - r), hi = (o: number, d: number) => Math.floor(o + Math.max(0, d * far) + r), boxes: Box[] = [];
  for (let cy = lo(y, dy); cy <= hi(y, dy); cy++) for (let cz = lo(z, dz); cz <= hi(z, dz); cz++) for (let cx = lo(x, dx); cx <= hi(x, dx); cx++) {
    const id = world.getBlockOr(cx, cy, cz, 0);
    if (id && !seenThrough(id)) collectCollisions(world, { minX: cx + 1e-3, minY: cy + 1e-3, minZ: cz + 1e-3, maxX: cx + 0.999, maxY: cy + 0.999, maxZ: cz + 0.999 }, boxes);
  }
  for (let i = 0; i < 8; i++) {
    const ox = x + (i & 1 ? r : -r), oy = y + (i >> 1 & 1 ? r : -r), oz = z + (i >> 2 & 1 ? r : -r);
    for (const b of boxes) {
      const t = rayBox(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ);
      if (t) far = Math.min(far, t.t);
    }
  }
  return far;
}

/** One's own body, for when the view is from outside: drawn as the others are. */
export class OwnBody {
  readonly people: PlayerRenderer;
  private there = false;
  private seen = '';
  private clothes: { outfit?: Outfit; skin: Skin | null } = { skin: null };

  constructor(uniforms: ChunkUniforms, light: (x: number, y: number, z: number) => [number, number]) { this.people = new PlayerRenderer(uniforms, light); }

  /** What it wears: the colours chosen online, or a skin. */
  dress(outfit: Outfit | undefined, skin: Skin | null): void {
    this.clothes = { outfit, skin };
    this.people.skins = skin ? () => skin : null;
    this.hide();
  }

  hide(): void { if (this.there) this.people.remove(ME); this.there = false; }

  /** Once a tick: here it is now, and this is how it looks. */
  tick(me: { id: string; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; look: PlayerLook } | null): void {
    if (!me) { this.hide(); return; }
    const key = JSON.stringify(me.look), { outfit, skin } = this.clothes;
    if (!this.there) {
      this.people.add({ ...me, id: ME, playerId: me.id, name: '', ...(outfit || skin ? { outfit: { ...(outfit ?? { shirt: 'teal', hair: 'brown', skin: 'tan' }), ...(skin ? { own: { id: 'worn', at: 0 } } : { own: undefined }) } } : {}) });
      this.there = true;
    } else this.people.setData(ME, me.flags, key === this.seen ? undefined : me.look);
    this.seen = key;
    this.people.tick();
    this.people.moves([ME, me.x, me.y, me.z, me.yaw, me.pitch]);
  }
  /** Carried: it is where that is, in this very picture. */
  at(x: number, y: number, z: number): void { if (this.there) this.people.place(ME, x, y, z); }
  event(ev: 'swing' | 'swingOff' | 'hurt'): void { if (this.there) this.people.event(ME, ev); }
}
