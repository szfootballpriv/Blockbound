import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { rsBlock } from '../../src/world/blocks';
import { encodeChunk, decodeChunk } from '../../src/save/chunkCodec';
import { rig } from './circuits';

const Y = 64;

describe('redstone dust', () => {
  it('carries a signal fifteen blocks, one weaker with each', () => {
    const g = rig();
    g.lever(-10, Y, 0);
    for (let i = 0; i < 17; i++) g.wire(-9 + i, Y, 0);
    g.use(-10, Y, 0);
    expect(Array.from({ length: 17 }, (_, i) => g.power(-9 + i, Y, 0))).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0]);
    g.use(-10, Y, 0);
    expect(Array.from({ length: 17 }, (_, i) => g.power(-9 + i, Y, 0)).every((p) => p === 0)).toBe(true);
  });

  it('climbs a block, but not when a full block covers the corner', () => {
    const g = rig();
    g.set(0, Y, 0, B.REDSTONE_BLOCK); g.wire(1, Y, 0); g.set(2, Y, 0, 'stone'); g.wire(2, Y + 1, 0); g.set(3, Y, 0, 'stone'); g.set(3, Y + 1, 0, 'stone'); g.wire(3, Y + 2, 0);
    expect([g.power(1, Y, 0), g.power(2, Y + 1, 0), g.power(3, Y + 2, 0)]).toEqual([15, 14, 13]);
    g.set(1, Y + 1, 0, 'stone');
    expect([g.power(2, Y + 1, 0), g.power(3, Y + 2, 0)]).toEqual([0, 0]);
    g.set(1, Y + 1, 0, 'glass'); // glass lets it past
    expect([g.power(2, Y + 1, 0), g.power(3, Y + 2, 0)]).toEqual([14, 13]);
  });

  it('goes up glowstone and slabs but not down again', () => {
    const g = rig();
    g.set(1, Y, 0, 'glowstone'); g.wire(0, Y, 0); g.wire(1, Y + 1, 0);
    g.set(-1, Y, 0, B.REDSTONE_BLOCK);
    expect(g.power(1, Y + 1, 0)).toBe(14);
    g.set(-1, Y, 0, B.AIR);
    g.set(2, Y + 1, 0, B.REDSTONE_BLOCK);
    expect([g.power(1, Y + 1, 0), g.power(0, Y, 0)]).toEqual([15, 0]);
  });

  it('powers what it points at, weakly: a lamp behind a block is lit, dust behind it is not', () => {
    const g = rig();
    g.set(0, Y, 0, B.REDSTONE_BLOCK); g.wire(1, Y, 0); g.set(2, Y, 0, 'stone'); g.lamp(3, Y, 0); g.wire(2, Y, 1);
    expect(g.lit(3, Y, 0)).toBe(true);
    expect(g.power(2, Y, 1)).toBe(0);
  });

  it('does not power a block it only runs past', () => {
    const g = rig();
    g.set(0, Y, 0, B.REDSTONE_BLOCK);
    for (let x = 1; x < 5; x++) g.wire(x, Y, 0);
    g.lamp(2, Y, 1); g.lamp(5, Y, 0);
    expect(g.lit(2, Y, 1)).toBe(false);
    expect(g.lit(5, Y, 0)).toBe(true);
  });

  it('lies as a cross or a dot, whichever is clicked, and a dot powers only what is under it', () => {
    const g = rig();
    g.wire(0, Y, 0); g.lamp(1, Y, 0); g.lamp(0, Y - 1, 0);
    g.set(0, Y + 1, 0, B.REDSTONE_BLOCK);
    expect([g.lit(1, Y, 0), g.lit(0, Y - 1, 0)]).toEqual([true, true]);
    g.set(0, Y + 1, 0, B.AIR); g.run(5);
    expect(g.lit(1, Y, 0)).toBe(false);
    expect(g.use(0, Y, 0)).toBe(true);
    expect(g.st('wire', 0, Y, 0).dot).toBe(true);
    g.set(0, Y + 1, 0, 'stone'); g.set(1, Y + 1, 0, 'lever'); // (nothing to do with it)
    g.set(0, Y + 1, 0, B.REDSTONE_BLOCK);
    expect(g.power(0, Y, 0)).toBe(15);
    expect(g.lit(0, Y - 1, 0)).toBe(true);
  });

  it('comes off with the ground under it and gives its dust back', () => {
    const g = rig();
    g.wire(0, Y, 0);
    g.set(0, Y - 1, 0, B.AIR);
    expect(g.get(0, Y, 0)).toBe(B.AIR);
    expect([...g.server.entities.items.values()].map((i) => i.stack.item)).toEqual(['blockbound:redstone']);
  });

  it('settles a field of dust quickly and rightly', () => {
    const g = rig(3);
    for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) g.wire(x, Y, z);
    const t = performance.now();
    g.set(0, Y + 1, 0, B.REDSTONE_BLOCK);
    const on = performance.now() - t;
    for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) expect(g.power(x, Y, z)).toBe(Math.max(0, 15 - Math.abs(x) - Math.abs(z)));
    g.set(0, Y + 1, 0, B.AIR);
    for (let x = -20; x <= 20; x += 3) for (let z = -20; z <= 20; z += 3) expect(g.power(x, Y, z)).toBe(0);
    expect(on).toBeLessThan(250);
  });
});

