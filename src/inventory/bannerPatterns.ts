/**
 * Banner patterns (vanilla BannerPatterns): which there are, which of them a
 * loom only weaves with a pattern item at hand, and what each covers of the
 * 20 x 40 cloth. The shapes are worked out here, not copied from pictures.
 */
export const CLOTH_W = 20, CLOTH_H = 40;
type Mask = (x: number, y: number) => number;
const W = CLOTH_W, H = CLOTH_H;
const on = (b: boolean): number => (b ? 1 : 0);
const art = (rows: string[], x0: number, y0: number): Mask => (x, y) => on(rows[Math.floor(y) - y0]?.[Math.floor(x) - x0] === '#');
/** Distance from the middle to the edge of a diamond, 1 at the rim. */
const diamond = (x: number, y: number, w: number, h: number) => Math.abs(x + 0.5 - W / 2) / w + Math.abs(y + 0.5 - H / 2) / h;

export interface BannerPattern { id: string; name: string; /** The item a loom needs for it. */ item?: string; mask: Mask }
export const BANNER_PATTERNS: readonly BannerPattern[] = [
  { id: 'square_bottom_left', name: 'Base Dexter Canton', mask: (x, y) => on(x < W / 2 - 1 && y >= H - 13) },
  { id: 'square_bottom_right', name: 'Base Sinister Canton', mask: (x, y) => on(x >= W / 2 + 1 && y >= H - 13) },
  { id: 'square_top_left', name: 'Chief Dexter Canton', mask: (x, y) => on(x < W / 2 - 1 && y < 13) },
  { id: 'square_top_right', name: 'Chief Sinister Canton', mask: (x, y) => on(x >= W / 2 + 1 && y < 13) },
  { id: 'stripe_bottom', name: 'Base', mask: (_x, y) => on(y >= H - 13) },
  { id: 'stripe_top', name: 'Chief', mask: (_x, y) => on(y < 13) },
  { id: 'stripe_left', name: 'Pale Dexter', mask: (x) => on(x < 6) },
  { id: 'stripe_right', name: 'Pale Sinister', mask: (x) => on(x >= W - 6) },
  { id: 'stripe_center', name: 'Pale', mask: (x) => on(x >= 7 && x < 13) },
  { id: 'stripe_middle', name: 'Fess', mask: (_x, y) => on(y >= 14 && y < 26) },
  { id: 'stripe_downright', name: 'Bend', mask: (x, y) => on(Math.abs((x + 0.5) * 2 - (y + 0.5)) < 7) },
  { id: 'stripe_downleft', name: 'Bend Sinister', mask: (x, y) => on(Math.abs((W - x - 0.5) * 2 - (y + 0.5)) < 7) },
  { id: 'small_stripes', name: 'Paly', mask: (x) => on(x % 5 >= 1 && x % 5 < 4 && x > 0) },
  { id: 'cross', name: 'Saltire', mask: (x, y) => on(Math.abs((x + 0.5) * 2 - (y + 0.5)) < 6 || Math.abs((W - x - 0.5) * 2 - (y + 0.5)) < 6) },
  { id: 'straight_cross', name: 'Cross', mask: (x, y) => on((x >= 8 && x < 12) || (y >= 18 && y < 22)) },
  { id: 'triangle_bottom', name: 'Chevron', mask: (x, y) => on(H - y - 0.5 < (W / 2 - Math.abs(x + 0.5 - W / 2)) * 2) },
  { id: 'triangle_top', name: 'Inverted Chevron', mask: (x, y) => on(y + 0.5 < (W / 2 - Math.abs(x + 0.5 - W / 2)) * 2) },
  { id: 'triangles_bottom', name: 'Base Indented', mask: (x, y) => { const u = (x + 0.5) % (W / 3) / (W / 3); return on(H - y - 0.5 < (1 - Math.abs(u * 2 - 1)) * 7 + 0.5); } },
  { id: 'triangles_top', name: 'Chief Indented', mask: (x, y) => { const u = (x + 0.5) % (W / 3) / (W / 3); return on(y + 0.5 < (1 - Math.abs(u * 2 - 1)) * 7 + 0.5); } },
  { id: 'diagonal_left', name: 'Per Bend Sinister', mask: (x, y) => on(y + 0.5 < (W - x - 0.5) * 2) },
  { id: 'diagonal_up_right', name: 'Per Bend', mask: (x, y) => on(y + 0.5 < (x + 0.5) * 2) },
  { id: 'diagonal_up_left', name: 'Per Bend Inverted', mask: (x, y) => on(y + 0.5 > (x + 0.5) * 2) },
  { id: 'diagonal_right', name: 'Per Bend Sinister Inverted', mask: (x, y) => on(y + 0.5 > (W - x - 0.5) * 2) },
  { id: 'circle', name: 'Roundel', mask: (x, y) => on(Math.hypot(x + 0.5 - W / 2, y + 0.5 - H / 2) < 6.2) },
  { id: 'rhombus', name: 'Lozenge', mask: (x, y) => on(diamond(x, y, 7, 12) < 1) },
  { id: 'half_vertical', name: 'Per Pale', mask: (x) => on(x < W / 2) },
  { id: 'half_vertical_right', name: 'Per Pale Inverted', mask: (x) => on(x >= W / 2) },
  { id: 'half_horizontal', name: 'Per Fess', mask: (_x, y) => on(y < H / 2) },
  { id: 'half_horizontal_bottom', name: 'Per Fess Inverted', mask: (_x, y) => on(y >= H / 2) },
  { id: 'border', name: 'Bordure', mask: (x, y) => on(x < 2 || y < 2 || x >= W - 2 || y >= H - 2) },
  { id: 'gradient', name: 'Gradient', mask: (_x, y) => Math.max(0, 1 - (y + 0.5) / 34) },
  { id: 'gradient_up', name: 'Base Gradient', mask: (_x, y) => Math.max(0, 1 - (H - y - 0.5) / 34) },
  { id: 'curly_border', name: 'Bordure Indented', item: 'blockbound:bordure_indented_banner_pattern', mask: (x, y) => { const dx = Math.min(x, W - 1 - x), dy = Math.min(y, H - 1 - y); return on(dx < 1 || dy < 1 || (dx < 3 && Math.floor(y) % 4 < 2) || (dy < 3 && Math.floor(x) % 4 < 2)); } },
  { id: 'bricks', name: 'Field Masoned', item: 'blockbound:field_masoned_banner_pattern', mask: (x, y) => on(Math.floor(y) % 5 !== 4 && Math.floor(x + (Math.floor(y / 5) % 2) * 4) % 8 !== 7) },
  { id: 'flower', name: 'Flower Charge', item: 'blockbound:flower_banner_pattern', mask: (x, y) => { const dx = x + 0.5 - W / 2, dy = y + 0.5 - H / 2, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); return on(d < 1.8 || (d > 2.4 && d < 5.6 + Math.cos(a * 8) * 2.1)); } },
  { id: 'skull', name: 'Skull Charge', item: 'blockbound:skull_banner_pattern', mask: art(['..########..', '.##########.', '.##########.', '.#...##...#.', '.#...##...#.', '.#...##...#.', '.####..####.', '..########..', '...#.##.#...', '...#.##.#...', '............', '##........##', '####....####', '...######...', '...######...', '####....####', '##........##'], 4, 11) },
  { id: 'piglin', name: 'Snout', item: 'blockbound:piglin_banner_pattern', mask: art(['............', '.##......##.', '.##########.', '############', '############', '##.######.##', '############', '############', '############', '##.##..##.##', '##.##..##.##', '############', '.##########.', '.#........#.', '.##......##.'], 4, 12) },
  { id: 'flow', name: 'Flow', item: 'blockbound:flow_banner_pattern', mask: (x, y) => { const dx = x + 0.5 - W / 2, dy = y + 0.5 - H / 2, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); return on(d < 8 && Math.sin(a - d * 0.95) > 0.1); } },
  { id: 'creeper', name: 'Creeper Charge', item: 'blockbound:creeper_banner_pattern', mask: art(['####....####', '####....####', '####....####', '####....####', '....####....', '....####....', '..########..', '..########..', '..########..', '..########..', '..##....##..', '..##....##..'], 4, 14) },
  { id: 'globe', name: 'Globe', item: 'blockbound:globe_banner_pattern', mask: (x, y) => {
    // Seas, with the lands left out, and the line of day and night round it all.
    const dx = x + 0.5 - W / 2, dy = y + 0.5 - H / 2, d = Math.hypot(dx, dy);
    if (d >= 8 || d < 0) return 0;
    const land = Math.hypot(dx + 3.2, (dy + 2.6) * 1.2) < 2.6 || Math.hypot((dx + 1.6) * 1.5, dy - 3) < 2.3 || Math.hypot(dx - 3.4, (dy + 1.4) * 0.8) < 2.4 || Math.hypot(dx - 4, dy - 4) < 1.3;
    return on(d >= 7 || !land);
  } },
  // (Java's "Thing" is the badge of those who made it; this one is ours: a block, seen from a corner.)
  { id: 'mojang', name: 'Thing', item: 'blockbound:mojang_banner_pattern', mask: art(['......##......', '....######....', '..##########..', '.############.', '#..########..#', '###..####..###', '#####....#####', '######..######', '######..######', '######..######', '######..######', '######..######', '.#####..#####.', '...###..###...', '.....#..#.....'], 3, 12) },
  { id: 'guster', name: 'Guster', item: 'blockbound:guster_banner_pattern', mask: art(['##........##', '###......###', '.###.##.###.', '..########..', '...######...', '..##.##.##..', '..########..', '...######...', '....####....', '..########..', '.....##.....', '...######...', '....####....', '.....##.....'], 4, 12) },
];
const BY_ID = new Map(BANNER_PATTERNS.map((p) => [p.id, p]));
export const bannerPattern = (id: string): BannerPattern | undefined => BY_ID.get(id);
/** Layers a banner takes (vanilla LoomMenu: six). */
export const MAX_LAYERS = 6;
/** What a loom can weave with this item at hand (none: the plain ones). */
export const loomChoices = (item: string | null): BannerPattern[] => BANNER_PATTERNS.filter((p) => (p.item ?? null) === item);

/** The banner a captain of the outlaws bears: ash and soot, with a skull. (Which patterns, and in what dye.) */
export const OUTLAW_BANNER = { base: 'gray', patterns: [['gradient_up', 'black'], ['rhombus', 'black'], ['triangles_top', 'light_gray'], ['skull', 'light_gray'], ['border', 'black']] } as const;

type RGB = readonly [number, number, number];
/** The cloth as pixels (RGBA, 20 x 40), with a little weave in it. */
export function clothPixels(base: RGB, layers: readonly (readonly [string, RGB])[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c: [number, number, number] = [...base];
    for (const [id, p] of layers) { const a = BY_ID.get(id)?.mask(x, y) ?? 0; if (a) c = c.map((v, i) => v + (p[i] - v) * a) as typeof c; }
    // Threads, and a hem that is a shade darker.
    const n = ((x * 73 + y * 151 + x * y * 7) % 17) / 17, k = (0.93 + n * 0.07) * (x === 0 || x === W - 1 || y === H - 1 ? 0.88 : 1), i = (y * W + x) * 4;
    for (let j = 0; j < 3; j++) out[i + j] = c[j] * k;
    out[i + 3] = 255;
  }
  return out;
}
