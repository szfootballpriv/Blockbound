import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import { blockLook, blockWith, blocksCalled } from '../../src/world/props';
import { plain } from '../../src/commands/rich';
import { BANNER_PATTERNS, CLOTH_H, CLOTH_W, loomChoices } from '../../src/inventory/bannerPatterns';
import { copyStack, sameItem, sanitize } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import { EGG_TYPES } from '../../src/mobs/defs';
import type { ServerMessage } from '../../src/game/protocol';

const STICK = S('debug_stick');
function rig() {
  const f = field(), at = [0, 64, 6] as const;
  f.a.p.gameMode = 'creative'; f.a.p.rank = 4; f.a.p.z = 8.5;
  f.a.hold({ ...STICK });
  const said = (): string => { const m = f.a.msgs.filter((m): m is Extract<ServerMessage, { t: 'title' }> => m.t === 'title').at(-1); return m && 'text' in m ? plain(m.text) : ''; };
  return { f, at, put: (name: string, props = {}) => f.world.setBlock(...at, blockWith(name, props)!), props: () => blockLook(f.world.getBlock(...at)).props, said,
    hit: () => f.a.send({ t: 'breakBlock', x: at[0], y: at[1], z: at[2] }), use: () => f.a.send({ t: 'placeBlock', x: at[0], y: at[1], z: at[2], face: 4, height: 0.5 }) };
}

describe('a debug stick', () => {
  it('chooses a state with a blow and turns it with a click, backwards when sneaking', () => {
    const r = rig();
    r.put('oak_stairs', { facing: 'north', half: 'bottom' });
    r.use();
    expect([r.said(), r.props().facing]).toEqual(['"facing" to south', 'south']);
    r.use(); r.use(); r.use();
    expect(r.props().facing).toBe('north');
    r.hit();
    expect([r.said(), r.f.world.getBlock(...r.at)]).toEqual(['selected "facing" (north)', blockWith('oak_stairs', { facing: 'north', half: 'bottom' })]);
    r.hit();
    expect(r.said()).toBe('selected "half" (bottom)');
    r.use();
    expect([r.said(), r.props().half, r.props().facing]).toEqual(['"half" to top', 'top', 'north']);
    r.f.a.p.sneaking = true;
    r.hit();
    expect(r.said()).toBe('selected "facing" (north)');
    r.use();
    expect(r.props().facing).toBe('east');
    // What it chose it remembers, block by block.
    expect(r.f.a.held()!.stick).toEqual({ oak_stairs: 'facing' });
  });
  it('leaves what stands around alone, and a torch hanging in the air if need be', () => {
    const r = rig();
    r.f.world.setBlock(0, 64, 5, blockWith('stone', {})!);
    r.put('wall_torch', { facing: 'south' });
    for (let i = 0; i < 2; i++) r.use();
    r.f.run(3);
    expect(blockLook(r.f.world.getBlock(...r.at))).toEqual({ name: 'wall_torch', props: { facing: 'east' } });
    r.put('redstone_lamp', { lit: 'false' });
    r.use(); r.f.run(6);
    expect(r.props().lit).toBe('true');
  });
  it('says so where there is nothing to turn, and does nothing for those who may not', () => {
    const r = rig();
    r.put('stone');
    r.use();
    expect(r.said()).toBe('minecraft:stone has no properties');
    r.put('oak_log', { axis: 'y' });
    r.f.a.p.rank = 0; r.use(); r.hit();
    expect([r.props().axis, r.said()]).toEqual(['y', 'minecraft:stone has no properties']);
    r.f.a.p.rank = 4; r.f.a.p.gameMode = 'survival'; r.use(); r.hit();
    expect(r.props().axis).toBe('y');
  });
  it('reaches every state of every kind of block it is tried on', () => {
    const r = rig();
    for (const name of ['oak_fence_gate', 'repeater', 'crafter', 'campfire', 'wheat', 'oak_trapdoor', 'beehive', 'candle', 'powder_snow_cauldron', 'chiseled_bookshelf', 'lightning_rod']) {
      const all = blocksCalled(name), seen = new Set<number>();
      r.f.world.setBlock(...r.at, all[0]);
      r.f.a.hold({ ...STICK });
      const keys = Object.keys(blockLook(all[0]).props).sort();
      r.f.a.p.sneaking = true;
      const walk = (i: number): void => {
        if (i === keys.length) { seen.add(r.f.world.getBlock(...r.at)); return; }
        const start = blockLook(r.f.world.getBlock(...r.at)).props[keys[i]];
        do { walk(i + 1); r.f.a.held()!.stick = { [name]: keys[i] }; r.use(); } while (blockLook(r.f.world.getBlock(...r.at)).props[keys[i]] !== start);
      };
      walk(0);
      expect([name, seen.size]).toEqual([name, all.length]);
    }
  }, 20_000);
  it('is kept with what it remembers', () => {
    const a = { ...STICK, stick: { oak_log: 'axis', bad: 7 as never } };
    expect(sanitize(a)).toEqual({ ...STICK, stick: { oak_log: 'axis' } });
    expect(copyStack(a).stick).toBe(a.stick);
    expect(sameItem(a, STICK)).toBe(false);
  });
});

describe('the last patterns and eggs', () => {
  it('there is a pattern for every sheet, and each covers a fair part of the cloth', () => {
    for (const id of ['creeper', 'globe', 'mojang']) {
      expect(loomChoices(`blockbound:${id}_banner_pattern`).map((p) => p.id)).toEqual([id]);
      const p = BANNER_PATTERNS.find((o) => o.id === id)!;
      let n = 0;
      for (let y = 0; y < CLOTH_H; y++) for (let x = 0; x < CLOTH_W; x++) n += p.mask(x, y);
      expect(n).toBeGreaterThan(50); expect(n).toBeLessThan(260);
    }
    // (43 of Java's, and the plain cloth is none.)
    expect(BANNER_PATTERNS.length).toBe(42);
  });
  it('a dragon comes out of an egg', () => {
    const r = rig();
    expect(EGG_TYPES).toContain('ender_dragon');
    expect(getItem('blockbound:ender_dragon_spawn_egg')!.displayName).toBe('Ender Dragon Spawn Egg');
    r.f.a.hold(S('ender_dragon_spawn_egg'));
    r.f.a.send({ t: 'placeBlock', x: 0, y: 63, z: 6, face: 2, height: 1 });
    expect([...r.f.server.mobs.mobs.values()].map((m) => m.type)).toEqual(['ender_dragon']);
    r.f.run(60);
    expect([...r.f.server.mobs.mobs.values()].map((m) => m.type)).toEqual(['ender_dragon']);
  });
});