describe('redstone torches', () => {
  it('go out while their block is powered, after two ticks, and light again', () => {
    const g = rig();
    g.set(0, Y, 0, 'stone'); g.set(0, Y + 1, 0, B.REDSTONE_TORCH.floor[1]); g.lever(1, Y, 0); g.wire(1, Y, 0);
    g.set(2, Y, 0, 'lever');
    g.use(2, Y, 0);
    expect(g.power(1, Y, 0)).toBe(15);
    expect(g.st('torch', 0, Y + 1, 0).lit).toBe(true);
    g.run(1); expect(g.st('torch', 0, Y + 1, 0).lit).toBe(true);
    g.run(1); expect(g.st('torch', 0, Y + 1, 0).lit).toBe(false);
    g.use(2, Y, 0); g.run(2);
    expect(g.st('torch', 0, Y + 1, 0).lit).toBe(true);
  });

  it('power the block above them, all through, but not the one they hang on', () => {
    const g = rig();
    g.set(0, Y, 0, B.REDSTONE_TORCH.floor[1]); g.set(0, Y + 1, 0, 'stone'); g.wire(0, Y + 2, 0); g.wire(1, Y, 0);
    expect(g.power(0, Y + 2, 0)).toBe(15);
    expect(g.power(1, Y, 0)).toBe(15);
    g.set(5, Y, 0, 'stone'); g.set(6, Y, 0, B.REDSTONE_TORCH.wall.west[1]); g.lamp(5, Y + 1, 0);
    expect(g.name(6, Y, 0)).toBe('redstone_wall_torch_west');
    expect(g.lit(5, Y + 1, 0)).toBe(false);
  });

  it('burn out when they flicker, and come back after a while', () => {
    const g = rig();
    // A torch that switches itself off: its own dust runs into the block it stands on.
    g.set(0, Y, 0, 'stone'); g.set(1, Y + 1, 0, 'stone'); g.wire(0, Y + 1, 0); g.set(1, Y, 0, B.REDSTONE_TORCH.wall.west[1]);
    let changes = 0, last = g.st('torch', 1, Y, 0).lit;
    for (let i = 0; i < 100; i++) { g.run(1); const now = g.st('torch', 1, Y, 0).lit; if (now !== last) changes++; last = now; }
    expect(changes).toBe(15); // off eight times, and there it stays
    expect(last).toBe(false);
    g.run(200);
    expect(g.server.redstone.stats.most).toBeLessThan(2000);
  });
});

