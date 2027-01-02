import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { createPhysicsState, tickPhysics, JUMP_REST, type MoveInput } from '../../src/player/physics';
import { shouldAutoJump } from '../../src/player/autoJump';
import { captionOf } from '../../src/audio/captions';
import { SOUND_NAMES } from '../../src/audio/names';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

const keys = (o: Partial<MoveInput>): MoveInput => ({ forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0, ...o });
const id = (n: string) => B.blockIdByName(`blockbound:${n}`);

describe('jumping', () => {
  it('a held key jumps again only ten ticks after the last time: seen under a low ceiling', () => {
    const w = flatWorld(3, 64);
    for (let z = -30; z < 6; z++) w.setBlock(0, 66, z, id('stone'));
    const run = (press: (t: number) => boolean) => { const p = createPhysicsState(0.5, 64, 0.5); let n = 0; for (let t = 0; t < 40; t++) { tickPhysics(p, keys({ jump: press(t) }), w); if (p.jumped) n++; } return n; };
    expect(run(() => true)).toBe(4);
    expect(JUMP_REST).toBe(10);
    expect(run((t) => t % 2 === 0)).toBeGreaterThan(6); // (letting go ends the wait)
  });

  const walk = (w: ReturnType<typeof flatWorld>, ticks: number, auto: boolean) => {
    const p = createPhysicsState(0.5, 64, 0.5);
    let hop = false, jumps = 0;
    for (let t = 0; t < ticks; t++) {
      const x = p.x, z = p.z;
      tickPhysics(p, keys({ forward: 1, jump: hop }), w);
      if (p.jumped) jumps++;
      hop = auto && shouldAutoJump(w, p, x, z, { forward: 1, strafe: 0 }, 0, 0.1);
    }
    return { p, jumps };
  };
  it('auto-jump takes one up a step, and only when it is switched on', () => {
    const w = flatWorld(3, 64);
    for (let x = -3; x < 4; x++) for (let z = -20; z < -3; z++) w.setBlock(x, 64, z, id('stone'));
    expect(walk(w, 60, false).p.y).toBe(64);
    const r = walk(w, 60, true);
    expect([r.p.y, r.jumps]).toEqual([65, 1]);
    expect(r.p.z).toBeLessThan(-5);
  });
  it('auto-jump leaves walls, fences, slabs and low ceilings alone', () => {
    const tries: [string, (w: ReturnType<typeof flatWorld>) => void][] = [
      ['two high', (w) => { for (let x = -3; x < 4; x++) { w.setBlock(x, 64, -4, id('stone')); w.setBlock(x, 65, -4, id('stone')); } }],
      ['a fence', (w) => { for (let x = -3; x < 4; x++) w.setBlock(x, 64, -4, id('oak_fence')); }],
      ['a slab', (w) => { for (let x = -3; x < 4; x++) w.setBlock(x, 64, -4, id('stone_slab')); }],
      ['a roof', (w) => { for (let x = -3; x < 4; x++) for (let z = -8; z < 4; z++) { w.setBlock(x, 66, z, id('stone')); if (z < -3) w.setBlock(x, 64, z, id('stone')); } }],
    ];
    for (const [what, build] of tries) { const w = flatWorld(3, 64); build(w); expect([what, walk(w, 50, true).jumps]).toEqual([what, 0]); }
  });
});

