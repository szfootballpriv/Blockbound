import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { GameServer, createServerPlayer } from '../src/server/GameServer';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { World } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';
import { computeChunkLight } from '../src/world/light';
import { findPath } from '../src/server/mobs/pathfinding';
import { decodeChunk, encodeChunk } from '../src/save/chunkCodec';
import type { MobType } from '../src/mobs/defs';

/** What mobs cost the server on real terrain: ticks by population, path finding, and storing them with their chunks. */
it('mob perf', () => {
  const out: string[] = [];
  const g = new OverworldGenerator(4242), R = 6, made = [];
  for (let cz = -R; cz <= R; cz++) for (let cx = -R; cx <= R; cx++) made.push(g.generate(cx, cz));
  const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2);
  const mix: MobType[] = ['zombie', 'skeleton', 'spider', 'husk', 'witch', 'slime', 'cow', 'sheep', 'pig', 'chicken', 'wolf', 'villager', 'horse', 'bee', 'fox'];
  for (const [night, n] of [[true, 0], [true, 50], [true, 100], [true, 150], [true, 300], [false, 150]] as [boolean, number][]) {
    const w = new World();
    for (const c of made) { const s = c.sections.map((x) => (x ? x.slice() : null)); w.addChunk(new Chunk(c.cx, c.cz, s, c.biomes, computeChunkLight(s))); }
    const server = new GameServer(w, { seed: 5, spawn: { x: 0, y: 80, z: 0 } });
    server.mobs.spawning = false;
    server.setDayTime(night ? 14000 : 3000);
    const p = createServerPlayer({ id: 'p', x: 0.5, y: w.getHeight(0, 0), z: 0.5, gameMode: 'survival', send: () => {} });
    server.addPlayer(p);
    for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
    for (let i = 0; i < n; i++) { const x = -56 + (i * 37) % 112, z = -56 + (i * 53) % 112; server.mobs.spawn(mix[i % mix.length], x + 0.5, w.getHeight(x, z), z + 0.5).persistent = true; }
    const t: number[] = [], inner = server.mobs.tick.bind(server.mobs), mobT: number[] = [];
    server.mobs.tick = () => { const a = performance.now(); inner(); mobT.push(performance.now() - a); };
    for (let i = 0; i < 400; i++) { p.stats.health = 20; const a = performance.now(); server.tick(); t.push(performance.now() - a); }
    const cut = (a: number[]) => a.slice(100).sort((x, y) => x - y);
    const T = cut(t), M = cut(mobT);
    out.push(`${n} mobs ${night ? 'night' : 'day'}: tick median ${q(T, 0.5)} p95 ${q(T, 0.95)} max ${q(T, 1)} ms; mobs' share median ${q(M, 0.5)} p95 ${q(M, 0.95)} ms`);
    if (n !== 150 || !night) continue;
    const ms = [...server.mobs.mobs.values()], pt: number[] = [];
    let found = 0;
    for (let i = 0; i < 400; i++) { const m = ms[i % ms.length], x = Math.floor(m.x) + (i * 7) % 33 - 16, z = Math.floor(m.z) + (i * 11) % 33 - 16, y = w.getHeight(x, z); const a = performance.now(); if (findPath(w, m, x + 0.5, y, z + 0.5, 256, 0)?.reached) found++; pt.push(performance.now() - a); }
    pt.sort((a, b) => a - b);
    out.push(`paths of up to 16 blocks: median ${q(pt, 0.5)} p95 ${q(pt, 0.95)} ms, ${found} of 400 reached`);
    let a = performance.now();
    server.prepareSave();
    const enc = [...w.allChunks()].map((c) => encodeChunk(c));
    const save = performance.now() - a;
    a = performance.now();
    enc.forEach((c) => decodeChunk(JSON.parse(JSON.stringify(c)) as never));
    out.push(`saving ${enc.length} chunks with ${ms.length} mobs ${save.toFixed(1)} ms, ${(JSON.stringify(ms.map((m) => m.save())).length / ms.length / 1024).toFixed(2)} KB a mob; decoding ${(performance.now() - a).toFixed(1)} ms`);
  }
  writeFileSync(process.env.OUT ?? 'mobperf.txt', out.join('\n') + '\n');
});
