/**
 * Draws mobs as the game does (same models, skins, poses and held items, by
 * a small software rasteriser), for reviewing models without a browser.
 *   MODELS='piglin;ghast@32;zombie{"equip":{"mainhand":"blockbound:iron_sword"}}' MODELS_OUT=m.png npx vitest run -c tools/vitest.config.ts models
 * Each entry: type, optional @flags, optional {extra JSON}, optional #ticks of
 * age, optional ~speed (blocks a tick, walking), optional !event. VIEWS lists
 * the camera's yaws in degrees (0: from the front).
 */
import { it } from 'vitest';
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { MobRenderer } from '../src/engine/mobs/MobRenderer';
import { MOBS, sizeFactor, type MobType } from '../src/mobs/defs';
import type { MobEvent, MobExtra } from '../src/game/protocol';
import { paintTiles } from '../src/engine/TexturePainter';
import { TILE_NAMES } from '../src/engine/tiles';
import { png } from './png';

it('models', () => {
  // The renderer makes a canvas for name tags; nothing is written on it here.
  (globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ width: 1 }) }), style: {} }) };
  const tiles = paintTiles(), size = Number(process.env.SIZE ?? 260);
  const list = (process.env.MODELS ?? 'zombie').split(';'), views = (process.env.VIEWS ?? '-35,90,180').split(',').map(Number), W = size * views.length, H = size * list.length;
  const out = new Uint8Array(W * H * 4), depth = new Float32Array(W * H).fill(Infinity);
  for (let i = 0; i < W * H; i++) out.set([118, 122, 130, 255], i * 4);
  list.forEach((entry, row) => {
    const [, type, rest] = /^(\w+)(.*)$/.exec(entry)! as unknown as [string, MobType, string];
    const num = (c: string) => Number(new RegExp(`\\${c}([\\d.]+)`).exec(rest)?.[1] ?? 0), json = /\{.*\}/.exec(rest)?.[0], ev = /!(\w+)/.exec(rest)?.[1] as MobEvent | undefined;
    const u = new Proxy({}, { get: () => ({ value: 1 }) }) as never;
    const r = new MobRenderer(u, () => [1, 0], { getBlockOr: () => 0 } as never);
    const extra = json ? JSON.parse(json) as MobExtra : undefined, speed = num('~');
    r.add({ id: 1, mob: type, x: 0, y: 0, z: 0, yaw: 0, headYaw: num('^') * Math.PI / 180, pitch: 0, flags: num('@'), deathTime: 0, extra } as never);
    const ticks = Math.max(1, num('#') || 20);
    for (let i = 0; i < ticks; i++) { if (ev && i === ticks - 5) r.event(1, ev); r.moves([1, 0, 0, -speed * (i + 1), 0, num('^') * Math.PI / 180, 0]); r.tick(); }
    r.update(1, 0, 0, 0); r.update(1, 0, 0, 0); // (what it holds is known after the first)
    r.group.updateMatrixWorld(true);
    const d = MOBS[type], k = sizeFactor(type, extra?.variant, extra?.puff), h = Math.max(d.height, d.width) * k * (Number(process.env.ZOOM ?? 1.35)), cy = d.height * k * 0.5;
    const rep = (r as unknown as { mobs: Map<number, { mesh: THREE.Mesh; bones: Float32Array; z: number }> }).mobs.get(1)!;
    views.forEach((deg, col) => {
      const a = deg * Math.PI / 180, tilt = 0.22, cam = new THREE.Matrix4().makeRotationX(tilt).multiply(new THREE.Matrix4().makeRotationY(Math.PI + a)).multiply(new THREE.Matrix4().makeTranslation(0, -cy, -rep.z));
      const quads: { m: THREE.Mesh; skin: boolean }[] = [];
      rep.mesh.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) quads.push({ m, skin: !!m.geometry.getAttribute('bone') }); });
      for (const { m, skin } of quads) {
        const g = m.geometry, pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), idx = g.index!, mw = m.matrixWorld;
        const bone = skin ? g.getAttribute('bone') : null, wool = skin ? g.getAttribute('wool') : null, mat = m.material as THREE.ShaderMaterial;
        const tex = skin ? (mat.uniforms.uSkin.value as THREE.DataTexture).image as unknown as { data: Uint8Array; width: number; height: number } : null;
        const clear = !!mat.defines?.CLEAR;
        const V = (i: number) => {
          const v = new THREE.Vector3().fromBufferAttribute(pos, i), n = new THREE.Vector3().fromBufferAttribute(nrm, i);
          if (bone) { const b = new THREE.Matrix4().fromArray(rep.bones, bone.getX(i) * 16); v.applyMatrix4(b); n.transformDirection(b); }
          v.applyMatrix4(mw); n.transformDirection(mw);
          const shadeV = skin || true ? Math.min(1, 0.4 + 0.6 * (Math.max(0, n.dot(new THREE.Vector3(0.2, 1, -0.7).normalize())) + Math.max(0, n.dot(new THREE.Vector3(-0.2, 1, 0.7).normalize())))) : 1;
          v.applyMatrix4(cam);
          return { x: (0.5 + v.x / h) * size, y: (0.5 - v.y / h) * size, z: -v.z, s: shadeV };
        };
        const uv = skin ? g.getAttribute('uv') : g.getAttribute('uvl');
        for (let t = 0; t < idx.count; t += 3) {
          const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
          if (wool && ((wool.getX(ids[0]) === 1 && mat.uniforms.uHideWool.value > 0.5) || (wool.getX(ids[0]) === 2 && mat.uniforms.uHideHeld.value > 0.5))) continue;
          const [A, B, C] = ids.map(V), area = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
          if (area >= 0) continue; // seen from behind (y goes down here)
          for (let y = Math.max(0, Math.floor(Math.min(A.y, B.y, C.y))); y <= Math.min(size - 1, Math.ceil(Math.max(A.y, B.y, C.y))); y++) for (let x = Math.max(0, Math.floor(Math.min(A.x, B.x, C.x))); x <= Math.min(size - 1, Math.ceil(Math.max(A.x, B.x, C.x))); x++) {
            const px = x + 0.5, py = y + 0.5, w0 = ((B.x - px) * (C.y - py) - (B.y - py) * (C.x - px)) / area, w1 = ((C.x - px) * (A.y - py) - (C.y - py) * (A.x - px)) / area, w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const z = A.z * w0 + B.z * w1 + C.z * w2, o = (row * size + y) * W + col * size + x;
            if (z > depth[o]) continue;
            const U = uv.getX(ids[0]) * w0 + uv.getX(ids[1]) * w1 + uv.getX(ids[2]) * w2, Vv = uv.getY(ids[0]) * w0 + uv.getY(ids[1]) * w1 + uv.getY(ids[2]) * w2;
            let c: ArrayLike<number>, q: number;
            if (tex) { c = tex.data; q = (Math.min(tex.height - 1, Math.floor(Vv * tex.height)) * tex.width + Math.min(tex.width - 1, Math.floor(U * tex.width))) * 4; } else { c = tiles.get(TILE_NAMES[(uv as THREE.BufferAttribute).getZ(ids[0])])!; q = (Math.min(15, Math.floor((1 - Vv) * 16)) * 16 + Math.min(15, Math.floor(U * 16))) * 4; }
            const al = c[q + 3];
            if (clear) { if (al < 5) continue; for (let i = 0; i < 3; i++) out[o * 4 + i] += (c[q + i] - out[o * 4 + i]) * al / 255; continue; }
            if (al < 128) continue;
            const lit = al < 204 && skin ? 1 : A.s * w0 + B.s * w1 + C.s * w2;
            depth[o] = z;
            for (let i = 0; i < 3; i++) out[o * 4 + i] = c[q + i] * lit;
          }
        }
      }
    });
  });
  writeFileSync(process.env.MODELS_OUT ?? 'models.png', png(W, H, out));
});
