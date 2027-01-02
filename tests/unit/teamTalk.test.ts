import { describe, expect, it } from 'vitest';
import { mcc } from './mccRig';
import { soon } from '../../src/mcc/games/index';
import { hearTeam, type TeamOrder } from '../../src/mcc/bots/teamTalk';
import { spare } from '../../src/mcc/bots/spare';
import type { BattleBox } from '../../src/mcc/games/battleBox';
import type { ParkourTag } from '../../src/mcc/games/parkourTag';
import type { HoleWall } from '../../src/mcc/games/holeWall';
import type { SurvivalGames } from '../../src/mcc/games/survivalGames';
import { CRATE_EVERY } from '../../src/mcc/games/survivalGames';

soon.clear();
const cast = { mates: [{ id: 'b1', name: '[BOT] Ash' }, { id: 'b2', name: '[BOT] Birch' }, { id: 'p', name: 'Mia#1234' }], foes: [{ id: 'f1', name: '[BOT] Rowan' }], teams: ['red', 'blue', 'green'] as const };
const hear = (t: string) => hearTeam(t, cast), one = (t: string): TeamOrder | undefined => hear(t)[0]?.orders[0];

describe('what bots understand of their side', () => {
  it.each<[string, TeamOrder]>([
    ['follow me', { do: 'follow' }], ['folow me pls', { do: 'follow' }], ['everyone come here', { do: 'come' }], ['cn u cover me', { do: 'help' }], ['help!!', { do: 'help' }], ['he is on me', { do: 'help' }], ['red is chasing me', { do: 'help' }], ['im low', { do: 'help' }],
    ['attack red', { do: 'attack', foe: { team: 'red' } }], ['attak bleu', { do: 'attack', foe: { team: 'blue' } }], ['kill rowan', { do: 'attack', foe: { id: 'f1' } }], ['push now', { do: 'attack', foe: null }], ['lets go', { do: 'attack', foe: null }], ['dont attack', { do: 'back' }], ['get back!', { do: 'back' }], ['run', { do: 'back' }],
    ['stay here', { do: 'stay' }], ['w8', { do: 'stay' }], ['fill the wool', { do: 'wool' }], ['fill mid', { do: 'wool' }], ['go mid', { do: 'middle' }], ['go left', { do: 'left' }], ['push right', { do: 'right' }], ['take healer', { do: 'kit', kit: 'healer' }], ['you be sniper', { do: 'kit', kit: 'sharpshooter' }],
    ['i hunt', { do: 'hunter', you: false }], ['you hunt', { do: 'hunter', you: true }], ['split up', { do: 'split' }], ['gear up', { do: 'loot' }], ['go for the chests', { do: 'loot' }], ['get the crate', { do: 'crate' }], ['go to the airdrop', { do: 'crate' }], ['enchant your sword', { do: 'table' }],
    ['give me food', { do: 'give', what: 'food' }], ['im hungry', { do: 'give', what: 'food' }], ['any1 got arrows?', { do: 'give', what: 'arrows' }], ['need a sword', { do: 'give', what: 'weapon' }], ['can i have some armor', { do: 'give', what: 'armor' }], ['heal me', { do: 'heal' }], ['do your thing', { do: 'free' }], ['stop following me', { do: 'free' }],
    ['where are you', { do: 'ask', about: 'where' }], ['where is red?', { do: 'ask', about: 'foes' }], ['hp?', { do: 'ask', about: 'health' }], ['what do you have', { do: 'ask', about: 'have' }], ['wyd', { do: 'ask', about: 'doing' }], ['how many are left?', { do: 'ask', about: 'left' }], ['what should i do', { do: 'ask', about: 'plan' }], ['what can you do?', { do: 'ask', about: 'can' }],
    ['thx', { do: 'social', kind: 'thanks' }], ['gg', { do: 'social', kind: 'gg' }], ['yh', { do: 'yes' }], ['nah', { do: 'no' }], ['shut up', { do: 'quiet' }],
  ])('%s', (text, order) => { expect(one(text)).toMatchObject(order); });

  it('knows whom it is said to, and about', () => {
    expect(hear('Ash follow me')[0].to).toEqual(['b1']);
    expect(hear('ash, stay here and birch come with me')).toMatchObject([{ to: ['b1'], orders: [{ do: 'stay' }] }, { to: ['b2'], orders: [{ do: 'follow' }] }]);
    expect(hear('nice one ash')[0]).toMatchObject({ to: ['b1'], orders: [{ do: 'social', kind: 'praise' }] });
    expect(hear('help birch')[0]).toMatchObject({ to: null, orders: [{ do: 'help', mate: 'b2' }] });
    expect(hear('guys push blue')[0]).toMatchObject({ all: true, orders: [{ do: 'attack', foe: { team: 'blue' } }] });
    expect(hear('Asj follow me')[0]).toMatchObject({ orders: [{ do: 'follow' }] });
    expect(hear('mia go left')[0].to).toEqual(['p']);
    expect(hear('blah zork quux')[0].lost).toBe(true);
  });
  it('is not led astray by people called like a word', () => {
    const c = { ...cast, mates: [{ id: 'x', name: 'You' }, { id: 'y', name: 'Help' }, { id: 'z', name: 'Me' }] };
    expect(hearTeam('you follow me and help', c)[0].to).toBeNull();
    expect(hearTeam('help me', c)[0].orders[0]).toMatchObject({ do: 'help' });
  });
});

