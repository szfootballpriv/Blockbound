/**
 * What the newest Java Edition has and this game has not, by name (tools/java/names.json: the names in Java's own
 * registries). Writes docs/PARITY.md, or OUT; with JSON, the bare lists as JSON there as well.
 *   npx vitest run -c tools/vitest.config.ts parity
 */
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import '../src/server/GameServer';
import { BLOCKS } from '../src/world/blocks';
import { blockNames } from '../src/world/props';
import { ITEMS } from '../src/inventory/items';
import { BIOMES } from '../src/world/biomes';
import { BODY_TYPES } from '../src/mobs/defs';
import { EFFECTS } from '../src/mobs/effects';
import { POTION_IDS } from '../src/inventory/potions';
import { ENCHANTMENTS } from '../src/inventory/enchantments';
import { TRIM_MATERIALS, TRIM_PATTERNS } from '../src/inventory/trims';
import { BANNER_PATTERNS } from '../src/inventory/bannerPatterns';
import { RULE_NAMES } from '../src/game/gamerules';
import { ROOT } from '../src/server/commands/Commands';
import { KINDS } from '../src/world/gen/structures/kinds';

const { version, ...java } = JSON.parse(readFileSync('tools/java/names.json', 'utf8')) as { version: string } & Record<string, string[]>;
const bare = (s: string): string => s.replace(/^\w+:/, '');
const COLOURS = ['light_blue', 'light_gray', 'white', 'orange', 'magenta', 'yellow', 'lime', 'pink', 'gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];

/** Things that are here under another shape than an entry of the registry: Java's name, and what stands for it. */
const HERE: Record<string, readonly (readonly [RegExp, string])[]> = {
  blocks: [[/^(cave|void)_air$/, 'air, one kind of it'], [/^piston_head$/, 'part of the piston'], [/^(beetroots|torchflower_crop|bubble_column)$/, 'by its stage or the way it flows']],
  items: [[/^air$/, 'an empty slot'], [/^(potion|splash_potion|lingering_potion|tipped_arrow)$/, 'one item for each potion']],
  entities: [
    [/^(area_effect_cloud|arrow|spectral_arrow|egg|ender_pearl|experience_bottle|experience_orb|eye_of_ender|falling_block|fireball|small_fireball|dragon_fireball|firework_rocket|fishing_bobber|item|snowball|splash_potion|lingering_potion|wind_charge|breeze_wind_charge|tnt|wither_skull|shulker_bullet|llama_spit|ice_ball|evoker_fangs|end_crystal|lightning_bolt|leash_knot|player|ominous_item_spawner|ender_dragon|command_block_minecart)$/, 'here, kept apart from the creatures'],
  ],
  structures: [
    [/^village_/, 'village'], [/^mineshaft/, 'mineshaft'], [/^shipwreck/, 'shipwreck'], [/^ocean_ruin/, 'ocean ruin'], [/^ruined_portal/, 'ruined portal'], [/^jungle_pyramid$/, 'jungle temple'], [/^monument$/, 'ocean monument'], [/^end_city$/, 'the End has it'],
    [/^swamp_hut$/, 'witch hut'], [/^(fortress|bastion_remnant|nether_fossil)$/, 'the Nether has it'],
  ],
  effects: [[/^instant_/, 'acts at once']],
  music: [],
  professions: [[/^(none|nitwit)$/, 'here']],
};
/** Kinds of names no list in this game answers to: said by hand. */
const BY_HAND: Record<string, string> = {
  particles: 'Not compared: this game draws its own particles, by event and not by name.',
  paintings: 'None yet: there are no paintings.',
  stats: 'Not compared: this game keeps its own, smaller set.',
  advancements: 'None yet: there are no advancements.',
  recipes: 'Not compared by name; what cannot be made here is mostly what is missing above.',
};
/** Of these, that a name exists is not all there is to it. */
const PARTLY = [
  'The 21 biomes listed as missing have their blocks, trees and creatures, but no land yet: the world does not make them.',
  'Lids of chests do not open to the eye.', 'Maps show water and land in their own colours, not in all of Java’s shades.',
  'Dispensers put on armor, but not heads or pumpkins.', 'A copper golem that became a statue forgets its name.', 'Allays do not sit in the cages of mansions.',
  'Suspicious stew cannot be crafted from flowers (villagers and mooshrooms give it).', 'Only some plants can be set on farmland; Java allows them all.',
  'Mud over dripstone does not dry to clay.', 'A conduit is there, but gives no power yet.',
];

const has: Record<string, Set<string>> = {
  blocks: new Set([...BLOCKS.map((b) => bare(b.name)), ...[...blockNames()].map(bare)]),
  items: new Set([...ITEMS.keys()].map(bare)), biomes: new Set(BIOMES.map((b) => bare(b.name))), entities: new Set<string>(BODY_TYPES), structures: new Set(KINDS.map((k) => k.name)),
  effects: new Set(Object.keys(EFFECTS)), potions: new Set<string>(POTION_IDS), enchantments: new Set<string>(ENCHANTMENTS.map((e) => e.id)), gameRules: new Set<string>(RULE_NAMES),
  music: new Set([...ITEMS.keys()].map(bare).filter((n) => n.startsWith('music_disc_')).map((n) => n.slice(11))), trimPatterns: new Set(Object.keys(TRIM_PATTERNS)), trimMaterials: new Set(Object.keys(TRIM_MATERIALS)),
  bannerPatterns: new Set(['base', ...BANNER_PATTERNS.map((p) => p.id)]), professions: new Set(['armorer', 'butcher', 'cartographer', 'cleric', 'farmer', 'fisherman', 'fletcher', 'leatherworker', 'librarian', 'mason', 'shepherd', 'toolsmith', 'weaponsmith']),
  commands: new Set(ROOT().kids.map((k) => k.name)),
};
const TITLE: Record<string, string> = { gameRules: 'Game rules', music: 'Music discs', trimPatterns: 'Armor trims', trimMaterials: 'Trim materials', bannerPatterns: 'Banner patterns', professions: 'Villager professions', entities: 'Creatures and other entities' };

/** `red_bed`, `blue_bed` … as one line when a thing is missing in several colours or woods. */
function folded(names: string[]): string[] {
  const groups = new Map<string, string[]>();
  for (const n of names) {
    const c = COLOURS.find((x) => n.startsWith(`${x}_`)), wax = /^(waxed_)?((exposed|weathered|oxidized)_)?(?=copper_|lightning_rod)/.exec(n)?.[0], wood = /_(chest_)?(boat|raft)$/.test(n);
    const k = c ? `*_${n.slice(c.length + 1)}` : wax ? `*${n.slice(wax.length)}` : wood ? n.replace(/^\w+?_(chest_)?(boat|raft)$/, '*_$1boat') : n.startsWith('potted_') ? 'potted_*' : n.startsWith('abandoned_camp_') ? 'abandoned_camp_*' : n.endsWith('_map') ? '*_map' : n;
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  return [...groups].map(([k, l]) => (l.length === 1 ? `\`${l[0]}\`` : `\`${k}\` (${l.length})`));
}

it('parity', () => {
  const missing: Record<string, string[]> = {}, rows: string[] = [], lists: string[] = [];
  for (const [k, names] of Object.entries(java)) {
    if (!Array.isArray(names) || !has[k]) continue;
    const alias = HERE[k] ?? [];
    const gone = names.filter((n) => !has[k].has(bare(n)) && !alias.some(([r]) => r.test(bare(n))));
    missing[k] = gone;
    const t = TITLE[k] ?? k[0].toUpperCase() + k.slice(1), n = names.length - gone.length;
    rows.push(`| ${gone.length ? '☐' : '☑'} | ${t} | ${n} | ${names.length} | ${Math.floor(n / names.length * 1000) / 10} % |`);
    if (gone.length) lists.push(`### ${t}: ${gone.length} missing\n\n${folded(gone).join(', ')}\n`);
  }
  const md = `# What Java Edition has, and what BLOCKBOUND has

The aim is that BLOCKBOUND holds everything of Minecraft: Java Edition, added stage by stage. This list is made by a
tool from Java's own registries (version ${version}): \`npx vitest run -c tools/vitest.config.ts parity\` writes it anew.
It compares **names**: a tick says that everything of a kind is there, not that each of its details was compared.
A thing is only called finished once it is built and tested; the reports of the stages say what was tested and how.

| | Kind | Here | In Java | |
|---|---|---|---|---|
${rows.join('\n')}

## Missing

${lists.join('\n')}
### Not in these lists

${Object.entries(BY_HAND).map(([k, v]) => `- **${k[0].toUpperCase() + k.slice(1)}:** ${v}`).join('\n')}

## Here, but not yet all of it

${PARTLY.map((p) => `- ${p}`).join('\n')}

## Only in BLOCKBOUND

Wild animals, the big boats, waypoints, clips and the gallery, companion bots, Bot PvP, Lifesteal and the Mods section
are this game's own and stay.
`;
  writeFileSync(process.env.OUT ?? 'docs/PARITY.md', md);
  if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(missing));
});
