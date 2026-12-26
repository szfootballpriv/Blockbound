import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { MobRenderer } from '../src/engine/mobs/MobRenderer';
import { CREEPER } from '../src/engine/mobs/newcomers';
import { ZOMBIE } from '../src/engine/mobs/monsters';
import { piglinModel } from '../src/engine/mobs/piglin';

/** Writes src/engine/headArt.ts: the faces of the creatures' models, for their heads as blocks. Run again when a face changes. */
it('head art', () => {
  void MobRenderer;
  const out: Record<string, string[]> = {};
  for (const [name, m] of [['zombie', ZOMBIE], ['creeper', CREEPER], ['piglin', piglinModel('piglin')]] as const) for (const face of ['front', 'right', 'top'] as const) {
    const cube = m.parts.find((q) => q.name === 'head')!.cubes[0], [w, h, d] = cube.size, [x, y, z] = cube.from, wide = name === 'piglin' ? 10 : 8;
    const across = face === 'right' ? d : w, down = face === 'top' ? d : h, rows: string[] = [];
    for (let v = 0; v < 8; v++) {
      let row = '';
      for (let u = 0; u < wide; u++) {
        const a = Math.min(across - 1, u), b = Math.min(down - 1, v);
        const p: [number, number, number] = face === 'front' ? [x + w - a - 0.5, y + h - b - 0.5, z] : face === 'top' ? [x + w - a - 0.5, y + h, z + d - b - 0.5] : [x + w, y + h - b - 0.5, z + d - a - 0.5];
        const c = m.paint('head', 0, face, a, b, across, down, p) ?? [0, 0, 0];
        row += c.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
      }
      rows.push(row);
    }
    out[`${name}_head_${face === 'right' ? 'side' : face}`] = rows;
  }
  writeFileSync('src/engine/headArt.ts', `/** Faces of heads as blocks, six hex digits a pixel. Made by tools/headart.tool.ts out of the creatures' own models. */\nexport const HEAD_ART: Record<string, readonly string[]> = {\n${Object.entries(out).map(([k, r]) => `  ${k}: [\n${r.map((s) => `    '${s}',`).join('\n')}\n  ],`).join('\n')}\n};\n`);
});