/** A match that one real player is in, with bots on both sides. */
function match(c: Record<string, unknown>) {
  const g = mcc({ wait: 0 }), a = g.join('Mia');
  a.ask({ do: 'play', choice: g.choice(c as never) });
  g.run(600, () => g.match()?.phase === 'count');
  const m = g.match(), mine = m.seat('Mia')!;
  const mates = () => g.hub.botsOf(m).filter((b) => { const s = m.seat(b.player.id)!; return s.team === mine.team && s.up; });
  const say = (t: string) => { const n = g.talk.length; g.hub.heard('Mia', t); g.run(80); return g.talk.slice(n).map(([, l]) => l); };
  const far = (b: { player: { x: number; z: number } }) => Math.hypot(b.player.x - a.p.x, b.player.z - a.p.z);
  /** (None of one's side is lost meanwhile: it is the orders that are looked at.) */
  const calm = (n: number, until?: () => boolean) => g.run(n, () => { a.p.stats.health = 20; for (const b of mates()) b.player.stats.health = 20; return !!until?.(); });
  return { g, a, m, mine, mates, say, far, calm, quiet: () => g.hub.heard('Mia', 'be quiet') };
}

describe('bots do what their side asks', () => {
  it('Battle Box: takes a kit, comes along, pushes, and fills the wool', { timeout: 90_000 }, () => {
    const { g, m, mine, mates, say, far, calm, quiet } = match({ game: 'battle_box', mode: '4v4', map: 'crossfire', rounds: 3, level: 'hard' }), box = m as BattleBox;
    quiet();
    const said = say('take healer');
    expect(said.length).toBeGreaterThan(0);
    expect(said[0]).toMatchObject({ team: mine.team });
    expect(mates().some((b) => box.kitOf(m.seat(b.player.id)!) === 'healer')).toBe(true);
    g.run(900, () => m.phase === 'play');
    g.hub.heard('Mia', 'follow me');
    calm(130);
    const near = mates().filter((b) => far(b) < 5).length;
    expect(near).toBeGreaterThanOrEqual(2);
    const before = mates().map(far).reduce((n, d) => n + d, 0);
    g.hub.heard('Mia', 'everyone push!');
    expect([...m.standing.values()].every((o) => o.do === 'attack')).toBe(true);
    calm(120);
    expect(mates().map(far).reduce((n, d) => n + d, 0)).toBeGreaterThan(before + 10);
    // With nobody in the way the wool is filled as soon as it is asked for.
    g.run(3000, () => m.phase === 'play' && m.round === 2);
    calm(20);
    for (const s of m.inIt) if (s.team !== mine.team && m.inIt.filter((o) => o.up && o.team !== mine.team).length > 1) { const b = m.body(s); if (b) b.stats.health = 1; }
    g.hub.heard('Mia', 'fill the wool');
    expect([...m.standing.values()].filter((o) => o.do === 'wool').length).toBeGreaterThanOrEqual(1);
    calm(900, () => box.holding(mine.team) >= 2 || m.phase !== 'play');
    expect(box.holding(mine.team)).toBeGreaterThanOrEqual(1);
  });

  it('Parkour Tag: hunts when told to, or leaves it to the one who wants to', { timeout: 60_000 }, () => {
    const { g, m, mine, mates, say, calm, quiet, far } = match({ game: 'parkour_tag', mode: '4v4', map: 'rooftops', rounds: 2, level: 'hard' }), tag = m as ParkourTag;
    quiet();
    const b = mates()[1], name = b.player.name.slice(6);
    say(`${name} you hunt`);
    expect(tag.hunters.get(mine.team)?.id).toBe(b.player.id);
    say('i want to hunt');
    expect(tag.hunters.get(mine.team)).toBe(mine);
    g.run(3000, () => m.round === 2 && tag.choosing);
    say('you hunt');
    expect(tag.hunters.get(mine.team)?.bot).toBe(true);
    g.run(900, () => m.phase === 'play');
    const run = mates().find((q) => !tag.isHunter(m.seat(q.player.id)!))!;
    g.hub.heard('Mia', `${run.player.name.slice(6)} follow me`);
    // (It keeps away from the hunter all the same, so it is the nearest it got that counts.)
    let least = 99;
    calm(400, () => { least = Math.min(least, far(run)); return least < 5 || !m.seat(run.player.id)!.up; });
    expect(least).toBeLessThan(5);
  });

  it('Survival Games: follows, holds a place, and goes for the crate', { timeout: 90_000 }, () => {
    const { g, a, m, mates, say, far, calm, quiet } = match({ game: 'survival_games', mode: 'squads', map: 'harvest', rounds: 1, level: 'hard' }), sg = m as SurvivalGames;
    quiet();
    g.run(200, () => m.phase === 'play');
    say('follow me');
    for (let k = 0; k < 4; k++) { const to = m.marks('start').find((s) => Math.hypot(s.x - a.p.x, s.z - a.p.z) > 12 && Math.hypot(s.x - a.p.x, s.z - a.p.z) < 40); if (to) g.server.teleport(a.p, to.x, to.y, to.z, 0); calm(220); }
    expect(mates().filter((b) => far(b) < 20).length).toBeGreaterThanOrEqual(2);
    const b = mates()[0];
    say(`${b.player.name.slice(6)} stay here`);
    const { at } = m.standing.get(m.seat(b.player.id)!)!;
    // (Somebody who comes for it is still fought off, a few steps away.)
    let there = 0, all = 0;
    calm(300, () => { if (m.seat(b.player.id)!.up) { all++; if (Math.hypot(b.player.x - at!.x, b.player.z - at!.z) < 11) there++; } return false; });
    expect(there).toBeGreaterThanOrEqual(all * 0.6);
    calm(CRATE_EVERY + 40 - m.played);
    const d = sg.drops[0], was = Math.min(...mates().map((q) => Math.hypot(q.player.x - d.x, q.player.z - d.z)));
    say('go to the crate');
    let least = was;
    calm(500, () => { least = Math.min(least, ...mates().map((q) => Math.hypot(q.player.x - d.x, q.player.z - d.z))); return least < 5; });
    // (One may be held up by others on the way; that somebody gets a good deal nearer is what counts.)
    expect(least).toBeLessThan(Math.max(6, was * 0.5));
  });

  it('Sky Battle: brings what it can spare', { timeout: 60_000 }, () => {
    const { g, a, m, mates, calm, quiet } = match({ game: 'sky_battle', mode: 'squads', map: 'kingdom', rounds: 1, level: 'hard' });
    quiet();
    g.run(200, () => m.phase === 'play');
    calm(40);
    const b = mates().sort((p, q) => Math.hypot(p.player.x - a.p.x, p.player.z - a.p.z) - Math.hypot(q.player.x - a.p.x, q.player.z - a.p.z))[0];
    b.player.inventory.armor![0] = { item: 'blockbound:diamond_helmet', count: 1 };
    b.player.inventory.slots[20] = { item: 'blockbound:golden_helmet', count: 1 };
    b.player.sent.invDirty = true;
    calm(3);
    const has = () => a.p.inventory.slots.some((s) => s?.item === 'blockbound:golden_helmet') || [...g.server.entities.items.values()].some((e) => e.stack.item === 'blockbound:golden_helmet' && Math.hypot(e.x - a.p.x, e.z - a.p.z) < 4);
    g.hub.heard('Mia', `${b.player.name.slice(6)} give me a helmet`);
    calm(500, has);
    expect(has()).toBe(true);
  });

  it('races: waits for somebody, and goes on', { timeout: 60_000 }, () => {
    const { g, a, m, mates, calm, quiet } = match({ game: 'tgttos', mode: 'squads', rounds: 1, level: 'hard' });
    quiet();
    g.run(400, () => m.phase === 'play');
    calm(60);
    const b = mates()[0];
    g.hub.heard('Mia', `${b.player.name.slice(6)} wait for me`);
    // (One that is just falling off comes back to the last checkpoint first, and one on ice slides on for a bit.)
    calm(70);
    calm(40, () => b.physics.onGround);
    const at = { x: b.player.x, z: b.player.z };
    calm(60);
    expect(Math.hypot(b.player.x - at.x, b.player.z - at.z)).toBeLessThan(1);
    g.hub.heard('Mia', `${b.player.name.slice(6)} go on`);
    calm(100);
    expect(Math.hypot(b.player.x - at.x, b.player.z - at.z)).toBeGreaterThan(4);
    void a;
  });
});

