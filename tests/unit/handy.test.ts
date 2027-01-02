import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import { HORNS } from '../../src/inventory/handItems';
import { craftingResult } from '../../src/inventory/recipes';

type Field = ReturnType<typeof field>;
const heard = (f: Field, name: string, who = f.a): { volume?: number }[] => who.msgs.filter((m) => m.t === 'sound' && m.name === name) as never;

describe('a goat horn', () => {
  it('is heard far away, one call for each kind, and rests for seven seconds, all of them together', () => {
    HORNS.forEach((h, n) => {
      const f = field();
      f.a.hold(S(`${h}_goat_horn`));
      f.b.p.x = 200;
      f.a.send({ t: 'startUse' });
      expect([h, heard(f, `item.goat_horn.sound.${n}`, f.b).length, heard(f, `item.goat_horn.sound.${n}`)[0]?.volume]).toEqual([h, 1, 16]);
    });
    const f = field();
    f.a.hold(S('sing_goat_horn'));
    f.a.send({ t: 'startUse' });
    f.run(5);
    f.a.send({ t: 'stopUse' });
    f.a.hold(S('call_goat_horn'));
    f.a.send({ t: 'startUse' });
    expect([f.a.p.using, heard(f, 'item.goat_horn.sound.5').length]).toEqual([null, 0]);
    f.run(140);
    f.a.send({ t: 'startUse' });
    expect(heard(f, 'item.goat_horn.sound.5').length).toBe(1);
    f.run(145);
    expect(f.a.p.using).toBeNull();
  });
});

describe('a spyglass', () => {
  it('is held up until it is let go, for a minute at most', () => {
    const f = field();
    f.a.hold(S('spyglass'));
    f.a.send({ t: 'startUse' });
    expect(heard(f, 'item.spyglass.use').length).toBe(1);
    f.run(600);
    expect(f.a.p.using?.item).toBe('blockbound:spyglass');
    f.a.send({ t: 'stopUse' });
    expect([f.a.p.using, heard(f, 'item.spyglass.stop_using').length]).toEqual([null, 1]);
    f.a.send({ t: 'startUse' });
    f.run(1201);
    expect(f.a.p.using).toBeNull();
  });
  it('is made of an amethyst shard over two copper ingots', () => {
    expect(craftingResult([null, S('amethyst_shard'), null, null, S('copper_ingot'), null, null, S('copper_ingot'), null], 3)).toEqual(S('spyglass'));
  });
});
