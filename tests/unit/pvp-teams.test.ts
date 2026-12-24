import { describe, expect, it, vi } from 'vitest';
import { ARENAS, FLOOR, startOf } from '../../src/pvp/arena';
import { PRESETS, TEAMS, cleanSetup, teamSizes } from '../../src/pvp/kit';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import * as B from '../../src/world/blocks';
import { arenaWorld, brawl, idle } from './duel';

/** Fights between two sides: who may hurt whom, when a round is over, and bots that share the work. */

vi.setConfig({ testTimeout: 60_000 });

const gear = (name: string) => PRESETS.find((p) => p.name === name)!.gear;
const alone = (n: number) => Array.from({ length: n }, () => idle);

describe('two sides in an arena', () => {
  it('knows its sizes, and a stored setup without them is one against one', () => {
    expect(TEAMS.map(teamSizes)).toEqual([[1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3], [3, 1], [3, 2], [3, 3]]);
    expect(cleanSetup({ level: 'hard' }).teams).toBe('1v1');
    expect(cleanSetup({ teams: '9v9' }).teams).toBe('1v1');
    expect(cleanSetup({ teams: '2v3' }).teams).toBe('2v3');
  });

  it.each(ARENAS)('has a clear place for each of six in the %s', (id) => {
    const w = arenaWorld(id);
    for (const side of [0, 1]) for (const i of [0, 1, 2]) {
      const s = startOf(side, i), at = (dy: number) => w.getBlock(Math.floor(s.x), s.y + dy, Math.floor(s.z));
      for (const dy of [0, 1]) expect(Number.isNaN(B.COLLISION[at(dy) * 6]), `side ${side}, ${i}, ${dy} up`).toBe(true);
      expect(Number.isNaN(B.COLLISION[at(-1) * 6]), `side ${side}, ${i}: ground`).toBe(false);
    }
  });

  it('nobody can hurt their own side: by hand, with a spear or with an arrow, which flies on past them', () => {
    const d = brawl({ ...gear('Spear') }, alone(2), alone(1));
    d.run(COUNTDOWN_TICKS + 2);
    const s = d.server, [me, mate] = d.a.map((f) => f.client.player), foe = d.b[0].client.player;
    expect(d.match.state.phase).toBe('fight');
    s.teleport(me, 0.5, FLOOR, 3.5, 0); s.teleport(mate, 0.5, FLOOR, 1.5, 0); s.teleport(foe, 0.5, FLOOR, -2.5, 0);
    d.run(3);
    const full = mate.stats.health;
    me.attackTicker = 100;
    s.handle('a1', { t: 'attack', id: mate.entityId });
    expect(mate.stats.health).toBe(full);
    expect(d.match.tally.a1.hits).toBe(0);
    expect(s.strike(mate, 5, 'player', me).dealt).toBe(0);
    expect(s.strike(foe, 5, 'player', me).dealt).toBeGreaterThan(0);
    // From behind the partner, at the one beyond.
    d.run(12);
    const before = foe.stats.health, a = s.entities.spawnArrow(0.5, FLOOR + 1.2, 3);
    a.owner = me.id; a.ownerName = me.name;
    a.shoot(0, 0.02, -1, 2.5, 0, () => 0.5);
    d.run(6);
    expect(mate.stats.health).toBe(full);
    expect(foe.stats.health).toBeLessThan(before);
    // The other side still can.
    expect(s.strike(mate, 5, 'player', foe).dealt).toBeGreaterThan(0);
  });

  it('a round goes on until the last of a side has fallen; whoever is out first watches from the air and is back for the next', () => {
    const d = brawl({ rounds: 3 }, alone(2), alone(2)), s = d.server;
    d.match.watchers = new Set(['a1']);
    d.run(COUNTDOWN_TICKS + 2);
    const kill = (id: string) => s.strike(s.players.get(id)!, 1000, 'outOfWorld');
    kill('a1');
    expect(d.left('a1')).toBe(0);
    d.run(5);
    expect(d.match.state.phase).toBe('fight');
    expect(s.players.get('a1')!.stats.dead).toBe(true);
    const me = s.players.get('a1')!;
    // (Looked at in that moment: this body has nobody at the keys who would stay up there.)
    for (let i = 0; i < 40 && me.gameMode !== 'spectator'; i++) d.run(1);
    expect(me.gameMode).toBe('spectator');
    expect(me.stats.dead).toBe(false);
    expect(me.y).toBeGreaterThan(FLOOR + 3);
    // Out is out, whatever health it has up there.
    expect(d.left('a1')).toBe(0);
    kill('b2');
    d.run(5);
    expect(d.match.state.phase).toBe('fight');
    kill('b1');
    d.run(2);
    expect(d.match.state).toMatchObject({ phase: 'over', winner: 'a1', score: { a1: 1, b1: 0 } });
    d.run(200, () => d.match.state.phase === 'countdown');
    d.run(3);
    for (const f of d.all) {
      const p = f.client.player;
      expect(p.gameMode, f.id).toBe('survival');
      expect(p.stats.health, f.id).toBe(20);
      expect(p.inventory.slots.some((x) => x?.item === 'blockbound:iron_sword'), f.id).toBe(true);
    }
    // Ends are swapped, the sides stay together.
    expect(d.a.every((f) => f.client.player.z < 0)).toBe(true);
    expect(d.b.every((f) => f.client.player.z > 0)).toBe(true);
    // All of both sides at once: nobody has won.
    d.run(COUNTDOWN_TICKS + 2);
    for (const f of d.all) kill(f.id);
    d.run(2);
    expect(d.match.state).toMatchObject({ phase: 'over', winner: null, score: { a1: 1, b1: 0 } });
  });

  it('when the time is up the side with more health left takes the round', () => {
    const d = brawl({ minutes: 2 }, alone(1), alone(2)), s = d.server;
    d.run(COUNTDOWN_TICKS + 2);
    s.strike(s.players.get('b1')!, 12, 'outOfWorld');
    d.run(2500, () => d.match.state.phase !== 'fight');
    expect(d.match.state).toMatchObject({ message: 'Time is up', winner: 'b1' });
  });
});

