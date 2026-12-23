import { describe, expect, it } from 'vitest';
import { BINDS, clashes, isChanged, keyMap, keyName, keyOf, readKeys, withKey } from '../../src/input/bindings';

describe('key binds', () => {
  it('start as in Java, with no key used twice', () => {
    const k = (id: Parameters<typeof keyOf>[1]) => keyOf({}, id);
    expect([k('forward'), k('jump'), k('sneak'), k('sprint'), k('drop'), k('inventory'), k('swapHands'), k('attack'), k('use'), k('pick'), k('chat'), k('players')])
      .toEqual(['KeyW', 'Space', 'ShiftLeft', 'ControlLeft', 'KeyQ', 'KeyE', 'KeyF', 'Mouse0', 'Mouse2', 'Mouse1', 'KeyT', 'Tab']);
    for (const b of BINDS) expect(clashes({}, b.id)).toEqual([]);
    expect(keyMap({}).get('ShiftRight')).toEqual(['sneak']);
    expect(keyMap({}).get('Enter')).toEqual(['chat']);
  });

  it('a changed key works in place of the old one, and one key can do two things', () => {
    let keys = withKey({}, 'inventory', 'KeyI');
    expect(keyMap(keys).get('KeyE')).toBeUndefined();
    expect(keyMap(keys).get('KeyI')).toEqual(['inventory']);
    expect(isChanged(keys, 'inventory')).toBe(true);
    keys = withKey(keys, 'drop', 'KeyI');
    expect(keyMap(keys).get('KeyI')!.sort()).toEqual(['drop', 'inventory']);
    expect(clashes(keys, 'drop')).toEqual(['inventory']);
    expect(withKey(withKey(keys, 'drop', null), 'inventory', 'KeyE')).toEqual({});
  });

  it('the second Shift goes to whoever wants it, and leaves with the first', () => {
    expect(keyMap(withKey({}, 'jump', 'ShiftRight')).get('ShiftRight')).toEqual(['jump']);
    expect(keyMap(withKey({}, 'sneak', 'KeyZ')).get('ShiftRight')).toBeUndefined();
  });

  it('an action can go without a key', () => {
    const keys = withKey({}, 'debug', '');
    expect([...keyMap(keys).values()].flat()).not.toContain('debug');
    expect(clashes(withKey(keys, 'pick', ''), 'pick')).toEqual([]);
    expect(keyName('')).toBe('Not Bound');
  });

  it('what is stored is read back, and rubbish is not', () => {
    const keys = withKey(withKey({}, 'attack', 'KeyR'), 'use', 'Mouse4');
    expect(readKeys(JSON.parse(JSON.stringify(keys)))).toEqual(keys);
    expect(readKeys({ attack: 5, use: '<b>', jump: 'Escape', nothing: 'KeyA', drop: 'KeyQ', pick: 'KeyP' })).toEqual({ pick: 'KeyP' });
    for (const v of [null, 'KeyW', 3, []]) expect(readKeys(v)).toEqual({});
  });

  it('keys are named as printed', () => {
    expect(['KeyW', 'Digit1', 'Space', 'ShiftLeft', 'Mouse0', 'Mouse3', 'ArrowUp', 'Numpad5', 'F3', 'BracketLeft'].map(keyName)).toEqual(['W', '1', 'Space', 'Left Shift', 'Left Button', 'Button 4', 'Up Arrow', 'Keypad 5', 'F3', '[']);
  });
});
