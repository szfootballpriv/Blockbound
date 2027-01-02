import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_BONES, modelFor } from '../../src/engine/mobs/MobRenderer';
import { Pose, buildModel, poseMatrices } from '../../src/engine/mobs/model';
import { newMotion, poseWild } from '../../src/engine/mobs/wild/pose';
import { MOBS, WILD_TYPES, WILD_VARIANTS, type WildType } from '../../src/mobs/defs';

/** The bounds of every vertex as a grown one is drawn standing, in blocks. */
function measure(type: WildType, skin: string): THREE.Box3 {
  const b = buildModel(modelFor(type, skin)), pose = new Pose(b), bones = new Float32Array(MAX_BONES * 16);
  poseWild(pose, type, newMotion(0), { a: 0, age: 10, id: 3, flags: 0, dying: false, headYaw: 0, pitch: 0, hurt: 0 });
  poseMatrices(pose, bones);
  const box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4(), at = b.geometry.attributes.position, of = b.geometry.attributes.bone;
  for (let i = 0; i < at.count; i++) box.expandByPoint(v.fromBufferAttribute(at, i).applyMatrix4(m.fromArray(bones, of.getX(i) * 16)).multiplyScalar(MOBS[type].scale));
  return box;
}

/** Height and length in blocks of each, nose to tail: which is larger than which, and by about how much. */
const SIZES: Record<WildType, [height: number, length: number]> = {
  lion: [1.65, 3.05], tiger: [1.55, 3.1], leopard: [1.3, 2.75], cheetah: [1.45, 2.4], bear: [1.7, 3.2], elephant: [3.8, 5],
  giraffe: [5.4, 3.5], gorilla: [1.7, 1.95], hyena: [1.25, 1.95], bison: [2.1, 3.15], hippo: [1.65, 4.05], crocodile: [0.7, 4.95], shark: [1.75, 5.05],
  rhino: [1.95, 3.9], jaguar: [1.35, 2.7], anaconda: [0.55, 5.5], orca: [2.85, 6.3], eagle: [1, 1.2], blue_whale: [4.4, 28],
  snow_leopard: [1.35, 3], elephant_seal: [1.35, 5.3],
};

describe('how big the wildlife is', () => {
  for (const type of WILD_TYPES) for (const skin of WILD_VARIANTS[type] ?? ['']) it(`${type}${skin && ` (${skin})`}: its model, and the boxes it is hit and moved by`, () => {
    const box = measure(type, skin), size = box.getSize(new THREE.Vector3()), d = MOBS[type], [h, long] = SIZES[type], l = type === 'elephant_seal' && skin === 'cow' ? 4.9 : long; // (she has no trunk)
    expect(Math.abs(size.y - h), `height ${size.y}`).toBeLessThan(0.12);
    expect(Math.abs(size.z - l), `length ${size.z}`).toBeLessThan(0.25);
    if (type === 'orca' || type === 'blue_whale') expect(Math.abs(box.min.y)).toBeLessThan(0.25); // its flippers hang under it
    else expect(box.min.y).toBeCloseTo(0, 1);
    // The box reaches as high as the animal, give or take its ears; its nose is where the blows that hit it land.
    if (type !== 'shark' && type !== 'orca') expect(Math.abs(d.height - size.y)).toBeLessThan(0.2); // its back fin sticks out of it, and out of the water
    expect(Math.abs(d.nose + box.min.z)).toBeLessThan(0.35);
    // The eyes are in the head.
    expect(d.eyeHeight).toBeLessThan(d.height);
    // It is never wider than what it walks as, but for an elephant's ears, a seal's flippers and the fins of those in the sea.
    if (!['elephant', 'gorilla', 'shark', 'orca', 'blue_whale', 'elephant_seal'].includes(type)) expect(size.x).toBeLessThanOrEqual(d.width + 0.05);
  });
});
