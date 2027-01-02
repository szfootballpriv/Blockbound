import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Particles } from '../../src/engine/Particles';
import { loadSettings } from '../../src/game/settings';
import { readMessage } from '../../src/net/validate';
import { field } from './fighters';
import { craftingResult, mixDyes } from '../../src/inventory/recipes';
import { sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { JOBS } from '../../src/mobs/trades';
import type { MapView } from '../../src/game/maps';
import * as B from '../../src/world/blocks';
import { DYE_LIGHT } from '../../src/world/beacon';

/** Smaller things Java has: dyed leather, nitwits, banners on maps. */
let f: ReturnType<typeof field>;
const stack = (item: string, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${item}`, count: 1, ...more });
const id = (n: string) => B.blockIdByName(`blockbound:${n}`);
const hold = (s: ItemStack | null) => { f.a.p.inventory.slots[f.a.p.inventory.selected] = s; };
beforeEach(() => { f = field(); });

describe('dyes', () => {
  const make = (...items: ItemStack[]) => { const g: (ItemStack | null)[] = Array(9).fill(null); items.forEach((s, i) => { g[i] = s; }); return craftingResult(g, 3); };
  it('colour leather, mix, and go over the colour there is', () => {
    const red = make(stack('leather_boots', { damage: 7 }), stack('red_dye'))!;
    expect(red).toEqual({ item: 'blockbound:leather_boots', count: 1, damage: 7, dye: DYE_LIGHT.red });
    expect(make(stack('leather_helmet'), stack('white_dye'), stack('black_dye'))!.dye).toBe(mixDyes(undefined, [DYE_LIGHT.white, DYE_LIGHT.black]));
    // (vanilla DyedItemColor: the mean, as bright as the mean of the brightest.)
    expect(mixDyes(undefined, [0xff0000, 0x0000ff])).toBe(0xff00ff);
    expect(mixDyes(0xff0000, [0xffff00])).toBe(0xff7f00);
    const again = make(red, stack('blue_dye'))!;
    expect(again.dye).toBe(mixDyes(DYE_LIGHT.red, [DYE_LIGHT.blue]));
    expect(make(stack('iron_boots'), stack('red_dye'))).toBeNull();
    expect(make(stack('leather_boots'), stack('leather_helmet'), stack('red_dye'))).toBeNull();
    for (const t of ['wolf_armor', 'leather_horse_armor']) expect(sanitize(make(stack(t), stack('lime_dye'))!)!.dye).toBe(DYE_LIGHT.lime);
    expect(sanitize(stack('iron_helmet', { dye: 5 }))!.dye).toBeUndefined();
  });
  it('show on a wolf, and stay when its armor is cut off', () => {
    const wolf = f.server.mobs.spawn('wolf', 2, 64, 7);
    f.server.mobs.tame(wolf, f.a.p.id);
    hold(stack('wolf_armor', { dye: 0x112233 }));
    f.server.handle(f.a.p.id, { t: 'interact', id: wolf.id });
    expect(wolf.extra()).toMatchObject({ equip: { chest: 'blockbound:wolf_armor' }, dyes: { chest: 0x112233 } });
  });
});

describe('nitwits', () => {
  it('wear green, learn no work and sell nothing', () => {
    const m = f.server.mobs.spawnFinalized('villager', 2, 64, 7, 0, 'natural');
    expect(JOBS).toContain('nitwit');
    m.trader!.job = 'nitwit';
    f.world.setBlock(5, 64, 6, id('composter'));
    f.run(400);
    expect([m.trader!.job, m.trader!.work, m.trader!.offers.length]).toEqual(['nitwit', null, 0]);
    expect(f.server.mobs.trade(m, f.a.p.id)).toBe('no');
    const back = f.server.mobs.load(m.save())!;
    expect(back.trader!.job).toBe('nitwit');
  });
});

describe('banners on maps', () => {
  const marks = () => { const v = (f.a.msgs as { t: string }[]).filter((m) => m.t === 'map') as unknown as MapView[]; return v.at(-1)?.marks.filter((m) => m.k === 'banner') ?? []; };
  const click = (x: number, y: number, z: number) => f.server.handle(f.a.p.id, { t: 'placeBlock', x, y, z, face: 2, height: 1 });
  it('come onto it with a click, in their colour and by their name, and go with another or when broken', () => {
    hold(stack('map'));
    f.server.handle(f.a.p.id, { t: 'useItem', yaw: 0, pitch: 0 });
    const red = B.BANNER_STATE.findIndex((s) => s?.colour === 'red' && s.on === 'floor'), blue = B.BANNER_STATE.findIndex((s) => s?.colour === 'blue' && s.on === 'floor');
    f.world.setBlock(2, 64, 6, red);
    f.server.blockEntities.putAt(2, 64, 6, { type: 'data', x: 2, y: 64, z: 0, data: { kind: 'banner', patterns: [], name: 'Home' } });
    f.run(10);
    click(2, 64, 6); f.run(10);
    expect(marks()).toMatchObject([{ k: 'banner', c: DYE_LIGHT.red }]);
    click(2, 64, 6); f.run(10);
    expect(marks()).toEqual([]);
    click(2, 64, 6);
    const saved = f.server.maps.collect();
    f.run(10);
    expect(JSON.stringify(saved)).toContain('"c\\":\\"red');
    f.world.setBlock(2, 64, 6, blue); // (another one in its place is not that one)
    f.run(10);
    expect(marks()).toEqual([]);
  });
});

describe('spectators', () => {
  const last = (t: string) => (f.a.msgs as { t: string }[]).filter((m) => m.t === t).at(-1) as Record<string, unknown> | undefined;
  it('see through the eyes of whoever they click, are carried along, and sneak out again', () => {
    const cow = f.server.mobs.spawn('cow', 2, 64, 7);
    f.server.setGameMode(f.a.p, 'spectator');
    f.server.handle('a', { t: 'attack', id: cow.id });
    expect(last('camera')).toEqual({ t: 'camera', id: cow.id });
    cow.x = 20; cow.z = -10;
    f.run(1);
    expect([f.a.p.x, f.a.p.z]).toEqual([cow.x, cow.z]);
    f.server.handle('a', { t: 'move', x: 0, y: 70, z: 0, yaw: 0, pitch: 0, onGround: false, flying: true, tp: f.a.p.teleportId });
    expect(f.a.p.x).toBe(cow.x);
    f.server.handle('a', { t: 'spectate', do: 'stop' });
    expect(last('camera')).toEqual({ t: 'camera', id: null });
    expect(f.a.p.watching).toBeNull();
    // And out of it by itself when the cow is gone, or the mode is another.
    f.server.handle('a', { t: 'attack', id: cow.id });
    f.server.mobs.mobs.delete(cow.id);
    f.run(1);
    expect(f.a.p.watching).toBeNull();
    f.server.handle('a', { t: 'attack', id: f.b.p.entityId });
    expect(f.a.p.watching).toBe(f.b.p.entityId);
    f.server.setGameMode(f.a.p, 'creative');
    expect(f.a.p.watching).toBeNull();
    f.server.handle('a', { t: 'attack', id: f.b.p.entityId }); // (a blow now, not a look)
    expect(f.a.p.watching).toBeNull();
  });
  it('are told who there is, and go there', () => {
    f.server.handle('a', { t: 'spectate', do: 'list' });
    expect(last('spectators')).toBeUndefined(); // (spectators only)
    f.server.setGameMode(f.a.p, 'spectator');
    f.server.handle('a', { t: 'spectate', do: 'list' });
    expect(last('spectators')).toEqual({ t: 'spectators', players: [{ id: 'b', name: 'b' }] });
    f.b.p.x = -15.5;
    f.server.handle('a', { t: 'spectate', do: 'go', id: 'b' });
    expect(f.a.p.x).toBe(-15.5);
  });
  it('look into chests without a sound, and take nothing', () => {
    f.world.setBlock(1, 64, 6, id('chest'));
    f.server.blockEntities.chestAt(1, 64, 6)!.items[0] = stack('diamond');
    f.server.setGameMode(f.a.p, 'spectator');
    f.server.handle('a', { t: 'placeBlock', x: 1, y: 64, z: 6, face: 2, height: 1 });
    expect(f.a.p.menu?.kind).toBe('chest');
    expect(f.a.p.lid ?? null).toBeNull();
    f.server.handle('a', { t: 'inventoryClick', slot: 100, button: 0, shift: true });
    expect(f.server.blockEntities.chestAt(1, 64, 6)!.items[0]).toMatchObject({ item: 'blockbound:diamond' });
    f.server.handle('a', { t: 'closeInventory' });
    // Nothing is built or broken.
    f.a.p.inventory.slots[0] = stack('stone');
    f.server.handle('a', { t: 'placeBlock', x: 3, y: 63, z: 6, face: 2, height: 1 });
    expect(f.world.getBlock(3, 64, 6)).toBe(0);
  });
});

describe('smaller options', () => {
  it('a hidden part of a skin is told to the others, and nothing else may be asked', () => {
    f.server.handle(f.a.p.id, { t: 'skinParts', hide: 5 });
    f.run(3);
    const looks = (f.b.msgs as { t: string; look?: { bare?: number } }[]).filter((m) => m.look?.bare !== undefined);
    expect(looks.at(-1)?.look?.bare).toBe(5);
    expect(readMessage({ t: 'skinParts', hide: 64 })).toBeNull();
    expect(readMessage({ t: 'skinParts', hide: 63 })).toEqual({ t: 'skinParts', hide: 63 });
  });
  it('fewer particles leave some out or all, but never what breaks', () => {
    const made = (amount: 'all' | 'decreased' | 'minimal') => {
      const p = new Particles({ uFogColor: {}, uFogNear: {}, uFogFar: {}, uDaylight: {}, uGamma: {}, uAtlas: {}, uAtlasPack: {} } as never, f.world, () => [15, 0], () => 0xffffff);
      p.amount = amount;
      for (let i = 0; i < 300; i++) p.smoke(0, 70, 0);
      const smoke = p.liveCount;
      p.blockBreak(0, 70, 0, id('stone'));
      p.tick();
      return [smoke, p.liveCount > smoke];
    };
    expect(made('all')).toEqual([300, true]);
    const some = made('decreased');
    expect(some[0]).toBeGreaterThan(150);
    expect(some[0]).toBeLessThan(250);
    expect(some[1]).toBe(true);
    expect(made('minimal')).toEqual([0, true]);
  });
  it('the settings of an older version are kept, and nonsense is mended', () => {
    const was = new Map<string, string>([['blockbound.settings', JSON.stringify({ fov: 90, maxFps: 5000, chat: 'never', particles: 7, skinParts: 99 })]]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => was.get(k) ?? null, setItem: () => undefined });
    const s = loadSettings();
    vi.unstubAllGlobals();
    expect(s).toMatchObject({ fov: 90, maxFps: 260, chat: 'all', particles: 'all', skinParts: 63, glintSpeed: 0.5, chatWidth: 1, splashes: true });
  });
});
