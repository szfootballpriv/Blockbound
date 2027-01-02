import { describe, expect, it } from 'vitest';
import { ALL_SOUNDS, SOUND_CATEGORIES, hasSound, heard, variantCount, type PlayOptions, type SoundEngine } from '../../src/audio/SoundEngine';
import { blockSounds, clickSound, openSound } from '../../src/audio/blocks';
import { fxSounds } from '../../src/audio/effects';
import { ALWAYS, soundsOfBlock, soundsOfItem } from '../../src/audio/foresee';
import { QUIET, ambientOf, mobCategory, mobKey, mobSays, mobStep, mobSwim, mobTurns, type Speaker } from '../../src/audio/voices';
import { HALLS, Soundscape, type Surroundings } from '../../src/audio/Soundscape';
import { UiSounds } from '../../src/audio/UiSounds';
import { MUSIC } from '../../src/audio/music';
import type { SoundName } from '../../src/audio/names';
import { DISCS } from '../../src/inventory/discs';
import { MOBS, MOB_AGGRESSIVE, MOB_ANGRY, MOB_BABY, MOB_ROLLED, MOB_SITTING, MOB_TAME, MOB_TYPES, familyOf, type MobType } from '../../src/mobs/defs';
import type { FxKind, MenuSnapshot, MobEvent } from '../../src/game/protocol';
import type { InventorySnapshot, ItemStack } from '../../src/inventory/Inventory';
import * as B from '../../src/world/blocks';
import { SOUND_GROUPS, creditsHtml, soundGroup } from '../../src/ui/Menus';
import INDEX from '../../src/audio/bank/index.json';
import { S, field } from './fighters';

/** Listens instead of playing. */
function ears() {
  const heardNames: string[] = [], loops = new Map<string, { name: string; volume: number }>();
  const engine = {
    play: (n: SoundName, _o?: PlayOptions) => { expect(hasSound(n), n).toBe(true); heardNames.push(n); },
    setLoop: (k: string, n: SoundName | null, v = 1) => { if (n && v > 0) { expect(hasSound(n), n).toBe(true); loops.set(k, { name: n, volume: v }); } else loops.delete(k); },
  } as unknown as SoundEngine;
  return { engine, names: heardNames, loops, take: () => heardNames.splice(0) };
}
const speaker = (type: MobType, flags = 0, more: Partial<Speaker> = {}): Speaker => ({ type, flags, ...more });

