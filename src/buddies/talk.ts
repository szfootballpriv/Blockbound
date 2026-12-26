import { ITEMS, TAGS } from '../inventory/items';
import { MOBS } from '../mobs/defs';
import { buildable } from './plans';

/**
 * What a companion makes of what is written to it: plain English about
 * the game, in any order of words that people use, with the mistakes
 * people make. It knows orders and questions, not everything there is to
 * say, and says so when it does not follow.
 */

export type Order =
  | { do: 'follow' | 'stay' | 'come' | 'home' | 'sethome' | 'stop' | 'chop' | 'undo' | 'harvest' | 'store' | 'sleep' | 'light' | 'gear' | 'survive' | 'eat' | 'equip' | 'fight' | 'dropall' | 'explore' | 'materials' }
  | { do: 'guard'; /** This place, not the player. */ here: boolean }
  | { do: 'goto'; x: number; y: number | null; z: number }
  /** Come by something, and bring it unless it is for its own use. */
  | { do: 'get'; item: string; n: number | null; self?: boolean }
  | { do: 'give'; item: string | null; n: number | null }
  | { do: 'mine'; item: string | null; n: number | null }
  | { do: 'hunt'; mobs: string[]; n: number | null }
  | { do: 'build'; words: string }
  | { do: 'breed'; mob: string }
  | { do: 'clear'; w: number; d: number }
  | { do: 'dig'; way: 'down' | 'tunnel'; n: number }
  | { do: 'rename'; name: string }
  | { do: 'ask'; about: 'bag' | 'health' | 'where' | 'doing' | 'how' | 'can' | 'time' | 'who' | 'have'; item?: string }
  | { do: 'social'; kind: 'hello' | 'bye' | 'thanks' | 'praise' | 'insult' | 'sorry' | 'joke' | 'laugh' | 'love' | 'ok' }
  | { do: 'yes' | 'no' };

export interface Heard { /** Names spoken to; 'all'; null: nobody in particular. */ to: string[] | 'all' | null; orders: Order[]; /** What it could make nothing of. */ lost: boolean }

// --- Words ---------------------------------------------------------------------------------

const NUMBERS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100, dozen: 12, couple: 2, few: 5, several: 6, lots: 64, many: 64 };
const id = (n: string): string => `blockbound:${n}`;

