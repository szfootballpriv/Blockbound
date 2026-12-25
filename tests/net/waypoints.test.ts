import { afterAll, beforeAll, expect, it } from 'vitest';
import type { ServerMessage } from '../../src/game/protocol';
import type { Waypoint } from '../../src/game/waypoints';
import { testApp } from './app';
import { NetPlayer, until } from './player';

/** Waypoints online: one's own stay one's own, shared ones reach everybody, and all are there after a restart. */
let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer;
beforeAll(async () => { app = await testApp(); [a, b] = await Promise.all(['Finder', 'Friend'].map((n) => NetPlayer.signUp(app.url, n))); }, 30_000);
afterAll(() => app.stop());

it('are kept by the server, for each player and for all', async () => {
  const s = await a.ask('createServer', { name: 'Ways', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' } });
  await a.join(s.id, { view: 3 }); await b.join(s.id, { view: 3 });
  const seen = (p: NetPlayer): Waypoint[] => { const m = p.got.filter((m): m is Extract<ServerMessage, { t: 'waypoints' }> => m.t === 'waypoints').at(-1); return m?.list ?? []; };
  const at = { x: 100.5, y: 70, z: -40.5, dimension: 'blockbound:overworld' };
  a.now({ t: 'setWaypoint', name: 'My cave', colour: 1, ...at });
  a.now({ t: 'setWaypoint', name: 'Village', colour: 2, shared: true, ...at });
  await until(() => seen(a).length === 2 && seen(b).length === 1);
  expect(seen(b)[0]).toMatchObject({ name: 'Village', by: 'Finder' });
  b.now({ t: 'waypoint', do: 'remove', id: seen(b)[0].id });
  b.now({ t: 'waypoint', do: 'hide', id: seen(b)[0].id });
  await until(() => seen(b)[0]?.hidden === true);
  await a.ask('restartServer', { id: s.id });
  a.got.length = b.got.length = 0;
  await a.join(s.id, { view: 3 }); await b.join(s.id, { view: 3 });
  await until(() => seen(a).length === 2 && seen(b).length === 1);
  expect(seen(a).map((w) => w.name).sort()).toEqual(['My cave', 'Village']);
  expect(seen(b)[0]).toMatchObject({ name: 'Village', hidden: true });
}, 40_000);
