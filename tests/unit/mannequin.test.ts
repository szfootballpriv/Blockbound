import { describe, expect, it } from 'vitest';
import { rig } from './circuits';
import { S, field } from './fighters';
import { plain } from '../../src/commands/rich';
import * as B from '../../src/world/blocks';
import { FACES, loadMannequin } from '../../src/mobs/mannequin';
import { PLAYER_SLEEPING } from '../../src/game/protocol';
import type { Mob } from '../../src/server/mobs/Mob';

const op = () => {
  const r = rig(2), me = r.player(0.5, 64, 0.5, 'creative', 'Steve');
  me.p.rank = 4;
  return { r, me, run: (text: string) => { me.got.length = 0; r.server.commands.typed(r.server, me.p, text); return me.got.flatMap((m) => (m.t === 'line' ? [plain(m.text)] : [])); }, last: () => [...r.server.mobs.mobs.values()].at(-1)! };
};
const stand = (o: ReturnType<typeof op>, nbt = ''): Mob => { expect(o.run(`/summon mannequin 4.5 64 4.5 ${nbt}`.trim()).join()).toContain('Summoned new'); return o.last(); };

describe('a mannequin', () => {
  it('stands there with twenty hearts and a half, does nothing of itself and is kept', () => {
    const o = op(), m = stand(o);
    expect([m.type, m.health, m.maxHealth, m.width, m.height]).toEqual(['mannequin', 20, 20, 0.6, 1.8]);
    const { x, y, z, yaw } = m;
    o.r.run(200);
    expect([m.x, m.y, m.z, m.yaw, m.alive]).toEqual([x, y, z, yaw, true]);
    expect(m.extra()!.man).toEqual({});
    const back = o.r.server.mobs.load(structuredClone(m.save()))!;
    expect([back.type, back.persistent]).toEqual(['mannequin', true]);
  });
  it('takes what Java says of one', () => {
    const o = op(), m = stand(o, '{pose:"crouching",immovable:1b,description:[{text:"Shop"},{text:" open"}],main_hand:"left",hidden_layers:["hat","jacket"],profile:{texture:"entity/player/wide/alex"},CustomName:"Mira",equipment:{head:{id:"diamond_helmet"},mainhand:{id:"iron_sword"}},Rotation:[90f,0f]}');
    expect(m.man).toEqual({ pose: 'crouching', still: true, says: 'Shop open', bare: 3, outfit: FACES.alex });
    expect([m.lefty, m.customName, m.height, m.equipment.head!.item]).toEqual([true, 'Mira', 1.5, 'blockbound:diamond_helmet']);
    const back = o.r.server.mobs.load(structuredClone(m.save()))!;
    expect(back.man).toEqual(m.man);
    expect(back.yaw).toBeCloseTo(m.yaw);
    for (const [pose, h] of [['swimming', 0.6], ['fall_flying', 0.6], ['sleeping', 0.2], ['standing', 1.8]] as const) expect(stand(o, `{pose:"${pose}"}`).height).toBe(h);
    expect(stand(o, '{hide_description:1b,description:"never seen"}').man!.says).toBe(null);
    for (const bad of ['{pose:"dancing"}', '{main_hand:"both"}', '{hidden_layers:["shoes"]}', '{profile:{texture:"entity/player/wide/nobody"}}']) expect(o.run(`/summon mannequin 4 64 4 ${bad}`).join(), bad).toMatch(/Invalid|Unknown|no face/);
    expect(o.run('/summon pig 4 64 4 {immovable:1b}').join()).toContain("Nothing is known of 'immovable'");
  });
  it('wears what somebody here wears when it is told their name', () => {
    const o = op(), outfit = { shirt: 'pink', hair: 'white', skin: 'dark' } as const;
    Object.assign(o.r.player(8.5, 64, 8.5, 'survival', 'p2').p, { name: 'Lena', outfit });
    expect(stand(o, '{profile:"lena"}').man).toMatchObject({ of: 'lena', outfit });
    expect(stand(o, '{profile:{name:"Nobody"}}').man).toEqual({ of: 'Nobody' });
  });
  it('can be struck, thrown back and killed like a player, and leaves nothing; one that is immovable stays', () => {
    const f = field();
    const put = (still: boolean) => { const m = f.server.mobs.spawn('mannequin', 0.5, 64, 6.5, 0); if (still) m.man = { still: true }; return m; };
    const m = put(false);
    f.a.hold(S('iron_sword'));
    f.a.send({ t: 'attack', id: m.id } as never);
    f.run(20);
    expect(m.health).toBeLessThan(20);
    expect(m.z).toBeLessThan(6.2);
    f.server.mobs.hurt(m, 100, { cause: 'generic' });
    f.run(30);
    expect(m.removed).toBe(true);
    expect([...f.server.entities.all()].length).toBe(0);
    const n = put(true);
    f.a.send({ t: 'attack', id: n.id } as never);
    f.world.setBlock(0, 63, 6, B.AIR);
    f.run(20);
    expect(n.health).toBeLessThan(20);
    expect([n.x, n.y, n.z]).toEqual([0.5, 64, 6.5]);
  });
  it('falls when the ground goes, if it may move', () => {
    const o = op(), m = stand(o);
    for (let y = 63; y > 61; y--) o.r.world.setBlock(4, y, 4, B.AIR);
    o.r.run(40);
    expect(m.y).toBeLessThan(63);
  });
  it('what was kept of one is made safe', () => {
    expect(loadMannequin({ pose: 'x', still: 1, says: 5, bare: 4000, of: 7, outfit: { shirt: 'plaid' } })).toEqual({});
    expect(loadMannequin(null)).toEqual({});
  });
});