describe('the recordings', () => {
  it('every event lies in its file, one after another, and has a category', () => {
    const ends = new Map<number, number>();
    const spans: [number, number, number, string][] = [];
    for (const [name, [group, category, v]] of Object.entries(INDEX.events) as [string, [number, number, number[]]][]) {
      expect(INDEX.groups[group], name).toBeTruthy();
      expect(SOUND_CATEGORIES, name).toContain(INDEX.categories[category]);
      expect(v.length % 3, name).toBe(0);
      expect(v.length, name).toBeGreaterThan(0);
      for (let i = 0; i < v.length; i += 3) { expect(v[i + 1], name).toBeGreaterThan(300); expect(v[i + 2], name).toBeGreaterThan(0.02); spans.push([group, v[i], v[i + 1], name]); }
    }
    spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [g, at, len, name] of spans) { expect(at, name).toBeGreaterThanOrEqual(ends.get(g) ?? 0); ends.set(g, at + len); }
    for (const [name, [of]] of Object.entries(INDEX.same) as [string, [string, number, number]][]) expect(of in INDEX.events, name).toBe(true);
  });

  it('there are over nine hundred sounds, and what is heard again and again has several forms', () => {
    expect(ALL_SOUNDS.length).toBeGreaterThan(900);
    for (const n of ['block.stone.step', 'block.grass.step', 'block.wood.step', 'block.gravel.break', 'block.stone.hit', 'entity.zombie.ambient', 'entity.cow.ambient', 'entity.piglin.ambient', 'entity.player.hurt', 'entity.player.attack.strong'] as SoundName[]) expect(variantCount(n), n).toBeGreaterThanOrEqual(3);
  });

  it('sounds fade in a straight line to silence at 16 blocks for each unit of volume, as in vanilla', () => {
    expect(heard(1, 0)).toBe(1);
    expect(heard(1, 8)).toBeCloseTo(0.5);
    expect(heard(1, 16)).toBe(0);
    expect(heard(0.5, 8)).toBeCloseTo(0.25);
    expect(heard(4, 32)).toBeCloseTo(0.5);
    expect(heard(4, 64)).toBe(0);
  });

  it('each is listed on one page of the Sound Test, and no page is empty', () => {
    const pages = new Map<string, number>();
    for (const n of ALL_SOUNDS) pages.set(soundGroup(n), (pages.get(soundGroup(n)) ?? 0) + 1);
    expect([...pages.keys()].sort()).toEqual([...SOUND_GROUPS].sort());
    expect(soundGroup('block.grass.step')).toBe('Block Materials');
    expect(soundGroup('block.chest.open')).toBe('Other Blocks');
    expect(soundGroup('entity.cow.ambient')).toBe('Animals');
    expect(soundGroup('entity.baby_cow.ambient')).toBe('Animals');
    expect(soundGroup('entity.ghast.ambient')).toBe('Monsters');
    expect(soundGroup('entity.player.attack.crit')).toBe('Player');
    expect(soundGroup('entity.lightning_bolt.thunder')).toBe('Surroundings');
    expect(soundGroup('ui.craft')).toBe('Menus & Matches');
  });

  it('the credits show as a list with links, and nothing of them runs', () => {
    const html = creditsHtml('# Who\n\n| Author | Licence | Source | Recordings used |\n| --- | --- | --- | --- |\n| A <b> | [CC0](https://a.example/x) | [source](javascript:alert) | 2: `a`, b |');
    expect(html).toContain('<h3>Who</h3>');
    expect(html).toContain('A &lt;b&gt; &middot; <a href="https://a.example/x"');
    expect(html).not.toContain('href="javascript');
    expect(html).not.toContain('Recordings used');
  });
});

describe('blocks', () => {
  const by = (name: string) => blockSounds(B.blockByName(`blockbound:${name}`)!.id);
  it('every block breaks, is placed, hit, walked and fallen on with sounds that exist', () => {
    for (const b of B.BLOCKS) { const s = blockSounds(b.id); for (const n of [s.break, s.place, s.hit, s.step, s.fall]) expect(hasSound(n), `${b.name}: ${n}`).toBe(true); expect(s.volume).toBeGreaterThan(0); expect(s.pitch).toBeGreaterThan(0); }
  });

  it('different materials sound different', () => {
    const names = ['stone', 'oak_planks', 'dirt', 'grass_block', 'sand', 'snow_block', 'glass', 'white_wool', 'netherrack', 'soul_sand', 'soul_soil', 'basalt', 'nether_bricks', 'crimson_planks', 'crimson_nylium', 'ancient_debris', 'netherite_block', 'bone_block', 'shroomlight', 'gilded_blackstone', 'nether_wart_block', 'lantern', 'iron_chain', 'lodestone', 'iron_block', 'copper_block', 'honeycomb_block'].filter((n) => B.blockByName(`blockbound:${n}`));
    expect(names.length).toBeGreaterThan(22);
    const steps = names.map((n) => by(n).step);
    expect(new Set(steps).size, steps.join()).toBeGreaterThanOrEqual(names.length - 2);
    expect(by('dirt').break).toBe('block.gravel.break');
    expect(by('oak_log').step).toBe('block.wood.step');
    expect(by('crimson_stem').step).not.toBe(by('oak_log').step);
    expect(by('nether_gold_ore').break).not.toBe(by('iron_ore').break);
  });

  it('every door, trapdoor, gate, button, plate and lever has a sound both ways, and iron is not wood', () => {
    for (const b of B.BLOCKS) {
      if (/_door$|trapdoor|fence_gate/.test(b.name)) for (const o of [true, false]) expect(hasSound(openSound(b.name, o)), openSound(b.name, o)).toBe(true);
      if (/_button|pressure_plate|lever/.test(b.name)) for (const o of [true, false]) expect(hasSound(clickSound(b.name, o)), clickSound(b.name, o)).toBe(true);
    }
    expect(openSound('blockbound:iron_door', true)).not.toBe(openSound('blockbound:oak_door', true));
    expect(openSound('blockbound:crimson_door', true)).not.toBe(openSound('blockbound:oak_door', true));
    expect(clickSound('blockbound:stone_button', true)).not.toBe(clickSound('blockbound:oak_button', true));
  });
});

