import { expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** Messages held up on the way arrive all at once: a block dug meanwhile must not come back before it goes. */
it('a block whose digging arrives bunched stays gone for whoever dug it', async () => {
  const app = await testApp();
  try {
    const a = await NetPlayer.signUp(app.url, 'Digger_1');
    const { id } = await a.ask('createServer', { name: 'Pit', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'load' });
    await a.join(id, { view: 3 });
    const s = app.room(id).server, x = Math.floor(a.p.x) + 1, y = Math.floor(a.p.y) + 1, z = Math.floor(a.p.z);
    s.world.setBlock(x, y, z, B.DIRT);
    await until(() => a.world.getBlock(x, y, z) === B.DIRT);
    const seen: number[] = [];
    a.do({ t: 'startBreak', x, y, z });
    a.now({ t: 'breakBlock', x, y, z });
    for (let i = 0; i < 25 && !(s.world.getBlock(x, y, z) === B.AIR && i > 5); i++) { seen.push(a.world.getBlock(x, y, z)); await wait(40); }
    await wait(150);
    expect(seen.length).toBeGreaterThan(5); // (it took its time over there)
    expect(new Set(seen)).toEqual(new Set([B.AIR]));
    expect(a.world.getBlock(x, y, z)).toBe(B.AIR);
    expect(a.link!.wrongGuesses).toBe(0);
    // And one that may not be broken does come back.
    s.world.setBlock(x, y, z, B.BEDROCK); await until(() => a.world.getBlock(x, y, z) === B.BEDROCK);
    a.now({ t: 'breakBlock', x, y, z });
    expect(a.world.getBlock(x, y, z)).toBe(B.AIR);
    await until(() => a.world.getBlock(x, y, z) === B.BEDROCK, 2000);
  } finally { await app.stop(); }
}, 30_000);
