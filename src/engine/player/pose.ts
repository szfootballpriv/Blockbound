import type { Pose } from '../mobs/model';

/**
 * How a player stands, walks, strikes, blocks and draws a bow: vanilla's
 * HumanoidModel.setupAnim. The numbers are vanilla's, in its own axes (y
 * down); our models stand the other way up, a half turn about z away, which
 * turns pitch and yaw round and leaves roll alone.
 */
export type ArmPose = 'empty' | 'item' | 'block' | 'bow' | 'crossbowLoad' | 'crossbowAim' | 'spear' | 'hurl' | 'scope' | 'toot';
export interface PlayerPose {
  /** How far stretched out to swim or crawl, 0 to 1. */
  swim?: number;
  /** Walk cycle position and swing amount (vanilla WalkAnimationState). */
  pos: number; amt: number;
  /** Head turn against the body, and its pitch (up is positive), in radians. */
  headYaw: number; pitch: number;
  /** Age in ticks, for the arms' slow sway. */
  time: number;
  /** How far through a swing (0-1), and whether the left arm makes it. */
  swing: number; swingLeft: boolean;
  /** The swing is a thrust. */
  stab?: boolean;
  crouching: boolean;
  /** It rides something; `helm`: it holds a wheel. */
  seated?: boolean; helm?: boolean;
  right: ArmPose; left: ArmPose;
  /** How far back the string of a crossbow being loaded is, 0 to 1. */
  pull?: number;
}

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function posePlayer(pose: Pose, s: PlayerPose): void {
  pose.reset();
  const head = { x: -s.pitch, y: -s.headYaw };
  let bodyX = 0, bodyY = 0;
  const walk = Math.cos(s.pos * 0.6662), back = Math.cos(s.pos * 0.6662 + Math.PI);
  /** Arms and legs: rotations, and where the arms' pivots are. */
  const R = { x: back * s.amt, y: 0, z: 0, px: -5, pz: 0 }, L = { x: walk * s.amt, y: 0, z: 0, px: 5, pz: 0 };
  let legR = walk * 1.4 * s.amt, legL = back * 1.4 * s.amt, legOut = 0.005;
  // vanilla: a passenger's legs stretch ahead, and its arms rest.
  if (s.seated) { R.x -= Math.PI / 5; L.x -= Math.PI / 5; legR = legL = -1.4137167; legOut = Math.PI / 10; }
  if (s.helm) { if (s.right === 'empty' || s.right === 'item') { R.x = -1.15; R.y = -0.28; } if (s.left === 'empty' || s.left === 'item') { L.x = -1.15; L.y = 0.28; } }
  // HumanoidModel.poseRightArm / poseLeftArm.
  for (const [arm, kind, i] of [[R, s.right, 1], [L, s.left, -1]] as const) {
    if (kind === 'item') arm.x = arm.x * 0.5 - Math.PI / 10;
    else if (kind === 'hurl') { arm.x = arm.x * 0.5 - Math.PI; arm.y = 0; }
    // vanilla HumanoidModel.ArmPose.SPYGLASS and TOOT_HORN.
    else if (kind === 'scope') { arm.x = clamp(head.x - 1.9198622 - (s.crouching ? 0.2617994 : 0), -2.4, 3.3); arm.y = head.y - 0.2617994 * i; }
    else if (kind === 'toot') { arm.x = clamp(head.x, -1.2, 1.2) - 1.4835298; arm.y = head.y - Math.PI / 6 * i; }
    else if (kind === 'spear') { arm.x = -0.9 + head.x; arm.y = head.y * 0.8 - 0.15 * i; }
    else if (kind === 'block') {
      arm.x = arm.x * 0.5 - 0.9424779 + clamp(head.x, -1.3962634, 0.43633232);
      arm.y = -30 * i * DEG + clamp(head.y, -Math.PI / 6, Math.PI / 6);
    }
  }
  if (s.right === 'bow' || s.left === 'bow') {
    const [near, far, i] = s.right === 'bow' ? [R, L, 1] : [L, R, -1];
    near.y = -0.1 * i + head.y;
    far.y = 0.5 * i + head.y;
    near.x = far.x = -Math.PI / 2 + head.x;
  }
  // AnimationUtils.animateCrossbowCharge / animateCrossbowHold: one hand holds the stock, the other pulls the string or steadies the front.
  const load = s.right === 'crossbowLoad' ? 1 : s.left === 'crossbowLoad' ? -1 : 0, aim = s.right === 'crossbowAim' ? 1 : s.left === 'crossbowAim' ? -1 : 0;
  if (load) {
    const [near, far] = load > 0 ? [R, L] : [L, R], f = clamp(s.pull ?? 0, 0, 1);
    near.y = -0.8 * load;
    near.x = -0.97079635;
    far.y = (0.4 + 0.45 * f) * load;
    far.x = near.x + (-Math.PI / 2 - near.x) * f;
  } else if (aim) {
    const [near, far] = aim > 0 ? [R, L] : [L, R];
    near.y = -0.3 * aim + head.y;
    far.y = 0.6 * aim + head.y;
    near.x = -Math.PI / 2 + head.x + 0.1;
    far.x = -1.5 + head.x;
  }
  // setupAttackAnimation: the body turns into the blow and the arm comes down across it.
  if (s.swing > 0 && s.stab) {
    // vanilla SwingAnimationType.STAB: drawn back, then straight out along the look.
    const arm = s.swingLeft ? L : R, i = s.swingLeft ? -1 : 1, back = Math.sin(Math.min(1, s.swing / 0.3) * Math.PI) * (s.swing < 0.3 ? 1 : 0), out = s.swing < 0.3 ? 0 : Math.sin((s.swing - 0.3) / 0.7 * Math.PI);
    bodyY = (0.25 * back - 0.35 * out) * i;
    arm.x += 0.5 * back - (0.95 - head.x * 0.8) * out; arm.y += (head.y * 0.6 - 0.1 * i) * out; arm.pz -= 2.5 * out;
  } else if (s.swing > 0) {
    const arm = s.swingLeft ? L : R;
    bodyY = Math.sin(Math.sqrt(s.swing) * Math.PI * 2) * 0.2 * (s.swingLeft ? -1 : 1);
    R.pz = Math.sin(bodyY) * 5; R.px = -Math.cos(bodyY) * 5;
    L.pz = -Math.sin(bodyY) * 5; L.px = Math.cos(bodyY) * 5;
    R.y += bodyY; L.y += bodyY; L.x += bodyY;
    const f = 1 - (1 - s.swing) ** 4;
    arm.x -= Math.sin(f * Math.PI) * 1.2 + Math.sin(s.swing * Math.PI) * -(head.x - 0.7) * 0.75;
    arm.y += bodyY * 2;
    arm.z += Math.sin(s.swing * Math.PI) * -0.4;
  }
  let headY = 0, bodyDrop = 0, armDrop = 0, legZ = 0;
  if (s.crouching) {
    bodyX = 0.5;
    R.x += 0.4; L.x += 0.4;
    headY = 4.2; bodyDrop = 3.2; armDrop = 3.2; legZ = 4;
  }
  // AnimationUtils.bobArms.
  const sway = Math.cos(s.time * 0.09) * 0.05 + 0.05, nod = Math.sin(s.time * 0.067) * 0.05;
  R.z += sway; L.z -= sway; R.x += nod; L.x -= nod;

  const swim = s.swim ?? 0;
  if (swim > 0) {
    // vanilla HumanoidModel.setupAnim: a stroke of the arms every 26 steps, and the legs beat.
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k, h = ((s.pos % 26) + 26) % 26, busy = s.right === 'block' || s.left === 'block' || s.right === 'bow' || s.left === 'bow' || load || aim;
    head.x = lerp(head.x, -Math.PI / 4, swim);
    if (!busy) {
      const q = (v: number) => (-65 * v + v * v) / (-65 * 14 + 196);
      let x = 0, zl = Math.PI, zr = Math.PI;
      if (h < 14) { zl = Math.PI + 1.8707964 * q(h); zr = Math.PI - 1.8707964 * q(h); }
      else if (h < 22) { const f = (h - 14) / 8; x = Math.PI / 2 * f; zl = 5.012389 - 1.8707964 * f; zr = 1.2707963 + 1.8707964 * f; }
      else x = Math.PI / 2 - Math.PI / 2 * ((h - 22) / 4);
      const turn = (a: number, b: number, k: number) => { const d = (((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return a + d * k; };
      const r = s.swing > 0 && !s.swingLeft ? 0 : swim, l = s.swing > 0 && s.swingLeft ? 0 : swim;
      R.x = lerp(R.x, x, r); R.y = lerp(R.y, Math.PI, r); R.z = lerp(R.z, zr, r);
      L.x = turn(L.x, x, l); L.y = turn(L.y, Math.PI, l); L.z = turn(L.z, zl, l);
    }
    legL = lerp(legL, 0.3 * Math.cos(s.pos / 3 + Math.PI), swim);
    legR = lerp(legR, 0.3 * Math.cos(s.pos / 3), swim);
  }

  const put = (name: string, x: number, y: number, z: number, ox = 0, oy = 0, oz = 0) => {
    const e = pose.get(name);
    e.rx = -x; e.ry = -y; e.rz = z; e.ox = -ox; e.oy = -oy; e.oz = oz;
  };
  put('head', head.x, head.y, 0, 0, headY);
  put('body', bodyX, bodyY, 0, 0, bodyDrop);
  put('armR', R.x, R.y, R.z, R.px + 5, armDrop, R.pz);
  put('armL', L.x, L.y, L.z, L.px - 5, armDrop, L.pz);
  put('legR', legR, legOut, s.seated ? 0.07853982 : 0.005, 0, 0, legZ);
  put('legL', legL, -legOut, s.seated ? -0.07853982 : -0.005, 0, 0, legZ);
}