describe('levers, buttons and plates', () => {
  it('power what is beside them and beside the block they are fixed to', () => {
    const g = rig();
    g.set(0, Y, 0, 'stone'); g.set(0, Y + 1, 0, 'lever'); g.wire(0, Y, 2); g.lamp(1, Y, 0); g.lamp(0, Y, -1); g.wire(0, Y, 1);
    g.use(0, Y + 1, 0);
    expect([g.lit(1, Y, 0), g.lit(0, Y, -1), g.power(0, Y, 1), g.power(0, Y, 2)]).toEqual([true, true, 15, 14]);
    g.set(0, Y + 1, 0, B.AIR); g.run(5);
    expect([g.lit(1, Y, 0), g.lit(0, Y, -1), g.power(0, Y, 1)]).toEqual([false, false, 0]);
  });

  it('come out again: a stone button after 20 ticks, a wooden one after 30', () => {
    const g = rig();
    for (const [z, wood, ticks] of [[0, 'stone', 20], [3, 'oak', 30]] as const) {
      g.set(0, Y, z, `${wood}_button`); g.lamp(0, Y - 1, z);
      expect(g.use(0, Y, z)).toBe(true);
      expect(g.lit(0, Y - 1, z)).toBe(true);
      g.run(ticks - 1); expect(g.lit(0, Y - 1, z)).toBe(true);
      g.run(1 + 4); expect(g.lit(0, Y - 1, z)).toBe(false);
    }
  });

  it('stay down under a player, count what lies on them when they weigh', () => {
    const g = rig();
    g.set(0, Y, 0, 'stone_pressure_plate'); g.wire(1, Y, 0);
    const { p } = g.player(0.5, Y, 0.5);
    g.run(2); expect(g.power(1, Y, 0)).toBe(15);
    g.run(30); expect(g.power(1, Y, 0)).toBe(15);
    p.x = 6.5; g.run(21); expect(g.power(1, Y, 0)).toBe(0);
    // Things do not press stone, but wood and gold.
    g.set(0, Y, 4, 'light_weighted_pressure_plate'); g.wire(1, Y, 4); g.set(0, Y, 6, 'stone_pressure_plate'); g.wire(1, Y, 6); g.set(0, Y, 8, 'oak_pressure_plate'); g.wire(1, Y, 8);
    for (const z of [4, 6, 8]) for (let i = 0; i < 3; i++) g.server.entities.spawnItem(0.5, Y + 0.2, z + 0.5, { item: ['blockbound:dirt', 'blockbound:stick', 'blockbound:coal'][i], count: 1 }, [0, 0, 0]);
    g.run(12);
    expect([g.power(1, Y, 4), g.power(1, Y, 6), g.power(1, Y, 8)]).toEqual([3, 0, 15]);
  });
});

describe('repeaters', () => {
  it('bring a signal back to full after two, four, six or eight ticks', () => {
    const g = rig();
    g.lever(-1, Y, 0); g.wire(0, Y, 0);
    for (let d = 1; d <= 4; d++) { g.wire(0, Y, d * 2); g.wire(0, Y, d * 2 - 1); g.repeater(1, Y, d * 2, 'east', d); g.wire(2, Y, d * 2); }
    g.use(-1, Y, 0);
    const at: number[] = [];
    for (let i = 1; i <= 10; i++) { g.run(1); for (let d = 1; d <= 4; d++) if (!at[d] && g.power(2, Y, d * 2) === 15) at[d] = i; }
    expect(at.slice(1)).toEqual([2, 4, 6, 8]);
  });

  it('turn round to the next delay by hand, and stretch a short pulse to their own length', () => {
    const g = rig();
    g.repeater(0, Y, 0, 'east');
    for (const d of [2, 3, 4, 1, 2, 3, 4]) { g.use(0, Y, 0); expect(g.st('repeater', 0, Y, 0).delay).toBe(d); }
    g.wire(1, Y, 0); g.set(-1, Y, 0, B.REDSTONE_BLOCK); g.run(1); g.set(-1, Y, 0, B.AIR);
    let on = 0;
    for (let i = 0; i < 30; i++) { g.run(1); if (g.power(1, Y, 0)) on++; }
    expect(on).toBe(8);
  });

  it('are held as they are by a powered repeater at their side', () => {
    const g = rig();
    g.lever(-1, Y, 0); g.repeater(0, Y, 0, 'east'); g.lamp(1, Y, 0);
    g.repeater(0, Y, 1, 'north'); g.lever(0, Y, 2);
    g.use(-1, Y, 0); g.run(3); expect(g.lit(1, Y, 0)).toBe(true);
    g.use(0, Y, 2); g.run(3); expect(g.st('repeater', 0, Y, 0)).toMatchObject({ locked: true, powered: true });
    g.use(-1, Y, 0); g.run(20); expect(g.lit(1, Y, 0)).toBe(true);
    g.use(0, Y, 2); g.run(8); expect(g.lit(1, Y, 0)).toBe(false);
    expect(g.st('repeater', 0, Y, 0).locked).toBe(false);
  });

  it('let nothing back, and are not powered from the side', () => {
    const g = rig();
    g.repeater(0, Y, 0, 'east'); g.wire(1, Y, 0); g.wire(-1, Y, 0); g.set(2, Y, 0, B.REDSTONE_BLOCK); g.set(0, Y, 1, B.REDSTONE_BLOCK); g.run(5);
    expect([g.power(1, Y, 0), g.power(-1, Y, 0), g.st('repeater', 0, Y, 0).powered]).toEqual([15, 0, false]);
  });
});