describe('totems and absorption', () => {
  it('save whoever holds one, mob or mannequin, but not from the void or /kill', () => {
    const f = field();
    for (const type of ['mannequin', 'zombie'] as const) for (const hand of ['main', 'off'] as const) {
      const m = f.server.mobs.spawn(type, 0.5, 64, 5.5, 0);
      if (hand === 'main') m.setEquip('mainhand', S('totem_of_undying')); else m.setOffhand(S('totem_of_undying'));
      m.addEffect('slowness', 500, 0);
      f.server.mobs.hurt(m, 100, { cause: 'generic' });
      expect([m.alive, m.health, m.equipment.mainhand ?? null, m.offhand], `${type} ${hand}`).toEqual([true, 1, null, null]);
      expect(m.effects.has('slowness')).toBe(false);
      expect(m.effects.get('fire_resistance')).toMatchObject({ duration: 800 });
      expect(m.soak).toBe(8);
      f.run(12);
      f.server.mobs.hurt(m, 5, { cause: 'generic' });
      expect(m.soak).toBeLessThan(8);
      expect(m.alive).toBe(true);
      f.server.mobs.remove(m);
    }
    const g = f.server.mobs.spawn('zombie', 0.5, 64, 5.5, 0);
    g.setOffhand(S('totem_of_undying'));
    f.server.mobs.kill(g);
    expect(g.alive).toBe(false);
  });
});

describe('somebody asleep', () => {
  it('is seen lying in the bed, the way it lies', () => {
    for (const [facing, yaw] of [['north', 0], ['south', Math.PI], ['west', Math.PI / 2], ['east', -Math.PI / 2]] as const) {
      const f = field(), [dx, dz] = B.FACING_STEP[facing];
      f.world.setBlock(0, 64, 6, B.blockIdByName(`blockbound:white_bed_foot_${facing}`)); f.world.setBlock(dx, 64, 6 + dz, B.blockIdByName(`blockbound:white_bed_head_${facing}`));
      f.server.setDayTime(14000);
      expect(f.server.useBed(f.a.p, 0, 64, 6), facing).toBe(true);
      f.run(3);
      const told = f.b.msgs.flatMap((m) => (m.t === 'playerData' ? [m] : [])).at(-1)!;
      expect(told.flags & PLAYER_SLEEPING).toBe(PLAYER_SLEEPING);
      expect(Math.cos(told.look!.bed! - yaw), facing).toBeCloseTo(1);
      f.server.wake(f.a.p, false);
      f.run(3);
      const up = f.b.msgs.flatMap((m) => (m.t === 'playerData' ? [m] : [])).at(-1)!;
      expect([up.flags & PLAYER_SLEEPING, up.look?.bed]).toEqual([0, undefined]);
    }
  });
});
