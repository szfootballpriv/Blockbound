import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import type { ServerMessage, ClientMessage } from '../../src/game/protocol';
import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import { MCC } from '../../src/world/dimensions';
import { MccGenerator } from '../../src/mcc/world';
import { MccHub, type HubHost, type TeamLine } from '../../src/mcc/hub';
import { cleanChoice, type MatchChoice } from '../../src/mcc/games';
import type { MccMatch } from '../../src/mcc/match';
import type { MccView } from '../../src/mcc/view';
import type { Outcome } from '../../src/mcc/stats';

/** The minigame world with its hub, land made as soon as it is asked for, and people to put in it. */
export function mcc(over: Partial<HubHost> = {}) {
  const world = new World(MCC), gen = new MccGenerator(1);
  const load = (x: number, z: number, r: number) => { const cx = Math.floor(x / 16), cz = Math.floor(z / 16); for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (!world.hasChunk(cx + dx, cz + dz)) { const g = gen.generate(cx + dx, cz + dz), c = new Chunk(g.cx, g.cz, g.sections, g.biomes); c.relight(); world.addChunk(c); } };
  load(0, 0, 5);
  const at = gen.findSpawnColumn(), server = new GameServer(world, { seed: 1, spawn: { x: at.x + 0.5, y: 81, z: at.z + 0.5 }, difficulty: 'normal' });
  const outcomes: [string, Outcome][] = [], said: [string, string][] = [], talk: [string, TeamLine][] = [], views = new Map<string, MccView>(), parties: string[][] = [];
  const hub = new MccHub(server, {
    chunks: { hold: (_n, x, z, r) => load(x, z, r), letGo: () => undefined, around: () => true }, party: (id) => parties.find((p) => p.includes(id)) ?? [id],
    outcome: (id, o) => outcomes.push([id, o]), view: (id, v) => views.set(id, v), say: (id, t) => said.push([id, t]), talk: (id, l) => talk.push([id, l]), matches: 6, bots: 40, wait: 0, ...over,
  });
  const join = (id: string) => {
    const msgs: ServerMessage[] = [], p = createServerPlayer({ id, x: at.x + 0.5, y: 81, z: at.z + 0.5, gameMode: 'survival', send: (m) => { msgs.push(m); } });
    p.name = id;
    server.addPlayer(p); hub.joined(p);
    return { id, p, msgs, send: (m: ClientMessage) => server.handle(id, m), ask: (a: Parameters<MccHub['ask']>[1]) => hub.ask(id, a), leave: () => { hub.left(p); server.removePlayer(id); }, get view() { return hub.view(id); } };
  };
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { if (until?.()) return i; server.tick(); hub.tick(); } return n; };
  const choice = (c: Partial<MatchChoice>) => cleanChoice({ level: 'hard', ...c })!;
  const match = (): MccMatch => hub.matches[0];
  return { world, server, hub, join, run, choice, match, outcomes, said, talk, views, parties };
}