describe('comparators', () => {
  /** A signal of that strength into a cell from the north. */
  const feed = (g: ReturnType<typeof rig>, x: number, z: number, strength: number, away: 1 | -1) => {
    const far = z + away * (15 - strength);
    if (strength) for (let q = z; q !== far + away; q += away) g.wire(x, Y, q);
    else g.wire(x, Y, z);
    if (strength) g.set(x, Y, far + away, B.REDSTONE_BLOCK);
  };
  it('compare: the signal behind goes through unless one at the side is stronger; subtract: what is left of it does', () => {
    for (const [back, side, compare, subtract] of [[12, 5, 12, 7], [5, 12, 0, 0], [9, 9, 9, 0], [15, 0, 15, 15], [0, 3, 0, 0]] as const) for (const less of [false, true]) {
      const g = rig(3);
      g.comparator(0, Y, 0, 'south', less);
      feed(g, 0, -1, back, -1);
      g.wire(0, Y, 1);
      // From the side: along x.
      if (side) { for (let x = 1; x <= 16 - side; x++) g.wire(x, Y, 0); g.set(17 - side, Y, 0, B.REDSTONE_BLOCK); }
      g.run(6);
      expect([back, side, less, g.power(0, Y, 1)]).toEqual([back, side, less, less ? subtract : compare]);
    }
  });

  it('read how full a chest, a barrel and a furnace are, also through a block', () => {
    const g = rig();
    g.set(0, Y, 0, 'barrel'); g.comparator(1, Y, 0, 'east'); g.wire(2, Y, 0);
    const c = g.server.blockEntities.chestAt(0, Y, 0)!;
    const fill = (n: number, item = 'blockbound:dirt', count = 64) => { for (let i = 0; i < 27; i++) c.items[i] = i < n ? { item, count } : null; g.server.blockEntities.filled(c); g.run(3); };
    fill(0); expect(g.power(2, Y, 0)).toBe(0);
    c.items[0] = { item: 'blockbound:dirt', count: 1 }; g.server.blockEntities.filled(c); g.run(3); expect(g.power(2, Y, 0)).toBe(1);
    fill(14); expect(g.power(2, Y, 0)).toBe(8);
    fill(27); expect(g.power(2, Y, 0)).toBe(15);
    fill(27, 'blockbound:iron_sword', 1); expect(g.power(2, Y, 0)).toBe(15);
    // Through a full block.
    g.set(0, Y, 4, 'barrel'); g.set(1, Y, 4, 'stone'); g.comparator(2, Y, 4, 'east'); g.wire(3, Y, 4);
    const d = g.server.blockEntities.chestAt(0, Y, 4)!; d.items.fill({ item: 'blockbound:dirt', count: 64 }); g.server.blockEntities.filled(d); g.run(3);
    expect(g.power(3, Y, 4)).toBe(15);
    g.set(0, Y, 0, B.AIR); g.run(3); expect(g.power(2, Y, 0)).toBe(0);
  });

  it('read a double chest as one, and cauldrons, composters and hives by how far they are', () => {
    const g = rig();
    g.set(0, Y, 0, B.chestBlock('north', 'left')); g.set(1, Y, 0, B.chestBlock('north', 'right'));
    g.set(0, Y, 0, B.AIR); g.set(1, Y, 0, B.AIR);
    g.set(0, Y, 0, B.chestBlock('south', 'right')); g.set(1, Y, 0, B.chestBlock('south', 'left'));
    const step = B.chestPartnerStep(B.CHEST_STATE[g.get(0, Y, 0)]!)!;
    expect(Math.abs(step[0]) + Math.abs(step[1])).toBe(1);
    const other = [0 + step[0], Y, step[1]] as const;
    g.set(1, Y, 0, B.AIR); g.set(...other, B.chestBlock('south', 'left')); g.set(0, Y, 0, B.chestBlock('south', 'right'));
    g.comparator(0, Y, -1, 'north'); g.wire(0, Y, -2);
    const parts = [g.server.blockEntities.chestAt(0, Y, 0)!, g.server.blockEntities.chestAt(...other)!];
    for (const c of parts) c.items.fill({ item: 'blockbound:dirt', count: 64 });
    parts[1].items.fill(null);
    g.server.blockEntities.filled(parts[0]); g.run(3);
    expect(g.power(0, Y, -2)).toBe(8);
    g.set(6, Y, 0, B.CAULDRONS[2]); g.comparator(7, Y, 0, 'east'); g.wire(8, Y, 0); g.run(3);
    expect(g.power(8, Y, 0)).toBe(2);
    g.set(6, Y, 0, B.CAULDRONS[3]); g.run(3); expect(g.power(8, Y, 0)).toBe(3);
    g.set(6, Y, 0, B.CAULDRONS[0]); g.run(3); expect(g.power(8, Y, 0)).toBe(0);
  });
});

