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
  /** Tiles per atlas layer: 1, or 2 on devices with too few array layers (see createAtlasTexture). */
  uAtlasPack: THREE.IUniform<number>;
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

/**
 * The block texture array: one 16x16 tile per layer. WebGL2 only promises 256
 * array layers (MAX_ARRAY_TEXTURE_LAYERS) and there are more tiles than that,
 * so where the device allows fewer layers than tiles, two, four,
 * eight or sixteen tiles (as few as it takes) share each layer side
 * by side. Shaders read through `atlasAt` (ATLAS_GLSL), which maps a tile index
 * to its layer and slot. Mip levels stop at 4 there (1x1 per tile): level 5
 * would blend neighbouring tiles. `?atlas=packed` (or `packed4`, `packed16`) forces the
 * packed layout for testing.
 */
export function createAtlasTexture(renderer: THREE.WebGLRenderer): { texture: THREE.DataArrayTexture; pack: number } {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const maxLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
  const forced = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('atlas') : null;
  const pack = atlasPack(maxLayers, forced === 'packed16' ? 16 : forced === 'packed4' ? 4 : forced === 'packed' ? 2 : 1);
  const tiles = buildTileArray();
  const data = pack === 1 ? tiles : packTiles(tiles, TILE_COUNT, pack);
  const layers = Math.ceil(TILE_COUNT / pack);
  const tex = new THREE.DataArrayTexture(data, TILE_SIZE * pack, TILE_SIZE, layers);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  if (pack > 1) {
    renderer.initTexture(tex);
    const glTex = (renderer.properties.get(tex) as { __webglTexture?: WebGLTexture }).__webglTexture;
    if (glTex) {
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, glTex);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, Math.log2(TILE_SIZE));
      renderer.state.unbindTexture();
    }
  }
  return { texture: tex, pack };
}

/** Tiles per layer for a device with `maxLayers` array layers: 1, 2, 4, 8 or 16 (at least `min`). */
export function atlasPack(maxLayers: number, min = 1, count = TILE_COUNT): number {
  for (const pack of [1, 2, 4, 8, 16]) if (pack >= min && Math.ceil(count / pack) <= maxLayers) return pack;
  return 16;
}

/** `pack` 16x16 tiles side by side per layer: tile t goes to layer floor(t / pack), slot t mod pack from the left. */
export function packTiles(tiles: Uint8Array, count: number, pack = 2): Uint8Array {
  const T = TILE_SIZE, row = T * 4;
  const out = new Uint8Array(Math.ceil(count / pack) * T * pack * T * 4);
  for (let t = 0; t < count; t++) {
    const layer = Math.floor(t / pack), xoff = (t % pack) * row;
    for (let y = 0; y < T; y++) {
      const src = (t * T + y) * row;
      out.set(tiles.subarray(src, src + row), (layer * T + y) * row * pack + xoff);
    }
  }
  return out;
}

/**
 * GLSL: where a tile-space atlas coordinate (u, v in 0..1, tile index) lives
 * in the texture array. Needs `uniform float uAtlasPack`.
 */
export const ATLAS_GLSL = /* glsl */ `
uniform float uAtlasPack;
vec3 atlasAt(vec3 c) {
  if (uAtlasPack < 1.5) return c;
  float t = floor(c.z + 0.5);
  float slot = mod(t, uAtlasPack);
  // Clamp like ClampToEdge does for one tile, so a 1.0 never reads the neighbour.
  return vec3((clamp(c.x, 0.0, 0.99999) + slot) / uAtlasPack, c.y, floor(t / uAtlasPack + 1e-3));
}
// A mipmapped atlas lookup. Packed, the mip level comes from the unpacked
// coordinates' gradients (divided in u by the tiles per layer): the
// same texel footprint as one tile per layer, even on a 2x2 pixel quad that
// straddles two faces, where the packed u would jump by a different amount.
vec4 atlasTexture(sampler2DArray s, vec3 c) {
  if (uAtlasPack < 1.5) return texture(s, c);
  vec2 k = vec2(1.0 / uAtlasPack, 1.0);
  return textureGrad(s, atlasAt(c), dFdx(c.xy) * k, dFdy(c.xy) * k);
}
`;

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
#if !defined(WATER) && !defined(SOLID)
out vec4 vStars;
#endif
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
#ifndef SOLID
  // 255 is no animation but the depth behind the End's portals: where on the screen it is, in units of its height.
  vStars = vec4(gl_Position.x * projectionMatrix[1][1] / projectionMatrix[0][0], gl_Position.y, gl_Position.w, anim > 254.0 ? 1.0 : 0.0);
  if (anim > 254.0) anim = 0.0;
#endif
#else
  // Among what one sees through only portals move this way; 255 is water, which has waves instead.
  float anim = floor(tint.a * 255.0 + 0.5);
  if (anim > 127.0) anim = 0.0;
#endif
  if (anim > 0.0) layer += mod(floor(uTime * 20.0 / (floor(anim / 64.0) + 1.0)), mod(anim, 64.0));
  vUv = vec3(tex.x / 16.0, tex.y / 16.0, layer);
  vTint = tint;
  vLight = light.xyz;
  vFogDepth = length(mv.xyz);
  vFade = uFade;
#ifdef WATER
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vWave = (sin(wp.x * 1.3 + uTime * 1.7) * 0.5 + sin(wp.z * 1.1 + uTime * 1.3) * 0.5) * step(0.5, tint.a);
  // Wave slope, used to ripple the reflection normal.
  vSlope = vec2(cos(wp.x * 1.3 + uTime * 1.7) * 0.65, cos(wp.z * 1.1 + uTime * 1.3) * 0.55) * step(0.5, tint.a);
