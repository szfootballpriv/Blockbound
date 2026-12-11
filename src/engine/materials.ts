import * as THREE from 'three';
import { buildTileArray } from './TexturePainter';
import { TILE_COUNT, TILE_SIZE } from './tiles';

/**
 * Shared shader uniforms for all chunk materials. Lighting follows the
 * vanilla light-level curve: brightness = l / (4 - 3l), blended toward a
 * brighter curve by the Brightness (gamma) setting, with a small ambient floor.
 */
export interface ChunkUniforms {
  [k: string]: THREE.IUniform;
  uAtlas: THREE.IUniform<THREE.DataArrayTexture>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogNear: THREE.IUniform<number>;
  uFogFar: THREE.IUniform<number>;
  uDaylight: THREE.IUniform<number>;
  uGamma: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
}

export function createAtlasTexture(): THREE.DataArrayTexture {
  const data = buildTileArray();
  const tex = new THREE.DataArrayTexture(data, TILE_SIZE, TILE_SIZE, TILE_COUNT);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */ `
in vec4 tex;
in vec4 tint;
in vec4 light;
out vec3 vUv;
out vec3 vTint;
out vec2 vLight;
out float vFogDepth;
uniform float uTime;
#ifdef WATER
out float vWave;
#endif
void main() {
  vec3 p = position / 16.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = vec3(tex.x / 16.0, tex.y / 16.0, tex.z + tex.w * 256.0);
  vTint = tint.rgb;
  vLight = light.xy;
  vFogDepth = length(mv.xyz);
#ifdef WATER
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWave = sin(wp.x * 1.3 + uTime * 1.7) * 0.5 + sin(wp.z * 1.1 + uTime * 1.3) * 0.5;
#endif
}`;

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
in vec3 vUv;
in vec3 vTint;
in vec2 vLight;
in float vFogDepth;
#ifdef WATER
in float vWave;
#endif
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uAtlas, vUv);
#ifdef WATER
  float alpha = c.a;
  c.rgb *= 0.95 + vWave * 0.06;
#else
  if (c.a < 0.3) discard;
  // Alpha below 0.9 marks pixels that receive the biome tint.
  if (c.a < 0.9) c.rgb *= vTint;
  float alpha = 1.0;
#endif
  float l = vLight.y * uDaylight;
  float b = l / (4.0 - 3.0 * l);
  b = mix(b, 1.0 - pow(1.0 - b, 4.0), uGamma);
  float brightness = mix(0.06, 1.0, b);
  vec3 col = c.rgb * vLight.x * brightness;
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(col, uFogColor, fog), alpha);
}`;

export function createChunkMaterials(uniforms: ChunkUniforms): { opaque: THREE.ShaderMaterial; water: THREE.ShaderMaterial } {
  const opaque = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const water = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { WATER: 1 },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { opaque, water };
}