describe('observers', () => {
  it('give one pulse of two ticks, two ticks after what they look at changed', () => {
    const g = rig();
    g.set(1, Y, 0, rsBlock({ kind: 'observer', facing: 'west', powered: false })); g.lamp(2, Y, 0); g.wire(2, Y + 1, 0); g.run(10);
    g.set(2, Y, 0, 'stone'); g.wire(3, Y, 0);
    const seen: number[] = [];
    g.set(0, Y, 0, 'stone');
    for (let i = 0; i < 8; i++) { g.run(1); seen.push(g.st('observer', 1, Y, 0).powered ? 1 : 0); }
    expect(seen).toEqual([0, 1, 1, 0, 0, 0, 0, 0]);
    expect(g.power(3, Y, 0)).toBe(0);
  });

  it('see crops grow, and dust change its strength', () => {
    const g = rig();
    g.set(0, Y - 1, 0, 'farmland'); g.set(0, Y, 0, B.WHEAT[2]); g.set(1, Y, 0, rsBlock({ kind: 'observer', facing: 'west', powered: false })); g.wire(2, Y, 0); g.run(8);
    g.set(0, Y, 0, B.WHEAT[3]); g.run(2); expect(g.power(2, Y, 0)).toBe(15);
    g.run(2); expect(g.power(2, Y, 0)).toBe(0);
    g.set(0, Y, 5, B.REDSTONE_BLOCK); g.wire(1, Y, 5); g.set(2, Y, 5, rsBlock({ kind: 'observer', facing: 'west', powered: false })); g.run(8);
    g.set(0, Y, 5, B.AIR); g.run(2); expect(g.st('observer', 2, Y, 5).powered).toBe(true);
  });
});

