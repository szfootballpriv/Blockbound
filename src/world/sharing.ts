import type { Quad } from './models';

/**
 * Most states of a block look like another one but for one lamp or one turn,
 * and a server never draws any of them: what is alike is kept once. (Every
 * worker and every server thread has these tables, so it counts several
 * times over.) Nothing may write into a list that was shared.
 */
export function sharer(): { list<T extends number[]>(l: T): T; quads(q: Quad[]): Quad[] } {
  const lists = new Map<string, number[]>(), quads = new Map<string, Quad>(), models = new Map<string, Quad[]>(), ids = new Map<object, number>();
  const list = <T extends number[]>(l: T): T => { const k = l.join(), had = lists.get(k); if (had) return had as T; lists.set(k, l); ids.set(l, ids.size); return l; };
  return {
    list,
    quads(all) {
      let key = '';
      const mine = all.map((q) => {
        if (ids.has(q)) { key += `${ids.get(q)},`; return q; }
        q.p = list(q.p); q.uv = list(q.uv); q.n = list(q.n);
        const k = `${ids.get(q.p)},${ids.get(q.uv)},${ids.get(q.n)},${q.tile},${+q.glow}${+q.both}${+q.tint}${q.cull}`;
        let one = quads.get(k);
        if (!one) { quads.set(k, one = q); ids.set(q, ids.size); }
        key += `${ids.get(one)},`;
        return one;
      });
      const had = models.get(key);
      if (!had) models.set(key, mine);
      return had ?? mine;
    },
  };
}
