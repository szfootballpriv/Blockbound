import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { GameServer, createServerPlayer } from '../src/server/GameServer';
import { BIOME_ANIMALS, wildPlace } from '../src/server/mobs/homes';
import { MOBS } from '../src/mobs/defs';
import { Chunk } from '../src/world/Chunk';
import { World } from '../src/world/World';
import { CURRENT_GENERATOR } from '../src/world/gen/TerrainGenerator';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
import { BIOMES, biomeById } from '../src/world/biomes';

/** Which animals are where: round every kind of land the newest generator has, right after the land was made and after a while of living there. OUT, SEED, ONLY (names, with commas), R (chunks about each), TICKS, PART (as 0/4). */
test('homes', () => {
  const seed = Number(process.env.SEED ?? 2026), R = Number(process.env.R ?? 4), ticks = Number(process.env.TICKS ?? 600), only = process.env.ONLY?.split(','), out: string[] = [], g = new OverworldGenerator(seed, CURRENT_GENERATOR), [part, parts] = (process.env.PART ?? '0/1').split('/').map(Number);
  const left = new Set(BIOMES.map((b) => b.id)), at = new Map<number, [number, number]>();
  for (let r = 0; r < 200 && left.size; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]]) { const x = a * 48, z = b * 48, id = g.land!.biome(x, z); if (left.delete(id)) at.set(id, [x, z]); }
  const sum = { born: 0, away: 0, lived: 0, strayed: 0 }, by = new Map<string, Map<string, number>>();
  let nth = 0;
  for (const [id, [x, z]] of at) {
    const name = biomeById(id).name.slice(11);
    if (only ? !only.includes(name) : !BIOME_ANIMALS[name] && !/beach|shore|river|peaks/.test(name)) continue;
    if (nth++ % parts !== part) continue;
    const w = new World(), cx = x >> 4, cz = z >> 4, chunks: Chunk[] = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const r = g.generate(cx + dx, cz + dz), c = new Chunk(cx + dx, cz + dz, r.sections, r.biomes); c.relight(); w.addChunk(c); chunks.push(c); }
    const s = new GameServer(w, { seed, spawn: { x: x + 5000, y: 80, z }, difficulty: 'normal' });
    for (const c of chunks) s.mobs.chunkGenerated(c);
    const biome = (mx: number, mz: number) => { const c = w.getChunk(Math.floor(mx) >> 4, Math.floor(mz) >> 4); return c ? biomeById(c.getBiome(Math.floor(mx) & 15, Math.floor(mz) & 15)).name.slice(11) : null; };
    const look = (kind: 'born' | 'lived') => {
      const n = new Map<string, number>(); let all = 0, away = 0;
      for (const m of s.mobs.mobs.values()) {
        if (!MOBS[m.type].wild || MOBS[m.type].swimmer === 'fish') continue;
        const b = biome(m.x, m.z); if (b === null) continue;
        const home = (BIOME_ANIMALS[b]?.some(([t]) => t === m.type) ?? false) && (kind === 'lived' || wildPlace(m.type, w, Math.floor(m.x), Math.floor(m.y), Math.floor(m.z), biome));
        all++; if (!home) away++;
        n.set(`${m.type}${home ? '' : `!${b}`}`, (n.get(`${m.type}${home ? '' : `!${b}`}`) ?? 0) + 1);
        if (kind === 'born') { const l = by.get(m.type) ?? new Map<string, number>(); l.set(b, (l.get(b) ?? 0) + 1); by.set(m.type, l); }
      }
      if (kind === 'born') { sum.born += all; sum.away += away; } else { sum.lived += all; sum.strayed += away; }
      return `${all} (${away} not at home) ${[...n].sort((a, b) => b[1] - a[1]).map(([t, k]) => `${t} ${k}`).join(', ')}`;
    };
    const first = look('born');
    const p = createServerPlayer({ id: 'p', x, y: w.getHeight(x, z) + 1, z, gameMode: 'spectator', send: () => undefined }); s.addPlayer(p);
    const t0 = performance.now();
    for (let t = 0; t < ticks && performance.now() - t0 < 4000; t++) s.tick();
    out.push(`${name} @${x},${z}\n  born: ${first}\n  then: ${look('lived')}`);
  }
  out.unshift(`born ${sum.born}, not at home ${sum.away}; later ${sum.lived}, not at home ${sum.strayed}`, ...[...by].map(([t, l]) => `${t}: ${[...l].sort((a, b) => b[1] - a[1]).map(([b, n]) => `${b} ${n}`).join(', ')}`), '');
  writeFileSync(process.env.OUT ?? 'homes.txt', out.join('\n'));
}, 900_000);