describe('Hole in the Wall: one\'s side', () => {
  const wall = (rows: number[], from: number, side: 0 | 1 | 2 | 3 = 0) => ({ id: 9000 + from, side, rows, way: [from, -20, from + 160, 13], look: 0 });
  /** Solid but for a door two high, `at` blocks across from the middle. */
  const door = (at: number) => [0, 1, 2, 3, 4].map((y) => (y < 2 ? ((1 << 19) - 1) & ~(1 << at + 9) : (1 << 19) - 1));
  it('comes along, goes to the middle, stays, and says where the hole is', { timeout: 60_000 }, () => {
    const { g, a, m, mates, far, calm, quiet } = match({ game: 'hole_in_the_wall', mode: 'squads', map: 'coral_lagoon', rounds: 1, level: 'expert' }), w = m as HoleWall;
    quiet();
    g.run(700, () => m.phase === 'play');
    const still = () => { a.p.stirred = g.server.tickCount; (w as unknown as { sendAt: number }).sendAt = Infinity; }, run = (n: number) => calm(n, () => { still(); return false; });
    run(300); // (what was on its way is past)
    const put = (x: number, z: number) => g.server.teleport(a.p, w.field.x + x, w.field.y, w.field.z + z, 0), say = (t: string) => { const n = g.talk.length; g.hub.heard('Mia', t); run(80); return g.talk.slice(n).map(([, l]) => l.text); };
    put(-4, 0);
    expect(say('come to me')).toHaveLength(1);
    run(120);
    for (const b of mates().filter((q) => w.seat(q.player.id)!.up)) expect(far(b)).toBeLessThan(2.6);
    expect(say('go to the middle')[0]).toMatch(/middle/i);
    run(120);
    for (const b of mates().filter((q) => w.seat(q.player.id)!.up)) expect(Math.hypot(b.player.x - w.field.x, b.player.z - w.field.z)).toBeLessThan(2.6);
    expect(say('where is the hole?')[0]).toMatch(/No wall/);
    // (They look north; east is to their right.)
    still(); w.field.all = [wall(door(2), m.tick)]; put(-4, 0); g.run(20, () => { still(); return false; });
    expect(say('where is the hole?')[0]).toMatch(/The hole is 6 blocks to your right/);
    expect(say('attack!')[0]).toMatch(/walls/);
  });
  it('calls out the hole now and then, and warns of the edge that goes', { timeout: 60_000 }, () => {
    const { g, a, m, calm } = match({ game: 'hole_in_the_wall', mode: 'squads', map: 'arcade', rounds: 1, level: 'expert' }), w = m as HoleWall, talk = () => (g.hub as unknown as { talkOf(m: unknown, t: string): { asked: string[] } }).talkOf(m, m.seat('Mia')!.team).asked;
    g.run(700, () => m.phase === 'play');
    for (let i = 0; i < 9 && !talk().includes('hole'); i++) { w.field.all = [wall(door(5), m.tick)]; g.server.teleport(a.p, w.field.x - 5, w.field.y, w.field.z, 0); calm(70, () => { a.p.stirred = g.server.tickCount; (w as unknown as { sendAt: number }).sendAt = Infinity; return false; }); }
    expect(talk()).toContain('hole');
    w.field.all = []; g.server.teleport(a.p, w.field.x, w.field.y, w.field.z, 0);
    calm(100, () => { a.p.stirred = g.server.tickCount; (w as unknown as { sendAt: number }).sendAt = Infinity; return false; });
    ((g.hub as unknown as { talkOf(m: unknown, t: string): { next: number } }).talkOf(m, m.seat('Mia')!.team)).next = 0;
    (w as unknown as { played: number }).played = 30 * 20;
    for (let i = 0; i < 190 && !talk().includes('edge'); i++) { g.server.teleport(a.p, w.field.x - 8, w.field.y, w.field.z, 0); calm(1, () => { a.p.stirred = g.server.tickCount; (w as unknown as { sendAt: number }).sendAt = Infinity; return false; }); }
    expect(talk()).toContain('edge');
  });
});

