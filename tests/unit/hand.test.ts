import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { attackStrengthDelay } from '../../src/inventory/items';
import { InteractionController } from '../../src/interaction/InteractionController';
import type { InventorySnapshot } from '../../src/inventory/Inventory';
import { InputState } from '../../src/input/InputState';
import { itemModel } from '../../src/engine/itemModels';
import { viewBob } from '../../src/engine/HeldItem';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

describe('attack speed (vanilla attribute values)', () => {
  it('gives each weapon its recharge time in ticks', () => {
    expect(attackStrengthDelay('blockbound:diamond_sword')).toBeCloseTo(12.5); // 1.6 attacks/s
    expect(attackStrengthDelay('blockbound:wooden_axe')).toBeCloseTo(25); // 0.8
    expect(attackStrengthDelay('blockbound:iron_axe')).toBeCloseTo(20 / 0.9);
    expect(attackStrengthDelay('blockbound:diamond_axe')).toBeCloseTo(20); // 1.0
    expect(attackStrengthDelay('blockbound:stone_pickaxe')).toBeCloseTo(20 / 1.2);
    expect(attackStrengthDelay('blockbound:iron_shovel')).toBeCloseTo(20);
    expect(attackStrengthDelay('blockbound:diamond_hoe')).toBeCloseTo(5); // 4.0
    expect(attackStrengthDelay('blockbound:stone_hoe')).toBeCloseTo(10); // 2.0
    expect(attackStrengthDelay(null)).toBeCloseTo(5); // bare hand: 4.0
    expect(attackStrengthDelay('blockbound:bread')).toBeCloseTo(5);
  });
});

describe('attack strength and miss time (vanilla Player / Minecraft.startAttack)', () => {
  const setup = (item: string | null) => {
    const inv: InventorySnapshot = { slots: [item ? { item, count: 1 } : null, { item: 'blockbound:wooden_axe', count: 1 }], selected: 0, cursor: null };
    let swings = 0;
    const ic = new InteractionController({
      world: flatWorld(1), send: () => undefined, mode: () => 'survival', onGround: () => true, eyesInWater: () => false,
      inventory: () => inv, stats: () => ({ health: 20, food: 20, saturation: 5, air: 300, fire: 0, dead: false } as never),
      swing: () => { swings++; },
    });
    const input = { attack: false, use: false } as InputState;
    const press = (touch = false) => (ic as unknown as { attackPress(touch?: boolean): void }).attackPress(touch);
    return { ic, inv, input, press, swings: () => swings };
  };

  it('recharges over the item delay after a swing at the air', () => {
    const { ic, input, press } = setup('blockbound:diamond_sword');
    for (let i = 0; i < 20; i++) ic.tick(input);
    expect(ic.attackStrength(0)).toBe(1);
    press(); // no target: a miss
    expect(ic.attackStrength(0)).toBe(0);
    for (let i = 0; i < 12; i++) ic.tick(input);
    expect(ic.attackStrength(0)).toBeCloseTo(12 / 12.5);
    expect(ic.attackStrength(1)).toBe(1); // the hand looks one tick ahead
    ic.tick(input);
    expect(ic.attackStrength(0)).toBe(1);
  });

  it('blocks attacking for 10 ticks after a miss in survival, while the button stays down', () => {
    const { ic, input, press, swings } = setup(null);
    input.attack = true;
    press();
    expect(swings()).toBe(1);
    for (let i = 0; i < 9; i++) { ic.tick(input); press(); }
    expect(swings()).toBe(1);
    ic.tick(input);
    press();
    expect(swings()).toBe(2);
  });

  it('letting go ends that block (vanilla Minecraft.continueAttack), so fast clicks all swing', () => {
    const { ic, input, press, swings } = setup(null);
    for (let i = 0; i < 5; i++) { press(); ic.tick(input); }
    expect(swings()).toBe(5);
  });

  it('lets touch taps through right after a miss (no miss lock on touch)', () => {
    const { press, swings, ic } = setup(null);
    press(true);
    press(true);
    expect(swings()).toBe(2);
    expect(ic.attackStrength(0)).toBe(0); // the recharge still restarts
  });

  it('restarts the recharge when a different item is taken in hand', () => {
    const { ic, inv, input } = setup('blockbound:diamond_sword');
    for (let i = 0; i < 20; i++) ic.tick(input);
    expect(ic.attackStrength(0)).toBe(1);
    inv.selected = 1; // wooden axe: 25 ticks
    ic.tick(input);
    expect(ic.attackStrength(0)).toBe(0);
    for (let i = 0; i < 10; i++) ic.tick(input);
    expect(ic.attackStrength(0)).toBeCloseTo(10 / 25);
  });
});

describe('item models', () => {
  it('map the sprite upright onto the bottom-up atlas', () => {
    const g = itemModel('blockbound:diamond_sword').geometry;
    const pos = g.getAttribute('position'), uvl = g.getAttribute('uvl'), nrm = g.getAttribute('normal');
    // The front face's top-left corner (-0.5, 0.5) must sample the image's top row, which is v = 1 in the atlas.
    let found = false;
    for (let i = 0; i < pos.count; i++) {
      if (nrm.getZ(i) === 1 && pos.getX(i) === -0.5 && pos.getY(i) === 0.5) {
        expect(uvl.getX(i)).toBe(0);
        expect(uvl.getY(i)).toBe(1);
        found = true;
      }
    }
    expect(found).toBe(true);
  });

  it('are one texel deep, like vanilla generated item models', () => {
    const g = itemModel('blockbound:iron_pickaxe').geometry;
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.z - b.min.z).toBeCloseTo(1 / 16);
  });
});