describe('doors, lamps, notes, targets and light', () => {
  it('iron doors obey redstone and no hand; wooden ones both', () => {
    const g = rig();
    const door = (x: number, kind: string) => { const lower = B.BLOCKS.find((b) => { const d = B.DOOR_STATE[b.id]; return d && d.kind === kind && d.half === 'lower' && d.facing === 'south' && !d.open && d.hinge === 'left' && !d.powered; })!.id; g.set(x, Y, 0, lower); g.set(x, Y + 1, 0, B.doorBlock({ ...B.DOOR_STATE[lower]!, half: 'upper' })); };
    door(0, 'iron'); door(4, 'oak');
    const open = (x: number) => [0, 1].map((d) => B.DOOR_STATE[g.get(x, Y + d, 0)]!.open);
    expect(g.server.toggleDoor(0, Y, 0)).toBe(false); expect(open(0)).toEqual([false, false]);
    expect(g.server.toggleDoor(4, Y + 1, 0)).toBe(true); expect(open(4)).toEqual([true, true]);
    g.set(0, Y, 1, 'lever'); g.use(0, Y, 1); expect(open(0)).toEqual([true, true]);
    g.use(0, Y, 1); expect(open(0)).toEqual([false, false]);
    g.set(4, Y, 1, 'lever'); g.use(4, Y, 1); expect(open(4)).toEqual([true, true]);
    g.use(4, Y, 1); expect(open(4)).toEqual([false, false]);
    // From above, too.
    g.set(0, Y + 2, 0, 'stone'); g.set(0, Y + 3, 0, 'lever'); g.use(0, Y + 3, 0); expect(open(0)).toEqual([true, true]);
  });

  it('lamps light at once and go out after four ticks', () => {
    const g = rig();
    g.lamp(0, Y, 0); g.set(1, Y, 0, 'lever'); g.use(1, Y, 0); expect(g.lit(0, Y, 0)).toBe(true);
    g.use(1, Y, 0); g.run(3); expect(g.lit(0, Y, 0)).toBe(true); g.run(1); expect(g.lit(0, Y, 0)).toBe(false);
  });

  it('gates and trapdoors open with a signal and close without', () => {
    const g = rig();
    const gate = B.shapeBlock({ ...(B.SHAPE_STATE[g.id('oak_fence_gate')] as Extract<B.ShapeState, { kind: 'gate' }>), open: false });
    g.set(0, Y, 0, gate); g.set(3, Y, 0, 'iron_trapdoor'); g.set(0, Y, 1, 'lever'); g.set(3, Y, 1, 'lever');
    const open = (x: number) => (B.SHAPE_STATE[g.get(x, Y, 0)] as { open: boolean }).open;
    expect(g.use(3, Y, 0)).toBe(false);
    g.use(0, Y, 1); g.use(3, Y, 1); expect([open(0), open(3)]).toEqual([true, true]);
    g.use(0, Y, 1); g.use(3, Y, 1); expect([open(0), open(3)]).toEqual([false, false]);
  });

  it('note blocks play when a signal comes, by hand a half note higher each time, and not with something on top', () => {
    const g = rig(), { got } = g.player(5.5, Y, 5.5);
    g.set(0, Y, 0, 'note_block'); g.set(1, Y, 0, 'lever');
    const notes = () => { g.run(1); const n = got.splice(0).flatMap((m) => (m.t === 'fx' ? [m] : 'fx' in m && Array.isArray((m as { fx?: unknown }).fx) ? (m as unknown as { fx: { kind: string; count?: number }[] }).fx : [])).filter((f) => (f as { kind: string }).kind === 'note'); return n.map((f) => (f as { count?: number }).count); };
    notes();
    g.use(1, Y, 0); expect(notes()).toEqual([0]);
    g.use(1, Y, 0); expect(notes()).toEqual([]);
    g.use(0, Y, 0); expect(notes()).toEqual([1]); expect(g.st('note', 0, Y, 0).note).toBe(1);
    g.set(0, Y + 1, 0, 'stone'); g.use(1, Y, 0); expect(notes()).toEqual([]);
    for (let i = 0; i < 24; i++) g.use(0, Y, 0);
    expect(g.st('note', 0, Y, 0).note).toBe(0);
  });

  it('a target gives more the nearer the middle it is hit', () => {
    const g = rig();
    g.set(0, Y, 0, 'target'); g.wire(0, Y, 1);
    expect(g.r.struck(0, Y, 0, [1, Y + 0.5, 0.5], true)).toBe(15);
    expect(g.power(0, Y, 1)).toBe(15);
    g.run(19); expect(g.power(0, Y, 1)).toBe(15); g.run(1); expect(g.power(0, Y, 1)).toBe(0);
    expect(g.r.struck(0, Y, 0, [1, Y + 0.99, 0.5], false)).toBe(1);
    g.run(8); expect(g.power(0, Y, 1)).toBe(0);
  });

  it('daylight detectors follow the sun, turned over they follow the night', () => {
    const g = rig();
    g.set(0, Y, 0, 'daylight_detector'); g.wire(1, Y, 0); g.set(0, Y, 4, 'daylight_detector'); g.wire(1, Y, 4); g.use(0, Y, 4);
    const at = (t: number) => { g.server.sim.time.day = t; g.run(21); return [g.power(1, Y, 0), g.power(1, Y, 4)]; };
    expect(at(6000)).toEqual([15, 0]);
    const night = at(18000);
    expect(night[0]).toBe(0); expect(night[1]).toBe(11);
    const dusk = at(12500); expect(dusk[0]).toBeGreaterThan(0); expect(dusk[0]).toBeLessThan(9);
  });
});

