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
  /** Direction towards the sun (world space, normalised). */
  uSunDir: THREE.IUniform<THREE.Vector3>;
  /** Sky colour (raw sRGB) reflected by water at grazing angles. */
  uSkyColor: THREE.IUniform<THREE.Color>;
  /** Rain level 0..1 (dulls reflections and the sun glint). */
  uRain: THREE.IUniform<number>;
  /** Strength of the sun (or moon) glint on water. */
  uGlint: THREE.IUniform<number>;
  /** Colour of sky light (bluish by night). */
  uSkyTint: THREE.IUniform<THREE.Vector3>;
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
out vec4 vTint;
out vec3 vLight;
out float vFogDepth;
uniform float uTime;
out float vFade;
uniform float uFade;
#ifdef WATER
out float vWave;
out vec3 vWorld;
out vec2 vSlope;
#endif
void main() {
  vec3 p = position / 64.0 - 2.0; // see mesher POS_SCALE / POS_BIAS
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float layer = tex.z + tex.w * 256.0;
#ifndef WATER
  // Animated textures (fire, lava): tint alpha = frames | (ticksPerFrame - 1) << 6.
  float anim = floor(tint.a * 255.0 + 0.5);
  if (anim > 0.0) layer += mod(floor(uTime * 20.0 / (floor(anim / 64.0) + 1.0)), mod(anim, 64.0));
#endif
  vUv = vec3(tex.x / 16.0, tex.y / 16.0, layer);
  vTint = tint;
  vLight = light.xyz;
  vFogDepth = length(mv.xyz);
  vFade = uFade;
#ifdef WATER
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vWave = (sin(wp.x * 1.3 + uTime * 1.7) * 0.5 + sin(wp.z * 1.1 + uTime * 1.3) * 0.5) * tint.a;
  // Wave slope, used to ripple the reflection normal.
  vSlope = vec2(cos(wp.x * 1.3 + uTime * 1.7) * 0.65, cos(wp.z * 1.1 + uTime * 1.3) * 0.55) * tint.a;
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
uniform vec3 uSunDir;
uniform vec3 uSkyColor;
uniform float uRain;
uniform float uTime;
uniform float uGlint;
uniform vec3 uSkyTint;
in float vFade;
in vec3 vUv;
in vec4 vTint;
in vec3 vLight;
in float vFogDepth;
#ifdef WATER
in float vWave;
in vec3 vWorld;
in vec2 vSlope;
#endif
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uAtlas, vUv);
#ifdef WATER
  // Translucent pass: water (tint.a = 1, biome-tinted, animated) and ice.
  float alpha = c.a;
  if (vTint.a > 0.5) c.rgb *= vTint.rgb * (0.95 + vWave * 0.06);
#else
  if (c.a < 0.3) discard;
  // Alpha below 0.9 marks pixels that receive the biome tint.
  if (c.a < 0.9) c.rgb *= vTint.rgb;
  float alpha = 1.0;
#endif
  // Vanilla light curve l / (4 - 3l), separately for sky (scaled by daylight) and block light.
  vec2 l = vec2(vLight.y * uDaylight, vLight.z);
  vec2 b = l / (4.0 - 3.0 * l);
  b = mix(b, 1.0 - pow(1.0 - b, vec2(4.0)), uGamma);
  // Block light is slightly warm, like torch/lava light in Java Edition.
  vec3 lightCol = max(vec3(b.x) * uSkyTint, vec3(b.y) * vec3(1.0, 0.93, 0.82));
  vec3 brightness = mix(vec3(0.06), vec3(1.0), lightCol);
  vec3 col = c.rgb * vLight.x * brightness;
#ifdef WATER
  if (vTint.a > 0.5) {
    // Water surface: Fresnel reflection of the sky and a sun glint, both
    // scaled by how much sky the surface sees (so caves stay dark).
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    vec3 v = normalize(cameraPosition - vWorld);
    if (dot(n, v) < 0.0) n = -n;
    if (n.y > 0.5) {
      // Per-pixel ripples: the gradient of four travelling waves, weakened
      // with distance so far water does not shimmer.
      vec2 p = vWorld.xz, g = vSlope * 0.3;
      g += vec2(0.8, 0.6) * cos(dot(vec2(0.8, 0.6), p) * 2.1 + uTime * 1.9) * 0.5;
      g += vec2(-0.6, 0.8) * cos(dot(vec2(-0.6, 0.8), p) * 3.3 + uTime * 2.4) * 0.35;
      g += vec2(0.2, -0.98) * cos(dot(vec2(0.2, -0.98), p) * 5.7 + uTime * 3.1) * 0.2;
      g += vec2(-0.91, -0.41) * cos(dot(vec2(-0.91, -0.41), p) * 8.9 + uTime * 3.7) * 0.12;
      g *= 0.12 / (1.0 + vFogDepth * 0.04);
      n = normalize(vec3(-g.x, 1.0, -g.y));
    }
    float cosT = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
    float skyVis = b.x;
    vec3 sky = uSkyColor * (0.35 + 0.65 * uDaylight);
    col = mix(col, sky, fresnel * 0.75 * skyVis);
    alpha = mix(alpha, 1.0, fresnel * 0.6);
    vec3 h = normalize(uSunDir + v);
    // A tight glint broken up by the ripples (a broad highlight reads as a blown-out blob).
    float spec = pow(max(dot(n, h), 0.0), 1200.0) * 1.1 * skyVis * (1.0 - uRain) * uGlint;
    col += vec3(1.0, 0.96, 0.85) * spec;
    alpha = min(1.0, alpha + spec);
  }
#endif
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  // Newly loaded terrain fades in from the fog instead of popping in.
  fog = max(fog, 1.0 - vFade);
  outColor = vec4(mix(col, uFogColor, fog), alpha);
}`;

export function createChunkMaterials(uniforms: ChunkUniforms): { opaque: THREE.ShaderMaterial; water: THREE.ShaderMaterial } {
  // uFade is per material (set per mesh in onBeforeRender, see ChunkRenderer);
  // all other uniforms are shared objects, so Renderer updates reach both.
  const opaque = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...uniforms, uFade: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const water = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...uniforms, uFade: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { WATER: 1 },
    transparent: true,
    depthWrite: false,
    // Single-sided: the mesher emits back faces for water surfaces itself.
    // (DoubleSide transparency renders in two passes, which interleaves
    // stacked ice/water layers into blocky artifacts.)
    side: THREE.FrontSide,
  });
  return { opaque, water };
}