/** What things are called: words to an item. Kinds of things begin with '#', tools of any make with 'tool:'. */
const THINGS = new Map<string, string>();
const single = (w: string): string => (/(ss|us|is|ous|less)$/.test(w) ? w : w.endsWith('ies') && w.length > 4 ? `${w.slice(0, -3)}y` : /(ches|shes|xes|oes|sses)$/.test(w) ? w.slice(0, -2) : w.endsWith('ves') ? `${w.slice(0, -3)}f` : w.endsWith('s') ? w.slice(0, -1) : w);
const plain = (s: string): string => s.toLowerCase().split(/[\s_-]+/).map(single).join(' ');
for (const [k, d] of ITEMS) { if (/spawn_egg|command_block|bedrock/.test(k)) continue; THINGS.set(plain(k.slice(11)), k); if (!THINGS.has(plain(d.displayName))) THINGS.set(plain(d.displayName), k); }
for (const [words, item] of Object.entries({
  wood: '#logs', log: '#logs', timber: '#logs', tree: '#logs', trunk: '#logs', plank: '#planks', wool: '#wool', 'cooked meat': '#meal', food: '#meal', meat: '#meal', meal: '#meal', snack: '#meal', steak: 'cooked_beef', 'cooked steak': 'cooked_beef',
  cobble: 'cobblestone', iron: 'iron_ingot', gold: 'gold_ingot', copper: 'copper_ingot', netherite: 'netherite_ingot', lapis: 'lapis_lazuli', 'red stone': 'redstone', emeralds: 'emerald', dias: 'diamond', dia: 'diamond', diamonds: 'diamond', obby: 'obsidian', bed: 'white_bed', table: 'crafting_table', workbench: 'crafting_table', bench: 'crafting_table',
  pick: 'tool:pickaxe', pickaxe: 'tool:pickaxe', axe: 'tool:axe', shovel: 'tool:shovel', spade: 'tool:shovel', sword: 'tool:sword', hoe: 'tool:hoe', helmet: 'wear:helmet', chestplate: 'wear:chestplate', legging: 'wear:leggings', leggings: 'wear:leggings', pant: 'wear:leggings', boot: 'wear:boots', armor: 'wear:all', armour: 'wear:all', 'iron armor': 'set:iron', 'iron armour': 'set:iron', 'full iron': 'set:iron', 'diamond armor': 'set:diamond', 'diamond armour': 'set:diamond', 'full diamond': 'set:diamond', 'leather armor': 'set:leather', 'gold armor': 'set:golden',
  tool: 'tool:pickaxe', door: 'oak_door', fence: 'oak_fence', stair: 'oak_stairs', slab: 'oak_slab', boat: 'expedition_boat', pearl: 'ender_pearl', 'eye of ender': 'ender_eye', gapple: 'golden_apple', 'god apple': 'enchanted_golden_apple', seed: 'wheat_seeds', flower: 'poppy', 'iron ore': 'raw_iron', 'gold ore': 'raw_gold', 'copper ore': 'raw_copper', 'coal ore': 'coal', 'diamond ore': 'diamond', stone: 'stone', brick: 'bricks', rock: 'cobblestone', glow: 'glowstone', 'dirt block': 'dirt', sugarcane: 'sugar_cane', reed: 'sugar_cane', clay: 'clay_ball', shears: 'shears', shear: 'shears', bucket: 'bucket', 'bucket of water': 'water_bucket', water: 'water_bucket', lantern: 'lantern', leather: 'leather', gunpowder: 'gunpowder', 'diamond pick': 'diamond_pickaxe', 'iron pick': 'iron_pickaxe', 'stone pick': 'stone_pickaxe', 'wooden pick': 'wooden_pickaxe', 'wood pickaxe': 'wooden_pickaxe', 'wood sword': 'wooden_sword', 'wood axe': 'wooden_axe', 'gold sword': 'golden_sword', 'gold apple': 'golden_apple', bookshelf: 'bookshelf', shelf: 'bookshelf', torch: 'torch', 'steak cooked': 'cooked_beef', potion: 'healing_potion',
})) THINGS.set(plain(words), /^(#|tool:|wear:|set:)/.test(item) ? item : id(item));
for (const [k, d] of ITEMS) if (d.tool?.tier && k.startsWith('blockbound:golden_')) THINGS.set(plain(k.slice(11).replace('golden', 'gold')), k);

const BEASTS = new Map<string, string[]>();
for (const m of Object.values(MOBS)) if (!m.thing && !/boat|minecart|submarine|bullet|crystal/.test(m.type)) BEASTS.set(plain(m.displayName), [m.type]);
const MONSTERS = Object.values(MOBS).filter((m) => m.category === 'monster' && !/dragon|warden|enderman|zombified/.test(m.type)).map((m) => m.type as string);
const animals = ['cow', 'pig', 'sheep', 'chicken'];
for (const [w, t] of Object.entries({ monster: MONSTERS, mob: MONSTERS, enemy: MONSTERS, hostile: MONSTERS, undead: ['zombie', 'husk', 'frostbite', 'skeleton', 'stray', 'parched', 'drowned'], animal: animals, livestock: animals, 'ender dragon': ['ender_dragon'], dragon: ['ender_dragon'], zombie: ['zombie', 'husk', 'zombie_villager', 'drowned'], skeleton: ['skeleton', 'stray', 'bogged'], skelly: ['skeleton', 'stray', 'bogged'], spider: ['spider', 'cave_spider'], endermen: ['enderman'], pigman: ['zombified_piglin'], bee: ['bee'], wolve: ['wolf'], sheep: ['sheep'] })) BEASTS.set(w, t);

const VERBS = 'follow stay wait stop come here goto go guard protect defend attack kill fight hunt slay get bring fetch gather collect find mine dig chop cut craft make build construct place create smelt cook melt give drop hand throw store stash deposit put sleep light torch clear flatten level destroy remove undo farm harvest plant breed feed equip wear eat help home tunnel explore scout survive gear upgrade rename called name inventory health where what doing status tower house castle wall bridge pyramid farm chest'.split(' ');
const COMMON = new Set('a an the i me my we us our you your u ur it its this that these those is are am was be to of for in on at by with from and or but not no yes yeah yep nope ok okay please pls plz can could will would should do does did have has had need want like just now then there here up down over under out off so if as all any some more many much few lot lots good great nice cool well bad love hate hey hi hello bye thanks thank thx ty sorry lol haha who how why when which one two three four five six seven eight nine ten big small huge tiny large tall high wide long new old go going gonna got let lets make made back away near around area place thing things stuff work job time day night morning really very too also again first next last left right front behind inside outside still already soon later us them they he she his her him bro dude man guys everyone everybody everything something anything nothing someone take took keep use used using dont don cant wont im ill were youre whats wheres hows tell told say said ask see look watch show think know mean sure maybe right wrong true ready done nvm nevermind statue village city town car ship spaceship rocket plane airplane robot face heart school hospital shop restaurant hotel park roof room kitchen bedroom'.split(' '));
const VOCAB = new Set<string>(['building', 'mining', 'digging', 'chopping', 'working', 'fighting', 'moving', 'cutting', 'farming', 'hunting', 'crafting', 'cooking', ...VERBS, ...[...THINGS.keys(), ...BEASTS.keys()].flatMap((k) => k.split(' ')), 'mansion', 'lighthouse', 'skyscraper', 'barn', 'pen', 'pool', 'fountain', 'well', 'dome', 'arch', 'monument', 'staircase', 'portal', 'hole', 'shaft', 'pit', 'mineshaft', 'long', 'deep', 'every', 'straight', 'terraform', 'materials', 'resources', 'supplies', 'progress', 'adventure', 'wander', 'dump', 'unload', 'shelter', 'hut', 'cabin', 'base', 'everyone', 'inventory', 'diamond', 'stack']);

/** How many letters apart two words are (one swapped with its neighbour counts once), up to 3. */
export function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let old: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], old[j - 2] + 1);
    }
    old = prev; prev = row;
  }
  return Math.min(3, prev[b.length]);
}
const fixed = new Map<string, string>();
/** A word as it was meant. */
function meant(w: string): string {
  if (w.length < 4 || COMMON.has(w) || VOCAB.has(w) || VOCAB.has(single(w)) || /\d/.test(w)) return w;
  let r = fixed.get(w);
  if (r === undefined) {
    r = w;
    let least = w.length >= 8 ? 2.5 : 1.5;
    for (const v of VOCAB) { if (v.length < 4) continue; const d = apart(w, v) + (v[0] === w[0] ? 0 : 0.6); if (d < least) { least = d; r = v; } }
    if (fixed.size > 500) fixed.clear();
    fixed.set(w, r);
  }
  return r;
}

