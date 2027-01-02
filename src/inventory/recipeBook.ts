import { type ItemStack, sameItem } from './Inventory';
import { CRAFTING, type CraftingRecipe, type Ingredient, matches } from './recipes';
import { TAGS, getItem } from './items';
import { ALL_WOODS } from '../world/buildingBlocks';

/**
 * The recipe book (vanilla RecipeBookComponent, StackedContents and
 * ServerPlaceRecipe): which recipes there are, which of them can be made from
 * what a player carries, and where their things go in the grid. Shared by the
 * screen, which shows it, and the server, which lays the things out.
 */

export const recipeById: ReadonlyMap<string, CraftingRecipe> = new Map(CRAFTING.map((r) => [r.id, r]));

/** Where each ingredient lies in a grid of `size`, counted from 0; null if the recipe does not fit (vanilla PlaceRecipeHelper: a narrow one goes to the middle). */
export function layOut(r: CraftingRecipe, size: number): [number, Ingredient][] | null {
  if (r.kind === 'shapeless') return r.ingredients.length <= size * size ? r.ingredients.map((ing, i) => [i, ing]) : null;
  const w = Math.max(...r.pattern.map((row) => row.length)), h = r.pattern.length;
  if (w > size || h > size) return null;
  const mid = (n: number) => (n < size / 2 ? Math.floor(size / 2 - n / 2) : 0), left = mid(w), top = mid(h), out: [number, Ingredient][] = [];
  r.pattern.forEach((row, y) => [...row].forEach((c, x) => { if (c !== ' ') out.push([(top + y) * size + left + x, r.key[c]]); }));
  return out;
}

/** May this very stack go into a recipe by itself? Not what is worn, enchanted or named (vanilla Inventory.isUsableForCrafting). */
export const plain = (s: ItemStack): boolean => sameItem(s, { item: s.item, count: 1 });

/** How many there are of each item. */
export type Stock = Map<string, number>;
export function stockOf(...lists: (readonly (ItemStack | null)[])[]): Stock {
  const n: Stock = new Map();
  for (const list of lists) for (const s of list) if (s && plain(s)) n.set(s.item, (n.get(s.item) ?? 0) + s.count);
  return n;
}

/** What an ingredient can be. */
export const optionsOf = (ing: Ingredient): readonly string[] => (ing.startsWith('#') ? TAGS[ing.slice(1)] ?? [] : [ing]);

/**
 * An item for every ingredient, so that `times` of each are there; null when
 * something is missing. What there is most of goes first; where two
 * ingredients want the same thing, one gives way if it can.
 */
export function choose(ings: readonly Ingredient[], stock: Stock, times = 1): string[] | null {
  const may: string[][] = [];
  for (const ing of ings) {
    const o = ing.startsWith('#') ? [...stock.keys()].filter((id) => stock.get(id)! >= times && matches(ing, id)).sort((a, b) => stock.get(b)! - stock.get(a)!) : (stock.get(ing) ?? 0) >= times ? [ing] : [];
    if (!o.length) return null;
    may.push(o);
  }
  const got = new Array<string>(ings.length), users = new Map<string, number[]>();
  const find = (i: number, seen: Set<string>): boolean => {
    for (const id of may[i]) {
      if (seen.has(id)) continue;
      seen.add(id);
      const u = users.get(id) ?? [];
      if ((u.length + 1) * times <= stock.get(id)!) { users.set(id, [...u, i]); got[i] = id; return true; }
      for (const j of u) if (find(j, seen)) { users.set(id, [...users.get(id)!.filter((k) => k !== j), i]); got[i] = id; return true; }
    }
    return false;
  };
  for (let i = 0; i < ings.length; i++) if (!find(i, new Set())) return null;
  return got;
}

export const ingredientsOf = (r: CraftingRecipe): Ingredient[] => layOut(r, 3)!.map(([, ing]) => ing);

