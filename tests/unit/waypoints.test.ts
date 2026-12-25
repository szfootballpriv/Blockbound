import { beforeEach, describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import { SHARED_MAX, WAYPOINTS_MAX, farText, type Waypoint } from '../../src/game/waypoints';
import { readMessage } from '../../src/net/validate';
import { Waypoints } from '../../src/server/waypoints';

const HERE = 'blockbound:overworld';
type Who = ReturnType<Rig['player']>;

describe('waypoints', () => {
  let r: Rig, me: Who, other: Who, w: Waypoints;
  const seen = (who: Who): Waypoint[] => { const m = who.got.filter((m) => m.t === 'waypoints').at(-1); return m?.t === 'waypoints' ? m.list : []; };
  const put = (who: Who, name: string, more: object = {}) => r.server.handle(who.p.id, { t: 'setWaypoint', name, x: 10.5, y: 64, z: -20.5, dimension: HERE, colour: 3, ...more });
  beforeEach(() => {
    r = rig(2); w = r.server.waypoints;
    me = r.player(0.5, 64, 0.5, 'survival', 'a'); other = r.player(2.5, 64, 0.5, 'survival', 'b');
    me.p.name = 'Steve'; other.p.name = 'Alex';
  });

  it('are made, changed, hidden and taken away, and nobody else is told', () => {
    put(me, 'Home');
    expect(seen(me)).toEqual([{ id: 1, name: 'Home', x: 10.5, y: 64, z: -20.5, dimension: HERE, colour: 3 }]);
    expect(other.got.some((m) => m.t === 'waypoints')).toBe(false);
    put(me, 'Mine', { x: 1.5 });
    r.server.handle(me.p.id, { t: 'waypoint', do: 'hide', id: 1 });
    expect(seen(me).map((v) => [v.id, v.hidden])).toEqual([[1, true], [2, undefined]]);
    put(me, 'House', { id: 1, colour: 5 });
    expect(seen(me)[0]).toMatchObject({ id: 1, name: 'House', colour: 5, hidden: true });
    r.server.handle(me.p.id, { t: 'waypoint', do: 'show', id: 1 });
    expect(seen(me)[0].hidden).toBeUndefined();
    r.server.handle(me.p.id, { t: 'waypoint', do: 'remove', id: 1 });
    expect(seen(me).map((v) => v.name)).toEqual(['Mine']);
    // Somebody else's number means nothing.
    r.server.handle(other.p.id, { t: 'waypoint', do: 'remove', id: 2 }); put(other, 'X', { id: 2 });
    expect(seen(me).map((v) => v.name)).toEqual(['Mine']); expect(seen(other)).toEqual([]);
  });

  it('shared ones are seen by all; only who shared one, or who runs the place, changes it; each hides them for themselves', () => {
    put(me, 'Base', { shared: true });
    const id = seen(other)[0].id;
    expect(id).toBeLessThan(0);
    expect(seen(other)[0]).toMatchObject({ name: 'Base', by: 'Steve' }); expect(seen(other)[0].mine).toBeUndefined(); expect(seen(me)[0].mine).toBe(true);
    expect(JSON.stringify(seen(other))).not.toContain('owner');
    r.server.handle(other.p.id, { t: 'waypoint', do: 'remove', id }); put(other, 'Hah', { id, shared: true }); put(other, 'Hah', { id });
    expect(seen(me).map((v) => v.name)).toEqual(['Base']); expect(seen(other).map((v) => v.name)).toEqual(['Base']);
    r.server.handle(other.p.id, { t: 'waypoint', do: 'hide', id });
    expect(seen(other)[0].hidden).toBe(true); expect(w.of(me.p)[0].hidden).toBeUndefined();
    // Taken back, it is its owner's alone.
    put(me, 'Base', { id });
    expect(seen(other)).toEqual([]); expect(seen(me)).toMatchObject([{ id: 1, name: 'Base' }]);
    put(me, 'Base', { id: 1, shared: true });
    r.server.commands.promote(other.p, 3);
    expect(seen(other)[0].mine).toBe(true);
    r.server.handle(other.p.id, { t: 'waypoint', do: 'remove', id: seen(other)[0].id });
    expect(seen(me)).toEqual([]);
  });

  it('where somebody died is one of them, and it moves', () => {
    put(me, 'Home');
    w.died(me.p); me.p.x = 30.5; w.died(me.p);
    expect(seen(me).filter((v) => v.death)).toMatchObject([{ name: 'Last Death', x: 30.5, dimension: HERE }]);
    expect(new Set(seen(me).map((v) => v.id)).size).toBe(2);
  });

  it('going there at once takes what /tp takes', () => {
    put(me, 'Far', { x: 25.5, y: 70, z: 3.5 });
    r.server.handle(me.p.id, { t: 'waypoint', do: 'go', id: 1 });
    expect(me.p.x).toBe(0.5);
    r.server.commands.promote(me.p, 4);
    expect(me.got.filter((m) => m.t === 'waypoints').at(-1)).toMatchObject({ go: true });
    r.server.handle(me.p.id, { t: 'waypoint', do: 'go', id: 1 });
    expect([me.p.x, me.p.y, me.p.z]).toEqual([25.5, 70, 3.5]);
  });

  it('are kept, and nonsense in storage or from a page is not', () => {
    put(me, '  \u00a7cRed\n '); put(me, 'All', { shared: true }); r.server.handle(me.p.id, { t: 'waypoint', do: 'hide', id: -1 });
    const mine = JSON.parse(JSON.stringify(w.savePlayer('a'))), all = JSON.parse(JSON.stringify(w.save())), again = new Waypoints(r.server);
    again.load([...all, { id: 5 }, null]); again.loadPlayer('a', { ...mine, list: [...mine.list, { id: 9, name: 3 }, 'x'] });
    expect(again.of(me.p)).toEqual(w.of(me.p));
    expect(again.of(me.p).map((v) => [v.name, v.hidden])).toEqual([['cRed', undefined], ['All', true]]);
    again.loadPlayer('b', 'rubbish'); again.load({}); expect(again.of(other.p)).toHaveLength(1);
    const ok = { t: 'setWaypoint', name: 'a', x: 0, y: 0, z: 0, dimension: HERE, colour: 0 };
    expect(readMessage(ok)).toEqual(ok);
    for (const bad of [{ x: NaN }, { x: 1e9 }, { colour: 99 }, { name: 5 }, { name: 'x'.repeat(300) }, { shared: 1 }]) expect(readMessage({ ...ok, ...bad })).toBeNull();
    expect(readMessage({ t: 'waypoint', do: 'burn', id: 1 })).toBeNull();
  });

  it('there is a limit, and none in a fight', () => {
    for (let i = 0; i < WAYPOINTS_MAX + 5; i++) put(me, `w${i}`);
    expect(seen(me)).toHaveLength(WAYPOINTS_MAX);
    expect(me.got.some((m) => m.t === 'message')).toBe(true);
    for (let i = 0; i < SHARED_MAX + 5; i++) put(other, `s${i}`, { shared: true });
    expect(seen(other)).toHaveLength(SHARED_MAX);
    w.on = false; me.got.length = 0; w.tell(me.p); w.died(me.p); put(me, 'x');
    expect(me.got.some((m) => m.t === 'waypoints')).toBe(false);
  });
  it('says how far in few letters', () => { expect([3.4, 999, 1234, 56789].map(farText)).toEqual(['3 m', '999 m', '1.2 km', '57 km']); });
});
