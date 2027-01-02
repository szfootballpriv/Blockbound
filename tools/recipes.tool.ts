import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import * as R from '../src/inventory/recipes';
import { getItem } from '../src/inventory/items';
/** Every recipe of Java (S/mcdata: its own data files), tried in ours. */
it('recipes make what they make in Java', () => {
  const S = process.env.S, j = JSON.parse(readFileSync(S + '/mcdata/recipe.json', 'utf8')), tags = JSON.parse(readFileSync(S + '/mcdata/tagitem.json', 'utf8')), out: string[] = [];
  const bare = (s: any): string => (typeof s === 'string' ? s : s.id ?? s.item ?? '?').replace('minecraft:', '');
  const all = (x: any): string[] => { if (Array.isArray(x)) return x.flatMap(all); if (x.startsWith('#')) { const t = tags[bare(x.slice(1))] ?? tags[x.slice(1)]; return (t.values ?? t).flatMap((v: any) => all(v.id ?? v)); } return ['blockbound:' + bare(x)]; };
  const st = (i: string) => ({ item: i, count: 1 });
  for (const k in j) { const r = j[k], type = bare(r.type), res = 'blockbound:' + bare(r.result?.id ?? r.result ?? ''), n = r.result?.count ?? 1;
    const grids: (string | null)[][] = [];
    if (type === 'crafting_shaped') {
      const size = 3, cells = (pick: (c: string) => string) => { const g: (string | null)[] = Array(9).fill(null); r.pattern.forEach((row: string, y: number) => [...row].forEach((c, x) => { if (c !== ' ') g[y * size + x] = pick(c); })); return g; }; 
      const opts = Object.fromEntries(Object.entries(r.key).map(([c, v]) => [c, all(v)]));
      for (const c in opts) for (const o of opts[c]) grids.push(cells((d) => (d === c ? o : opts[d][0])));
    } else if (type === 'crafting_shapeless') {
      const opts = r.ingredients.map(all); opts.forEach((os: string[], i: number) => { for (const o of os) { const g: (string | null)[] = Array(9).fill(null); opts.forEach((p: string[], m: number) => { g[m] = m === i ? o : p[0]; }); grids.push(g); } });
    }
    const bad = new Set<string>();
    for (const g of grids) { const m = R.craftingResult(g.map((i) => (i ? st(i) : null)) as any, 3); const u = g.find((i) => i && !getItem(i)); if (u) { bad.add('no item ' + u); continue; } if (!m || m.item !== res || m.count !== n) bad.add(`${m ? m.item.slice(11) + ' x' + m.count : 'nothing'} from ${[...new Set(g.filter(Boolean))].map((i) => i!.slice(11)).join('+')}`); }
    if (['smelting', 'blasting', 'smoking', 'campfire_cooking'].includes(type)) for (const i of all(r.ingredient)) { const m: any = R.findSmeltingRecipe(i); if (!m) bad.add('no smelting of ' + i); else if ((m.output?.item ?? m.result?.item ?? m.output ?? m.result) !== res || (type === 'smelting' && ((m.experience ?? m.xp) !== (r.experience ?? 0)))) bad.add(`${i} ${JSON.stringify(m)} vs ${res} ${r.experience}`); }
    if (type === 'stonecutting') for (const i of all(r.ingredient)) { if (!(R.STONECUTTING[i.slice(11)] ?? R.STONECUTTING[i] ?? []).some((o) => o.replace('blockbound:', '') === res.slice(11)) ) bad.add('cannot be cut from ' + i); else if (R.cutCount(res, i) !== n) bad.add('count ' + n); }
    if (bad.size) out.push(`${k} [${type}] -> ${res.slice(11)} x${n}: ${[...bad].slice(0, 4).join(' ; ')}${bad.size > 4 ? ' … ' + bad.size : ''}`);
  }
  // What we can cut and Java cannot.
  const java = new Set(Object.values(j).filter((r: any) => r.type === 'minecraft:stonecutting').flatMap((r: any) => all(r.ingredient).map((i) => i + '>' + bare(r.result.id))));
  for (const [i, os] of Object.entries(R.STONECUTTING)) for (const o of os) if (!java.has('blockbound:' + i.replace('blockbound:', '') + '>' + o.replace('blockbound:', ''))) out.push('cut too much: ' + i + ' > ' + o);
  writeFileSync(S + '/look.txt', out.join('\n'));
});
