import type { Game } from '../game/Game';
import type { WorldMeta } from '../save/WorldStorage';
import { CURRENT_GENERATOR } from '../world/gen/TerrainGenerator';
import { drawn } from './world';
import { PLANS } from './maps';
import { MccHub, type TeamLine } from './hub';
import { OwnStats } from './stats';
import type { MccPort } from './port';
import type { Ask, MccView, RecordsAnswer, StatsAnswer } from './view';

/** The minigames as a world to open: made on the spot and never saved. */
export function mccMeta(): WorldMeta {
  const s = drawn(PLANS[0]).marks.spawn[0];
  return {
    id: 'mcc', name: 'MCC Minigames', seedText: '', seed: 1, gameMode: 'survival', dimension: 'blockbound:mcc', created: 0, lastPlayed: 0, playTime: 0, spawn: { x: s.x, y: s.y, z: s.z }, version: 1,
    generator: CURRENT_GENERATOR, difficulty: 'normal', difficultyLocked: true, time: { day: 6000, game: 0 },
  };
}

/** What was reached on this device. */
export function ownAnswers(store = new OwnStats(typeof localStorage === 'undefined' ? null : localStorage)): Pick<MccPort, 'stats' | 'records'> {
  return {
    stats: () => { const { games, past } = store.read(); return Promise.resolve<StatsAnswer>({ name: 'You', games, past }); },
    records: (game, map) => { const t = store.read().games[game as keyof ReturnType<OwnStats['read']>['games']]?.best[map]; return Promise.resolve<RecordsAnswer>({ rows: t ? [{ name: 'You', ticks: t, at: 0 }] : [] }); },
  };
}

/** The minigames on this device: the player and bots, run by the game's own server. */
export class MccSession implements MccPort {
  readonly online = false;
  readonly hub: MccHub;
  view: MccView | null = null;
  readonly stats: MccPort['stats'];
  readonly records: MccPort['records'];

  constructor(readonly game: Game, private readonly told: (v: MccView) => void, private readonly words: (text: string) => void, private readonly talk: (l: TeamLine) => void = () => undefined) {
    const store = new OwnStats(typeof localStorage === 'undefined' ? null : localStorage);
    ({ stats: this.stats, records: this.records } = ownAnswers(store));
    const server = game.server, me = server.players.get(game.playerId)!;
    this.hub = new MccHub(server, {
      chunks: game.chunks!, party: (id) => [id], outcome: (_id, o) => { store.add(o); },
      view: (_id, v) => { this.view = v; this.told(v); }, say: (_id, t) => this.words(t), talk: (_id, l) => this.talk(l), matches: 1, bots: 32, wait: 0,
    });
    if (!me.name) me.name = 'You';
    this.hub.joined(me);
    game.onTick = () => this.hub.tick();
  }

  said(text: string): void { this.hub.heard(this.game.playerId, text); }
  ask(a: Ask): Promise<string | null> { const why = this.hub.ask(this.game.playerId, a); this.view = this.hub.view(this.game.playerId); return Promise.resolve(why); }
}