export type RecipeTab = 'all' | 'equipment' | 'building' | 'misc' | 'redstone';
export const RECIPE_TABS: readonly RecipeTab[] = ['all', 'equipment', 'building', 'misc', 'redstone'];

const MISC_THOUGH_BLOCK = /copper_chest$|_(sign|shelf|fence|wall|carpet|banner|bed|pane|candle|lantern|torch|chain|bars|campfire)$|shulker_box$|^(crafting_table|furnace|snow|beehive|honeycomb_block|chest|ender_chest|barrel|composter|loom|fletching_table|cartography_table|smithing_table|smoker|blast_furnace|cauldron|stonecutter|grindstone|enchanting_table|anvil|brewing_stand|respawn_anchor|torch|lantern|campfire|candle|ladder|flower_pot|decorated_pot|conduit|beacon|end_rod|scaffolding|cake|lodestone|jukebox|bamboo_mosaic|resin_clump|creaking_heart|golden_dandelion|rail|(powered|detector|activator)_rail)$/;
const REDSTONE = /_(door|fence_gate|trapdoor|button|pressure_plate|bulb)$|^(lectern|tripwire_hook|redstone|redstone_(block|torch|lamp)|lever|repeater|comparator|observer|target|daylight_detector|calibrated_sculk_sensor|lightning_rod|crafter|note_block|tnt|(sticky_)?piston|slime_block|honey_block|dispenser|dropper|hopper|trapped_chest)$/;
const EQUIPMENT = /_harness$|(^|_)bundle$|^(spyglass|saddle|lead|name_tag|compass|recovery_compass|clock|arrow|spectral_arrow|flint_and_steel|motor_boat|expedition_boat|submarine)$/;

/** The page of the book it is on (vanilla: the category of its recipe). */
export function tabOf(r: CraftingRecipe): RecipeTab {
  const id = r.result.item.split(':')[1], d = getItem(r.result.item)!;
  if (REDSTONE.test(id)) return 'redstone';
  if (id.endsWith('_on_a_stick')) return 'misc';
  if (d.tool || d.armor || d.maxDamage > 0 || EQUIPMENT.test(id)) return 'equipment';
  return d.block !== null && !d.food && !id.endsWith('_seeds') && (!MISC_THOUGH_BLOCK.test(id) || /^(waxed_|jack_o|sea_)/.test(id)) ? 'building' : 'misc';
}

const COLOURS = 'white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black';
const WOODEN = new RegExp(`^(?:${ALL_WOODS.join('|')})_(planks|slab|stairs|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|hanging_sign|shelf)$`);
const DYED = new RegExp(`^(dye_)?(?:${COLOURS})_(wool|carpet|banner|harness|bed|bundle)$`);

/** Recipes shown as one: a thing out of every wood, or in every colour, and every way to the same thing (vanilla's recipe groups). */
function groupOf(r: CraftingRecipe): string {
  const id = r.id.split(':').pop()!, wood = WOODEN.exec(id), dyed = DYED.exec(id);
  if (wood) return `wooden_${wood[1]}`;
  if (/_(wood|hyphae)$/.test(id)) return 'bark';
  if (dyed) return `${dyed[1] ?? ''}${dyed[2]}`;
  return r.result.item;
}

export interface RecipeGroup { tab: RecipeTab; recipes: CraftingRecipe[]; /** What it is found by. */ words: string; }

/** Every crafting recipe, those of a kind together, in the order of the recipes. */
export const RECIPE_GROUPS: readonly RecipeGroup[] = (() => {
  const by = new Map<string, RecipeGroup>();
  for (const r of CRAFTING) {
    const k = groupOf(r), g = by.get(k), name = getItem(r.result.item)!.displayName.toLowerCase();
    if (g) { g.recipes.push(r); if (!g.words.includes(name)) g.words += `\n${name}`; } else by.set(k, { tab: tabOf(r), recipes: [r], words: name });
  }
  return [...by.values()];
})();