describe('bots on a side', () => {
  it('take on different ones at first, and turn to who is left when theirs has fallen', () => {
    const d = brawl({ ...gear('Sword') }, ['hard', 'hard'], alone(2));
    d.run(COUNTDOWN_TICKS + 25);
    const aim = d.a.map((f) => f.client.fighting);
    expect(new Set(aim).size).toBe(2);
    const first = d.b.find((f) => f.client.player.entityId === aim[0])!, other = d.b.find((f) => f !== first)!;
    d.server.strike(first.client.player, 1000, 'outOfWorld');
    d.run(15);
    for (const f of d.a) expect(f.client.fighting).toBe(other.client.player.entityId);
    d.run(1200, () => d.match.state.phase !== 'fight');
    expect(d.match.state.winner).toBe('a1');
  });

  it('fight two against two to the end: everyone lands hits, nobody is hurt by their own side', () => {
    const hits: Record<string, number> = {};
    let won = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const d = brawl({ ...gear('Sword'), rounds: 1 }, ['hard', 'hard'], ['hard', 'hard'], seed);
      const n = d.run(6000, () => d.match.state.phase === 'done');
      expect(n).toBeLessThan(6000);
      won++;
      for (const f of d.all) hits[f.id] = (hits[f.id] ?? 0) + d.match.tally[f.id].hits;
      for (const f of d.all) expect(d.match.allied(f.id, f.client.player.stats.lastAttacker?.toLowerCase() ?? 'none'), `${f.id} hit by ${f.client.player.stats.lastAttacker}`).toBe(false);
    }
    expect(won).toBe(3);
    for (const [id, n] of Object.entries(hits)) expect(n, id).toBeGreaterThan(2);
  });

  it('two beat one of the same level nearly always, and with everything in the kit nothing breaks', () => {
    let two = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const d = brawl({ ...gear(seed % 2 ? 'Sword' : 'Everything'), rounds: 1 }, ['normal'], ['normal', 'normal'], seed);
      d.run(8000, () => d.match.state.phase === 'done');
      if (d.match.state.winner === 'b1') two++;
    }
    expect(two).toBeGreaterThanOrEqual(4);
  });
});
