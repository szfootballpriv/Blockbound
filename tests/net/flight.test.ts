import { expect, it } from 'vitest';
import { testApp } from './app';
import { NetPlayer, wait } from './player';

/** The movement check must leave an honest builder alone, however fast they fly. */
it('creative: rising, flying fast and landing are never refused', async () => {
  const app = await testApp();
  try {
    const a = await NetPlayer.signUp(app.url, 'Flyer_1');
    const s = await a.ask('createServer', { name: 'Flying', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: 'load' });
    await a.join(s.id, { view: 4 });
    const guard = app.room(s.id).guard, body = app.body(a), z = a.p.z;
    const fly = async (ticks: number, input: typeof a.input) => { for (let i = 0; i < ticks; i++) { a.p.flying = true; a.input = input; await wait(50); } };
    await fly(50, { jump: true });
    await fly(70, { forward: 1, sprint: true });
    expect(z - a.p.z).toBeGreaterThan(40); // (over 15 blocks a second)
    a.p.flying = false; a.input = {};
    await wait(400);
    expect(guard.total, guard.why).toBe(0);
    expect(Math.hypot(body.x - a.p.x, body.z - a.p.z)).toBeLessThan(2);
  } finally { await app.stop(); }
}, 30_000);