describe('effects', () => {
  const KINDS: FxKind[] = ['itemBurn', 'extinguish', 'boil', 'chargeAnchor', 'smith', 'setAnchor', 'ignite', 'leash', 'fillWater', 'fillLava', 'emptyWater', 'emptyLava', 'till', 'equip', 'splash', 'bonemeal', 'hiveEnter', 'hiveExit', 'shearHive', 'fillBottle', 'milk', 'dye', 'eggThrow', 'blink', 'doorBang', 'doorBreak', 'attackStrong', 'attackWeak', 'attackCrit', 'attackSweep', 'attackKnockback', 'attackNoDamage', 'arrowHit', 'bowShoot', 'crossbowLoad', 'crossbowShoot', 'anvilLand', 'anvilBreak', 'anvilUse', 'enchant', 'grind', 'brew', 'shieldBlock', 'shieldBreak', 'clickOn', 'clickOff', 'doorOpen', 'doorClose', 'pickBerries', 'levelUp', 'spearJab', 'spearHit', 'spearLunge', 'spearReady', 'cast', 'reel', 'bobberSplash', 'fishBites', 'loom', 'ghastling', 'strip', 'carve', 'lodestone', 'campfireOut', 'signGlow', 'signWax', 'signWaxed', 'shelfPut', 'shelfTake', 'shelfSwap', 'campfireAdd'];
  it('everything that happens in the world is heard, each in its own way', () => {
    const names = new Set<string>();
    for (const k of KINDS) { const s = fxSounds(k); expect(s.length, k).toBeGreaterThan(0); for (const h of s) { expect(hasSound(h.name), `${k}: ${h.name}`).toBe(true); expect(h.volume, k).toBeGreaterThan(0); expect(h.pitch, k).toBeGreaterThan(0.2); names.add(h.name); } }
    // Only a few share one (fire going out, water boiling off; a float splashing and a bite).
    expect(names.size).toBeGreaterThan(KINDS.length - 6);
  });
  it('things thrown, worn, placed and milked are told apart', () => {
    const one = (k: FxKind, id: string, p?: number) => fxSounds(k, id, p)[0].name;
    expect(new Set(['snowball', 'egg', 'ender_pearl', 'splash_healing_potion', 'experience_bottle'].map((i) => one('eggThrow', `blockbound:${i}`))).size).toBe(5);
    expect(new Set(['leather', 'chainmail', 'iron', 'golden', 'diamond', 'netherite'].map((m) => one('equip', m))).size).toBe(6);
    expect(one('milk', 'goat')).not.toBe(one('milk', 'cow'));
    expect(one('place', 'blockbound:sand')).toBe('block.sand.place');
    expect(new Set([0, 1, 2].map((p) => one('crossbowLoad', '', p))).size).toBe(3);
  });
});

