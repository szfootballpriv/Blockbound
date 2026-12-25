import { beforeEach, describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import * as B from '../../src/world/blocks';
import { smashDamage } from '../../src/server/wind';
import { setupOf } from '../../src/server/trials';
import { dataToShow, loadData } from '../../src/world/blockData';

/** Trial spawners, vaults, wind and the mace. */
let f: ReturnType<typeof field>;
const until = (when: () => boolean, ticks: number): number => { for (let i = 0; i < ticks; i++) { if (when()) return i; f.run(1); } return when() ? ticks : -1; };
const AT = [0, 64, 4] as const;
/** A trial spawner between the two, who are four blocks from it on either side. */
const place = (mob: string) => {
  f.world.setBlock(...AT, B.stBlock({ kind: 'trial_spawner', mode: 'waiting', ominous: false }));
  const k = f.server.blockEntities.keptAt(...AT)!;
  if (k.data.kind !== 'trial') throw new Error('no trial spawner');
  k.data.mob = mob;
  return k.data;
};
const state = () => B.stOf(f.world.getBlock(...AT), 'trial_spawner')!;
const sent = () => [...f.server.mobs.mobs.values()].filter((m) => m.trial && m.alive);
const beat = () => { for (const m of sent()) f.server.mobs.hurt(m, 1000, { cause: 'generic' }); };
/** Both stand it all: what is counted here is the spawner, not the fight. */
const hardy = () => { for (const q of [f.a.p, f.b.p]) q.stats.addEffect('resistance', 1e6, 4); };
const lying = () => [...f.server.entities.items.values()].filter((i) => !i.removed);
/** Fight until it opens; how many it sent in all, and the most at once. */
const fight = (ticks = 4000) => {
  let most = 0; const ids = new Set<number>();
  expect(until(() => { const s = sent(); most = Math.max(most, s.length); s.forEach((m) => ids.add(m.id)); if (s.length && f.server.tickCount % 60 === 0) beat(); return state().mode === 'ejecting'; }, ticks)).toBeGreaterThan(0);
  return { most, all: ids.size };
};

beforeEach(() => { f = field(); f.server.sim.time.day = 18000; hardy(); });

describe('trial spawners', () => {
  it('count one player, send six, at most three at once, and give one reward', () => {
    f.server.setGameMode(f.b.p, 'creative');
    const d = place('zombie');
    expect(until(() => state().mode === 'active', 40)).toBeGreaterThanOrEqual(0);
    expect(d.players).toEqual(['a']);
    const { most, all } = fight();
    expect(all).toBe(6);
    expect(most).toBeLessThanOrEqual(3);
    expect(until(() => state().mode === 'cooldown', 200)).toBeGreaterThan(0);
    expect(f.a.of('fx').filter((m) => m.kind === 'eject').length).toBe(1);
    expect(lying().length + 0).toBeGreaterThan(0);
  });
  it('send more to two players, and give one reward each and no more', () => {
    const d = place('zombie');
    until(() => state().mode === 'active', 40);
    until(() => d.players.length === 2, 60);
    expect(d.players.sort()).toEqual(['a', 'b']);
    const { all } = fight();
    expect(all).toBe(8);
    until(() => state().mode === 'cooldown', 300);
    expect(f.a.of('fx').filter((m) => m.kind === 'eject').length).toBe(2);
    // It rests: nobody gets it going again by coming back.
    f.run(400);
    expect(state().mode).toBe('cooldown');
    expect(sent().length).toBe(0);
    f.server.sim.time.game += 36000;
    f.run(2);
    expect(['waiting', 'active']).toContain(state().mode);
  });
  it('leave creative players and Peaceful worlds alone', () => {
    f.server.setGameMode(f.a.p, 'creative'); f.server.setGameMode(f.b.p, 'creative');
    place('zombie');
    f.run(100);
    expect(state().mode).toBe('waiting');
    f.server.setGameMode(f.a.p, 'survival');
    f.server.setDifficulty('peaceful');
    f.run(100);
    expect(state().mode).toBe('waiting');
    expect(sent().length).toBe(0);
  });
  it('do not see through a wall', () => {
    f.server.setGameMode(f.b.p, 'creative');
    for (let x = -10; x <= 10; x++) for (let y = 64; y < 70; y++) f.world.setBlock(x, y, 6, B.STONE);
    place('zombie');
    f.run(100);
    expect(state().mode).toBe('waiting');
  });
  it('turn ominous for someone with Bad Omen: the omen changes, the mobs come armed', () => {
    f.server.setGameMode(f.b.p, 'creative');
    f.a.p.stats.addEffect('bad_omen', 1000, 1);
    place('zombie');
    expect(until(() => state().ominous, 60)).toBeGreaterThanOrEqual(0);
    expect(f.a.p.stats.effects.has('bad_omen')).toBe(false);
    expect(f.a.p.stats.effects.get('trial_omen')!.duration).toBeGreaterThan(35000);
    expect(until(() => sent().length > 0, 400)).toBeGreaterThan(0);
    const m = sent()[0];
    expect(m.equipment.mainhand?.item).toMatch(/sword$/);
    expect(m.dropChances.mainhand).toBe(0);
    fight();
    until(() => state().mode === 'cooldown', 200);
    expect(lying().some((i) => i.stack.item === 'blockbound:trial_key')).toBe(false);
  });
  it('are remembered: who was counted and what is done', () => {
    const d = place('breeze');
    d.players.push('a', 'b'); d.spawned = 2; d.next = 77;
    expect(loadData('trial', JSON.parse(JSON.stringify(d)), () => null)).toEqual(d);
    // Clients learn nothing of it but what turns inside.
    expect(dataToShow(d)).toEqual({ kind: 'trial', mob: 'breeze', players: [], spawned: 0, next: 0, until: 0, table: '' });
  });
  it('have the numbers of Java', () => {
    expect(setupOf('zombie', false)).toMatchObject({ total: 6, more: 2, atOnce: 3, every: 20 });
    expect(setupOf('breeze', false)).toMatchObject({ total: 2, atOnce: 1 });
    expect(setupOf('breeze', true)).toMatchObject({ total: 4, atOnce: 2 });
    expect(setupOf('spider', true)).toMatchObject({ total: 12, atOnce: 4 });
  });
});

describe('vaults', () => {
  const vault = (ominous = false) => {
    f.world.setBlock(...AT, B.stBlock({ kind: 'vault', mode: 'inactive', ominous, facing: 'south' }));
    return () => B.stOf(f.world.getBlock(...AT), 'vault')!.mode;
  };
  const use = (who = f.a) => { who.p.x = 0.5; who.p.z = who === f.a ? 6.5 : 2.5; f.server.useOnBlock(who.p, ...AT, who === f.a ? 4 : 5); };
  it('open once for each player, with a key, and use up one', () => {
    const mode = vault();
    f.a.p.z = 6.5; f.b.p.z = 2.5;
    expect(until(() => mode() === 'active', 40)).toBeGreaterThanOrEqual(0);
    f.a.hold(S('trial_key', 3));
    use();
    expect(mode()).toBe('unlocking');
    expect(f.a.held()!.count).toBe(2);
    // While it is open a second key is not taken.
    use();
    expect(f.a.held()!.count).toBe(2);
    expect(until(() => mode() === 'inactive' || mode() === 'active', 600)).toBeGreaterThan(0);
    const n = lying().length;
    expect(n).toBeGreaterThan(0);
    until(() => mode() === 'active', 60);
    use(); // has had theirs
    expect(f.a.held()!.count).toBe(2);
    f.run(100);
    f.b.hold(S('trial_key'));
    use(f.b);
    expect(f.b.held()).toBeNull();
    expect(mode()).toBe('unlocking');
  });
  it('want the right key', () => {
    const mode = vault(true);
    f.a.p.z = 6.5;
    until(() => mode() === 'active', 40);
    f.a.hold(S('trial_key'));
    use();
    expect(f.a.held()!.count).toBe(1);
    expect(mode()).toBe('active');
    f.a.hold(S('ominous_trial_key'));
    use();
    expect(f.a.held()).toBeNull();
  });
});

describe('wind', () => {
  it('a charge thrown at the ground flings whoever threw it, hurts nobody, and softens the fall', () => {
    f.a.hold(S('wind_charge', 2));
    f.server.throwHeld(f.a.p, 0, -Math.PI / 2);
    expect(f.a.held()!.count).toBe(1);
    expect(f.server.throwHeld(f.a.p, 0, -Math.PI / 2)).toBe(false); // half a second between two
    f.run(5);
    const push = f.a.of('knockback').find((m) => m.add);
    expect(push!.vy).toBeGreaterThan(0.6);
    expect(f.a.fx('gust')).toBe(1);
    expect(f.a.p.stats.health).toBe(20);
    expect(f.a.p.liftedFrom!.y).toBeCloseTo(64, 1);
  });
  it('opens doors and presses buttons, and breaks nothing', () => {
    const lower = B.doorBlock({ kind: 'oak', half: 'lower', facing: 'north', hinge: 'left', open: false } as never), upper = B.doorBlock({ kind: 'oak', half: 'upper', facing: 'north', hinge: 'left', open: false } as never);
    f.world.setBlock(0, 64, 5, lower); f.world.setBlock(0, 65, 5, upper);
    f.a.hold(S('wind_charge'));
    f.server.throwHeld(f.a.p, 0, 0);
    f.run(10);
    expect(B.DOOR_STATE[f.world.getBlock(0, 64, 5)]?.open).toBe(true);
    expect(B.DOOR_STATE[f.world.getBlock(0, 65, 5)]?.open).toBe(true);
  });
  it('a breeze leaps about, shoots, and lets arrows bounce off', () => {
    f.server.setGameMode(f.b.p, 'creative');
    const m = f.server.mobs.spawnFinalized('breeze', 0.5, 64, 0.5, 0, 'command');
    const acts = new Set<string>();
    let high = 0;
    for (let i = 0; i < 600; i++) { f.run(1); if (m.act) acts.add(m.act); high = Math.max(high, m.y); }
    expect([...acts].sort()).toEqual(expect.arrayContaining(['inhale', 'jump', 'shoot']));
    expect(high).toBeGreaterThan(65);
    expect(f.a.fx('gust')).toBeGreaterThan(0);
    const was = m.health, w = f.server.entities.spawnArrow(m.x, m.y + 0.9, m.z + 2);
    m.noAi = true; w.owner = 'a'; w.shoot(0, 0, -1, 2, 0, () => 0.5);
    f.run(4);
    expect(m.health).toBe(was);
    expect(w.vz).toBeGreaterThanOrEqual(0);
  });
});

describe('the mace', () => {
  it('adds what Java adds for a fall', () => {
    expect(smashDamage(1, 0)).toBe(0);
    expect(smashDamage(3, 0)).toBe(12);
    expect(smashDamage(8, 0)).toBe(22);
    expect(smashDamage(20, 0)).toBe(34);
    expect(smashDamage(10, 5)).toBe(49);
  });
  it('smashes from above, ends the fall and throws back those about', () => {
    f.server.setGameMode(f.b.p, 'creative');
    const m = f.server.mobs.spawnFinalized('iron_golem', 0.5, 64, 6.5, 0, 'command'), pig = f.server.mobs.spawnFinalized('pig', 2, 64, 6.5, 0, 'command');
    m.noAi = pig.noAi = true;
    f.a.hold(S('mace'));
    f.a.p.y = 66; f.a.p.onGround = false; f.a.p.stats.fallDistance = 6; f.a.p.attackTicker = 100;
    f.server.attackEntity(f.a.p, m.id);
    // 6 for the mace and 18 for the fall, half as much again for a critical blow.
    expect(100 - m.health).toBeCloseTo(36, 0);
    expect(f.a.p.stats.fallDistance).toBe(0);
    expect(f.a.of('knockback').some((k) => k.halt)).toBe(true);
    expect(pig.vy).toBeGreaterThan(0.3);
  });
  it('Breach makes armor count for less, Wind Burst lifts whoever strikes', () => {
    const hit = (ench: Record<string, number>) => {
      const g = field();
      for (const [i, s] of ['helmet', 'chestplate', 'leggings', 'boots'].entries()) g.b.inv.armor[i] = S(`diamond_${s}`);
      g.b.p.z = 6.5;
      g.a.hold({ ...S('mace'), ench });
      g.a.p.stats.fallDistance = 0; g.server.pvp = true;
      g.server.attackEntity(g.a.p, g.b.p.entityId);
      return { left: g.b.p.stats.health, g };
    };
    expect(hit({ breach: 4 }).left).toBeLessThan(hit({}).left);
    const g = hit({}).g;
    g.run(30);
    g.a.hold({ ...S('mace'), ench: { wind_burst: 3 } });
    g.a.p.y = 66; g.a.p.onGround = false; g.a.p.stats.fallDistance = 3; g.a.p.attackTicker = 100;
    g.server.attackEntity(g.a.p, g.b.p.entityId);
    expect(g.a.fx('gust')).toBe(1);
  });
});

it('a mace limit counts for everybody, and somebody else may make the last one first', () => {
  f.server.maces.most = 2;
  const lay = (who: typeof f.a) => {
    who.send({ t: 'openInventory' } as never);
    const m = who.p.menu!;
    m.slots[1] = S('heavy_core'); m.slots[3] = S('breeze_rod');
    (m as unknown as { updateResult(): void }).updateResult();
    return m;
  };
  const a = lay(f.a), b = lay(f.b);
  expect(a.slots[0]?.item).toBe('blockbound:mace');
  a.click(100, 0, false);
  expect(f.a.inv.cursor?.item).toBe('blockbound:mace');
  f.a.inv.cursor = null;
  lay(f.a).click(100, 0, false);
  expect(f.server.maces.made).toBe(2);
  // Already laid out when the second was made: not to be had any more, by clicks or shift-clicks, and nothing is used up.
  expect(b.slots[0]?.item).toBe('blockbound:mace');
  b.click(100, 0, false); b.click(100, 0, true); b.throwOut(100, true);
  expect(f.b.inv.cursor).toBeNull();
  expect(f.b.inv.slots.every((s) => s === null)).toBe(true);
  expect(lying().length).toBe(0);
  expect(b.slots[1]?.count).toBe(1);
  expect(lay(f.b).slots[0]).toBeNull();
});

it('an ominous bottle brings Bad Omen, as strong as it is marked, and is gone', () => {
  f.a.hold({ ...S('ominous_bottle'), data: 3 });
  f.a.send({ t: 'startUse', hand: 'main' });
  f.run(50);
  expect(f.a.p.stats.effects.get('bad_omen')?.amplifier).toBe(3);
  expect(f.a.held()).toBeNull();
});
