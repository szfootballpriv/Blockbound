/**
 * Chest loot against Java's own tables. TABLES: a folder of vanilla loot tables, one <name>.json for each name in STRUCTURE_LOOT.
 *   TABLES=../tables OUT=loot.txt npx vitest run -c tools/vitest.config.ts loot
 */
import { it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import '../src/server/GameServer';
import { STRUCTURE_LOOT } from '../src/server/structureLoot';
import { getItem } from '../src/inventory/items';

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: any): string => (typeof v === 'number' ? `${v}` : v === undefined ? '1' : v.type === 'minecraft:constant' ? `${v.value}` : `${num(v.min)}-${num(v.max)}`);
const mine = (v: any): string => (typeof v === 'number' ? `${v}` : `${v[0]}-${v[1]}`);
it('loot', () => {
  const out: string[] = [];
  for (const [name, pools] of Object.entries(STRUCTURE_LOOT)) {
    const file = `${process.env.TABLES}/${name}.json`;
    if (!existsSync(file)) { out.push(`${name}: no Java table`); continue; }
    const java = JSON.parse(readFileSync(file, 'utf8')).pools as any[];
    if (java.length !== pools.length) out.push(`${name}: ${pools.length} pools, Java ${java.length}`);
    java.forEach((p, i) => {
      const q = pools[i];
      if (!q) return;
      if (num(p.rolls) !== mine(q.rolls)) out.push(`${name}[${i}] rolls ${mine(q.rolls)}, Java ${num(p.rolls)}`);
      const theirs = p.entries.map((e: any) => {
        const n = [e.modifier ?? []].flat().find((f: any) => f.type === 'minecraft:set_count');
        return `${e.type === 'minecraft:empty' ? '-' : (e.name ?? (typeof e.value === 'string' ? e.value : '?')).replace('minecraft:', '')} w${e.weight ?? 1} n${num(n?.count)}`;
      }) as string[];
      const ours = q.lines.map((l) => `${l.table ? `T:${l.table}` : l.item ? l.item.replace('blockbound:', '') : '-'} w${l.w} n${mine(l.n)}`);
      const left = [...ours];
      for (const t of theirs) { const k = left.indexOf(t); if (k >= 0) left.splice(k, 1); else if (!t.startsWith('- ')) out.push(`${name}[${i}] lacks ${t}${getItem(`blockbound:${t.split(' ')[0]}`) ? '  <- HAVE IT' : ''}`); }
      for (const l of left) out.push(`${name}[${i}] own ${l}`);
    });
  }
  writeFileSync(process.env.OUT ?? 'loot.txt', out.join('\n'));
});