describe('mobs', () => {
  it('every one of them has a voice of its own: idle, hurt and dying', () => {
    const own = new Map<string, MobType>();
    for (const type of MOB_TYPES) {
      const s = speaker(type, 0, { wet: true, extra: { variant: familyOf(type) === 'slime' ? '2' : undefined, peek: type === 'shulker' ? 30 : undefined } as never });
      for (const ev of ['hurt', 'death'] as MobEvent[]) {
        const said = mobSays(s, ev);
        expect(said.length, `${type} ${ev}`).toBe(1);
        expect(hasSound(said[0].name), said[0].name).toBe(true);
        expect(said[0].name, type).toContain(`.${mobKey(type)}.`);
        expect(own.get(said[0].name) ?? type, said[0].name).toBe(mobKey(type) === 'llama' ? own.get(said[0].name) ?? type : type);
        own.set(said[0].name, type);
      }
      const idle = Array.from({ length: 60 }, () => ambientOf({ ...s, wet: false })).filter((n): n is SoundName => n !== null);
      if (!QUIET.has(type)) expect(idle.length, type).toBeGreaterThan(0);
      for (const n of idle) { expect(hasSound(n), n).toBe(true); expect(n, type).toContain(`.${mobKey(type)}.`); }
    }
  });

  it('the young are heard as young: a voice of their own, or a higher one', () => {
    for (const type of MOB_TYPES) {
      const grown = mobSays(speaker(type), 'hurt')[0], young = mobSays(speaker(type, MOB_BABY), 'hurt')[0];
      expect(young.name !== grown.name || young.pitch > grown.pitch, type).toBe(true);
    }
    expect(ambientOf(speaker('pig', MOB_BABY))).toBe('entity.baby_pig.ambient');
    expect(mobSays(speaker('pig', MOB_BABY), 'ambient')[0].pitch).toBe(1);
  });

  it('walkers have steps of their own or those of the ground, swimmers strokes, fliers neither', () => {
    const steps = MOB_TYPES.map((t) => mobStep(speaker(t), false)?.name).filter(Boolean);
    expect(new Set(steps).size).toBeGreaterThan(20);
    for (const n of steps) expect(hasSound(n!), n).toBe(true);
    for (const t of ['bee', 'bat', 'ghast', 'blaze', 'phantom'] as MobType[]) expect(mobStep(speaker(t), false)).toBeNull();
    expect(mobStep(speaker('horse'), true)!.name).not.toBe(mobStep(speaker('horse'), false)!.name);
    for (const t of MOB_TYPES) { const n = mobSwim(t); if (n) expect(hasSound(n), n).toBe(true); }
  });

  it('mood is heard: angry wolves growl, tame cats purr, roused piglins are angry', () => {
    expect(ambientOf(speaker('wolf', MOB_ANGRY))).toBe('entity.wolf.growl');
    expect(ambientOf(speaker('wolf', MOB_TAME, { extra: { health: 5 } as never }), () => 0)).toBe('entity.wolf.whine');
    expect(ambientOf(speaker('cat', MOB_TAME), () => 0.1)).toBe('entity.cat.purreow');
    expect(ambientOf(speaker('piglin', MOB_AGGRESSIVE))).toBe('entity.piglin.angry');
    expect(mobSays(speaker('armadillo', MOB_ROLLED), 'hurt')[0].name).toBe('entity.armadillo.hurt_reduced');
    expect(mobTurns('armadillo', 0, MOB_ROLLED)).toBe('entity.armadillo.roll');
    expect(mobTurns('camel', MOB_SITTING, 0)).toBe('entity.camel.stand');
    expect(mobTurns('pufferfish', 0, 0, 0, 2)).toBe('entity.puffer_fish.blow_up');
  });

  it('what they do is heard as theirs, under the slider of their kind', () => {
    const say = (t: MobType, e: MobEvent) => mobSays(speaker(t), e)[0]?.name;
    expect(say('goat', 'attack')).toBe('entity.goat.ram_impact');
    expect(say('ghast', 'warn')).toBe('entity.ghast.warn');
    expect(say('ghast', 'attack')).toBe('entity.ghast.shoot');
    expect(say('llama', 'spit')).toBe('entity.llama.spit');
    expect(say('blaze', 'spit')).toBe('entity.blaze.shoot');
    expect(say('drowned', 'converted')).toBe('entity.zombie.converted_to_drowned');
    expect(say('villager', 'no')).toBe('entity.villager.no');
    expect(say('chicken', 'egg')).toBe('entity.chicken.egg');
    for (const t of MOB_TYPES) expect(mobCategory(t), t).toBe(MOBS[t].category === 'monster' ? 'hostile' : 'friendly');
  });
});