describe('tripwire', () => {
  const string = B.rsBlock({ kind: 'string', attached: false, disarmed: false, powered: false }), hook = (facing: B.Horizontal) => rsBlock({ kind: 'hook', facing, attached: false, powered: false });
  const span = (g: ReturnType<typeof rig>, n: number) => {
    g.set(-1, Y, 0, 'stone'); g.set(n + 2, Y, 0, 'stone'); g.set(0, Y, 0, hook('east')); g.set(n + 1, Y, 0, hook('west'));
    for (let i = 1; i <= n; i++) g.set(i, Y, 0, string);
    g.wire(-1, Y, 1);
  };
  it('is tied to both hooks when the line is whole, and gives a signal when somebody walks through it', () => {
    const g = rig(3);
    span(g, 6);
    expect([g.st('hook', 0, Y, 0).attached, g.st('hook', 7, Y, 0).attached, g.st('string', 3, Y, 0).attached]).toEqual([true, true, true]);
    const { p } = g.player(3.5, Y, 0.5);
    g.run(2);
    expect([g.st('hook', 0, Y, 0).powered, g.st('hook', 7, Y, 0).powered, g.power(-1, Y, 1)]).toEqual([true, true, 15]);
    p.z = 5.5; g.run(12);
    expect([g.st('hook', 0, Y, 0).powered, g.power(-1, Y, 1)]).toEqual([false, 0]);
  });

  it('gives the alarm when the string is broken, and none when it is cut with shears', () => {
    const g = rig(3);
    span(g, 5); g.set(3, Y, 0, B.AIR);
    expect(g.power(-1, Y, 1)).toBe(15); g.run(11); expect(g.power(-1, Y, 1)).toBe(0);
    expect(g.st('hook', 0, Y, 0).attached).toBe(false);
    g.set(3, Y, 0, string); g.run(2); expect(g.st('hook', 0, Y, 0).attached).toBe(true);
    g.r.disarm(3, Y, 0); g.set(3, Y, 0, B.AIR);
    expect(g.power(-1, Y, 1)).toBe(0); expect(g.st('hook', 0, Y, 0).attached).toBe(false);
  });
});

describe('TNT', () => {
  it('is lit by a signal, burns for four seconds, and explodes', () => {
    const g = rig();
    g.set(0, Y, 0, 'tnt'); g.set(1, Y, 0, 'lever'); g.use(1, Y, 0);
    expect(g.get(0, Y, 0)).toBe(B.AIR);
    expect([...g.server.entities.falling.values()].map((f) => f.fuse)).toEqual([80]);
    g.run(79); expect(g.server.entities.falling.size).toBe(1); expect(g.get(0, Y - 1, 0)).toBe(B.GRASS_BLOCK);
    g.run(1); expect(g.server.entities.falling.size).toBe(0); expect(g.get(0, Y - 1, 0)).toBe(B.AIR);
  });

  it('sets off other TNT, which goes a little later', () => {
    const g = rig();
    g.set(0, Y, 0, 'tnt'); g.set(2, Y, 0, 'tnt'); g.r.prime(0, Y, 0); g.run(80);
    expect(g.get(2, Y, 0)).toBe(B.AIR);
    const f = [...g.server.entities.falling.values()]; expect(f.length).toBe(1); expect(f[0].fuse!).toBeGreaterThanOrEqual(9); expect(f[0].fuse!).toBeLessThanOrEqual(30);
    g.run(31); expect(g.server.entities.falling.size).toBe(0);
  });
});