describe('subtitles', () => {
  it('say what is heard in words', () => {
    expect(captionOf('entity.zombie.hurt')).toBe('Zombie is hurt');
    expect(captionOf('block.chest.open')).toBe('Chest opens');
    expect(captionOf('block.grass.step')).toBe('Footsteps');
    expect(captionOf('block.stone.break')).toBe('Block broken');
    expect(captionOf('entity.generic.explode')).toBe('Explosion');
    expect(captionOf('ui.button.click')).toBeNull();
    const all = SOUND_NAMES.map((n) => [n, captionOf(n)] as const), odd = all.filter(([, c]) => c && /is heard \(/.test(c));
    expect(all.filter(([n, c]) => c === null && !/^(ui|music|ambient|match|weather\.end_flash|particle)\b|\.(loop|additions|mood)$/.test(n)).map(([n]) => n)).toEqual([]);
    expect(odd.length).toBeLessThan(all.length * 0.12);
  });
});

const scene = () => {
  const s = new GameServer(flatWorld(3, 64), { seed: 5, spawn: { x: 30, y: 64, z: 30 } });
  s.mobs.spawning = false;
  const join = (id: string, x: number, gameMode: 'survival' | 'creative' = 'creative') => {
    const out: ServerMessage[] = [], p = createServerPlayer({ id, x, y: 64, z: 0.5, gameMode, send: (m) => out.push(m) });
    p.onGround = true; s.addPlayer(p);
    return { p, out };
  };
  return { s, join, ticks: (n: number) => { for (let i = 0; i < n; i++) s.tick(); } };
};

describe('the left hand as the main one', () => {
  it('is told to the others, and taken back', () => {
    const { s, join, ticks } = scene(), b = join('b', 3.5);
    join('a', 0.5); ticks(3);
    expect(JSON.stringify(b.out)).not.toContain('"lefty":true');
    s.handle('a', { t: 'mainHand', left: true }); ticks(3);
    expect(JSON.stringify(b.out)).toContain('"lefty":true');
    b.out.length = 0;
    s.handle('a', { t: 'mainHand', left: false }); ticks(3);
    expect(JSON.stringify(b.out)).toContain('"armor"');
    expect(JSON.stringify(b.out)).not.toContain('"lefty":true');
  });
});

describe('pick block with Ctrl', () => {
  it('takes what is in a chest and on a sign along, in creative only, and sets it down again', () => {
    const { s, join, ticks } = scene(), { p } = join('p', 0.5); ticks(2);
    s.world.setBlock(2, 64, 0, id('chest'));
    s.blockEntities.chestAt(2, 64, 0)!.items[4] = { item: 'blockbound:diamond', count: 7 };
    s.handle('p', { t: 'pickBlock', x: 2, y: 64, z: 0 });
    expect(p.inventory.selectedStack()).toMatchObject({ item: 'blockbound:chest' });
    expect(p.inventory.selectedStack()!.entity).toBeUndefined();
    s.handle('p', { t: 'pickBlock', x: 2, y: 64, z: 0, whole: true });
    const held = p.inventory.selectedStack()!;
    expect(held.entity).toBeTruthy();
    s.handle('p', { t: 'placeBlock', x: 0, y: 63, z: 2, face: 2 } as never);
    expect(s.blockEntities.chestAt(0, 64, 2)!.items[4]).toMatchObject({ item: 'blockbound:diamond', count: 7 });
    expect(s.blockEntities.chestAt(2, 64, 0)!.items[4]).toMatchObject({ count: 7 });
  });
  it('gives nobody in survival anything for nothing', () => {
    const { s, join, ticks } = scene(), { p } = join('p', 0.5, 'survival'); ticks(2);
    s.world.setBlock(2, 64, 0, id('chest'));
    s.blockEntities.chestAt(2, 64, 0)!.items[4] = { item: 'blockbound:diamond', count: 7 };
    s.handle('p', { t: 'pickBlock', x: 2, y: 64, z: 0, whole: true });
    const m = s.mobs.spawn('cow', 2, 64, 2)!;
    s.handle('p', { t: 'pickEntity', id: m.id });
    expect(p.inventory.slots.some((x) => x)).toBe(false);
  });
  it('gives the egg of a creature one points at', () => {
    const { s, join, ticks } = scene(), { p } = join('p', 0.5); ticks(2);
    const m = s.mobs.spawn('cow', 2, 64, 2)!;
    s.handle('p', { t: 'pickEntity', id: m.id });
    expect(p.inventory.selectedStack()).toMatchObject({ item: 'blockbound:cow_spawn_egg' });
  });
});