describe('view bob (vanilla bobHurt / bobView)', () => {
  it('is the identity at rest', () => {
    const m = viewBob(new THREE.Matrix4(), 0, 0, 0, 0, 0);
    expect(m.equals(new THREE.Matrix4())).toBe(true);
  });

  it('rolls the view anticlockwise as the player dies and dips the hand through a step', () => {
    const roll = viewBob(new THREE.Matrix4(), 0, 0, 20, 0, 0);
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(roll);
    expect(up.x).toBeLessThan(0); // +Z rotation: up tilts towards -X
    // Half a step in (walkDist 0.5) the bob is sideways only; at a whole step it is lowest.
    // A hit tilts the view as far as the player wants it to, down to not at all.
    const angle = (t?: number) => { const q = new THREE.Quaternion().setFromRotationMatrix(viewBob(new THREE.Matrix4(), 0.8, 30, 0, 0, 0, t)); return 2 * Math.acos(Math.min(1, Math.abs(q.w))); };
    expect(angle()).toBeGreaterThan(0.2); expect(angle(0.5)).toBeCloseTo(angle() / 2, 6); expect(angle(0)).toBe(0);
    const step = viewBob(new THREE.Matrix4(), 0, 0, 0, 1, 0.1);
    expect(new THREE.Vector3().applyMatrix4(step).y).toBeCloseTo(-0.1);
  });
});

describe('using an item on a mob', () => {
  // The integrated server answers at once: the bucket is already full when send() returns.
  for (const [mob, before, after] of [['tadpole', 'water_bucket', 'tadpole_bucket'], ['cow', 'bucket', 'milk_bucket']] as const) {
    it(`one click on a ${mob} fills the bucket and does not use the full one as well`, () => {
      const inv: InventorySnapshot = { slots: [{ item: `blockbound:${before}`, count: 1 }], selected: 0, cursor: null };
      const sent: string[] = [];
      const ic = new InteractionController({
        world: flatWorld(1), mode: () => 'survival', onGround: () => true, eyesInWater: () => false,
        inventory: () => inv, stats: () => ({ health: 20, food: 10 } as never), swing: () => undefined,
        send: (m) => { sent.push(m.t); if (m.t === 'interact') inv.slots[0] = { item: `blockbound:${after}`, count: 1 }; },
      });
      ic.updateTarget(0.5, 66, 0.5, 0, -1, 0);
      ic.entityTarget = { id: 7, type: mob } as never;
      (ic as unknown as { use(): void }).use();
      expect(sent).toEqual(['interact']);
      expect(ic.eating).toBeNull();
    });
  }
});

describe('one click is one use', () => {
  const setup = (item: string, mode: 'survival' | 'creative' = 'survival') => {
    const w = flatWorld(1), sent: string[] = [], input = new InputState();
    const ic = new InteractionController({
      world: w, mode: () => mode, onGround: () => true, eyesInWater: () => false,
      send: (m) => {
        if (m.t !== 'placeBlock' && m.t !== 'breakBlock') return;
        sent.push(m.t);
        if (m.t === 'placeBlock') w.setBlock(m.x, m.y + 1, m.z, B.COBWEB); else w.setBlock(m.x, m.y, m.z, B.AIR);
      },
      inventory: () => ({ slots: [{ item, count: 64 }], selected: 0, cursor: null }), stats: () => ({ health: 20, food: 20, saturation: 5, air: 300, fire: 0, dead: false } as never), swing: () => undefined,
    });
    const look = () => ic.updateTarget(8.5, 66.6, 8.5, 0, -1, 0);
    /** A frame as the game runs it: ticks that are due, then the clicks. */
    const frame = (ticks: number) => { for (let i = 0; i < ticks; i++) ic.tick(input); look(); ic.frame(input); look(); };
    frame(1);
    return { input, sent, frame };
  };
  it('places once although a tick falls between the click and its frame', () => {
    const { input, sent, frame } = setup('blockbound:cobweb');
    input.use = true; input.press('use');
    frame(2);
    expect(sent).toEqual(['placeBlock']);
    // A relaxed click: 300 ms are not yet a hold (a player got two blocks out of one click with 200).
    for (let i = 0; i < 6; i++) frame(1);
    expect(sent.length).toBe(1);
    frame(1);
    expect(sent.length).toBe(2);
    for (let i = 0; i < 3; i++) frame(1);
    expect(sent.length).toBe(2);
    frame(1);
    expect(sent.length).toBe(3);
    input.use = false;
    for (let i = 0; i < 9; i++) frame(1);
    expect(sent.length).toBe(3);
  });
  it('places once although the game hangs right after the click, before it hears of the letting go', () => {
    const { input, sent, frame } = setup('blockbound:cobweb');
    input.use = true; input.press('use');
    frame(0); frame(5); frame(5);
    expect(sent).toEqual(['placeBlock']);
    input.use = false; frame(1);
    expect(sent.length).toBe(1);
  });
  it('goes on placing while held', () => {
    const { input, sent, frame } = setup('blockbound:cobweb');
    input.use = true; input.press('use');
    for (let i = 0; i < 8; i++) frame(1);
    expect(sent.length).toBe(2);
    for (let i = 0; i < 4; i++) frame(1);
    expect(sent.length).toBe(3);
  });
  it('breaks once in creative', () => {
    const { input, sent, frame } = setup('blockbound:cobweb', 'creative');
    input.attack = true; input.press('attack');
    frame(2);
    expect(sent).toEqual(['breakBlock']);
  });
});
