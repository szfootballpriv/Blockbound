import { expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { breakTicks } from '../../src/interaction/breaking';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

/**
 * A tunnel dug from far away, on a small machine: 130 ms each way, twelve
 * steps of the world a second, and every now and then nothing gets through
 * for a while. Whatever was dug stays gone, for whoever dug it and for the
 * server, though the block behind arrives together with the one before it.
 */
it.each([
  ['stone', B.STONE, 'diamond_pickaxe', 600], ['stone', B.STONE, 'diamond_pickaxe', 1200], ['stone', B.STONE, 'diamond_pickaxe', 2500],
  ['dirt', B.DIRT, 'diamond_shovel', 600], ['dirt', B.DIRT, 'diamond_shovel', 1200], ['dirt', B.DIRT, 'diamond_shovel', 2500],
] as const)('a tunnel through %s stays dug (block %i, %s; still for %i ms at a time)', { timeout: 60_000, concurrent: true }, async (_name, block, tool, freeze) => {
  const app = await testApp(), line = new BadLine(app.port), url = await line.open();
  let icy: ReturnType<typeof setInterval> | undefined;
  try {
    const a = await NetPlayer.signUp(url, `Dig_${Math.random().toString(36).slice(2, 9)}`);
    const { id } = await a.ask('createServer', { name: 'Pit', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'load' });
    await a.join(id, { view: 3 });
    const room = app.room(id), s = room.server, body = app.body(a), X = Math.floor(a.p.x), Z = Math.floor(a.p.z), Y = 150;
    for (let x = -2; x < 8; x++) for (let z = -2; z < 3; z++) for (let y = -1; y < 4; y++) s.world.setBlock(X + x, Y + y, Z + z, y >= 0 && y < 2 && z === 0 && x < 1 ? B.AIR : y === -1 ? B.BEDROCK : block);
    s.teleport(body, X + 0.5, Y, Z + 0.5);
    body.inventory.slots[0] = { item: `blockbound:${tool}`, count: 1 }; body.inventory.select(0); body.sent.invDirty = true;
    await until(() => Math.abs(a.p.y - Y) < 0.1 && a.world.getBlock(X + 4, Y, Z) === block && a.inventory.slots[0]?.item.endsWith(tool), 15_000);
    line.oneWay = 130; line.jitter = 30;
    const tick = room.tick.bind(room); let n = 0; room.tick = () => { n += 0.6; if (n >= 1) { n--; tick(); } };
    await wait(600);
    icy = setInterval(() => line.freeze(freeze), freeze + 700);
    const need = breakTicks(block, 'survival', true, false, body.inventory.slots[0]!), dug: [number, number, number][] = [], back = new Set<string>();
    const look = () => { for (const p of dug) if (a.world.getBlock(...p) !== B.AIR) back.add(p.join()); };
    // As the page does it: so many ticks to a block, five of rest, the upper one first, as far as the arm reaches; and all of it again.
    for (let round = 0; round < 3; round++) {
      for (let x = 1; x < 5; x++) for (const y of [1, 0]) {
        const p = { x: X + x, y: Y + y, z: Z };
        if (need > 1) a.do({ t: 'startBreak', ...p });
        for (let i = 0; i < need; i++) { await wait(50); look(); }
        a.do({ t: 'breakBlock', ...p }); dug.push([p.x, p.y, p.z]);
        for (let i = 0; i < 5; i++) { await wait(50); look(); }
      }
      await until(() => { look(); return (a.link as unknown as { guesses: Map<string, unknown> }).guesses.size === 0; }, 12_000);
      expect([...back]).toEqual([]);
      expect(dug.filter((p) => s.world.getBlock(...p) !== B.AIR)).toEqual([]);
      expect(a.of('actionRejected')).toEqual([]);
      dug.length = 0;
      for (let x = 1; x < 5; x++) for (const y of [1, 0]) s.world.setBlock(X + x, Y + y, Z, block);
      await until(() => a.world.getBlock(X + 1, Y, Z) === block && a.world.getBlock(X + 4, Y, Z) === block, 12_000);
    }
    expect(a.link!.wrongGuesses).toBe(0);
  } finally { clearInterval(icy); line.close(); await app.stop(); }
});
