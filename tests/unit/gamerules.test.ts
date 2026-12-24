import { beforeEach, describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import { HELL, frame, setup } from './realms';
import * as B from '../../src/world/blocks';
import { GAME_RULES, GameRules, RULE_NAMES, ruleCalled, type RuleName } from '../../src/game/gamerules';
import type { ServerMessage } from '../../src/game/protocol';

describe('game rules', () => {
  let r: Rig;
  type Who = ReturnType<Rig['player']>;
  const rule = (name: RuleName, v: boolean | number) => { r.server.gamerules.set(name, v); };
  const items = () => [...r.server.entities.items.values()].map((e) => `${e.stack.item.slice(11)}x${e.stack.count}`).sort();
  const mob = (type: Parameters<Rig['server']['mobs']['spawn']>[0], x: number, z: number) => r.server.mobs.spawn(type, x, 64, z);
  beforeEach(() => { r = rig(3); r.server.mobs.spawning = false; });

  describe('as they are kept', () => {
    it('knows the newest names and the older ones, and saves only what is not as it comes', () => {
      expect(ruleCalled('keepInventory')).toBe('keep_inventory');
      expect(ruleCalled('advance_time')).toBe('advance_time');
      expect(ruleCalled('nothing')).toBeNull();
      const g = new GameRules({ keepInventory: true, random_tick_speed: 3, made_up: 1 });
      expect(g.save()).toEqual({ keep_inventory: true });
      g.set('keep_inventory', false);
      expect(g.save()).toBeUndefined();
      expect(RULE_NAMES.every((n) => GAME_RULES[n].tell)).toBe(true);
    });
  });

  describe('time and weather', () => {
    it('advance_time: the sun stands still, and everybody is told', () => {
      const me = r.player(0.5, 64, 0.5), { sim } = r.server;
      r.run(5);
      rule('advance_time', false);
      expect(me.got.filter((m) => m.t === 'time').at(-1)).toMatchObject({ held: true });
      const day = sim.time.day, game = sim.time.game;
      r.run(10);
      expect(sim.time.day).toBe(day);
      expect(sim.time.game).toBe(game + 10);
      rule('advance_time', true);
      expect((me.got.filter((m) => m.t === 'time').at(-1) as { held?: true }).held).toBeUndefined();
      r.run(10);
      expect(sim.time.day).toBe(day + 10);
    });
    it('advance_weather: rain neither comes nor goes', () => {
      const { sim } = r.server;
      sim.setWeather('rain', 5);
      rule('advance_weather', false);
      r.run(20);
      expect(sim.weather.raining).toBe(true);
      rule('advance_weather', true);
      r.run(20);
      expect(sim.weather.raining).toBe(false);
    });
  });

  describe('what grows and spreads', () => {
    it('random_tick_speed: 0 stops growth, more makes it faster', () => {
      r.player(0.5, 64, 0.5);
      const grown = (speed: number) => {
        rule('random_tick_speed', speed);
        for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { r.set(x, 63, z, B.FARMLAND[7]); r.set(x, 64, z, B.CROPS[1][0]); }
        r.run(40);
        let n = 0;
        for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) n += Math.max(0, B.CROP_AGE[r.get(x, 64, z)]);
        return n;
      };
      r.server.setDayTime(6000);
      expect(grown(0)).toBe(0);
      expect(grown(400)).toBeGreaterThan(100);
    });
    it('fire_spread_radius_around_player: fire far from everyone only burns', () => {
      r.player(0.5, 64, 0.5);
      rule('fire_spread_radius_around_player', 8);
      const put = (x: number) => { r.set(x, 64, 0, 'oak_planks'); r.set(x, 65, 0, B.FIRE_AGES[0]); };
      put(30);
      r.run(2000);
      expect(r.get(30, 64, 0)).toBe(r.id('oak_planks'));
      expect(r.get(30, 65, 0)).toBe(B.FIRE_AGES[0]);
      put(3);
      r.run(6000);
      expect(r.get(3, 64, 0)).not.toBe(r.id('oak_planks'));
    });
    it('water_source_conversion and lava_source_conversion: whether two sources make a third', () => {
      const pool = (fluid: number) => {
        for (let x = 4; x <= 8; x++) for (const z of [3, 4, 5]) r.set(x, 64, z, 'stone');
        r.set(5, 64, 4, fluid); r.set(7, 64, 4, fluid); r.set(6, 64, 4, B.AIR);
        r.run(120);
        return r.get(6, 64, 4);
      };
      expect(pool(B.WATER)).toBe(B.WATER);
      rule('water_source_conversion', false);
      expect(pool(B.WATER)).not.toBe(B.WATER);
      expect(pool(B.LAVA)).not.toBe(B.LAVA);
      rule('lava_source_conversion', true);
      expect(pool(B.LAVA)).toBe(B.LAVA);
    });
  });

  describe('players', () => {
    let me: Who;
    beforeEach(() => { me = r.player(0.5, 64, 0.5); r.run(70); });
    it('fall_damage, fire_damage and drowning_damage', () => {
      const hit = (cause: 'fall' | 'inFire' | 'lava' | 'drown' | 'cactus') => { me.p.stats.invulnerable = 0; return r.server.damage(me.p, 2, cause); };
      for (const [n, causes] of [['fall_damage', ['fall']], ['fire_damage', ['inFire', 'lava']], ['drowning_damage', ['drown']]] as const) {
        for (const c of causes) { rule(n, false); expect(hit(c)).toBe(0); expect(hit('cactus')).toBeGreaterThan(0); rule(n, true); expect(hit(c)).toBeGreaterThan(0); }
      }
    });
    it('natural_health_regeneration', () => {
      const { stats } = me.p;
      stats.health = 10; stats.food = 20; stats.saturation = 5;
      rule('natural_health_regeneration', false);
      r.run(200);
      expect(stats.health).toBe(10);
      rule('natural_health_regeneration', true);
      r.run(200);
      expect(stats.health).toBeGreaterThan(10);
    });
    it('players_sleeping_percentage: half of them are enough', () => {
      r.player(3.5, 64, 0.5, 'survival', 'q');
      r.server.setDayTime(14000);
      r.set(1, 64, 1, 'stone');
      me.p.sleeping = { x: 1, y: 64, z: 1 }; me.p.sleepTimer = 100;
      const bed = [...B.BLOCKS].find((b) => b.bedPart === 'head')!.id;
      r.server.quietly([{ x: 1, y: 64, z: 1 }], () => r.world.setBlock(1, 64, 1, bed));
      r.run(1);
      expect(me.p.sleeping).not.toBeNull();
      rule('players_sleeping_percentage', 50);
      r.run(1);
      expect(me.p.sleeping).toBeNull();
      expect(r.server.sim.time.day).toBeGreaterThanOrEqual(24000);
    });
    it('respawn_radius: on the spot with 0, and somewhere near otherwise', () => {
      rule('respawn_radius', 0);
      expect(r.server.spawnSpot()).toEqual({ x: 10.5, y: 64, z: 10.5 });
      rule('respawn_radius', 6);
      const all = Array.from({ length: 40 }, () => r.server.spawnSpot());
      expect(new Set(all.map((s) => `${s.x},${s.z}`)).size).toBeGreaterThan(20);
      expect(all.every((s) => s.y === 64 && Math.abs(s.x - 10.5) <= 6 && Math.abs(s.z - 10.5) <= 6)).toBe(true);
    });
    it('immediate_respawn, reduced_debug_info: the page is told', () => {
      me.got.length = 0;
      rule('immediate_respawn', true);
      expect(me.got).toContainEqual({ t: 'gamerule', name: 'immediate_respawn', value: true });
    });
    it('show_death_messages', () => {
      const said = (got: ServerMessage[]) => got.filter((m) => m.t === 'line').length;
      rule('show_death_messages', false);
      r.server.slay(me.p, '');
      expect(said(me.got)).toBe(0);
      r.server.respawn(me.p);
      rule('show_death_messages', true);
      r.server.slay(me.p, '');
      expect(said(me.got)).toBe(1);
    });
    it('keep_inventory', () => {
      me.hold('diamond', 5);
      rule('keep_inventory', true);
      r.server.slay(me.p, '');
      expect(items()).toEqual([]);
      expect(me.p.inventory.slots[0]).toMatchObject({ item: 'blockbound:diamond', count: 5 });
    });
    it('ender_pearls_vanish_on_death', () => {
      const flying = (vanish: boolean) => {
        rule('ender_pearls_vanish_on_death', vanish);
        me.hold('ender_pearl', 2);
        me.p.cooldowns.clear();
        expect(r.server.throwHeld(me.p, 0, 1)).toBe(true);
        expect(r.server.entities.thrown.size).toBe(1);
        r.server.slay(me.p, '');
        const n = r.server.entities.thrown.size;
        for (const t of [...r.server.entities.thrown.values()]) r.server.entities.remove(t);
        r.server.respawn(me.p);
        return n;
      };
      expect(flying(true)).toBe(0);
      expect(flying(false)).toBe(1);
    });
  });

  describe('what is left', () => {
    it('block_drops: nothing falls out of what is broken, by hand or for want of support', () => {
      r.player(0.5, 64, 0.5);
      const dig = () => { r.set(2, 64, 0, 'oak_planks'); r.set(4, 64, 0, 'torch'); r.server.wreck(2, 64, 0); r.set(4, 63, 0, B.AIR); r.run(2); };
      rule('block_drops', false);
      dig();
      expect(items()).toEqual([]);
      rule('block_drops', true);
      r.set(4, 63, 0, 'stone');
      dig();
      expect(items()).toEqual(['oak_planksx1', 'torchx1']);
    });
    it('mob_drops: neither loot nor experience', () => {
      const me = r.player(0.5, 64, 0.5);
      const kill = () => { const cow = mob('cow', 6, 6); r.server.mobs.hurt(cow, 100, { cause: 'player', player: { id: me.p.id, x: 0, z: 0 } }); };
      rule('mob_drops', false);
      kill();
      expect(items()).toEqual([]);
      expect(r.server.entities.orbs.size).toBe(0);
      rule('mob_drops', true);
      kill();
      expect(items().some((s) => s.startsWith('beef'))).toBe(true);
      expect(r.server.entities.orbs.size).toBeGreaterThan(0);
    });
    it('entity_drops: a cart leaves nothing of itself nor of what was in it', () => {
      const wreck = () => { const c = mob('chest_minecart', 5.5, 5.5); c.hold!.items[0] = { item: 'blockbound:diamond', count: 3 }; r.server.mobs.wreck(c); };
      rule('entity_drops', false);
      wreck();
      expect(items()).toEqual([]);
      rule('entity_drops', true);
      wreck();
      expect(items()).toEqual(['chest_minecartx1', 'diamondx3']);
    });
    it('explosions: which of them lose a part of what they break', () => {
      const left = (cause: 'explosion' | 'badRespawn', spares: boolean) => {
        for (const e of [...r.server.entities.items.values()]) r.server.entities.remove(e);
        for (let x = 0; x < 5; x++) for (let y = 64; y < 69; y++) for (let z = 0; z < 5; z++) r.set(x, y, z, 'oak_planks');
        r.set(2, 66, 2, B.AIR);
        r.server.explode({ x: 2.5, y: 66.5, z: 2.5, power: 6, cause, spares });
        let gone = 124, got = 0;
        for (let x = 0; x < 5; x++) for (let y = 64; y < 69; y++) for (let z = 0; z < 5; z++) if (r.get(x, y, z) === r.id('oak_planks')) gone--;
        for (const e of r.server.entities.items.values()) if (e.stack.item === 'blockbound:oak_planks') got += e.stack.count;
        expect(gone).toBeGreaterThan(60);
        return got / gone;
      };
      expect(left('explosion', true)).toBe(1); // TNT
      rule('tnt_explosion_drop_decay', true);
      expect(left('explosion', true)).toBeLessThan(0.6);
      expect(left('explosion', false)).toBeLessThan(0.6); // a creeper
      rule('mob_explosion_drop_decay', false);
      expect(left('explosion', false)).toBe(1);
      expect(left('badRespawn', false)).toBeLessThan(0.6); // a bed in the Nether
      rule('block_explosion_drop_decay', false);
      expect(left('badRespawn', false)).toBe(1);
    });
  });

  describe('TNT and spawners', () => {
    it('tnt_explodes: it cannot be lit by anything, and what burns already fizzles out', () => {
      const me = r.player(0.5, 64, 0.5);
      rule('tnt_explodes', false);
      r.set(3, 64, 0, 'tnt'); r.set(3, 64, 1, 'redstone_block'); r.run(3);
      expect(r.name(3, 64, 0)).toBe('tnt');
      me.hold('flint_and_steel', 1);
      me.send({ t: 'placeBlock', x: 3, y: 64, z: 0, face: 1 });
      expect(r.name(3, 64, 0)).toBe('tnt');
      expect(me.got).toContainEqual({ t: 'message', text: 'TNT explosions are disabled' });
      expect(me.p.inventory.slots[0]!.damage ?? 0).toBe(0);
      r.server.lightTnt(10, 64, 10, null, 2);
      r.run(6);
      expect(r.name(10, 63, 10)).toBe('grass_block');
      expect(r.server.entities.falling.size).toBe(0);
      const cart = mob('tnt_minecart', 8.5, 8.5);
      r.server.mobs.ignite(cart, 1);
      expect(r.name(8, 63, 8)).toBe('grass_block');
      rule('tnt_explodes', true);
      r.set(3, 64, 1, B.AIR); r.set(3, 64, 1, 'redstone_block'); r.run(1);
      expect(r.name(3, 64, 0)).toBe('air');
    });
    it('spawner_blocks_work', () => {
      r.player(0.5, 64, 0.5, 'creative');
      r.server.setDayTime(18000);
      r.set(4, 64, 4, 'spawner');
      const s = r.server.blockEntities.spawners.get('4,64,4')!;
      s.set('zombie'); s.delay = 0;
      for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) r.set(x, 68, z, 'stone');
      rule('spawner_blocks_work', false);
      r.run(60);
      expect(r.server.mobs.mobs.size).toBe(0);
      rule('spawner_blocks_work', true);
      r.run(60);
      expect(r.server.mobs.mobs.size).toBeGreaterThan(0);
    });
  });

  describe('mobs', () => {
    it('spawn_mobs and mob_griefing hold beside what a world of its own kind allows', () => {
      const { mobs } = r.server;
      expect(mobs.spawning).toBe(false);
      mobs.spawning = true;
      rule('spawn_mobs', false);
      expect(mobs.spawning).toBe(false);
      rule('mob_griefing', false);
      expect(mobs.griefing).toBe(false);
    });
    it('spawn_monsters: only the others come', () => {
      r = rig(6);
      r.player(0.5, 64, 0.5, 'creative');
      r.server.setDayTime(18000);
      rule('spawn_monsters', false);
      rule('spawn_phantoms', false);
      const monsters = () => [...r.server.mobs.mobs.values()].filter((m) => m.def.category === 'monster').length;
      r.run(300);
      expect(monsters()).toBe(0);
      rule('spawn_monsters', true);
      r.run(300);
      expect(monsters()).toBeGreaterThan(0);
    });
    it('max_entity_cramming', () => {
      r.player(0.5, 64, 0.5, 'creative');
      const crowd = (n: number) => Array.from({ length: n }, () => mob('chicken', 6.5, 6.5));
      rule('max_entity_cramming', 3);
      const few = crowd(8);
      for (const [x, z] of [[5, 6], [7, 6], [6, 5], [6, 7], [5, 5], [7, 7], [5, 7], [7, 5]]) for (const y of [64, 65]) r.set(x, y, z, 'stone');
      r.run(40);
      expect(few.some((m) => m.health < m.maxHealth || m.dead)).toBe(true);
      for (const m of few) r.server.mobs.remove(m);
      rule('max_entity_cramming', 0);
      const many = crowd(40);
      r.run(40);
      expect(many.every((m) => m.alive && m.health === m.maxHealth)).toBe(true);
    });
    it('forgive_dead_players and universal_anger', () => {
      const me = r.player(0.5, 64, 0.5), other = r.player(8.5, 64, 6.5, 'survival', 'q');
      r.run(70);
      const wolf = mob('wolf', 6.5, 6.5);
      const cross = () => { wolf.angryAt = me.p.id; wolf.angerTime = 400; wolf.target = me.p.id; };
      cross();
      r.server.slay(me.p, '');
      expect([wolf.angryAt, wolf.target]).toEqual([null, null]);
      r.server.respawn(me.p);
      rule('forgive_dead_players', false);
      cross();
      r.server.slay(me.p, '');
      expect(wolf.angryAt).toBe(me.p.id);
      rule('universal_anger', true);
      r.run(25);
      expect(wolf.target).toBe(other.p.id);
    });
  });

  describe('portals', () => {
    const enter = (mode: 'survival' | 'creative' = 'survival') => {
      const s = setup({ mode, radius: 7 });
      frame(s.over, 80, 64, 40);
      expect(s.main.portals.light(80, 64, 40)).toBe(true);
      s.join('p', 81, 64, 40.5);
      return { ...s, there: () => s.dims.of('p')!.server.world.dimension.id === HELL };
    };
    it('players_nether_portal_default_delay and players_nether_portal_creative_delay', () => {
      const a = enter();
      a.main.gamerules.set('players_nether_portal_default_delay', 20);
      a.run(15); expect(a.there()).toBe(false);
      a.run(10); expect(a.there()).toBe(true);
      const b = enter('creative');
      b.main.gamerules.set('players_nether_portal_creative_delay', 50);
      b.run(40); expect(b.there()).toBe(false);
      b.run(20); expect(b.there()).toBe(true);
    });
    it('allow_entering_nether_using_portals', () => {
      const a = enter();
      a.main.gamerules.set('allow_entering_nether_using_portals', false);
      a.run(200); expect(a.there()).toBe(false);
      a.main.gamerules.set('allow_entering_nether_using_portals', true);
      a.run(100); expect(a.there()).toBe(true);
    });
  });
});
