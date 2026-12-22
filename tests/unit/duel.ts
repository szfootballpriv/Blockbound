import { BotClient, type Player } from '../../src/bot/BotClient';
import { Brain } from '../../src/bot/Brain';
import { SKILLS, type Skill } from '../../src/bot/skill';
import { ARENAS, STARTS, type ArenaId } from '../../src/pvp/arena';
import { DEFAULT_LAYOUT, DEFAULT_SETUP, type BotLevel, type MatchSetup } from '../../src/pvp/kit';
import { Match } from '../../src/pvp/match';
import { GameServer } from '../../src/server/GameServer';
import { Chunk } from '../../src/world/Chunk';
import { World } from '../../src/world/World';
import { ArenaGenerator } from '../../src/world/gen/ArenaGenerator';

/** Fights without a screen: an arena, a match, and players driven by brains. */

/** A repeatable stream of random numbers. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const sections = new Map<string, ReturnType<ArenaGenerator['generate']>>();
export function arenaWorld(id: ArenaId, radius = 2): World {
  const w = new World(), g = new ArenaGenerator(ARENAS.indexOf(id));
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) {
    const k = `${id}/${cx}/${cz}`;
    let r = sections.get(k);
    if (!r) sections.set(k, r = g.generate(cx, cz));
    const c = new Chunk(cx, cz, r.sections.map((s) => (s ? s.slice() : null)), r.biomes.slice());
    c.relight();
    w.addChunk(c);
  }
  return w;
}

export const idle: Player = { play: () => undefined };

/** A plain fighter: walks at the rival and swings whenever the weapon is ready, shield or no shield. */
export const swinger = (): Player => ({
  play(me) {
    const r = [...me.rivals.values()][0];
    if (!r) return;
    me.yaw = Math.atan2(-(r.x - me.physics.x), -(r.z - me.physics.z));
    me.pitch = -0.15;
    me.input.forward = Math.hypot(r.x - me.physics.x, r.z - me.physics.z) > 1.5 ? 1 : 0;
    if (me.interaction.entityTarget && me.interaction.attackStrength(0.5) >= 1) me.input.press('attack');
  },
});

export function duel(setup: Partial<MatchSetup>, a: BotLevel | Skill | Player, b: BotLevel | Skill | Player, seed = 1) {
  const full: MatchSetup = { ...DEFAULT_SETUP, ...setup };
  const world = arenaWorld(full.arena);
  const server = new GameServer(world, { seed, spawn: STARTS[0], difficulty: 'normal' });
  const make = (id: string, who: BotLevel | Skill | Player, i: number) => {
    const skill = typeof who === 'string' ? SKILLS[who] : 'reaction' in who ? who : null;
    const brain = skill ? new Brain({ world }, skill, seeded(seed * 77 + i * 13 + 5)) : who as Player;
    return { brain, client: new BotClient(server, id, id.toUpperCase(), brain, STARTS[i]) };
  };
  const A = make('a', a, 0), B = make('b', b, 1);
  const match = new Match(server, full, { a: DEFAULT_LAYOUT, b: DEFAULT_LAYOUT }, ['a', 'b']);
  match.start();
  const health = (c: BotClient) => c.player.stats.health + c.player.stats.absorption;
  const step = () => {
    server.tick();
    match.tick();
    A.client.rivalHealth = health(B.client);
    B.client.rivalHealth = health(A.client);
    // Whoever acts first within a tick has a slight edge: take turns.
    for (const c of server.tickCount % 2 ? [A, B] : [B, A]) c.client.tick();
  };
  return {
    world, server, match, a: A.client, b: B.client, brainA: A.brain as Brain, brainB: B.brain as Brain, step,
    run(n: number, until: () => boolean = () => false): number { let i = 0; for (; i < n && !until(); i++) step(); return i; },
  };
}
