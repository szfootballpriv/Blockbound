import { beforeEach, describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import { plain } from '../../src/commands/rich';
import type { GameMode, ServerMessage } from '../../src/game/protocol';
import { blockText, blockWith } from '../../src/world/props';
import type { Commands } from '../../src/server/commands/Commands';

const B = (name: string, props: Record<string, string> = {}): number => blockWith(name, props)!;
type Who = ReturnType<Rig['player']>;

describe('commands', () => {
  let r: Rig, me: Who, cmd: Commands;
  /** Run one as a player; what they are told, a line each. */
  const run = (text: string, who: Who = me) => { who.got.length = 0; cmd.typed(r.server, who.p, text); return lines(who.got); };
  const join = (x: number, y: number, z: number, mode: 'survival' | 'creative', name: string): Who => { const w = r.player(x, y, z, mode, name); w.p.name = name; return w; };
  const lines = (got: ServerMessage[]) => got.flatMap((m) => (m.t === 'line' ? [plain(m.text)] : []));
  const at = (x: number, y: number, z: number) => blockText(r.world.getBlock(x, y, z));
  beforeEach(() => {
    r = rig(2);
    cmd = r.server.commands;
    me = join(0.5, 64, 0.5, 'creative', 'Steve');
    me.p.rank = 4;
  });

  describe('reading', () => {
    it('says what is wrong, and where', () => {
      expect(run('/nothing')).toEqual(['Unknown or incomplete command. See below for error\nnothing<--[HERE]']);
      expect(run('/gamemode')).toEqual(['Unknown or incomplete command. See below for error\ngamemode<--[HERE]']);
      expect(run('/time set morning')[0]).toMatch(/<--\[HERE\]$/);
      expect(run('/give @s stoen')[0]).toMatch(/^Unknown item 'stoen'/);
      expect(run('/setblock 0 70 0 stone[facing=up]')[0]).toContain("does not have property 'facing'");
    });
    it('does as told with or without the slash, and answers with what it did', () => {
      expect(run('time set noon')).toEqual(['Set the time to 6000']);
      expect(run('/time query daytime')).toEqual(['The time is 6000']);
    });
  });

  describe('who may', () => {
    it('lets players do only what everyone may', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      expect(run('/gamemode creative', other)[0]).toContain('Unknown or incomplete command');
      expect(other.p.gameMode).toBe('survival');
      expect(run('/list', other)).toEqual(['There are 2 of a max of 2 players online: Steve, Alex']);
      expect(run('/msg @a hi', other)[0]).toMatch(/selector|allowed/i);
      expect(run('/msg Steve hi', other)).toEqual(['You whisper to Steve: hi']);
      expect(lines(me.got)).toContain('Alex whispers to you: hi');
    });
    it('goes by what the owner set for a command', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      cmd.reach = { time: 'everyone', give: 'owner' };
      expect(run('/time set 100', other)).toEqual(['Set the time to 100']);
      me.p.rank = 3;
      expect(run('/give @s stone')[0]).toContain('Unknown or incomplete');
      expect(run('/kill @s')).toEqual(['Steve was killed', 'Killed Steve']);
    });
    it('has none of the server ones where nobody keeps a server', () => { expect(run('/ban Alex')[0]).toContain('Unknown or incomplete command'); });
    it('tells other operators', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      other.p.rank = 3;
      run('/time set day');
      expect(lines(other.got)).toContain('[Steve: Set the time to 1000]');
      run('/gamerule log_admin_commands false');
      other.got.length = 0;
      run('/time set night');
      expect(lines(other.got)).toEqual([]);
    });
  });

  describe('players', () => {
    it('/gamemode', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      for (const m of ['survival', 'adventure', 'spectator', 'creative'] as GameMode[]) { run(`/gamemode ${m}`); expect(me.p.gameMode).toBe(m); }
      expect(run('/gamemode adventure Alex')).toEqual(["Set Alex's game mode to Adventure Mode"]);
      expect(other.p.gameMode).toBe('adventure');
    });
    it('/give, /clear and /item replace', () => {
      expect(run('/give @s diamond 70')).toEqual(['Gave 70 [Diamond] to Steve']);
      expect(me.p.inventory.count('blockbound:diamond')).toBe(70);
      expect(run('/clear @s diamond 6')).toEqual(['Removed 6 item(s) from Steve']);
      expect(run('/clear @s diamond 0')).toEqual(['Found 64 matching item(s) on Steve']);
      expect(run('/clear')).toEqual(['Removed 64 item(s) from Steve']);
      expect(run('/clear')).toEqual(['No items were found on player Steve']);
      run('/give @s diamond_sword[enchantments={sharpness:5},custom_name="Biter"]');
      expect(me.p.inventory.slots[0]).toMatchObject({ item: 'blockbound:diamond_sword', name: 'Biter', ench: { sharpness: 5 } });
      run('/item replace entity @s armor.head with diamond_helmet');
      expect(me.p.inventory.armor[0]?.item ?? me.p.inventory.armor[3]?.item).toBe('blockbound:diamond_helmet');
      expect(run('/give @s air')[0]).toBeTruthy();
    });
    it('/enchant', () => {
      run('/item replace entity @s weapon.mainhand with iron_sword');
      expect(run('/enchant @s sharpness 3')).toEqual(["Applied enchantment Sharpness III to Steve's item"]);
      expect(me.p.inventory.selectedStack()?.ench).toEqual({ sharpness: 3 });
      expect(run('/enchant @s sharpness 9')[0]).toContain('higher than the maximum level of 5');
      expect(run('/enchant @s protection')[0]).toContain('cannot support that enchantment');
    });
    it('/effect', () => {
      run('/gamemode survival');
      expect(run('/effect give @s speed 10 1')).toEqual(['Applied effect Speed to Steve']);
      expect(me.p.stats.effects.get('speed')).toMatchObject({ amplifier: 1, duration: 200 });
      run('/effect give @s strength infinite');
      expect(me.p.stats.effects.get('strength')?.duration).toBe(-1);
      expect(run('/effect clear @s speed')).toEqual(['Removed effect Speed from Steve']);
      expect(run('/effect clear')).toEqual(['Removed every effect from Steve']);
      expect(me.p.stats.effects.size).toBe(0);
    });
    it('/xp', () => {
      run('/xp add @s 5 levels');
      expect(me.p.stats.xp.level).toBe(5);
      expect(run('/experience query @s levels')).toEqual(['Steve has 5 experience levels']);
      run('/xp set @s 3 points');
      expect(run('/xp query @s points')).toEqual(['Steve has 3 experience points']);
    });
    it('/tp', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      expect(run('/tp 5 70 -3')).toEqual(['Teleported Steve to 5.500000, 70.000000, -2.500000']);
      expect([me.p.x, me.p.y, me.p.z]).toEqual([5.5, 70, -2.5]);
      run('/tp ~ ~2 ~');
      expect(me.p.y).toBe(72);
      run('/tp Alex Steve');
      expect([other.p.x, other.p.y]).toEqual([5.5, 72]);
      run('/tp @s ~ ~ ~ 90 0');
      expect(me.p.yaw).toBeCloseTo(Math.PI / 2, 5);
      run('/tp @s ^ ^ ^3');
      expect(me.p.x).toBeCloseTo(2.5, 5);
    });
    it('/kill and /damage', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      expect(run('/damage Alex 4 fall')).toEqual(['Applied 4 damage to Alex']);
      expect(other.p.stats.health).toBe(16);
      run('/kill Alex');
      expect(other.p.stats.dead).toBe(true);
      run('/kill');
      expect(me.p.stats.dead).toBe(true);
    });
    it('/spawnpoint, and one gets up again there', () => {
      run('/spawnpoint @s 5 70 5');
      expect(me.p.spawnPoint).toMatchObject({ x: 5, y: 70, z: 5, forced: true });
      run('/kill');
      r.server.respawn(me.p);
      expect([me.p.x, me.p.y, me.p.z]).toEqual([5.5, 70.1, 5.5]);
      expect(run('/setworldspawn 1 70 1')).toEqual(['Set the world spawn point to 1, 70, 1']);
      expect(r.server.spawn).toEqual({ x: 1.5, y: 70, z: 1.5 });
    });
    it('/tag and the selectors that go by it', () => {
      run('/tag @s add red');
      expect(run('/tag @s list')).toEqual(['Steve has 1 tags: red']);
      expect(run('/execute if entity @a[tag=red]')).toEqual(['Test passed, count: 1']);
      expect(run('/execute if entity @a[tag=!red]')).toEqual(['Test failed']);
    });
    it('/title, /tellraw, /say and /me', () => {
      run('/title @s title {"text":"Hello","color":"gold"}');
      expect(me.got).toContainEqual({ t: 'title', part: 'title', text: [{ s: 'Hello', c: '#FFAA00' }] });
      run('/title @s times 10 20 1s');
      expect(me.got).toContainEqual({ t: 'title', part: 'times', times: [10, 20, 20] });
      expect(run('/tellraw @a ["a",{"text":"b","bold":true}]')).toEqual(['ab']);
      expect(run('/say hi @s')).toEqual(['[Steve] hi Steve']);
      expect(run('/me waves')).toEqual(['* Steve waves']);
    });
  });

  describe('the world', () => {
    it('/setblock', () => {
      expect(run('/setblock 2 65 2 oak_stairs[facing=east,half=top]')).toEqual(['Changed the block at 2, 65, 2']);
      expect(at(2, 65, 2)).toMatch(/^oak_stairs\[.*facing=east.*half=top/);
      expect(run('/setblock 2 65 2 stone keep')).toEqual(['Could not set the block']);
      expect(run('/setblock 2 65 2 stone')).toEqual(['Changed the block at 2, 65, 2']);
      expect(run('/setblock 2 65 2 stone')).toEqual(['Could not set the block']);
      expect(run('/setblock 2 65 2 air destroy')).toEqual(['Changed the block at 2, 65, 2']);
      expect([...r.server.entities.all()].filter((e) => e.kind === 'item')).toHaveLength(1);
      expect(run('/setblock 5000 65 2 stone')).toEqual(['That position is not loaded']);
    });
    it('/setblock keeps what a chest is given, and forgets what it held without spilling it', () => {
      run('/setblock 2 65 2 chest{Items:[{Slot:3b,id:"minecraft:diamond",count:5}]}');
      expect(r.server.blockEntities.chestAt(2, 65, 2)!.items[3]).toEqual({ item: 'blockbound:diamond', count: 5 });
      run('/setblock 2 65 2 stone');
      expect(r.server.entities.count).toBe(0);
      run('/setblock 2 65 2 oak_sign{front_text:{messages:["one","","three",""]}}');
      const k = r.server.blockEntities.keptAt(2, 65, 2)!.data;
      expect(k.kind === 'sign' && k.front.lines).toEqual(['one', '', 'three', '']);
    });
    it('/fill in all its ways', () => {
      expect(run('/fill 0 66 0 3 69 3 stone')).toEqual(['Successfully filled 64 block(s)']);
      expect(run('/fill 0 66 0 3 69 3 glass hollow')).toEqual(['Successfully filled 64 block(s)']);
      expect([at(1, 67, 1), at(0, 66, 0)]).toEqual(['air', 'glass']);
      expect(run('/fill 0 66 0 3 69 3 dirt keep')).toEqual(['Successfully filled 8 block(s)']);
      expect(run('/fill 0 66 0 3 69 3 stone replace dirt')).toEqual(['Successfully filled 8 block(s)']);
      expect(run('/fill 0 66 0 3 69 3 gold_ore outline')).toEqual(['Successfully filled 56 block(s)']);
      expect(run('/fill 0 66 0 3 69 3 air destroy')).toEqual(['Successfully filled 64 block(s)']);
      expect(run('/fill 0 0 0 40 100 40 stone')).toEqual(['Too many blocks in the specified area (maximum 32768, specified 169781)']);
      expect(run('/fill 0 66 0 3 69 3 air')).toEqual(['No blocks were filled']);
    });
    it('/clone takes everything along: doors, torches on walls, what is in a chest', () => {
      run('/fill 0 64 0 3 64 3 stone');
      r.world.setBlock(0, 65, 0, B('oak_door', { half: 'lower' })); r.world.setBlock(0, 66, 0, B('oak_door', { half: 'upper' }));
      run('/setblock 1 65 1 stone'); run('/setblock 1 65 2 wall_torch[facing=south]'); run('/setblock 2 65 2 barrel{Items:[{Slot:0b,id:diamond,count:2}]}');
      const was = [[0, 65, 0], [0, 66, 0], [1, 65, 2], [2, 65, 2]].map(([x, y, z]) => at(x, y, z));
      expect(was).not.toContain('air');
      expect(run('/clone 0 64 0 3 66 3 6 64 6')).toEqual(['Successfully cloned 21 block(s)']);
      expect([[6, 65, 6], [6, 66, 6], [7, 65, 8], [8, 65, 8]].map(([x, y, z]) => at(x, y, z))).toEqual(was);
      expect(r.server.blockEntities.chestAt(8, 65, 8)!.items[0]).toEqual({ item: 'blockbound:diamond', count: 2 });
      expect(run('/clone 0 64 0 3 66 3 1 64 0')).toEqual(['The source and destination areas cannot overlap']);
      expect(run('/clone 6 64 6 9 66 9 7 64 6 replace move')).toHaveLength(1);
      expect([at(6, 65, 6), at(7, 65, 6), at(7, 66, 6), at(9, 65, 8)]).toEqual(['air', was[0], was[1], was[3]]);
      expect(r.server.blockEntities.chestAt(9, 65, 8)!.items[0]).toEqual({ item: 'blockbound:diamond', count: 2 });
      expect(r.server.entities.count).toBe(0);
    });
    it('/gamerule, by its new name and by the old one', () => {
      expect(run('/gamerule keep_inventory')).toEqual(['Gamerule keep_inventory is currently set to: false']);
      expect(run('/gamerule keep_inventory true')).toEqual(['Gamerule keep_inventory is now set to: true']);
      expect(run('/gamerule keepInventory')).toEqual(['Gamerule keep_inventory is currently set to: true']);
      expect(run('/gamerule random_tick_speed -1')[0]).toContain('Integer must not be less than 0, found -1');
      expect(run('/gamerule nonsense')[0]).toMatch(/HERE/);
    });
    it('/time, /weather, /difficulty and /seed', () => {
      expect(run('/time set 2d')).toEqual(['Set the time to 48000']);
      expect(run('/time add 100')).toEqual(['Set the time to 100']);
      expect(run('/time query day')).toEqual(['The time is 2']);
      expect(run('/weather thunder 10s')).toEqual(['Set the weather to rain & thunder']);
      expect(r.server.sim.weather).toMatchObject({ raining: true, thundering: true, rainTime: 200 });
      run('/weather clear');
      expect(r.server.sim.weather.raining).toBe(false);
      expect(run('/difficulty hard')).toEqual(['The difficulty has been set to Hard']);
      expect(run('/difficulty')).toEqual(['The difficulty is Hard']);
      expect(run('/seed')[0]).toMatch(/^Seed: \[-?\d+\]$/);
    });
    it('/summon', () => {
      expect(run('/summon cow 5 65 5')).toEqual(['Summoned new Cow']);
      const cow = [...r.server.mobs.mobs.values()][0];
      expect([cow.type, cow.x, cow.y, cow.z]).toEqual(['cow', 5.5, 65, 5.5]);
      run('/summon zombie ~ ~ ~ {CustomName:"Bob",NoAI:1b,Health:7f}');
      const z = [...r.server.mobs.mobs.values()].find((m) => m.type === 'zombie')!;
      expect(z).toMatchObject({ customName: 'Bob', noAi: true, health: 7 });
      expect(run('/summon dragon')[0]).toMatch(/^Can't find element|^Unknown entity/);
      run('/summon item ~ ~ ~ {Item:{id:"minecraft:diamond",count:3}}');
      expect([...r.server.entities.all()].some((e) => e.kind === 'item' && e.stack.count === 3)).toBe(true);
      expect(run('/kill @e[type=!player]')).toEqual(['Killed 3 entities']);
      expect(run('/kill @e[type=cow]')).toEqual(['No entity was found']);
    });
    it('/playsound, /stopsound and /particle', () => {
      expect(run('/playsound entity.pig.ambient master @s ~ ~ ~ 1 2')).toEqual(['Played sound entity.pig.ambient to Steve']);
      expect(me.got.find((m) => m.t === 'sound')).toMatchObject({ name: 'entity.pig.ambient', pitch: 2 });
      expect(run('/playsound entity.pig.ambient master @s 900 64 0')).toEqual(['The sound is too far away to be heard']);
      run('/stopsound @s * entity.pig.ambient');
      expect(me.got).toContainEqual({ t: 'stopSound', name: 'entity.pig.ambient' });
      expect(run('/particle flame ~ ~1 ~ 0.5 0.5 0.5 0.1 20')).toEqual(['Displaying particle flame']);
      expect(me.got.find((m) => m.t === 'particle')).toMatchObject({ kind: 'flame', count: 20 });
    });
  });

  describe('execute, scores and the like', () => {
    it('runs as others, where they are, when something is so', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      run('/execute as Alex at @s run setblock ~ ~3 ~ stone');
      expect(at(3, 67, 0)).toBe('stone');
      expect(run('/execute if block 3 67 0 stone run time set 5')).toEqual(['Set the time to 5']);
      expect(run('/execute unless block 3 67 0 stone run time set 6')).toEqual([]);
      run('/execute positioned 1 70 1 run setblock ~ ~ ~ dirt');
      expect(at(1, 70, 1)).toBe('dirt');
      run('/execute as @a run gamemode adventure @s');
      expect([me.p.gameMode, other.p.gameMode]).toEqual(['adventure', 'adventure']);
      expect(run('/execute if blocks 3 67 0 3 67 0 3 67 0 all')).toEqual(['Test passed, count: 1']);
    });
    it('counts', () => {
      expect(run('/scoreboard objectives add points dummy "The points"')).toEqual(['Created new objective [The points]']);
      expect(run('/scoreboard players set Steve points 5')).toEqual(['Set [The points] for Steve to 5']);
      expect(run('/scoreboard players add @s points 3')).toEqual(['Added 3 to [The points] for Steve (now 8)']);
      expect(run('/scoreboard players get Steve points')).toEqual(['Steve has 8 [The points]']);
      run('/scoreboard players set two points 2');
      expect(run('/scoreboard players operation Steve points *= two points')).toEqual(['Set [The points] for Steve to 16']);
      expect(run('/execute if score Steve points matches 10.. run time set 7')).toEqual(['Set the time to 7']);
      expect(run('/execute if score Steve points > two points')).toEqual(['Test passed']);
      run('/execute store result score Steve points run time query daytime');
      expect(cmd.scores.get('Steve', 'points')).toBe(7);
      run('/scoreboard objectives setdisplay sidebar points');
      me.got.length = 0;
      cmd.tick();
      expect(me.got.find((m) => m.t === 'sidebar')).toBeTruthy();
      expect(run('/scoreboard objectives remove points')).toEqual(['Removed objective [The points]']);
    });
    it('/trigger', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      run('/scoreboard objectives add vote trigger');
      expect(run('/trigger vote', other)).toEqual(['You cannot trigger this objective yet']);
      run('/scoreboard players enable Alex vote');
      expect(run('/trigger vote set 3', other)).toEqual(['Triggered [vote] (set value to 3)']);
      expect(cmd.scores.get('Alex', 'vote')).toBe(3);
      expect(run('/trigger vote', other)).toEqual(['You cannot trigger this objective yet']);
    });
    it('/help and /random', () => {
      expect(run('/help')[0]).toMatch(/^--- Commands, page 1 of \d+/);
      expect(run('/help time').join()).toContain('/time query (daytime|gametime|day)');
      expect(run('/random value 1..6')[0]).toMatch(/^Randomized value: [1-6]$/);
      expect(run('/random roll 1..6')[0]).toMatch(/^Steve rolled [1-6] \(from 1 to 6\)$/);
    });
  });

  describe('what could come next', () => {
    const next = (text: string, who = me) => { who.got.length = 0; cmd.suggest(r.server, who.p, 1, text); const m = who.got.find((o) => o.t === 'suggestions')!; return m.t === 'suggestions' ? { from: m.from, list: m.list.map((l) => l[0]), usage: m.usage, error: m.error } : null!; };
    it('proposes commands, names, blocks with what they can be, and players', () => {
      expect(next('/ga').list).toEqual(['gamemode', 'gamerule']);
      expect(next('/gamemode ').list).toEqual(['adventure', 'creative', 'spectator', 'survival']);
      expect(next('/give St')).toMatchObject({ from: 6, list: ['Steve'] });
      expect(next('/setblock ~ ~ ~ oak_lo').list).toEqual(['dark_oak_log', 'oak_log', 'pale_oak_log', 'stripped_dark_oak_log', 'stripped_oak_log', 'stripped_pale_oak_log']);
      expect(next('/setblock ~ ~ ~ oak_log[').list).toContain('axis=');
      expect(next('/setblock ~ ~ ~ oak_log[axis=').list.sort()).toEqual(['x', 'y', 'z']);
      expect(next('/gamerule keep').list).toEqual(['keep_inventory']);
      expect(next('/tp @e[ty').list).toEqual(['type=']);
      expect(next('/effect give @s st').list).toEqual(['strength']);
      expect(next('/gamemode creative ').usage).toBeTruthy();
    });
    it('only proposes what one may do', () => {
      const other = join(3.5, 64, 0.5, 'survival', 'Alex');
      expect(next('/', other).list).toEqual(['help', 'list', 'me', 'msg', 'random', 'tell', 'trigger', 'w']);
    });
  });
  it('comes back as it was after saving', async () => {
    run('/gamerule keep_inventory true'); run('/scoreboard objectives add a dummy'); run('/scoreboard players set x a 4'); run('/defaultgamemode adventure');
    const { Commands: C } = await import('../../src/server/commands/Commands'), again = new C(r.server, JSON.parse(JSON.stringify(cmd.save())));
    expect([again.rules.get('keep_inventory'), again.scores.get('x', 'a'), again.mode]).toEqual([true, 4, 'adventure']);
  });
});