function first<T>(map: Map<string, T>, words: string[]): { value: T; at: number; len: number } | null {
  let best: { value: T; at: number; len: number } | null = null;
  for (let len = Math.min(5, words.length); len > 0; len--) { for (let i = 0; i + len <= words.length; i++) { const v = map.get(words.slice(i, i + len).map(single).join(' ')); if (v !== undefined) { best = { value: v, at: i, len }; break; } } if (best) break; }
  return best;
}

/** What thing is named, and how many of it. */
export function thing(words: string[]): { item: string; n: number | null; at: number } | null {
  const f = first(THINGS, words);
  if (!f) return null;
  return { item: f.value, n: amount(words, f.at), at: f.at };
}
function amount(words: string[], before = words.length): number | null {
  const text = words.slice(0, before).join(' ');
  if (/half (a )?stack/.test(text)) return 32;
  const stacks = /(\d+|\w+) stacks?/.exec(text);
  if (stacks) return 64 * (+stacks[1] || NUMBERS[stacks[1]] || 1);
  if (/as (many|much) as|all the/.test(words.join(' '))) return 64;
  const digits = /(\d+)x?\b(?!.*\d)/.exec(text);
  if (digits) return Math.max(1, Math.min(2304, +digits[1]));
  for (let i = before - 1; i >= 0; i--) { if (NUMBERS[words[i]] !== undefined) return NUMBERS[words[i]]; if (words[i] === 'a' || words[i] === 'an') return 1; if (words[i] === 'some') return null; }
  return null;
}