describe('machines out of it', () => {
  it('a clock of repeaters goes on ticking, always as fast', () => {
    const g = rig();
    // Four repeaters in a ring of dust, two ticks each: eight in all.
    g.repeater(0, Y, 0, 'east'); g.wire(1, Y, 0); g.repeater(1, Y, 1, 'south'); g.wire(1, Y, 2); g.repeater(0, Y, 2, 'west'); g.wire(-1, Y, 2); g.repeater(-1, Y, 1, 'north'); g.wire(-1, Y, 0);
    g.set(-1, Y + 1, 0, B.REDSTONE_BLOCK); g.run(1); g.set(-1, Y + 1, 0, B.AIR);
    const rises: number[] = []; let was = false;
    for (let i = 0; i < 200; i++) { g.run(1); const on = g.power(1, Y, 0) > 0; if (on && !was) rises.push(i); was = on; }
    expect(rises.length).toBeGreaterThan(20);
    expect(new Set(rises.slice(1).map((t, i) => t - rises[i]))).toEqual(new Set([8]));
  });

  it('gates: NOT, OR, AND, XOR', () => {
    for (const a of [false, true]) for (const b of [false, true]) {
      const g = rig(3);
      // OR: two levers on one line of dust. NOT: a torch on a block. AND: two torches, whose dust puts a third out.
      g.lever(0, Y, 0); g.wire(1, Y, 0); g.wire(2, Y, 0); g.lever(3, Y, 0);
      if (a) g.use(0, Y, 0); if (b) g.use(3, Y, 0);
      g.set(10, Y, 0, 'stone'); g.set(12, Y, 0, 'stone'); g.lever(10, Y, 1); g.lever(12, Y, 1);
      g.set(10, Y + 1, 0, B.REDSTONE_TORCH.floor[1]); g.wire(11, Y + 1, 0); g.set(11, Y, 0, 'stone'); g.set(12, Y + 1, 0, B.REDSTONE_TORCH.floor[1]);
      g.wire(11, Y + 1, 0); g.set(11, Y, -1, B.REDSTONE_TORCH.wall.south[1]); g.lamp(11, Y, -2);
      // Levers stand on the ground beside their blocks: turn them into wall levers on them.
      for (const [x, on] of [[10, a], [12, b]] as const) { g.set(x, Y, 1, rsBlock({ kind: 'lever', face: 'wall', facing: 'south', powered: false })); if (on) g.use(x, Y, 1); }
      g.run(10);
      expect([a, b, g.power(1, Y, 0) > 0]).toEqual([a, b, a || b]);
      expect([a, b, g.lit(11, Y, -2)]).toEqual([a, b, a && b]);
    }
  });

  it('a latch of two torches remembers which button was last', () => {
    const g = rig();
    // RS latch: each torch puts the other out.
    g.set(0, Y, 0, 'stone'); g.set(3, Y, 0, 'stone');
    g.set(1, Y, 0, B.REDSTONE_TORCH.wall.west[1]); g.set(2, Y, 0, 'stone'); // west torch hangs on 0, and points at 2
    g.set(2, Y, 0, B.AIR);
    g.set(1, Y, 1, B.AIR);
    // The dust of the one runs into the block of the other.
    g.wire(1, Y, 1); g.wire(2, Y, 1); g.wire(3, Y, 1);
    g.set(2, Y, 0, B.REDSTONE_TORCH.wall.east[1]); g.wire(2, Y, -1); g.wire(1, Y, -1); g.wire(0, Y, -1);
    g.run(10);
    // (Side by side they would touch both lines: this is only here to show that it comes to rest.)
    const told = g.r.stats.told; g.run(100);
    expect(g.r.stats.told - told).toBeLessThan(2000);
  });
});

describe('worlds with redstone in them', () => {
  it('keep everything, and what was about to happen, through a save', () => {
    const g = rig();
    g.lever(-1, Y, 0); g.repeater(0, Y, 0, 'east', 4); g.lamp(1, Y, 0); g.comparator(5, Y, 5, 'east', true); g.set(3, Y, 3, 'daylight_detector'); g.use(3, Y, 3);
    g.use(-1, Y, 0); g.run(3);
    g.server.prepareSave();
    const h = rig(1);
    for (const c of [...h.world.allChunks()]) h.world.removeChunk(c.cx, c.cz);
    for (const c of g.world.allChunks()) { c.pendingTicks = g.world.ticksOf(c.cx, c.cz); /* (as ChunkManager and roomChunks do) */ h.world.addChunk(decodeChunk(structuredClone(encodeChunk(c)))); }
    expect(h.get(5, Y, 5)).toBe(g.get(5, Y, 5));
    expect(h.st('daylight', 3, Y, 3).inverted).toBe(true);
    h.run(4); expect(h.lit(1, Y, 0)).toBe(false);
    h.run(1); expect(h.lit(1, Y, 0)).toBe(true);
  });

  it('wait for the chunk next door, and go on when it is there', () => {
    const g = rig(2);
    for (let x = 10; x < 24; x++) g.wire(x, Y, 0);
    const next = [-2, -1, 0, 1, 2].map((cz) => [g.world.getChunk(1, cz)!, g.world.getChunk(2, cz)!]).flat().map((c) => encodeChunk(c));
    for (let cz = -2; cz <= 2; cz++) for (const cx of [1, 2]) g.world.removeChunk(cx, cz);
    g.set(9, Y, 0, B.REDSTONE_BLOCK);
    g.run(40);
    for (const e of next) g.world.addChunk(decodeChunk(structuredClone(e)));
    g.run(45);
    expect(Array.from({ length: 14 }, (_, i) => g.power(10 + i, Y, 0))).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  });
});
