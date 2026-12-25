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

it('a weak host can say how far anybody sees, and the page is told', async () => {
  const app = await testApp({ maxView: 4, farView: 4 });
  try {
    const a = await NetPlayer.signUp(app.url, 'Farsight_1');
    const s = await a.ask('createServer', { name: 'Short view', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' }, seed: 'load' });
    await a.join(s.id, { view: 10 });
    expect(a.info).toMatchObject({ view: 4, farthest: 4 });
    expect(await a.ask('view', { view: 9 })).toBe(4);
    await wait(1500);
    const cx = Math.floor(a.p.x / 16), cz = Math.floor(a.p.z / 16);
    expect(a.world.hasChunk(cx + 2, cz)).toBe(true);
    expect(a.world.hasChunk(cx + 7, cz)).toBe(false);
  } finally { await app.stop(); }
}, 20_000);