/** The names of all wood, for whoever only says "wood". */
export const itemsOf = (thing_: string): string[] => (thing_.startsWith('#') ? TAGS[thing_.slice(1)] ?? [] : [thing_]);

// --- Sentences --------------------------------------------------------------------------------

/** Take one sentence, already in small letters and without marks, for what it asks. */
function read(text: string, question: boolean): Order | null {
  const words = text.split(' ').filter(Boolean).map(meant), t = words.join(' ');
  const is = (re: RegExp) => re.test(t);
  if (!t) return null;
  // Talk.
  if (is(/^(yes|yeah|yep|yup|ye|yea|sure|ok(ay)? (do|go|yes)|go ahead|do it|please do|ok|okay|alright|k|yh|absolutely|of course|definitely)( (please|pls|bro|do it|go ahead|thanks))*$/)) return { do: 'yes' };
  if (is(/^(no|nope|nah|na|dont|no thanks|not now|never ?mind|nvm|leave it)( (thanks|bro|thank you|need|dont))*$/)) return { do: 'no' };
  if (is(/^(hi|hello|hey|yo|sup|hiya|howdy|good (morning|evening)|greetings)( (there|guys|bro|everyone|friend|friends|all|bots))*$/)) return { do: 'social', kind: 'hello' };
  if (is(/^(bye|goodbye|cya|see (you|ya)|good ?night|gtg)/)) return { do: 'social', kind: 'bye' };
  if (is(/\b(thanks|thank you|thx|ty|tysm|appreciate)\b/) && words.length < 8) return { do: 'social', kind: 'thanks' };
  // Names.
  const named = /(?:your (?:new )?name (?:is|should be|will be)|(?:i(?:ll| will)?|im gonna|let me) (?:call|name) you|rename (?:yourself|you|him|her|it|them|bot)? ?(?:to|as)?|change your name to|be called|youre called|you are called|you are now|youre now) ([\w-]+(?: [\w-]+)?)$/.exec(text);
  if (named) return { do: 'rename', name: named[1] };
  // Questions.
  if (is(/\b(what|which|how).*(can|could) (you|u) (do|help|build|make)|^help$|^commands$|what do you (know|understand)|how do (i|you) (use|talk|command)/)) return { do: 'ask', about: 'can' };
  if (is(/what (are|r) (you|u|yall|we) (doing|up to|working)|\bwyd\b|what you doing|whats? (up|going on)|\bstatus\b|\bprogress\b|how far|are you done|(you|u) done/)) return { do: 'ask', about: 'doing' };
  if (is(/\bwhere\b.*\b(you|u|r|everyone|they)\b|your (location|coords|coordinates|position)|^where$|^coords$/)) return { do: 'ask', about: 'where' };
  if (is(/what (do|did|have) (you|u) (have|got|carry|find)|whats? (in|do you have in) (your|ur) (inventory|bag)|(show|check|list) (me )?(your|ur) (inventory|bag|items)|^inventory$|your inventory/)) return { do: 'ask', about: 'bag' };
  if (is(/(your|ur) (health|hp|hearts|hunger)|are (you|u) (hurt|ok|okay|alright|hungry|alive|dying)|how much (health|hp)/)) return { do: 'ask', about: 'health' };
  if (is(/how (are|r) (you|u)|how is it going|hows it going|(you|u) good\b/)) return { do: 'ask', about: 'how' };
  if (is(/what time|is it (day|night)|how long (until|till)/)) return { do: 'ask', about: 'time' };
  if (is(/who (are|r) (you|u)|whats your name|your name$/)) return { do: 'ask', about: 'who' };
  const have = /^(?:do|does|did|have|has|got|any|you|u)\b.*\b(?:have|got|any|find)\b/.test(t) && question ? thing(words) : null;
  if (have) return { do: 'ask', about: 'have', item: have.item };
  if (is(/tell .*joke|make me laugh|\bjoke\b/)) return { do: 'social', kind: 'joke' };
  if (is(/^(lol|lmao|haha+|hehe+|rofl|xd)/)) return { do: 'social', kind: 'laugh' };

  // Orders to stop and to move.
  if (is(/^(stop|halt|cancel|quit|abort|enough|freeze|pause)( (it|that|now|everything|please|what|building|mining|moving|digging|chopping|working|attacking|fighting|bro).*)?$/) && !is(/follow/)) return { do: 'stop' };
  if (is(/(stop|dont|do not|quit) (following|follow)|^(stay|wait|hold)\b|stay (here|there|put|at)|wait (here|there|for me)|(dont|do not) move|stand still/)) return { do: 'stay' };
  if (is(/(set|make) (this|here|a|your|our|the)?.*\bhome\b|this is (your |our |the |my )?(home|base)|home is here/) && !is(/build/)) return { do: 'sethome' };
  if (is(/\b(go|come|head|walk|run|get|return|back)( back)? (to )?(our |the |your |my )?(home|base|house)\b|^home$/) && !is(/build|make me/)) return { do: 'home' };
  const spot = /(-?\d+)[ ,]+(?:(-?\d+)[ ,]+)?(-?\d+)\s*$/.exec(text);
  if (spot && is(/\b(go|come|walk|run|head|move|travel|meet|goto|fly)\b/)) return { do: 'goto', x: +spot[1], y: spot[2] === undefined ? null : +spot[2], z: +spot[3] };
  if (is(/\b(guard|protect|defend|watch|bodyguard)\b|cover me|(have|got|watch) my back|keep .* safe|stand guard/)) return { do: 'guard', here: is(/\b(here|this|house|home|base|door|farm|place|village)\b/) };
  if (is(/\bfollow\b|come (with|along)|(lets|let us) go$|stay (with|close|near) (me|us)|stick with|tag along|on me$|with me$/)) return { do: 'follow' };
  if (is(/^(come|get|tp|teleport|fly|walk|run|head)( back| over| on)?( here| to me| over here| back| now| at me| closer)*( please| pls| bro| now| quick| quickly)*$|^here$|(come|get|tp|teleport) (here|to me|over|back)|i need you|to me$/)) return { do: 'come' };

  // Work. (Building before all that has the same words in it.)
  if (is(/\b(undo|tear (it|that|this) down|remove (it|that|this|what|the (house|building|tower|castle|wall|bridge))|(destroy|demolish|take down|delete) (it|that|this|what|the|your))\b/) && !is(/tree/)) return { do: 'undo' };
  if (is(/\b(build|construct|make|create)( me| us)? (something|anything|whatever|stuff|smth|sth)\b/) && !buildable(t)) return { do: 'build', words: `build a ${any(is(/big|huge|cool|epic|crazy|insane/) ? ['castle', 'mansion', 'lighthouse', 'pyramid'] : ['tower', 'fountain', 'small house', 'pyramid', 'barn'])}` };
  const plan = buildable(t);
  if (plan && is(/\b(build|construct|make|create|place|put up|erect|design|need|want|start|do)\b/) && !(is(/\b(craft)\b/)) && !/^(make|get|craft)( me| us)?( \d+| a| an| some)? ?(\w+ )?(fences?|walls?|stairs|farmland|iron_door|slabs?)$/.test(t)) return { do: 'build', words: t };
  if (is(/\b(sleep|go to bed|bedtime|lie down|nap)\b/)) return { do: 'sleep' };
  if (is(/\b(harvest|reap)\b|(collect|pick|gather|get|bring in) (the |all )?(crops|wheat|harvest)|work (on|in|at) the (farm|field)|^farm$|tend|do the farm(ing)?|^farming$/)) return { do: 'harvest' };
  if (is(/\bbreed\b|make babies|more (cows|pigs|sheep|chickens|animals)|\bfeed the\b/)) { const b = first(BEASTS, words); return { do: 'breed', mob: b ? b.value[0] : 'cow' }; }
  if (is(/\b(store|stash|deposit|unload)\b|(put|leave|empty|dump) .*\b(chest|away|storage|barrel)\b/)) return { do: 'store' };
  if (is(/drop (everything|all|your (stuff|items|inventory))|give me (everything|all( of)?( your)?|your stuff|all your)|empty your/)) return { do: 'dropall' };
  if (is(/light (up|this|the|it)|(place|put|add|set) .*\b(torch|torches|lights|lanterns)\b|make it (bright|light)|too dark|its dark/)) return { do: 'light' };
  if (is(/\b(clear|flatten|level|terraform)\b/)) { const s = /(\d+) ?(?:x|by|\*) ?(\d+)/.exec(text), n = amount(words); return { do: 'clear', w: Math.min(48, s ? +s[1] : n ?? 11), d: Math.min(48, s ? +s[2] : n ?? 11) }; }
  // ("A tunnel" is one tunnel, not one block of it.)
  const long = (usual: number): number => { const n = amount(words); return n && n > 1 ? n : usual; };
  if (is(/\btunnel\b|strip ?mine/) && !thing(words.filter((w) => w !== 'mine'))) return { do: 'dig', way: 'tunnel', n: Math.min(200, long(32)) };
  if (is(/dig (straight )?down|dig .*\b(hole|shaft|pit)\b|dig (\d+ )?(blocks? )?deep/)) return { do: 'dig', way: 'down', n: Math.min(120, long(10)) };
  if (is(/\b(explore|scout|look around|wander|adventure)\b/) && !thing(words)) return { do: 'explore' };
  if (is(/\b(gear|suit) (up|yourself)|get (geared|equipped|stronger|better (gear|stuff|tools))|upgrade (your|ur)|get yourself|(full|good|better) gear/)) return { do: 'gear' };
  if (is(/on (your|ur) own|do (what|whatever) (you|u) (want|like)|survive|be free|free time|do (your|ur) (own )?thing|(start|play) the game|beat the game|progress/)) return { do: 'survive' };
  if (is(/^(please )?(eat|have a snack|eat (something|food|up).*)$/)) return { do: 'eat' };
  if (is(/\b(equip|wear|put on)\b/)) return { do: 'equip' };

  const beast = first(BEASTS, words), it = thing(words);
  if (is(/\b(kill|attack|slay|murder|hunt|fight|destroy|get rid of|shoot|hit)\b/)) {
    // ("The pigs": every one there is.)
    if (beast) return { do: 'hunt', mobs: beast.value, n: amount(words, beast.at) ?? (is(/\b(all|every)\b|\bthe \w+(s|men|wolves)\b/) ? 99 : null) };
    if (is(/hunt/) && (!it || it.item === '#meal')) return { do: 'get', item: '#meal', n: it?.n ?? null };
    return { do: 'fight' };
  }
  if (is(/^(help|help me|save me|i need help|im dying|help us)$/)) return { do: 'fight' };
  if (is(/\b(chop|cut|fell)\b|punch (a |some )?trees?/)) return it && it.n ? { do: 'get', item: it.item.startsWith('#') || /_log$/.test(it.item) ? it.item : '#logs', n: it.n } : { do: 'chop' };
  if (it) {
    if (is(/\b(give|hand|pass|drop|throw|toss|lend|share)\b/) || (is(/can i (have|get|take|borrow)|i want your/) && !is(/find|mine|craft/))) return { do: 'give', item: it.item, n: it.n };
    if (is(/\b(mine|dig)\b/) && !it.n) return { do: 'mine', item: it.item, n: null };
    if (is(/for (yourself|you|u)\b|your ?self/)) return { do: 'get', item: it.item, n: it.n, self: true };
    if (is(/\b(get|bring|fetch|gather|collect|find|mine|dig|craft|make|create|smelt|cook|melt|need|want|grab|farm|obtain|harvest|look for|search|got any|pick up|cut|shear|go for|give|more)\b/) || words.length <= 3) return { do: 'get', item: it.item, n: it.n };
  }
  if (is(/\b(mine|mining|go mining|dig)\b/)) return { do: 'mine', item: null, n: null };
  if (is(/\b(give|drop|hand)\b/)) return { do: 'give', item: null, n: null };
  if (beast && is(/\b(get|find|bring)\b/)) return { do: 'hunt', mobs: beast.value, n: amount(words, beast.at) };
  if (is(/materials|resources|supplies/)) return { do: 'materials' };
  if (is(/^(good|great|nice|awesome|amazing|perfect|cool|sick|wow|well done|gj|gg|brilliant|excellent|insane|w)\b|good (job|work|bot|boy|girl)|(you|u|ur|youre) (the best|amazing|awesome|good|great|goated|cool|cracked)/)) return { do: 'social', kind: 'praise' };
  if (is(/\b(stupid|dumb|idiot|trash|useless|suck|sucks|bad bot|noob|worst|hate you|annoying)\b/)) return { do: 'social', kind: 'insult' };
  if (is(/\b(sorry|my bad|oops)\b/)) return { do: 'social', kind: 'sorry' };
  if (is(/love you|ily|best friend/)) return { do: 'social', kind: 'love' };
  if (is(/\bhelp\b/)) return { do: 'follow' };
  return null;
}

