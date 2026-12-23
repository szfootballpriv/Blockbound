import { it } from 'vitest';
import { GameServer, createServerPlayer } from '../src/server/GameServer';
import { NetherGenerator } from '../src/world/gen/NetherGenerator';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { World } from '../src/world/World';
import { Chunk, settle } from '../src/world/Chunk';
import { computeChunkLight } from '../src/world/light';
import { NETHER } from '../src/world/dimensions';
import { decodeChunk, encodeChunk } from '../src/save/chunkCodec';
import type { MobType } from '../src/mobs/defs';

/** What the Nether costs without a screen: land, structures, its mobs' thinking, saving. */
const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2);
const line = (name: string, a: number[]) => { a.sort((x, y) => x - y); return `${name}: median ${q(a, 0.5)} p95 ${q(a, 0.95)} max ${q(a, 1)} ms (${a.length})`; };
const time = (f: () => void) => { const t = performance.now(); f(); return performance.now() - t; };

it('nether perf', () => {
  const out: string[] = [];
  const g = new NetherGenerator(4242), over = new OverworldGenerator(4242);
  for (let i = 0; i < 40; i++) { g.generate(1000 + i, 0); over.generate(1000 + i, 0); }
  // Everywhere alike, and only where structures stand.
  const land: number[] = [], up: number[] = [], build: number[] = [], light: number[] = [];
  // Side by side, as players load them; and each far from the last, as after a journey.
  const alone: number[] = [];
  for (let i = 0; i < 400; i++) { const cx = 60 + (i % 20), cz = 60 + Math.floor(i / 20); land.push(time(() => g.generate(cx, cz))); up.push(time(() => over.generate(cx, cz))); }
  for (let i = 0; i < 40; i++) alone.push(time(() => g.generate((i * 37) % 400, -(i * 91) % 400)));
  const plan = new NetherGenerator(99), regions: number[] = [];
  for (let i = 0; i < 100; i++) regions.push(time(() => plan.structures.region(i % 10, Math.floor(i / 10))));
  for (let i = 0; i < 6; i++) { const p = g.structures.region(20 + i, 5); for (let z = p.box.z0 >> 4; z <= p.box.z1 >> 4; z++) for (let x = p.box.x0 >> 4; x <= p.box.x1 >> 4; x++) { let r!: ReturnType<typeof g.generate>; build.push(time(() => { r = g.generate(x, z); })); if (i < 3) light.push(time(() => computeChunkLight(r.sections, false))); } }
  out.push(line('Nether chunk', land), line('Nether chunk far from any other', alone), line('overworld chunk, for comparison', up), line('chunks in a structure', build), line('planning a region of 27x27 chunks', regions), line('light of a chunk', light));
  // Its mobs around one player.
  const R = 5, spot = g.structures.region(0, 0).parts[0].door, ox = spot.x >> 4, oz = spot.z >> 4, made = [];
  for (let cz = oz - R; cz <= oz + R; cz++) for (let cx = ox - R; cx <= ox + R; cx++) made.push(g.generate(cx, cz));
  const mix: MobType[] = ['zombified_piglin', 'piglin', 'hoglin', 'magma_cube', 'strider', 'blaze', 'wither_skeleton', 'ghast', 'enderman', 'piglin_brute'];
  for (const n of [0, 50, 100, 200]) {
    const w = new World(NETHER);
    for (const c of made) { const s = c.sections.map((x) => (x ? x.slice() : null)); const k = new Chunk(c.cx, c.cz, s, c.biomes, computeChunkLight(s, false), false); settle(k, c.fluidTicks, undefined); w.addChunk(k); }
    const floor = (x: number, z: number) => { for (let y = 33; y < 110; y++) if (w.getBlock(x, y - 1, z) && !w.getBlock(x, y, z) && !w.getBlock(x, y + 1, z)) return y; return 60; };
    const server = new GameServer(w, { seed: 5 });
    server.mobs.spawning = false;
    const p = createServerPlayer({ id: 'p', x: ox * 16 + 8.5, y: floor(ox * 16 + 8, oz * 16 + 8), z: oz * 16 + 8.5, gameMode: 'survival', send: () => {} });
    server.addPlayer(p);
    for (let i = 0; i < n; i++) { const x = ox * 16 - 40 + (i * 37) % 96, z = oz * 16 - 40 + (i * 53) % 96; server.mobs.spawn(mix[i % mix.length], x + 0.5, floor(x, z), z + 0.5).persistent = true; }
    const t: number[] = [];
    for (let i = 0; i < 400; i++) { p.stats.health = 20; const ms = time(() => server.tick()); if (i >= 100) t.push(ms); }
    out.push(line(`a tick with ${n} Nether mobs (${server.mobs.mobs.size} left)`, t));
    if (n === 100) {
      server.prepareSave();
      let enc: ReturnType<typeof encodeChunk>[] = [];
      const save = time(() => { enc = [...w.allChunks()].map((c) => encodeChunk(c)); });
      out.push(`saving ${enc.length} chunks ${save.toFixed(1)} ms, reading ${time(() => enc.forEach((c) => decodeChunk(c, false))).toFixed(1)} ms`);
    }
  }
  // Flying straight ahead for 3,200 blocks: a new row of chunks loaded, one left behind.
  const w = new World(NETHER), server = new GameServer(w, { seed: 5 }), p = createServerPlayer({ id: 'p', x: 8, y: 100, z: 8, gameMode: 'creative', send: () => {} });
  p.flying = true; server.addPlayer(p);
  const V = 3, heap: number[] = [];
  let most = 0;
  for (let cx = 0; cx < 200; cx++) {
    for (let z = -V; z <= V; z++) { for (let x = cx - V; x <= cx + V; x++) if (!w.hasChunk(x, z)) { const r = g.generate(x, z), c = new Chunk(x, z, r.sections, r.biomes, undefined, false); c.relight(); settle(c, r.fluidTicks, r.left); w.addChunk(c); } if (w.hasChunk(cx - V - 1, z)) w.removeChunk(cx - V - 1, z); }
    server.teleport(p, cx * 16 + 8, 100, 8);
    for (let i = 0; i < 5; i++) server.tick();
    most = Math.max(most, server.mobs.mobs.size);
    if (cx % 50 === 49) { (globalThis as { gc?: () => void }).gc?.(); heap.push(Math.round(process.memoryUsage().heapUsed / 1048576)); }
  }
  out.push(`3,200 blocks flown: ${[...w.allChunks()].length} chunks loaded, most mobs ${most}, chests ${server.blockEntities.chests.size}, spawners ${server.blockEntities.spawners.size}, heap MB every 50 chunks ${heap.join(' ')}`);
  console.log(`NETHER\n${out.join('\n')}`);
});