describe('the air', () => {
  const place = (o: Partial<Surroundings>): Surroundings => ({ x: 0, y: 64, z: 0, biome: 'plains', nether: false, underwater: false, rain: 0, sky: 1, light: () => ({ sky: 15, block: 0 }), solid: () => false, masonry: null, ...o });
  it('each part of the Nether hums and stirs in its own way', () => {
    const hums = new Set<string>(), stirs = new Set<string>();
    for (const biome of ['nether_wastes', 'crimson_forest', 'warped_forest', 'soul_sand_valley', 'basalt_deltas']) {
      const e = ears(), a = new Soundscape(e.engine);
      for (let i = 0; i < 3000; i++) a.tick(place({ biome, nether: true, light: () => ({ sky: 0, block: 0 }) }));
      hums.add(e.loops.get('biome')!.name);
      for (const n of e.names) { expect(n).toContain(`ambient.${biome}.`); stirs.add(n); }
      expect(e.names.length, biome).toBeGreaterThan(12);
    }
    expect(hums.size).toBe(5);
    expect(stirs.size).toBeGreaterThanOrEqual(5);
  });
  it('dark places are heard after a while, lit ones and the open sky never', () => {
    const dark = ears(), lit = ears(), open = ears();
    const [d, l, o] = [dark, lit, open].map((e) => new Soundscape(e.engine));
    for (let i = 0; i < 13000; i++) { d.tick(place({ sky: 0, light: () => ({ sky: 0, block: 0 }) })); l.tick(place({ sky: 0, light: () => ({ sky: 0, block: 7 }) })); o.tick(place({})); }
    expect(dark.names).toEqual(['ambient.cave', 'ambient.cave']);
    expect(lit.names).toEqual([]);
    expect(open.names).toEqual([]);
  });
  it('rain falls outside, drums on a roof, and is not heard deep below; water closes over the ears', () => {
    const e = ears(), a = new Soundscape(e.engine);
    a.tick(place({ rain: 1 }));
    expect([...e.loops.keys()]).toEqual(['rain']);
    a.tick(place({ rain: 1, sky: 0.6 }));
    expect(e.loops.get('roof')!.volume).toBeGreaterThan(e.loops.get('rain')!.volume);
    a.tick(place({ rain: 1, sky: 0 }));
    expect(e.loops.size).toBe(0);
    a.tick(place({ underwater: true }));
    a.tick(place({ underwater: true }));
    expect(e.loops.get('sea')!.name).toBe('ambient.underwater.loop');
    a.tick(place({}));
    expect(e.names).toEqual(['ambient.underwater.enter', 'ambient.underwater.exit']);
    a.tick(place({ nether: true, biome: 'nether_wastes', masonry: 'nether_fortress' }));
    expect(e.loops.get('masonry')!.name).toBe('ambient.nether_fortress.loop');
    a.hush();
    expect(e.loops.size).toBe(0);
  });
  it('old places have an air of their own, and something stirs in the deep ones', () => {
    for (const [name, hall] of Object.entries(HALLS)) {
      const e = ears(), a = new Soundscape(e.engine);
      for (let i = 0; i < 4000; i++) a.tick(place({ masonry: hall }));
      const hum = e.loops.get('masonry')?.name;
      expect(hum, name).toBe(hall === 'mineshaft' ? undefined : `ambient.${hall}.loop`);
      if (hum) expect(hasSound(hum as SoundName), name).toBe(true);
      const deep = ['ancient_city', 'trial_chambers', 'mineshaft'].includes(hall);
      expect(new Set(e.names), name).toEqual(new Set(deep ? [`ambient.${hall}.additions`] : []));
    }
  });
  it('there is music for the Overworld, the Nether and the menu, and a piece on every disc', () => {
    for (const g of ['overworld', 'nether', 'menu'] as const) expect(MUSIC.filter((m) => m.group === g).length, g).toBeGreaterThanOrEqual(2);
    for (const d of DISCS) { const p = MUSIC.find((m) => m.id === d.piece)!; expect(p, d.item).toBeTruthy(); expect(Math.abs(p.seconds - d.seconds)).toBeLessThan(1); expect(d.title).toBe(`${p.author} - ${p.title}`); }
  });
});

