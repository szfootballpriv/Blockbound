import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { blockLook, blockNames, blockText, blockWith, defaultBlock, propertiesOf } from '../../src/world/props';

describe('blocks by the names Java knows them by', () => {
  it('no two blocks are the same, but for wires laid as a dot and brewing by water', () => {
    const seen = new Map<string, string[]>();
    for (const b of B.BLOCKS) { const k = blockText(b.id), a = seen.get(k) ?? []; a.push(b.name.slice(11)); seen.set(k, a); }
    const twice = [...seen].filter(([, v]) => v.length > 1);
    expect(twice.map(([k, v]) => `${k}: ${v.join(' ')}`)).toEqual(twice.filter(([k]) => k.startsWith('redstone_wire')).map(([k, v]) => `${k}: ${v.join(' ')}`));
  });
  it('every state is found again by its own properties', () => {
    for (const b of B.BLOCKS) { const { name, props } = blockLook(b.id); if (name === 'moving_piston') continue; const id = blockWith(name, props)!; expect(blockText(id), b.name).toBe(blockText(b.id)); }
  });
  it('their usual states are vanilla\'s', () => {
    const text = (n: string) => blockText(defaultBlock(n)!);
    expect(text('oak_stairs')).toBe('oak_stairs[facing=north,half=bottom]');
    expect(text('oak_slab')).toBe('oak_slab[type=bottom]');
    expect(text('redstone_torch')).toBe('redstone_torch[lit=true]');
    expect(text('repeater')).toBe('repeater[facing=north,delay=1,locked=false,powered=false]');
    expect(text('hopper')).toBe('hopper[facing=down,enabled=true]');
    expect(text('chest')).toBe('chest[facing=north,type=single]');
    expect(text('oak_door')).toBe('oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]');
    expect(text('furnace')).toBe('furnace[facing=north,lit=false]');
    expect(text('command_block')).toBe('command_block[facing=north,conditional=false]');
    expect(text('water')).toBe('water[level=0]');
    expect(text('oak_log')).toBe('oak_log[axis=y]');
    expect(text('dispenser')).toBe('dispenser[facing=north,triggered=false]');
    expect(B.BLOCKS[blockWith('oak_stairs', { half: 'top', facing: 'east' })!].name).toBe('blockbound:oak_stairs_east_top');
    expect(blockWith('oak_stairs', { half: 'middle' })).toBeUndefined();
    expect(propertiesOf('repeater').get('delay')).toEqual(['1', '2', '3', '4']);
    expect([...blockNames()]).toContain('polished_blackstone_brick_wall');
  });
});
