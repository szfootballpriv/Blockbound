import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildModel } from '../../src/engine/mobs/model';
import { SKELETON, STRAY, ZOMBIE } from '../../src/engine/mobs/monsters';
import { heldKind, heldMatrix } from '../../src/engine/mobs/MobRenderer';
import { armorModel } from '../../src/engine/player/playerModel';
import { Arrow } from '../../src/server/arrows';
import { EFFECT_COLOURS } from '../../src/mobs/effects';

const PX = 1 / 16;

describe('held items in a mob’s hand (vanilla ItemInHandLayer)', () => {
  it('sorts items by how vanilla holds them', () => {
    expect(heldKind('blockbound:iron_sword')).toBe('handheld');
    expect(heldKind('blockbound:iron_shovel')).toBe('handheld');
    expect(heldKind('blockbound:stick')).toBe('handheld');
    expect(heldKind('blockbound:carrot')).toBe('generated');
    expect(heldKind('blockbound:cobblestone')).toBe('block');
    expect(heldKind('blockbound:bow')).toBe('bow');
  });

  it('puts the item at the fist of a hanging arm, in front of it', () => {
    // Zombie arm: pivot (5, 22, 0), the arm spans x 4..8 and reaches down to y 12.
    const at = new THREE.Vector3().setFromMatrixPosition(heldMatrix('generated', [5, 22, 0], new THREE.Matrix4()));
    expect(at.x / PX).toBeCloseTo(6, 5); // the middle of the arm
    expect(at.y / PX).toBeCloseTo(13, 5); // just above the end of the arm
    expect(at.z / PX).toBeCloseTo(-5, 5); // in front (the mob faces -z)
    const tool = new THREE.Vector3().setFromMatrixPosition(heldMatrix('handheld', [5, 22, 0], new THREE.Matrix4()));
    expect(tool.y / PX).toBeCloseTo(12.5, 5);
    expect(tool.z / PX).toBeCloseTo(-6, 5);
  });

  it('points a sword forward and a little down from a hanging arm, like a wither skeleton’s', () => {
    const m = heldMatrix('handheld', [5, 22, 0], new THREE.Matrix4());
    // The sword's tip is the sprite's top-right corner.
    const tip = new THREE.Vector3(1, 1, 0).transformDirection(m);
    expect(tip.z).toBeLessThan(-0.9);
    expect(tip.y).toBeLessThan(0);
    expect(tip.y).toBeGreaterThan(-0.3);
  });
});

describe('equipment drawn on mobs', () => {
  it('marks the skeleton’s carved bow as a held item, so it hides when the hand holds something else', () => {
    for (const def of [SKELETON, STRAY]) {
      const g = buildModel(def).geometry;
      const group = g.getAttribute('wool').array as Float32Array;
      const bone = g.getAttribute('bone').array as Float32Array;
      let held = 0;
      for (let i = 0; i < group.length; i++) if (group[i] === 2) { held++; expect(bone[i]).toBe(2); } // all on the right arm
      expect(held).toBeGreaterThan(0);
    }
    expect([...(buildModel(ZOMBIE).geometry.getAttribute('wool').array as Float32Array)].every((v) => v === 0)).toBe(true);
  });

  it('builds armor on the same six bones as the humanoid mobs, in the same order', () => {
    const mob = buildModel(ZOMBIE).parts.map((p) => p.name).slice(0, 6);
    for (const slot of ['head', 'chest', 'legs', 'feet'] as const) {
      expect(buildModel(armorModel(slot, 'iron')).parts.map((p) => p.name)).toEqual(mob);
    }
  });
});

describe('tipped arrows', () => {
  it('tell clients their swirl colour', () => {
    const a = new Arrow(1, 0, 70, 0);
    expect(a.state().colour).toBeUndefined();
    a.effect = { id: 'slowness', duration: 600 };
    expect(a.state().colour).toBe(EFFECT_COLOURS.slowness);
  });
});