describe('screens', () => {
  const bag = (cursor: ItemStack | null, slots: (ItemStack | null)[] = []): InventorySnapshot => ({ slots, cursor, selected: 0, armor: [], offhand: null }) as unknown as InventorySnapshot;
  it('picking up, putting down, moving, dropping and crafting are told apart', () => {
    const e = ears(), u = new UiSounds(e.engine), stone = S('stone', 4);
    u.menuChanged({ id: 1, kind: 'crafting', slots: [] } as unknown as MenuSnapshot);
    const go = (slot: number, shift: boolean, after: InventorySnapshot) => { u.clicked(slot, shift); u.inventory(after); return e.take(); };
    u.inventory(bag(null, [stone]));
    expect(go(0, false, bag(stone))).toEqual(['ui.item.pick']);
    expect(go(1, false, bag(null, [null, stone]))).toEqual(['ui.item.place']);
    expect(go(1, false, bag(null, [null, stone]))).toEqual([]);
    expect(go(1, true, bag(null, [S('stone', 4), S('dirt')]))).toEqual(['ui.item.move']);
    expect(go(100, false, bag(S('stick'), [S('stone', 4), S('dirt')]))).toEqual(['ui.craft']);
    expect(go(-999, false, bag(null, [S('stone', 4), S('dirt')]))).toEqual(['ui.item.drop']);
  });
  it('a chest is heard by its lid, other screens open and close; a furnace says when something is done', () => {
    const e = ears(), u = new UiSounds(e.engine), furnace = (n: number) => ({ id: 2, kind: 'furnace', slots: [null, null, n ? S('iron_ingot', n) : null] }) as unknown as MenuSnapshot;
    const chest = { id: 1, kind: 'chest', slots: [] } as unknown as MenuSnapshot;
    u.menuChanged(chest); u.opened(chest); u.closed();
    expect(e.take()).toEqual([]);
    u.menuChanged(furnace(0)); u.opened(furnace(0)); u.menuChanged(furnace(1)); u.menuChanged(furnace(1)); u.menuChanged(furnace(0)); u.closed();
    expect(e.take()).toEqual(['ui.screen.open', 'ui.smelted', 'ui.screen.close']);
  });
  it('a match counts down, starts, and ends well or badly', () => {
    const e = ears(), u = new UiSounds(e.engine);
    for (let t = 100; t > 0; t--) u.fight('countdown', t, null);
    u.fight('fight', 100, null); u.fight('fight', 99, null); u.fight('over', null, true); u.fight('countdown', 90, null); u.fight('fight', 9, null); u.fight('done', null, false);
    expect(e.names).toEqual(['match.countdown', 'match.countdown', 'match.countdown', 'match.start', 'match.round_won', 'match.start', 'match.defeat']);
  });
});

