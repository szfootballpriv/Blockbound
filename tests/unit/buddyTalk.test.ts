import { describe, expect, it } from 'vitest';
import { apart, hear, type Order } from '../../src/buddies/talk';

/** What companions make of what people write to them. */
const NAMES = ['Max', 'Leo', 'Big Zoe'];
const one = (text: string): Partial<Order> | null => hear(text, NAMES).orders[0] ?? null;
const both = (text: string) => hear(text, NAMES).orders;

describe('what it does not know', () => {
  it('is not taken for something else', () => {
    for (const t of ['build a school', 'build me a spaceship', 'build a village', 'make a robot']) expect(hear(t, ['Max']), t).toMatchObject({ orders: [], lost: true });
    expect(hear('build something cool', ['Max']).orders[0].do).toBe('build');
    expect(hear('status', ['Max']).orders).toEqual([{ do: 'ask', about: 'doing' }]);
  });
});

describe('what is asked of a companion', () => {
  const says: [string, Partial<Order> | Record<string, unknown>][] = [
    ['follow me', { do: 'follow' }], ['come with me bro', { do: 'follow' }], ['stop following me', { do: 'stay' }], ['stay here', { do: 'stay' }], ['wait', { do: 'stay' }], ["don't move", { do: 'stay' }],
    ['come here', { do: 'come' }], ['come', { do: 'come' }], ['tp to me', { do: 'come' }], ['stop', { do: 'stop' }], ['stop building', { do: 'stop' }], ['cancel that', { do: 'stop' }],
    ['go home', { do: 'home' }], ['this is home', { do: 'sethome' }], ['set home here', { do: 'sethome' }],
    ['go to 100 -50', { do: 'goto', x: 100, y: null, z: -50 }], ['go to 100 64 -50', { do: 'goto', x: 100, y: 64, z: -50 }],
    ['protect me', { do: 'guard', here: false }], ['guard this house', { do: 'guard', here: true }], ['got my back?', { do: 'guard', here: false }],
    ['get 10 iron', { do: 'get', item: 'blockbound:iron_ingot', n: 10 }], ['can you get me some wood please', { do: 'get', item: '#logs', n: null }], ['get me a stack of cobble', { do: 'get', item: 'blockbound:cobblestone', n: 64 }], ['i need 2 stacks of oak planks', { do: 'get', item: 'blockbound:oak_planks', n: 128 }],
    ['make me a diamond sword', { do: 'get', item: 'blockbound:diamond_sword', n: 1 }], ['craft a chest', { do: 'get', item: 'blockbound:chest', n: 1 }], ['make a pickaxe for yourself', { do: 'get', item: 'tool:pickaxe', self: true }], ['get full iron armor', { do: 'get', item: 'set:iron' }],
    ['find diamonds', { do: 'get', item: 'blockbound:diamond' }], ['get us some food', { do: 'get', item: '#meal' }], ["we need torches", { do: 'get', item: 'blockbound:torch' }], ['get three beds', { do: 'get', item: 'blockbound:white_bed', n: 3 }],
    ['mine some diamonds', { do: 'mine', item: 'blockbound:diamond' }], ['go mining', { do: 'mine', item: null }], ['chop some trees', { do: 'chop' }], ['chop down that tree', { do: 'chop' }],
    ['give me your iron', { do: 'give', item: 'blockbound:iron_ingot' }], ['give me 5 torches', { do: 'give', item: 'blockbound:torch', n: 5 }], ['can i have some food', { do: 'give', item: '#meal' }], ['drop everything', { do: 'dropall' }],
    ['kill that zombie', { do: 'hunt', mobs: expect.arrayContaining(['zombie']) }], ['kill 3 cows', { do: 'hunt', mobs: ['cow'], n: 3 }], ['attack the skeletons', { do: 'hunt', mobs: expect.arrayContaining(['skeleton']) }], ['help me!!', { do: 'fight' }], ['kill all the monsters', { do: 'hunt' }],
    ['build a house', { do: 'build' }], ['build me a big stone castle with a tower', { do: 'build' }], ['can you make a bridge over the river', { do: 'build' }], ['we need a house', { do: 'build' }], ['build a farm', { do: 'build' }], ['make a wall around here', { do: 'build' }],
    ['remove it', { do: 'undo' }], ['tear that down', { do: 'undo' }], ['undo', { do: 'undo' }],
    ['harvest the wheat', { do: 'harvest' }], ['breed the cows', { do: 'breed', mob: 'cow' }], ['breed sheep', { do: 'breed', mob: 'sheep' }], ['light this place up', { do: 'light' }], ['place some torches', { do: 'light' }],
    ['clear 10x12', { do: 'clear', w: 10, d: 12 }], ['flatten this area', { do: 'clear' }], ['dig a tunnel', { do: 'dig', way: 'tunnel', n: 32 }], ['dig a hole', { do: 'dig', way: 'down', n: 10 }], ['kill the pigs', { do: 'hunt', mobs: ['pig'], n: 99 }], ['dig down 20', { do: 'dig', way: 'down', n: 20 }],
    ['store your stuff', { do: 'store' }], ['put everything in the chest', { do: 'store' }], ['go to sleep', { do: 'sleep' }], ['eat something', { do: 'eat' }], ['gear up', { do: 'gear' }], ['do your own thing', { do: 'survive' }], ['explore', { do: 'explore' }],
    ['what are you doing?', { do: 'ask', about: 'doing' }], ['where are you', { do: 'ask', about: 'where' }], ['what do you have', { do: 'ask', about: 'bag' }], ['do you have any iron?', { do: 'ask', about: 'have', item: 'blockbound:iron_ingot' }], ['what can you do', { do: 'ask', about: 'can' }], ['help', { do: 'ask', about: 'can' }], ['hows your health', { do: 'ask', about: 'health' }], ['how are you', { do: 'ask', about: 'how' }],
    ['your name is Steve', { do: 'rename', name: 'steve' }], ['i will call you Bob', { do: 'rename', name: 'bob' }],
    ['hi', { do: 'social', kind: 'hello' }], ['thanks bro', { do: 'social', kind: 'thanks' }], ['good job', { do: 'social', kind: 'praise' }], ['yes', { do: 'yes' }], ['yeah do it', { do: 'yes' }], ['no thanks', { do: 'no' }], ['tell me a joke', { do: 'social', kind: 'joke' }],
  ];
  it.each(says)('%s', (text, want) => { expect(one(text)).toMatchObject(want); });

  it('understands slips of the pen', () => {
    for (const [t, want] of [['folow me', 'follow'], ['get me 10 irom', 'get'], ['biuld a hosue', 'build'], ['get daimonds', 'get'], ['atack the zombi', 'hunt'], ['harvset the crops', 'harvest'], ['folllow me', 'follow']] as const) expect(one(t)?.do, t).toBe(want);
    expect(one('get 5 daimonds')).toMatchObject({ item: 'blockbound:diamond', n: 5 });
    expect(apart('house', 'hosue')).toBe(1);
  });
  it('takes several orders at once, in their order', () => {
    expect(both('get 10 wood and then build a house').map((o) => o.do)).toEqual(['get', 'build']);
    expect(both('kill the zombie and come here').map((o) => o.do)).toEqual(['hunt', 'come']);
    expect(both('get 5 iron and 3 diamonds')).toMatchObject([{ item: 'blockbound:iron_ingot', n: 5 }, { item: 'blockbound:diamond', n: 3 }]);
    expect(both('follow me, then sleep').map((o) => o.do)).toEqual(['follow', 'sleep']);
  });
  it('knows whom it is said to', () => {
    expect(hear('max follow me', NAMES)).toMatchObject({ to: ['Max'], orders: [{ do: 'follow' }] });
    expect(hear('big zoe, get wood', NAMES)).toMatchObject({ to: ['Big Zoe'], orders: [{ do: 'get' }] });
    expect(hear('Max and Leo build a tower', NAMES)).toMatchObject({ to: ['Max', 'Leo'], orders: [{ do: 'build' }] });
    expect(hear('everyone come here', NAMES)).toMatchObject({ to: 'all', orders: [{ do: 'come' }] });
    expect(hear('come here', NAMES).to).toBeNull();
    expect(hear('max', NAMES)).toMatchObject({ to: ['Max'], orders: [], lost: false });
  });
  it('says so when it does not follow', () => {
    expect(hear('the philosophy of quantum bananas', NAMES)).toMatchObject({ orders: [], lost: true });
  });
});