/** Everything somebody writes: whom it is to, and what it asks of them, one thing after the other. */
export function hear(text: string, names: readonly string[]): Heard {
  const question = /\?/.test(text);
  let s = ` ${text.toLowerCase().replace(/['’`]/g, '').replace(/(\d),(\d{3})\b/g, '$1$2').replace(/[!?"()<>:]/g, ' ').replace(/[;\n]|\.(?=\s|$)/g, ' then ').replace(/,/g, ' , ').replace(/\s+/g, ' ')} `;
  const to: string[] = [];
  let all = false;
  for (const n of names) {
    const low = n.toLowerCase().replace(/['’`]/g, '');
    // (Not where they are being talked about by somebody naming them anew.)
    const at = s.indexOf(` ${low} `);
    if (at >= 0) { to.push(n); s = `${s.slice(0, at)} ${s.slice(at + low.length + 1)}`; continue; }
    if (low.length < 4 || low.includes(' ')) continue;
    // A name with a slip in it, where one calls somebody: at the start.
    const w = s.trim().split(' ').slice(0, 3).find((k) => k.length > 3 && !VOCAB.has(k) && !COMMON.has(k) && apart(k, low) === 1);
    if (w) { to.push(n); s = s.replace(` ${w} `, ' '); }
  }
  const every = / (everyone|everybody|all of (you|u)|you all|yall|guys|bots|team|both of (you|u)|you (two|three|both)|all bots|you guys|everyone else) /;
  if (every.test(s)) { all = true; s = s.replace(every, ' '); }
  s = s.replace(/ , /g, ' ').trim().replace(/^(and |hey |yo |hi |ok |okay |please |pls |can (you|u) |could (you|u) |will (you|u) |would (you|u) |(i|we) (want|need) (you|u) to |lets |now |bro |dude |just |go and |go )+(?=\S+ \S|follow|come|stop|stay|sleep|mining|home|explore)/g, (m) => (/ go (and )?$|^go (and )?$/.test(m) && /^\s*(home|to|back|there|\d|-)/.test(s.slice(m.length)) ? 'go ' : ''));
  const parts: string[] = [];
  for (const p of s.split(/ (?:and then|then|after that|afterwards) /)) {
    // "and" begins a new order only before a word for doing something.
    let left = p.replace(/^then |then$/g, '').trim();
    const re = / and (?=(?:follow|stay|wait|come|go|guard|protect|attack|kill|fight|hunt|get|bring|fetch|gather|collect|find|mine|dig|chop|craft|make|build|smelt|cook|give|drop|store|put|sleep|light|clear|harvest|breed|eat|equip)\b)/;
    for (let m = re.exec(left); m; m = re.exec(left)) { parts.push(left.slice(0, m.index).trim()); left = left.slice(m.index + 5).trim(); }
    if (left) parts.push(left);
  }
  const orders = parts.map((p) => read(p, question)).filter((o): o is Order => !!o);
  // "get wood and stone": the second thing is asked for like the first.
  if (orders.length === 1 && orders[0].do === 'get' && parts.length === 1 && / and /.test(parts[0])) {
    const more = parts[0].split(' and ').slice(1).map((p) => thing(p.split(' ').map(meant))), own = thing(parts[0].split(' and ')[0].split(' ').map(meant));
    if (own && more.every(Boolean)) { orders[0] = { ...orders[0], item: own.item, n: own.n }; for (const m of more) orders.push({ do: 'get', item: m!.item, n: m!.n }); }
  }
  return { to: all ? 'all' : to.length ? to : null, orders, lost: !orders.length && (parts.length > 0) };
}

let said = '';
/** One of these ways to say it; not twice the same in a row. */
export const any = (l: readonly string[]): string => { const p = l.length > 1 ? l.filter((t) => t !== said) : l; return (said = p[Math.floor(Math.random() * p.length)]); };
