import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { ARRIVAL, gatewaysOf } from '../../src/world/gen/end/places';
import { AWAY, OVER, endSetup, frames } from './ends';

const give = (p: { inventory: { setSlot(i: number, s: { item: string; count: number } | null): void; selected: number } }, item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.selected = 0; };

describe('the way to the End', () => {
  it('opens with the twelfth eye, wherever that is, and only if all look in', () => {
    const { over, join } = endSetup({ radius: 0 }), { p, messages, send } = join('p', 0.5, 65, 0.5), at = frames(over, 0, 64, 0);
    give(p, 'ender_eye', 2);
    send({ t: 'placeBlock', x: at.x, y: 64, z: at.z, face: 2 });
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) expect(over.getBlock(dx, 64, dz)).toBe(B.END_PORTAL);
    expect(p.inventory.slots[0]?.count).toBe(1);
    expect(messages.some((m) => m.t === 'sound' && m.name === 'block.end_portal.spawn')).toBe(true);
  });
  it('opens by itself for whoever comes near one that was filled before there was an End', () => {
    const { over, join, run } = endSetup({ radius: 0 });
    frames(over, 0, 64, 0, 0);
    const { p } = join('p', 12.5, 64, 0.5);
    run(45);
    expect(over.getBlock(0, 64, 0)).toBe(B.AIR);
    p.x = 4.5;
    run(21);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) expect(over.getBlock(dx, 64, dz)).toBe(B.END_PORTAL);
    // Not one that lacks an eye.
    frames(over, 0, 64, 40, 1); p.z = 40.5; p.x = 4.5;
    run(21);
    expect(over.getBlock(0, 64, 40)).toBe(B.AIR);
  });
  it('stays shut when one of them looks out', () => {
    const { over, join } = endSetup({ radius: 0 }), { p, send } = join('p', 0.5, 65, 0.5), at = frames(over, 0, 64, 0);
    over.setBlock(0, 64, 2, B.stBlock({ kind: 'frame', facing: 'south', eye: true }));
    give(p, 'ender_eye');
    send({ t: 'placeBlock', x: at.x, y: 64, z: at.z, face: 2 });
    expect(B.stOf(over.getBlock(at.x, 64, at.z), 'frame')?.eye).toBe(true);
    expect(over.getBlock(0, 64, 0)).not.toBe(B.END_PORTAL);
  });
  it('whoever steps in stands on the slab in the End, looking at the island, and comes home through the fountain', () => {
    const s = endSetup({ radius: 8 }), { over, away, join, run, settle, other, main, fight, load } = s, { p, messages } = join('p', 0.5, 64, 0.5);
    load(ARRIVAL.x >> 4, ARRIVAL.z >> 4, 2);
    over.setBlock(0, 64, 0, B.END_PORTAL);
    run(3); settle(p); run(1);
    expect(p.dimension).toBe(AWAY);
    expect([p.x, p.y, p.z]).toEqual([ARRIVAL.x + 0.5, ARRIVAL.y, ARRIVAL.z + 0.5]);
    expect(p.yaw).toBeCloseTo(Math.PI / 2);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { expect(away.getBlock(ARRIVAL.x + dx, ARRIVAL.y - 1, ARRIVAL.z + dz)).toBe(B.OBSIDIAN); expect(away.getBlock(ARRIVAL.x + dx, ARRIVAL.y, ARRIVAL.z + dz)).toBe(B.AIR); }
    expect(other.players.has('p') && !main.players.has('p')).toBe(true);
    expect(messages.some((m) => m.t === 'boss' && m.bar?.health === 1)).toBe(true);
    expect(p.stats.dead).toBe(false);
    p.gameMode = 'creative';
    over.setBlock(0, 64, 0, B.AIR); // (it stands where one wakes: they would be off again)
    // The way back is only there once the dragon is beaten.
    const y = other.end!.land.fountain;
    expect(away.getBlock(1, y, 0)).not.toBe(B.END_PORTAL);
    other.mobs.hurt(fight.dragon!, 9999, { cause: 'outOfWorld' });
    run(210);
    expect(away.getBlock(1, y, 0)).toBe(B.END_PORTAL);
    expect(p.stats.dead).toBe(false);
    p.x = 1.5; p.y = y; p.z = 0.5; p.stepped = undefined;
    run(4); settle(p); run(1);
    expect(p.dimension).toBe(OVER);
    expect(Math.hypot(p.x - main.spawn.x, p.z - main.spawn.z)).toBeLessThan(16);
    expect(p.y).toBeGreaterThanOrEqual(64);
    // The first time there is something to read, and nothing harms whoever reads it.
    const told = () => messages.filter((m) => m.t === 'credits').length;
    expect([told(), p.sawCredits]).toEqual([1, true]);
    p.gameMode = 'survival';
    main.damage(p, 5, 'outOfWorld');
    expect(p.stats.health).toBe(20);
    main.handle('p', { t: 'creditsRead' });
    main.damage(p, 5, 'outOfWorld');
    expect(p.stats.health).toBe(15);
    over.setBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), B.END_PORTAL);
    p.stepped = undefined;
    run(4); settle(p); run(1);
    expect(p.dimension).toBe(AWAY);
    p.x = 1.5; p.y = y; p.z = 0.5; p.stepped = undefined;
    run(4); settle(p); run(1);
    expect([p.dimension, told()]).toEqual([OVER, 1]);
  });
  it('nobody comes home into an open portal built where the world begins, only to be sent off again', () => {
    const { over, main } = endSetup({ radius: 0 }), X = Math.floor(main.spawn.x), Z = Math.floor(main.spawn.z), at = main.findSpawnPoint(X, Z);
    // Portals all about but for a rim, far more than anyone builds, so that every column is tried.
    for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) !== 5) over.setBlock(X + dx, at.y, Z + dz, B.END_PORTAL);
    for (let i = 0; i < 200; i++) { const s = main.spawnSpot(); expect(over.getBlock(Math.floor(s.x), s.y, Math.floor(s.z))).toBe(B.AIR); }
    const s = main.findSpawnPoint(X, Z);
    expect(Math.max(Math.abs(Math.floor(s.x) - X), Math.abs(Math.floor(s.z) - Z))).toBe(5);
    expect(s.y).toBe(at.y);
  });
  it('things and animals go through too, once each', () => {
    const { over, run, main, other, load, join } = endSetup({ radius: 8 });
    load(ARRIVAL.x >> 4, ARRIVAL.z >> 4, 2);
    join('q', 20.5, 64, 20.5);
    over.setBlock(0, 64, 0, B.END_PORTAL);
    main.entities.spawnItem(0.5, 64.4, 0.5, { item: 'blockbound:diamond', count: 3 });
    main.mobs.spawn('pig', 0.5, 64, 0.5);
    run(30);
    const items = [...other.entities.items.values()];
    expect(items.map((i) => [i.stack.item, i.stack.count])).toEqual([['blockbound:diamond', 3]]);
    expect([...other.mobs.mobs.values()].filter((m) => m.type === 'pig')).toHaveLength(1);
    expect([...main.mobs.mobs.values()].filter((m) => m.type === 'pig')).toHaveLength(0);
    expect(main.entities.items.size).toBe(0);
  });
  it('a gateway leads out to the outer islands and back again', () => {
    const s = endSetup({ radius: 7 }), { away, run, settle, other, load, fight, join } = s, { p } = join('p', 0.5, 80, 0.5, AWAY);
    run(2);
    other.mobs.hurt(fight.dragon!, 9999, { cause: 'outOfWorld' });
    run(205);
    const g = gatewaysOf(s.seed)[0];
    expect(away.getBlock(g.x, g.y, g.z)).toBe(B.END_GATEWAY);
    const to = other.end!.beyond(g);
    expect(Math.hypot(to.x, to.z)).toBeGreaterThan(700);
    load(to.x >> 4, to.z >> 4, 2);
    const go = (at: { x: number; y: number; z: number }) => { p.x = at.x + 0.5; p.y = at.y; p.z = at.z + 0.5; p.stepped = undefined; run(3); settle(p); run(1); };
    go(g);
    expect(Math.hypot(p.x - to.x, p.z - to.z)).toBeLessThan(40);
    const under = away.getBlock(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z));
    expect(B.IS_SOLID[under]).toBe(1);
    // The one there leads back to where this one is.
    let back: { x: number; y: number; z: number } | null = null;
    for (let x = to.x - 20; x < to.x + 20; x++) for (let z = to.z - 20; z < to.z + 20; z++) for (let y = 30; y < 140; y++) if (away.getBlockOr(x, y, z, 0) === B.END_GATEWAY) back = { x, y, z };
    expect(back).not.toBeNull();
    run(120);
    go(back!);
    expect(Math.hypot(p.x - g.x, p.z - g.z)).toBeLessThan(8);
    // It is the same after a restart.
    const kept = s.dims.state(), again = endSetup({ saved: kept, worlds: [s.over, s.away] });
    expect(again.other.end!.beyond(g)).toEqual(other.end!.beyond(g));
  });
});
