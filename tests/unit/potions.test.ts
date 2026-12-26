import { describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import { PlayerStats } from '../../src/server/PlayerStats';
import { POTIONS, POTION_FORMS, POTION_IDS, potionItem, potionName, type PotionId } from '../../src/inventory/potions';
import { EFFECTS, EFFECT_COLOURS, EFFECT_IDS, clock, effectName, mergeEffect, passTick, potionColour, resisted, saveEffects, loadEffects, type EffectInstance } from '../../src/mobs/effects';
import { attackStrengthDelay, getItem, type EffectId } from '../../src/inventory/items';
import { breakTicks } from '../../src/interaction/breaking';
import { TILE_NAMES } from '../../src/engine/tiles';
import { effectArt } from '../../src/ui/effectIcons';
import { iconAlpha } from '../../src/ui/effectsView';
import { tooltipHtml } from '../../src/ui/itemText';
import { ActiveEffects } from '../../src/game/activeEffects';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

const potion = (id: PotionId, form: 'drink' | 'splash' | 'lingering' = 'drink') => S(potionItem(id, form).slice(11));
const at = (id: PotionId) => POTIONS[id].effects.map((e) => [e.id, e.duration, e.amplifier + 1]);

describe('what potions there are', () => {
  it('lengths and levels are those of the newest Java Edition', () => {
    expect(at('swiftness')).toEqual([['speed', 3600, 1]]);
    expect(at('long_swiftness')).toEqual([['speed', 9600, 1]]);
    expect(at('strong_swiftness')).toEqual([['speed', 1800, 2]]);
    expect(at('strong_slowness')).toEqual([['slowness', 400, 4]]);
    expect(at('strong_poison')).toEqual([['poison', 432, 2]]);
    expect(at('strong_regeneration')).toEqual([['regeneration', 450, 2]]);
    expect(at('long_slow_falling')).toEqual([['slow_falling', 4800, 1]]);
    expect(at('luck')).toEqual([['luck', 6000, 1]]);
    expect(at('turtle_master')).toEqual([['slowness', 400, 4], ['resistance', 400, 3]]);
    expect(at('long_turtle_master')).toEqual([['slowness', 800, 4], ['resistance', 800, 3]]);
    expect(at('strong_turtle_master')).toEqual([['slowness', 400, 6], ['resistance', 400, 4]]);
    expect(at('strong_healing')).toEqual([['instant_health', 0, 2]]);
    for (const id of ['water', 'mundane', 'thick', 'awkward'] as const) expect(at(id)).toEqual([]);
    // No such things as a longer healing or a stronger invisibility.
    for (const id of ['long_healing', 'long_harming', 'strong_weakness', 'strong_fire_resistance', 'strong_night_vision', 'strong_invisibility', 'long_luck']) expect(POTION_IDS).not.toContain(id);
    expect(POTION_IDS).toHaveLength(48);
  });
  it('each comes to drink, to throw and to leave in the air, one to a slot, with a picture and its vanilla name', () => {
    for (const id of POTION_IDS) for (const form of POTION_FORMS) {
      const item = getItem(potionItem(id, form))!;
      expect(item.maxStack).toBe(1);
      expect(item.potion).toBe(id);
      expect(TILE_NAMES).toContain(item.icon);
    }
    expect(potionName('water', 'drink')).toBe('Water Bottle');
    expect(potionName('water', 'splash')).toBe('Splash Water Bottle');
    expect(potionName('awkward', 'lingering')).toBe('Awkward Lingering Potion');
    expect(potionName('long_swiftness', 'drink')).toBe('Potion of Swiftness');
    expect(potionName('strong_turtle_master', 'lingering')).toBe('Lingering Potion of the Turtle Master');
  });
  it('the tooltip tells level, time and what it means', () => {
    const plain = (s: string) => s.replace(/<[^>]*>/g, '').split('\n');
    expect(plain(tooltipHtml(potion('strong_swiftness')))).toEqual(['Potion of Swiftness', 'Speed II (01:30)', '', 'When Applied:', '+40% Speed']);
    expect(plain(tooltipHtml(potion('long_poison', 'lingering')))).toEqual(['Lingering Potion of Poison', 'Poison (00:22)']);
    expect(plain(tooltipHtml(potion('healing')))).toEqual(['Potion of Healing', 'Instant Health']);
    expect(plain(tooltipHtml(potion('awkward')))).toEqual(['Awkward Potion', 'No Effects']);
  });
  it('water is blue, and a mix is the mean of its colours', () => {
    expect(potionColour('water')).toBe(0x385dc6);
    expect(potionColour('swiftness')).toBe(EFFECT_COLOURS.speed);
    expect(potionColour('turtle_master')).not.toBe(EFFECT_COLOURS.slowness);
  });
});

describe('effects', () => {
  it('every one has a name, a colour and a whole 18x18 picture of its own', () => {
    const art = effectArt();
    const seen = new Set<string>();
    for (const id of EFFECT_IDS) {
      expect(EFFECT_COLOURS[id], id).toBeTypeOf('number');
      expect(EFFECTS[id].name.length).toBeGreaterThan(3);
      const { rows, pal } = art[id];
      expect(rows, id).toHaveLength(18);
      for (const r of rows) {
        expect(r.length, `${id}: ${r}`).toBe(18);
        for (const c of r) if (c !== '.') expect(pal[c], `${id}: ${c}`).toBeDefined();
      }
      seen.add(JSON.stringify([rows, pal]));
    }
    expect(seen.size).toBe(EFFECT_IDS.length);
  });
  it('a stronger one takes over and gives way again to the longer, weaker one behind it', () => {
    const e: EffectInstance = { duration: 100, amplifier: 0 };
    expect(mergeEffect(e, { duration: 50, amplifier: 0 })).toBe(false); // shorter
    expect(mergeEffect(e, { duration: 120, amplifier: 0 })).toBe(true); // as strong, longer
    expect(mergeEffect(e, { duration: 3, amplifier: 1 })).toBe(true);
    expect(e).toMatchObject({ duration: 3, amplifier: 1, hidden: { duration: 120, amplifier: 0 } });
    expect([passTick(e), passTick(e), passTick(e)]).toEqual([null, null, 'back']);
    expect(e).toMatchObject({ duration: 117, amplifier: 0 });
    expect(e.hidden).toBeUndefined();
    // A weaker, longer one that comes second waits its turn.
    const f: EffectInstance = { duration: 2, amplifier: 1 };
    expect(mergeEffect(f, { duration: 10, amplifier: 0 })).toBe(false);
    expect([passTick(f), passTick(f)]).toEqual([null, 'back']);
    expect(f).toMatchObject({ duration: 8, amplifier: 0 });
  });
  it('are saved with what waits behind them, and nonsense is left out', () => {
    const m = new Map<EffectId, EffectInstance>([['speed', { duration: 40, amplifier: 1, hidden: { duration: 90, amplifier: 0 } }]]);
    expect([...loadEffects(JSON.parse(JSON.stringify(saveEffects(m))))]).toEqual([...m]);
    expect([...loadEffects([{ id: 'flight', duration: 5 }, null, { id: 'speed', duration: 'x' }, { id: 'luck', duration: 0 }, 4])]).toEqual([]);
    expect([...loadEffects('no')]).toEqual([]);
  });
  it('names, clocks and the fading icon', () => {
    expect(effectName('speed', 0)).toBe('Speed');
    expect(effectName('speed', 1)).toBe('Speed II');
    expect(clock(3600)).toBe('03:00');
    expect(clock(1310)).toBe('01:05');
    expect(clock(-1)).toBe('\u221e');
    expect(iconAlpha(201)).toBe(1);
    expect(new Set([...Array(10)].map((_, i) => iconAlpha(20 + i).toFixed(2))).size).toBeGreaterThan(3);
    for (let i = 0; i <= 200; i++) { expect(iconAlpha(i)).toBeGreaterThanOrEqual(-0.26); expect(iconAlpha(i)).toBeLessThanOrEqual(1); }
  });
  it('the client counts down by itself and listens for changes', () => {
    const st = new PlayerStats(), c = new ActiveEffects();
    st.addEffect('night_vision', 205, 0);
    expect(c.sync(st.snapshot())).toBe(true);
    expect(c.sync(st.snapshot())).toBe(false);
    expect(c.nightVision(0)).toBe(1);
    for (let i = 0; i < 10; i++) c.tick();
    expect(c.get('night_vision')!.duration).toBe(195);
    expect(c.nightVision(0.3)).toBeLessThan(1);
    st.removeEffect();
    expect(c.sync(st.snapshot())).toBe(true);
    expect(c.nightVision(0)).toBe(0);
    // Nothing is sent for the mere passing of time.
    st.addEffect('speed', 100, 0);
    const before = st.snapshot(); st.effects.get('speed')!.duration--;
    expect(PlayerStats.differs(st.snapshot(), before)).toBe(false);
  });
});

describe('what each does to a player', () => {
  const quiet = { eyesInWater: false, inWater: false, inLava: false, inRain: false, inWall: false, touchingCactus: false, belowWorld: false };
  const live = (st: PlayerStats, n: number) => { const got: string[] = []; for (let i = 0; i < n; i++) st.tick(quiet, false, (a, c) => { st.invulnerable = 0; st.hurt(a, c, false); got.push(c); }); return got; };
  it('wither hurts every 40 ticks and can kill; poison every 25 and cannot', () => {
    const st = new PlayerStats(); st.food = 10;
    st.addEffect('wither', 200, 0);
    expect(live(st, 200)).toHaveLength(5);
    expect(st.health).toBe(15);
    st.health = 1; st.addEffect('poison', 200, 3);
    live(st, 200);
    expect(st.health).toBe(1);
    st.addEffect('wither', 80, 1);
    expect(live(st, 40)).toContain('wither');
    expect(st.dead).toBe(true);
  });
  it('health boost adds hearts, which are gone when it is', () => {
    const st = new PlayerStats();
    st.addEffect('health_boost', 30, 1);
    expect(st.maxHealth).toBe(28);
    st.heal(100);
    expect(st.health).toBe(28);
    const back = new PlayerStats(); back.load(JSON.parse(JSON.stringify(st.save())));
    expect(back.health).toBe(28);
    live(st, 30);
    expect([st.maxHealth, st.health]).toEqual([20, 20]);
  });
  it('saturation feeds a level each tick; hunger does the opposite', () => {
    const st = new PlayerStats(); st.food = 5; st.saturation = 0;
    st.addEffect('saturation', 7, 0);
    live(st, 7);
    expect([st.food, st.saturation]).toEqual([12, 12]);
    st.addEffect('hunger', 100, 2);
    live(st, 100);
    expect(st.exhaustion).toBeCloseTo(1.5);
  });
  it('slow falling and jump boost spare the legs', () => {
    const st = new PlayerStats(), air = { inWater: false, flying: false };
    const fall = (n: number) => { for (let i = 0; i < n; i++) st.updateFall(-1, false, air); return st.updateFall(0, true, air); };
    expect(fall(10)).toBe(7);
    st.addEffect('jump_boost', 100, 1);
    expect(fall(10)).toBe(5);
    st.addEffect('slow_falling', 100, 0);
    expect(fall(60)).toBe(0);
  });
  it('they change how you jump and fall', () => {
    const w = flatWorld(1, 64);
    const top = (leap: number, slowFalling = false) => {
      const s = createPhysicsState(8.5, 64, 8.5); s.onGround = true;
      let high = 0, ticks = 0;
      const input = { forward: 0, strafe: 0, descend: false, sprint: false, yaw: 0, leap, slowFalling };
      tickPhysics(s, { ...input, jump: true }, w);
      while (!s.onGround && ticks++ < 400) { high = Math.max(high, s.y - 64); tickPhysics(s, { ...input, jump: false }, w); }
      return [high, ticks] as const;
    };
    expect(top(0)[0]).toBeCloseTo(1.252, 2);
    expect(top(1)[0]).toBeGreaterThan(1.8); // vanilla: just short of two blocks
    expect(top(1)[0]).toBeLessThan(2);
    expect(top(2)[0]).toBeGreaterThan(2.4);
    expect(top(0, true)[0]).toBeCloseTo(top(0)[0], 1);
    expect(top(0, true)[1]).toBeGreaterThan(top(0)[1] * 1.35);
  });
  it('haste digs and swings faster', () => {
    const fast = breakTicks(B.STONE, 'survival', true, false, S('stone_pickaxe'), { haste: 2 });
    expect([breakTicks(B.STONE, 'survival', true, false, S('stone_pickaxe')), fast]).toEqual([12, 9]);
    expect(attackStrengthDelay('blockbound:diamond_sword', 2)).toBeCloseTo(attackStrengthDelay('blockbound:diamond_sword') / 1.2);
  });
  it('resistance takes a fifth of what armor lets through for each level', () => {
    expect(resisted(10, undefined)).toBe(10);
    expect(resisted(10, { duration: 1, amplifier: 2 })).toBeCloseTo(4);
    expect(resisted(10, { duration: 1, amplifier: 9 })).toBe(0);
    const { server, b } = field();
    b.p.stats.addEffect('resistance', 400, 1);
    expect(server.damage(b.p, 10, 'mob')).toBeCloseTo(6);
    b.p.stats.invulnerable = 0;
    expect(server.damage(b.p, 5, 'outOfWorld')).toBe(5);
    b.p.stats.invulnerable = 0; b.p.stats.health = 20;
    expect(server.damage(b.p, 5, 'starve')).toBe(5);
  });
});

describe('drinking and throwing', () => {
  it('a potion drunk leaves its bottle; milk undoes it all', () => {
    const { a, run } = field();
    a.hold(potion('strong_turtle_master'));
    a.send({ t: 'startUse' });
    run(31);
    expect(a.p.stats.effects.size).toBe(0);
    run(2);
    expect(a.p.stats.effects.get('resistance')).toMatchObject({ amplifier: 3 });
    expect(a.p.stats.effects.get('slowness')).toMatchObject({ amplifier: 5 });
    expect(a.held()).toEqual(S('glass_bottle'));
    a.p.stats.addEffect('health_boost', 999, 0); a.p.stats.health = 24;
    a.hold(S('milk_bucket'));
    a.send({ t: 'startUse' });
    run(33);
    expect(a.p.stats.effects.size).toBe(0);
    expect(a.p.stats.health).toBe(20);
  });
  it('a water bottle does nothing but can be drunk; an empty one is filled at water', () => {
    const { world, a, run } = field();
    a.hold(potion('water'));
    a.send({ t: 'startUse' });
    run(33);
    expect(a.held()).toEqual(S('glass_bottle'));
    const look = { t: 'useItem', yaw: 0, pitch: -Math.PI / 2 + 0.01 } as const;
    a.send(look);
    expect(a.held()).toEqual(S('glass_bottle')); // dry land
    world.setBlock(0, 63, 8, B.WATER);
    a.hold(S('glass_bottle', 3));
    a.send(look);
    expect(a.held()).toEqual(S('glass_bottle', 2));
    expect(a.inv.slots.filter((s) => s?.item === potionItem('water'))).toHaveLength(1);
    expect(world.getBlock(0, 63, 8)).toBe(B.WATER);
  });
  it('a cauldron gives three bottles, and takes them back', () => {
    const { world, a } = field();
    world.setBlock(0, 64, 7, B.CAULDRONS[1]);
    const use = () => a.send({ t: 'placeBlock', x: 0, y: 64, z: 7, face: 1 });
    a.hold(S('glass_bottle')); use();
    expect(a.held()).toEqual(potion('water'));
    expect(world.getBlock(0, 64, 7)).toBe(B.CAULDRONS[0]);
    use();
    expect(a.held()).toEqual(S('glass_bottle'));
    expect(world.getBlock(0, 64, 7)).toBe(B.CAULDRONS[1]);
  });
  const lob = (f: ReturnType<typeof field>, id: PotionId, form: 'splash' | 'lingering', z: number, owner = 'a') => {
    const t = f.server.entities.spawnThrown(potionItem(id, form), 0.5, 64.6, z); t.vy = -0.7; t.owner = owner; f.run(3);
  };
  it('a splash is weaker the farther off, and harming tells who threw it', () => {
    const f = field(), { a, b } = f;
    lob(f, 'long_swiftness', 'splash', 2.5);
    const near = b.p.stats.effects.get('speed')!.duration;
    expect(near).toBeGreaterThan(9600 * 0.45);
    expect(near).toBeLessThan(9600 * 0.55);
    expect(a.p.stats.effects.size).toBe(0);
    lob(f, 'strong_harming', 'splash', 0.5);
    expect(b.p.stats.health).toBeLessThan(20 - 10);
    expect(b.p.foe?.name).toBe('a');
  });
  it('splashed water puts out fires and those on fire', () => {
    const f = field(), { world, b } = f;
    b.p.stats.fire = 200;
    world.setBlock(1, 64, 1, B.FIRE);
    const t = f.server.entities.spawnThrown(potionItem('water', 'splash'), 1.5, 64.6, 1.5); t.vy = -0.7; t.owner = 'a'; f.run(3);
    expect(world.getBlock(1, 64, 1)).toBe(B.AIR);
    expect(b.p.stats.fire).toBe(0);
  });
  it('a lingering potion hangs there, takes hold at a quarter of its length, and wears away', () => {
    const f = field(), { server, b, run } = f;
    lob(f, 'poison', 'lingering', 0.5);
    expect(server.entities.clouds.size).toBe(1);
    const c = [...server.entities.clouds.values()][0];
    expect(b.p.stats.effects.size).toBe(0); // it spreads out first
    run(15);
    expect(b.p.stats.effects.get('poison')!.duration).toBeGreaterThan(200);
    expect(b.p.stats.effects.get('poison')!.duration).toBeLessThanOrEqual(225);
    expect(c.radius).toBeLessThan(2.55);
    // The client is told where it is, how wide, and what colour.
    const told = b.of('entityAdd').map((m) => m.entity).filter((e) => e.kind === 'cloud');
    expect(told[0]).toMatchObject({ radius: 3, colour: EFFECT_COLOURS.poison });
    // Saved with its chunk and back.
    const chunk = server.world.getChunk(0, 0)!;
    server.entities.storeInChunk(chunk, true);
    expect(server.entities.clouds.size).toBe(0);
    server.entities.chunkLoaded(chunk);
    const back = [...server.entities.clouds.values()][0];
    expect(back.radius).toBeCloseTo(c.radius);
    expect(back.age).toBe(c.age);
    run(200);
    expect(server.entities.clouds.size).toBe(0);
  });
  it('left alone a cloud lasts half a minute; one of healing heals the living and hurts the undead', () => {
    const f = field(), { server, run } = f;
    server.damage(f.a.p, 0, 'generic');
    const c = server.entities.spawnCloud(potionItem('healing', 'lingering'), 20.5, 64, 20.5, 'a');
    const z = server.spawnMob('zombie', 20.5, 64, 20.5), cow = server.spawnMob('cow', 21.5, 64, 20.5);
    z.persistent = cow.persistent = true;
    cow.health = 5; z.fire = 0;
    server.sim.time.day = 18000;
    run(16);
    expect(z.health).toBeLessThan(20);
    expect(cow.health).toBeGreaterThan(5);
    expect(c.radius).toBeLessThan(2.1);
    const d = server.entities.spawnCloud(potionItem('luck', 'lingering'), -20.5, 64, -20.5, null);
    run(500);
    expect(server.entities.clouds.has(d.id)).toBe(true);
    run(120);
    expect(server.entities.clouds.has(d.id)).toBe(false);
  });
  it('a bottle o\' enchanting is lobbed and bursts into 3 to 11 experience', () => {
    const f = field(), { a, run, server } = f;
    a.hold(S('experience_bottle', 2));
    let total = 0;
    const drop = server.entities.dropXp.bind(server.entities);
    server.entities.dropXp = (x, y, z, n) => { total = n; drop(x, y, z, n); };
    a.send({ t: 'useItem', yaw: Math.PI, pitch: 0 });
    expect(a.held()!.count).toBe(1);
    run(40);
    expect(total).toBeGreaterThanOrEqual(3);
    expect(total).toBeLessThanOrEqual(11);
  });
});

describe('in a fight and on mobs', () => {
  it('strength and weakness change a blow; blindness allows no critical ones', () => {
    const { server, a } = field();
    a.hold(S('iron_sword'));
    const hit = () => { a.p.attackTicker = 100; return server.blow(a.p, 'player' as never); };
    const plain = hit().damage;
    a.p.stats.addEffect('strength', 99, 1);
    expect(hit().damage).toBeCloseTo(plain + 6);
    a.p.stats.removeEffect();
    a.p.onGround = false; a.p.stats.fallDistance = 1;
    expect(hit().crit).toBe(true);
    a.p.stats.addEffect('blindness', 99, 0);
    expect(hit().crit).toBe(false);
  });
  it('mobs wither, resist, float and leap', () => {
    const { server, run } = field();
    const cow = server.spawnMob('cow', 20.5, 64, 20.5); cow.persistent = true;
    server.mobs.addEffect(cow, 'wither', 200, 0);
    run(200);
    expect(cow.health).toBe(cow.maxHealth - 5);
    const pig = server.spawnMob('pig', 24.5, 90, 20.5); pig.persistent = true;
    server.mobs.addEffect(pig, 'slow_falling', 6000, 0);
    run(40);
    expect(pig.y).toBeGreaterThan(80); // a stone would be on the ground
    run(600);
    expect(pig.health).toBe(pig.maxHealth);
    server.mobs.addEffect(pig, 'resistance', 6000, 4);
    expect(server.mobs.hurt(pig, 9, { cause: 'mob' })).toBe(0);
  });
  it('others see an invisible player only by what they wear', () => {
    const { a, b, run } = field();
    b.p.stats.addEffect('invisibility', 50, 0);
    run(2);
    const looks = () => a.of('playerData').map((m) => m.look).filter((l) => l);
    expect(looks().at(-1)!.invisible).toBe(true);
    run(60);
    expect(looks().at(-1)!.invisible).toBeUndefined();
  });
});