describe('not everybody talks at once', () => {
  it('one answers for all, and no line comes right upon another', { timeout: 60_000 }, () => {
    const { g, m, calm } = match({ game: 'battle_box', mode: '4v4', map: 'crossfire', rounds: 3, level: 'hard' }), at: number[] = [], who: string[] = [];
    let seen = 0;
    const watch = () => { for (; seen < g.talk.length; seen++) { at.push(m.tick); who.push(g.talk[seen][1].from); } return false; };
    for (const t of ['hp?', 'follow me', 'where are you?', 'push', 'everyone get back!', 'help']) {
      watch();
      const n = seen;
      g.hub.heard('Mia', t);
      calm(60, watch);
      expect(g.talk.length - n, t).toBeGreaterThanOrEqual(1);
      expect(g.talk.length - n, t).toBeLessThanOrEqual(2);
    }
    g.run(900, () => m.phase === 'play');
    calm(900, watch);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(25);
    expect(g.talk[0][1].text).toMatch(/^I have 10 hearts, \w+ 10, \w+ 10\.$/);
    expect(who[1]).toBe(who[0]);
  });
});

describe('bots ask for things, too', () => {
  it('asks who hunts, and does by the answer', { timeout: 60_000 }, () => {
    for (const answer of ['yes', 'no']) {
      const { g, m, mine } = match({ game: 'parkour_tag', mode: '4v4', map: 'canopy', rounds: 2, level: 'hard' }), tag = m as ParkourTag;
      g.run(200, () => g.talk.some(([, l]) => l.asks));
      expect(g.talk.some(([id, l]) => id === 'Mia' && l.asks && l.team === mine.team)).toBe(true);
      g.hub.heard('Mia', answer);
      expect(tag.hunters.get(mine.team)?.bot).toBe(answer === 'no');
    }
  });
  it('asks several different things in a match, and not over and over', { timeout: 90_000 }, () => {
    const { g, a, m, mine, mates } = match({ game: 'survival_games', mode: 'squads', map: 'harvest', rounds: 1, level: 'hard' });
    for (let k = 0; k < 3600 && m.phase !== 'done'; k++) {
      const q = mates()[0];
      if (q && mine.up && k % 800 < 600) { a.p.x = q.player.x; a.p.y = q.player.y; a.p.z = q.player.z; }
      a.p.stats.health = 20;
      g.run(1);
    }
    const { asked } = g.hub.talkOf(m, mine.team);
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(asked.length).toBeLessThan(16);
    expect(new Set(asked).size).toBeGreaterThanOrEqual(2);
  });
  it('keeps quiet when asked to, and is never heard by the others', { timeout: 60_000 }, () => {
    const g = mcc({ wait: 400 }), a = g.join('Mia'), b = g.join('Leo');
    a.ask({ do: 'team', team: 'red' }); b.ask({ do: 'team', team: 'blue' });
    a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', rounds: 3 } as never) });
    b.ask({ do: 'join', key: g.match().key });
    a.ask({ do: 'begin' });
    g.run(600, () => g.match().phase === 'count');
    const m = g.match();
    expect(m.seat('Mia')!.team).not.toBe(m.seat('Leo')!.team);
    expect(g.hub.side('Mia')).toEqual({ team: m.seat('Mia')!.team, people: ['Mia'] });
    g.hub.heard('Mia', 'be quiet');
    g.hub.heard('Mia', 'where are you?');
    g.run(160);
    const mia = g.talk.filter(([id]) => id === 'Mia'), leo = g.talk.filter(([id]) => id === 'Leo');
    expect(mia.length).toBeGreaterThanOrEqual(2);
    expect(mia.every(([, l]) => l.team === m.seat('Mia')!.team)).toBe(true);
    expect(leo.every(([, l]) => l.team === m.seat('Leo')!.team)).toBe(true);
  });
  it('there is nobody to talk to where everybody is alone', () => {
    const g = mcc({ wait: 0 }), a = g.join('Mia');
    expect(g.hub.side('Mia')).toBeNull();
    a.ask({ do: 'play', choice: g.choice({ game: 'sky_battle', mode: 'solo', rounds: 1 } as never) });
    g.run(300, () => g.match()?.phase === 'count');
    expect(g.hub.side('Mia')).toBeNull();
  });
});

describe('what can be spared', () => {
  const s = (item: string, count = 1) => ({ item: `blockbound:${item}`, count });
  it('never the only sword nor the last bite', () => {
    expect(spare({ slots: [s('iron_sword')] }, 'weapon')).toBeNull();
    expect(spare({ slots: [s('iron_sword'), s('stone_sword')] }, 'weapon', { slots: [] })).toMatchObject({ slot: 1, n: 'all' });
    expect(spare({ slots: [s('bread')] }, 'food')).toBeNull();
    expect(spare({ slots: [s('bread', 6)] }, 'food')).toMatchObject({ slot: 0, n: 3 });
    expect(spare({ slots: [s('golden_helmet')] }, 'armor', { slots: [], armor: [s('iron_helmet'), null, null, null] })).toBeNull();
    expect(spare({ slots: [s('iron_boots')] }, 'armor', { slots: [], armor: [null, null, null, null] })).toMatchObject({ slot: 0 });
  });
});
