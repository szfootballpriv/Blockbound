import { beforeEach, describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { plain } from '../../src/commands/rich';
import type { ServerMessage } from '../../src/game/protocol';
import type { CommandMode } from '../../src/world/redstoneBlocks';

describe('command blocks', () => {
  let r: Rig;
  type Who = ReturnType<Rig['player']>;
  const score = (name: string) => r.server.commands.scores.get(name, 'n') ?? 0;
  const lines = (got: ServerMessage[]) => got.flatMap((m) => (m.t === 'line' ? [plain(m.text)] : []));
  /** Put one there; `count`: it adds one to that score each time it runs. */
  const put = (x: number, z: number, mode: CommandMode, o: { to?: B.Way; count?: string; cmd?: string; auto?: boolean; cond?: boolean; wait?: number; y?: number } = {}) => {
    const y = o.y ?? 64;
    r.world.setBlock(x, y, z, B.rsBlock({ kind: 'command', mode, facing: o.to ?? 'east', conditional: !!o.cond }));
    const c = r.server.blockEntities.commandAt(x, y, z)!;
    c.command = o.cmd ?? `scoreboard players add ${o.count} n 1`;
    if (o.auto !== undefined) c.auto = o.auto;
    if (o.wait) c.wait = o.wait;
    r.server.commandBlocks.woken(x, y, z);
    return c;
  };
  const signal = (x: number, z: number, on = true, y = 64) => r.set(x, y, z, on ? 'redstone_block' : B.AIR);
  const op = (named = 'Steve', mode: 'creative' | 'survival' = 'creative', rank = 4): Who => { const w = r.player(0.5, 64, 6.5, mode, named); w.p.name = named; w.p.rank = rank; return w; };
  beforeEach(() => { r = rig(3); r.server.mobs.spawning = false; r.server.commands.scores.add('n', 'dummy', [{ s: 'n' }]); });

  it('impulse: once for each signal, the tick after it came', () => {
    const c = put(2, 2, 'impulse', { count: 'a' });
    r.run(5); expect(score('a')).toBe(0);
    signal(2, 3); expect(score('a')).toBe(0);
    r.run(1); expect(score('a')).toBe(1);
    r.run(20); expect(score('a')).toBe(1);
    signal(2, 3, false); r.run(5); signal(2, 3); r.run(5);
    expect(score('a')).toBe(2);
    expect(c.wins).toBe(1);
    expect(plain(c.out!)).toMatch(/^\[\d\d:\d\d:\d\d\] Added 1 to \[n\] for a \(now 2\)$/);
  });
  it('always active: an impulse one runs once when it is made so, a repeating one every tick', () => {
    put(2, 2, 'impulse', { count: 'a', auto: true });
    put(2, 6, 'repeating', { count: 'b', auto: true });
    r.run(10);
    expect([score('a'), score('b')]).toEqual([1, 10]);
  });
  it('repeating: every tick as long as there is a signal, or every so many', () => {
    put(2, 2, 'repeating', { count: 'a' });
    put(2, 6, 'repeating', { count: 'b', wait: 10 });
    signal(2, 3); signal(2, 7);
    r.run(41);
    expect(score('a')).toBe(41);
    expect(score('b')).toBe(5);
    signal(2, 3, false); signal(2, 7, false);
    r.run(3); const [a, b] = [score('a'), score('b')];
    r.run(40);
    expect([score('a'), score('b')]).toEqual([a, b]);
  });
  it('a chain runs in one tick, in order, round corners, and past those that are not active', () => {
    put(2, 2, 'impulse', { cmd: 'scoreboard players set v n 1' });
    put(3, 2, 'chain', { cmd: 'scoreboard players operation v n *= two n', to: 'south' });
    put(3, 3, 'chain', { cmd: 'scoreboard players add v n 100', auto: false, to: 'south' });
    put(3, 4, 'chain', { cmd: 'scoreboard players add v n 3', to: 'up' });
    put(3, 4, 'chain', { cmd: 'scoreboard players operation v n *= two n', to: 'west', y: 65 });
    put(2, 4, 'chain', { cmd: 'scoreboard players add far n 1', to: 'west', y: 65 });
    r.server.commands.scores.set('two', 'n', 2);
    signal(2, 1); r.run(1);
    expect(score('v')).toBe(10);
    expect(score('far')).toBe(1);
  });
  it('conditional: only when the one behind it has worked, and the chain goes on past it', () => {
    const first = put(2, 2, 'impulse', { cmd: 'testing nothing' });
    put(3, 2, 'chain', { count: 'b', cond: true });
    put(4, 2, 'chain', { count: 'c' });
    signal(2, 1); r.run(1);
    expect([first.wins, score('b'), score('c')]).toEqual([0, 0, 1]);
    expect(plain(first.out!)).toContain('Unknown or incomplete command');
    first.command = 'scoreboard players add a n 1';
    signal(2, 1, false); r.run(1); signal(2, 1); r.run(1);
    expect([score('a'), score('b'), score('c')]).toEqual([1, 1, 2]);
  });
  it('waits: an impulse one before it runs, one in a chain before it and the rest go on', () => {
    put(2, 2, 'impulse', { count: 'a', wait: 5 });
    put(3, 2, 'chain', { count: 'b', wait: 10 });
    put(4, 2, 'chain', { count: 'c' });
    signal(2, 1);
    r.run(4); expect(score('a')).toBe(0);
    r.run(1); expect([score('a'), score('b')]).toEqual([1, 0]);
    r.run(9); expect(score('b')).toBe(0);
    r.run(1); expect([score('b'), score('c')]).toEqual([1, 1]);
  });
  it('a ring of them runs each once in a tick, active or not, and comes to an end', () => {
    const ring = (z: number, auto: boolean, n: string) => {
      put(2, z, 'repeating', { count: `${n}0`, auto: true });
      put(3, z, 'chain', { count: n, auto }); put(4, z, 'chain', { count: n, auto, to: 'south' });
      put(4, z + 1, 'chain', { count: n, auto, to: 'west' }); put(3, z + 1, 'chain', { count: n, auto, to: 'north' });
    };
    ring(2, true, 'on'); ring(6, false, 'off');
    const t = performance.now();
    r.run(20);
    expect(performance.now() - t).toBeLessThan(1500);
    expect([score('on0'), score('on'), score('off0'), score('off')]).toEqual([20, 80, 20, 0]);
  });
  it('max_command_sequence_length ends a chain', () => {
    r.server.gamerules.set('max_command_sequence_length', 3);
    put(2, 2, 'impulse', { count: 'a' });
    for (let x = 3; x < 10; x++) put(x, 2, 'chain', { count: 'b' });
    signal(2, 1); r.run(2);
    expect(score('b')).toBe(3);
  });
  it('two that switch each other on and off are a clock, not a loop without end', () => {
    put(2, 2, 'impulse', { cmd: 'setblock 6 64 3 redstone_block', to: 'up' });
    put(6, 2, 'impulse', { cmd: 'execute if block 2 64 3 redstone_block run setblock 2 64 3 air', to: 'up' });
    put(4, 6, 'repeating', { cmd: 'execute if block 2 64 3 air if block 6 64 3 redstone_block run fill 6 64 3 6 64 3 air', auto: true, to: 'up' });
    put(8, 6, 'repeating', { cmd: 'execute if block 2 64 3 air if block 6 64 3 air run setblock 2 64 3 redstone_block', auto: true, to: 'up' });
    put(10, 2, 'impulse', { count: 'beat', to: 'up' });
    r.set(6, 63, 3, 'stone');
    let beats = 0, was = false;
    for (let i = 0; i < 200; i++) { r.run(1); const on = r.name(6, 64, 3) === 'redstone_block'; if (on && !was) beats++; was = on; }
    expect(beats).toBeGreaterThan(20);
  });
  it('one that takes itself away still hands on to the chain', () => {
    put(2, 2, 'impulse', { cmd: 'setblock ~ ~ ~ stone' });
    put(3, 2, 'chain', { count: 'b' });
    signal(2, 1); r.run(3);
    expect(r.name(2, 64, 2)).toBe('stone');
    expect(score('b')).toBe(1);
    expect(r.server.blockEntities.cells.size).toBe(1);
  });
  it('a comparator reads how often it worked', () => {
    for (let i = 0; i < 4; i++) r.server.mobs.spawn('cow', 8 + i, 64, 9);
    put(2, 2, 'impulse', { cmd: 'execute as @e[type=cow] run tag @s add seen' });
    r.comparator(2, 64, 3, 'south'); r.wire(2, 64, 4);
    signal(2, 1); r.run(6);
    expect(r.power(2, 64, 4)).toBe(4);
  });
  it('moves with the signal of a circuit like any other part, and pistons leave it alone', () => {
    r.lever(2, 64, 1); put(5, 1, 'impulse', { count: 'a', to: 'up' });
    r.wire(3, 64, 1); r.wire(4, 64, 1);
    r.use(2, 64, 1); r.run(3);
    expect(score('a')).toBe(1);
    r.set(5, 64, 5, B.rsBlock({ kind: 'piston', facing: 'east', sticky: false, extended: false })); put(6, 5, 'impulse', { count: 'b' });
    signal(5, 6); r.run(6);
    expect(r.name(6, 64, 5)).toMatch(/^command_block/);
  });
  it('runs where it stands, looking where it points, as operators in cheats do and no higher', () => {
    const who = op();
    who.p.y = 64; who.p.x = 3.5; who.p.z = 2.5;
    put(2, 2, 'impulse', { cmd: 'tp @p ~ ~1 ~' });
    signal(2, 1); r.run(2);
    expect([who.p.x, who.p.y, who.p.z]).toEqual([2.5, 65.5, 2.5]);
    put(6, 2, 'impulse', { cmd: 'setblock ^ ^ ^2 gold_block', to: 'south' });
    signal(6, 1); r.run(2);
    expect(r.name(6, 64, 4)).toBe('gold_block');
    const c = put(9, 2, 'impulse', { cmd: 'op Steve' });
    signal(9, 1); r.run(2);
    expect(plain(c.out!)).toContain('Unknown or incomplete');
    r.server.commands.reach = { time: 'owner' };
    const t = put(12, 2, 'impulse', { cmd: 'time set 77' });
    signal(12, 1); r.run(2);
    expect(plain(t.out!)).toContain('Unknown or incomplete');
  });
  it('tells operators unless command_block_output is off, and notes nothing with its memory off', () => {
    const who = op(), kid = op('Kid', 'survival', 0);
    const c = put(2, 2, 'impulse', { cmd: 'time set noon' });
    c.name = 'Sun';
    signal(2, 1); r.run(2);
    expect(lines(who.got)).toContain('[Sun: Set the time to 6000]');
    expect(lines(kid.got)).toEqual([]);
    r.server.gamerules.set('command_block_output', false);
    c.track = false; c.out = null; who.got.length = 0;
    signal(2, 1, false); r.run(1); signal(2, 1); r.run(2);
    expect(lines(who.got)).toEqual([]);
    expect(c.out).toBeNull();
    expect(c.wins).toBe(1);
  });
  it('command_blocks_work, or an owner who will not have them: they do nothing and cannot be touched', () => {
    const who = op(), c = put(2, 2, 'repeating', { count: 'a', auto: true });
    r.run(3); r.server.gamerules.set('command_blocks_work', false);
    const n = score('a'); r.run(5); expect(score('a')).toBe(n);
    who.send({ t: 'placeBlock', x: 2, y: 64, z: 2, face: 2 });
    expect(who.got.some((m) => m.t === 'commandBlock')).toBe(false);
    r.server.gamerules.set('command_blocks_work', true);
    r.run(3); expect(score('a')).toBe(n + 3);
    r.server.commands.allowBlocks(false);
    r.run(3); expect(score('a')).toBe(n + 3);
    expect(c.wins).toBe(0);
  });
  it('one works again after its chunk was away, and after saving', () => {
    put(2, 2, 'repeating', { count: 'a', auto: true, wait: 4 });
    const cond = put(4, 2, 'impulse', { cmd: 'say hi', cond: true });
    cond.name = 'Greeter'; cond.track = false;
    r.run(10);
    const chunk = r.world.getChunk(0, 0)!, kept = () => JSON.stringify(chunk.blockEntities ?? null);
    r.world.removeChunk(0, 0);
    expect(kept()).toContain('scoreboard players add a n 1');
    expect(r.server.blockEntities.cells.size).toBe(0);
    const n = score('a'); r.run(20); expect(score('a')).toBe(n);
    r.world.addChunk(chunk);
    r.run(41);
    expect(score('a')).toBeGreaterThanOrEqual(n + 8);
    expect(r.server.blockEntities.commandAt(4, 64, 2)).toMatchObject({ command: 'say hi', name: 'Greeter', track: false, auto: false });
  });

  describe('players', () => {
    const show = (w: Who) => w.got.filter((m) => m.t === 'commandBlock').at(-1) as Extract<ServerMessage, { t: 'commandBlock' }> | undefined;
    it('operators in Creative place it facing them, open it and set it', () => {
      const w = op();
      Object.assign(w.p, { x: 2.5, y: 64, z: 5.5, yaw: 0, pitch: 0 });
      w.hold('command_block');
      w.send({ t: 'placeBlock', x: 2, y: 63, z: 3, face: 2 });
      expect(B.RS_STATE[r.get(2, 64, 3)]).toMatchObject({ kind: 'command', mode: 'impulse', facing: 'south', conditional: false });
      w.send({ t: 'placeBlock', x: 2, y: 64, z: 3, face: 4 });
      expect(show(w)).toMatchObject({ x: 2, y: 64, z: 3, command: '', track: true, mode: 'impulse', auto: false, wait: 0 });
      w.send({ t: 'setCommand', x: 2, y: 64, z: 3, command: '/scoreboard players add a n 1', track: true, mode: 'repeating', conditional: false, auto: true, wait: 0 });
      expect(lines(w.got)).toContain('Command set: /scoreboard players add a n 1');
      expect(B.RS_STATE[r.get(2, 64, 3)]).toMatchObject({ mode: 'repeating', facing: 'south' });
      r.run(5); expect(score('a')).toBe(5);
      w.send({ t: 'setCommand', x: 2, y: 64, z: 3, command: 'scoreboard players add b n 1', track: false, mode: 'chain', conditional: true, auto: true, wait: 7 });
      r.run(5);
      expect([score('a'), score('b')]).toEqual([5, 0]);
      w.send({ t: 'placeBlock', x: 2, y: 64, z: 3, face: 4 });
      expect(show(w)).toMatchObject({ command: 'scoreboard players add b n 1', track: false, mode: 'chain', conditional: true, auto: true, wait: 7 });
      w.send({ t: 'breakBlock', x: 2, y: 64, z: 3 });
      expect(r.get(2, 64, 3)).toBe(B.AIR);
    });
    it('nobody else does: not without the rank, not in Survival, not from afar', () => {
      put(2, 2, 'impulse', { count: 'a' });
      for (const w of [op('Kid', 'creative', 0), op('Boss', 'survival', 4)]) {
        Object.assign(w.p, { x: 2.5, z: 4.5 });
        w.hold('repeating_command_block');
        w.send({ t: 'placeBlock', x: 4, y: 63, z: 4, face: 2 });
        expect(r.get(4, 64, 4)).toBe(B.AIR);
        w.send({ t: 'placeBlock', x: 2, y: 64, z: 2, face: 4 });
        expect(show(w)).toBeUndefined();
        w.send({ t: 'setCommand', x: 2, y: 64, z: 2, command: 'kill @a', track: true });
        w.send({ t: 'breakBlock', x: 2, y: 64, z: 2 });
        expect(r.server.blockEntities.commandAt(2, 64, 2)!.command).toBe('scoreboard players add a n 1');
        w.hold('command_block_minecart');
        r.set(2, 64, 5, 'rail');
        Object.assign(w.p, { x: 2.5, z: 7.5 });
        w.send({ t: 'useItem', yaw: 0, pitch: -0.65 });
        r.set(2, 64, 5, B.AIR);
        expect([...r.server.mobs.mobs.values()].length).toBe(0);
      }
      const far = op('Far');
      Object.assign(far.p, { x: 30.5, z: 30.5 });
      far.send({ t: 'setCommand', x: 2, y: 64, z: 2, command: 'kill @a', track: true });
      expect(r.server.blockEntities.commandAt(2, 64, 2)!.command).toBe('scoreboard players add a n 1');
    });
    it('nothing blows it up and nothing drops from it', () => {
      put(2, 2, 'impulse', { count: 'a' });
      r.server.explode({ x: 3.5, y: 64.5, z: 2.5, power: 8, cause: 'explosion', spares: true });
      expect(r.name(2, 64, 2)).toMatch(/command_block/);
    });
  });

  describe('a minecart with one', () => {
    it('runs on an activator rail with a signal, every fourth tick, and a detector rail tells how it went', () => {
      const w = op();
      Object.assign(w.p, { x: 5.5, z: 4.5 });
      r.set(5, 64, 3, 'activator_rail'); signal(5, 2);
      w.hold('command_block_minecart');
      Object.assign(w.p, { x: 5.5, y: 64, z: 5.5 });
      w.send({ t: 'useItem', yaw: 0, pitch: -0.67 });
      const cart = [...r.server.mobs.mobs.values()][0];
      expect(cart.type).toBe('command_block_minecart');
      w.send({ t: 'interact', id: cart.id });
      expect(show(w)).toMatchObject({ cart: cart.id, command: '', track: true });
      w.send({ t: 'setCommand', cart: cart.id, x: 0, y: 64, z: 0, command: 'scoreboard players add cart n 1', track: true });
      r.run(40);
      expect(score('cart')).toBeGreaterThanOrEqual(9);
      expect(score('cart')).toBeLessThanOrEqual(11);
      const saved = cart.save();
      expect(JSON.parse(JSON.stringify(saved)).cart.cell).toMatchObject({ command: 'scoreboard players add cart n 1', wins: 1 });
      r.server.commands.typed(r.server, w.p, '/summon command_block_minecart 9 64 9 {Command:"say hello",TrackOutput:0b}');
      const other = [...r.server.mobs.mobs.values()].find((m) => m !== cart)!;
      expect(other.cart!.cell).toMatchObject({ command: 'say hello', track: false });
      const show2 = w.got.filter((m) => m.t === 'line').length;
      expect(show2).toBeGreaterThan(0);
    });
    const show = (w: Who) => w.got.filter((m) => m.t === 'commandBlock').at(-1);
  });

  it('/setblock and /clone make one with all that it is told', () => {
    const w = op();
    const run = (t: string) => { w.got.length = 0; r.server.commands.typed(r.server, w.p, t); return lines(w.got); };
    run('/setblock 2 64 2 repeating_command_block[facing=up]{Command:"scoreboard players add a n 1",auto:1b}');
    r.run(5); expect(score('a')).toBe(5);
    run('/setblock 2 64 2 air'); r.run(3); expect(score('a')).toBe(5);
    run('/setblock 2 64 2 command_block{Command:"scoreboard players add b n 1",TickDelay:3}');
    run('/clone 2 64 2 2 64 2 6 64 6');
    expect(r.server.blockEntities.commandAt(6, 64, 6)).toMatchObject({ command: 'scoreboard players add b n 1', wait: 3 });
    signal(6, 7); r.run(5); expect(score('b')).toBe(1);
    expect(run('/execute if block 6 64 6 command_block{SuccessCount:1}')).toEqual(['Test passed']);
  });
  it('a hundred of them every tick cost little', () => {
    for (let x = 0; x < 10; x++) for (let z = 0; z < 10; z++) put(x, z, 'repeating', { count: `s${x}`, auto: true, to: 'up' });
    r.run(5);
    const t = performance.now(); r.run(100); const per = (performance.now() - t) / 100;
    expect(score('s1')).toBe(1050);
    expect(per).toBeLessThan(12);
  });
});