describe('heard by everyone near (the server)', () => {
  it('the first to look into a chest lifts its lid, the last lets it fall', () => {
    const f = field(), { a, b } = f, names = (w: typeof a) => w.of('sound').map((m) => m.name);
    f.world.setBlock(0, 64, 5, B.BLOCKS.find((x) => /:chest$/.test(x.name) || /:chest\[/.test(x.name))!.id);
    b.p.z = 6.5; a.p.z = 7.5; a.p.yaw = b.p.yaw = 0;
    const use = (w: typeof a) => w.send({ t: 'placeBlock', x: 0, y: 64, z: 5, face: 4 } as never);
    use(a); f.run(1);
    expect(a.p.menu).toBeTruthy();
    use(b); f.run(1);
    expect(names(a)).toEqual(['block.chest.open']);
    expect(names(b)).toEqual(['block.chest.open']);
    a.send({ t: 'closeInventory' }); f.run(1);
    expect(names(b)).toEqual(['block.chest.open']);
    b.send({ t: 'closeInventory' }); f.run(1);
    expect(names(a)).toEqual(['block.chest.open', 'block.chest.close']);
  });
  it('sounds carry sixteen blocks, and farther when louder', () => {
    const f = field();
    f.b.p.x = 30;
    f.server.sound('entity.villager.yes', 0, 64, 8);
    f.server.sound('entity.enderman.stare', 0, 64, 8, 2.5, 0.9);
    expect(f.a.of('sound').map((m) => [m.name, m.volume, m.pitch])).toEqual([['entity.villager.yes', undefined, undefined], ['entity.enderman.stare', 2.5, 0.9]]);
    expect(f.b.of('sound').map((m) => m.name)).toEqual(['entity.enderman.stare']);
  });
  it('a door says which wood it is of', () => {
    const f = field();
    f.world.setBlock(0, 64, 6, B.BLOCKS.find((x) => x.name.startsWith('blockbound:crimson_trapdoor'))!.id);
    f.a.send({ t: 'placeBlock', x: 0, y: 64, z: 6, face: 4 } as never); f.run(1);
    const fx = f.b.msgs.find((m) => m.t === 'fx' && m.kind === 'doorOpen') as { id?: string } | undefined;
    expect(fx?.id).toContain('crimson_trapdoor');
  });
  it('a record put into a jukebox that already stood there is news: what was told before does not change by itself', () => {
    const f = field(), told = () => f.a.of('blockData').filter((m) => m.x === 0 && m.z === 6).map((m) => (m.data.kind === 'jukebox' ? m.data.disc?.item ?? null : 'other'));
    f.world.setBlock(0, 64, 6, B.BLOCKS.find((x) => x.name === 'blockbound:jukebox')!.id);
    f.run(2);
    expect(told()).toEqual([null]);
    f.a.p.inventory.slots[f.a.p.inventory.selected] = { item: 'blockbound:music_disc_pigstep', count: 1 };
    f.a.send({ t: 'placeBlock', x: 0, y: 64, z: 6, face: 4 } as never); f.run(2);
    expect(told()).toEqual([null, 'blockbound:music_disc_pigstep']);
  });
  it("a crossbow's arrow lands with a sound of its own, and a portal going out is heard once", () => {
    const f = field(), names = () => f.a.of('sound').map((m) => m.name);
    const shoot = (crossbow: boolean) => { const a = f.server.entities.spawnArrow(0, 66, 2); a.crossbow = crossbow; a.vy = -1; f.run(8); };
    shoot(false); expect(names()).not.toContain('item.crossbow.hit');
    shoot(true); expect(names()).toContain('item.crossbow.hit');
    for (let x = -1; x <= 2; x++) for (let y = 0; y <= 4; y++) if (x < 0 || x > 1 || y < 1 || y > 3) f.world.setBlock(x, 64 + y, -3, B.OBSIDIAN);
    expect(f.server.portals.light(0, 65, -3)).toBe(true);
    f.world.setBlock(-1, 66, -3, B.AIR); f.run(3);
    expect(names().filter((n) => n === 'block.portal.break')).toHaveLength(1);
  });
});

describe('what is got ready before it is heard', () => {
  it('knows the sounds of what is in the hand and of what one can open', () => {
    expect(soundsOfItem('blockbound:bow')).toContain('entity.arrow.shoot');
    expect(soundsOfItem('blockbound:mace')).toEqual(expect.arrayContaining(['item.mace.smash_ground', 'entity.player.attack.strong']));
    expect(soundsOfItem('blockbound:bread')).toContain('entity.generic.eat');
    expect(soundsOfItem('blockbound:dirt')).toEqual([]);
    const id = (n: string) => B.BLOCKS.find((b) => b.name.startsWith(`blockbound:${n}`))!.id;
    expect(soundsOfBlock(id('chest'))).toEqual(['block.chest.open', 'block.chest.close']);
    expect(soundsOfBlock(id('iron_door'))).toEqual(['block.iron_door.open', 'block.iron_door.close']);
    expect(soundsOfBlock(id('stone'))).toEqual([]);
    for (const n of ALWAYS) expect(hasSound(n), n).toBe(true);
    expect(ALWAYS.length).toBeGreaterThan(24); // none was written wrong and left out
  });
});