#endif
}`;

/**
 * Brightness (0 to 1) and Night Vision in one number: twice the hundredths of
 * Night Vision, plus the brightness. Night Vision lifts whatever is darker
 * up to its own level (vanilla's lightmap).
 * And 256 times the hundredths of the light everything has where there is no
 * sky (vanilla ambient_light).
 */
export const GAMMA_GLSL = /* glsl */ `b += (1.0 - b) * floor(uGamma / 256.0) * 0.01; b = max(mix(b, 1.0 - pow(1.0 - b, vec2(4.0)), mod(uGamma, 2.0)), vec2(mod(floor(uGamma * 0.5), 128.0) * 0.01));`;
/** Seconds, for the shimmer on enchanted things; the renderer moves it on. */
export const FOIL_TIME: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2(0, 1) };
/** Violet bands sliding over what is enchanted, two ways at once (vanilla's glint, added to the picture). */
export const FOIL_GLSL = /* glsl */ `
uniform vec2 uFoil; // how far it has come, how strong it is
vec3 foil(vec2 uv, vec3 on) {
  float a = fract(uv.x * 0.94 + uv.y * 0.55 - uFoil.x * 0.11), b = fract(uv.y * 0.83 - uv.x * 0.62 + uFoil.x * 0.071);
  float k = smoothstep(0.30, 0.44, a) * (1.0 - smoothstep(0.47, 0.60, a)) * 0.85 + smoothstep(0.52, 0.66, b) * (1.0 - smoothstep(0.69, 0.84, b)) * 0.6 + 0.12;
  // Less on what is bright already, or white metal would wash out.
  return vec3(0.44, 0.20, 0.74) * uFoil.y * k * (1.0 - 0.72 * min(1.0, max(on.r, max(on.g, on.b))));
}`;
export const packGamma = (gamma: number, nightVision: number, ambient = 0): number => gamma + 2 * Math.round(Math.max(0, Math.min(1, nightVision)) * 100) + 256 * Math.round(ambient * 100);

/**
 * What one sees through the End's portals (vanilla rendertype_end_portal,
 * with stars and colours of our own): layer behind layer of drifting stars,
 * fixed to the screen and not to the sheet, so that it looks like a depth.
 */
export const STARS_GLSL = /* glsl */ `
float starHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 depthOfStars(vec2 p, float time) {
  vec3 col = vec3(0.006, 0.020, 0.032);
  for (int i = 0; i < 10; i++) {
    float n = float(i) + 1.0, a = n * n * 1.37 + n * 0.8, c = cos(a), s = sin(a);
    // The nearer a layer, the larger and faster its stars.
    vec2 q = mat2(c, -s, s, c) * p * (27.0 - n * 1.9) + vec2(n * 17.3, time * (0.06 + n * 0.022));
    vec2 cell = floor(q);
    float h = starHash(cell + n * 71.0);
    if (h < 0.80) continue;
    vec2 f = floor((fract(q) - 0.5) * 8.0 + 0.5) / 8.0; // square, as everything here
    float size = 0.10 + 0.24 * fract(h * 57.0), d = max(abs(f.x), abs(f.y)), glow = 0.55 + 0.45 * sin(time * (0.7 + h) + h * 40.0);
    vec3 tone = mix(vec3(0.10, 0.52, 0.50), mix(vec3(0.20, 0.34, 0.86), vec3(0.62, 0.86, 0.72), fract(h * 13.0)), fract(h * 91.0));
    col += tone * (step(d, size) * 0.75 + (1.0 - smoothstep(size, size + 0.3, d)) * 0.18) * glow * (0.20 + n * 0.075);
  }
  return col;
}`;
const FRAG = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
${ATLAS_GLSL}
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
#if !defined(WATER) && !defined(SOLID)
in vec4 vStars;
${STARS_GLSL}
#endif
#ifdef WATER
in float vWave;
in vec3 vWorld;
in vec2 vSlope;
#endif
layout(location = 0) out highp vec4 outColor;
void main() {
#if !defined(WATER) && !defined(SOLID)
  if (vStars.w > 0.5) {
    float veil = max(smoothstep(uFogNear, uFogFar, vFogDepth), 1.0 - vFade);
    outColor = vec4(mix(depthOfStars(vStars.xy / vStars.z * 0.5, uTime), uFogColor, veil), 1.0);
    return;
  }
#endif
  vec4 c = atlasTexture(uAtlas, vUv);
#ifdef WATER
  // Translucent pass: water (tint.a = 1, biome-tinted, animated) and ice.
  float alpha = c.a;
  if (vTint.a > 0.5) c.rgb *= vTint.rgb * (0.95 + vWave * 0.06);
#else
#ifndef SOLID
  if (c.a < 0.3) discard;
#endif
  // Alpha below 0.9 marks pixels that receive the biome tint.
  if (c.a < 0.9) c.rgb *= vTint.rgb;
  float alpha = 1.0;
#endif
  // Vanilla light curve l / (4 - 3l), separately for sky (scaled by daylight) and block light.
  vec2 l = vec2(vLight.y * uDaylight, vLight.z);
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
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

export interface ChunkMaterials {
  /** Whole cubes. No `discard` in it: with one, a graphics card has to work out every pixel before it knows what hides what (Apple's above all). */
  solid: THREE.ShaderMaterial;
  /** Everything with holes: leaves, plants, doors. */
  opaque: THREE.ShaderMaterial;
  water: THREE.ShaderMaterial;
}
export function createChunkMaterials(uniforms: ChunkUniforms): ChunkMaterials {
  // uFade is per material (set per mesh in onBeforeRender, see ChunkRenderer);
  // all other uniforms are shared objects, so Renderer updates reach both.
  const solid = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...uniforms, uFade: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { SOLID: 1 },
  });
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
  return { solid, opaque, water };
}
