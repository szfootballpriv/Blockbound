import { apart } from '../../buddies/talk';
import { BOX_KITS, TEAMS, type BoxKit, type TeamId } from '../games';

/**
 * What a bot makes of what somebody of its side writes: the plain, short
 * English people write in the middle of a game, slips and all. It knows
 * what one can ask of a team-mate there, and says so when it does not follow.
 */

/** What can be handed over. */
export type Want = 'food' | 'armor' | 'weapon' | 'arrows' | 'bow' | 'blocks' | 'potion' | 'pearl' | 'apple' | 'lapis' | 'anything';
/** Whom to go for: a whole side, one of them by seat id, or (null) whoever is nearest. */
export interface Foe { team?: TeamId; id?: string }
export type TeamOrder =
  | { do: 'come' | 'stay' | 'free' | 'back' | 'middle' | 'loot' | 'crate' | 'table' | 'wool' | 'split' | 'left' | 'right' | 'quiet' | 'loud' }
  /** `mate`: whom it is about, if not whoever says it (a seat id). */
  | { do: 'help' | 'heal' | 'follow'; mate?: string }
  | { do: 'attack'; foe: Foe | null }
  | { do: 'give'; what: Want; mate?: string }
  | { do: 'kit'; kit: BoxKit }
  /** Who is to be the hunter: the one spoken to, or whoever says it. */
  | { do: 'hunter'; you: boolean }
  | { do: 'ask'; about: 'where' | 'health' | 'have' | 'doing' | 'foes' | 'left' | 'can' | 'plan' | 'who' }
  | { do: 'social'; kind: 'hello' | 'bye' | 'thanks' | 'praise' | 'insult' | 'sorry' | 'joke' | 'laugh' | 'gg' | 'love' }
  | { do: 'yes' | 'no' };
export interface Said { /** Seat ids of those spoken to; null: nobody by name. */ to: string[] | null; all: boolean; orders: TeamOrder[]; lost: boolean }
/** Who there is to speak to and about: the bots and people of the side, and the others. */
export interface Cast { mates: readonly { id: string; name: string }[]; foes: readonly { id: string; name: string }[]; teams: readonly TeamId[] }

const WORDS = 'follow come stay wait stop hold here there back retreat run hide escape attack kill fight push rush charge target focus chase hunt hunter runner help save cover protect defend guard heal heals healing give drop throw pass share need want have food hungry steak bread armor armour helmet chestplate leggings boots sword weapon arrow arrows blocks potion pearl apple lapis crate airdrop supply chest chests loot gear enchant table middle center centre wool fill place left right flank split spread separate together regroup group free where what health hearts doing many alive enemy enemies team border hello thanks thank sorry nice good great yes yeah nope okay quiet kit healer sniper scrapper flanker gadgeteer sharpshooter with behind them everyone somebody anyone please someone something whatever yourself careful blue green yellow orange purple cyan pink white grey brown'.split(' ');
const KNOWN = new Set(WORDS);
const COMMON = new Set('a an the i me my we us our you your it its this that these those is are am was be to of for in on at by from and or but not no do does did can could will would should go get got take let lets him her his them they their he she if then than too also just now all any some more one two three four five over under out up off down near next side sides base going coming getting being hit hits keep like love look make move much must only push said same seat seen show shut talk tell time turn very want well went were when whom will work your sure fine cool thing things left lets love'.split(' '));
const SHORT: Record<string, string> = {
  u: 'you', ur: 'your', r: 'are', y: 'yes', n: 'no', k: 'okay', kk: 'okay', ok: 'okay', yh: 'yes', ye: 'yes', yea: 'yes', yep: 'yes', yup: 'yes', ya: 'yes', na: 'no', nah: 'no', nope: 'no', w8: 'wait', gimme: 'give me', lemme: 'let me', wanna: 'want to', gonna: 'going to', cmere: 'come here', cmon: 'come on', mid: 'middle', center: 'middle', centre: 'middle', atk: 'attack', def: 'defend',
  ty: 'thanks', thx: 'thanks', tysm: 'thanks', tnx: 'thanks', hp: 'health', hearts: 'health', hi: 'hello', hey: 'hello', yo: 'hello', sup: 'hello', hlp: 'help', plz: 'please', pls: 'please', ppl: 'people', gapple: 'apple', gapples: 'apple', gap: 'apple', pots: 'potion', pot: 'potion', potions: 'potion', pearls: 'pearl', armour: 'armor', idk: 'i dont know', wya: 'where you', wyd: 'what you doing', gj: 'good job', mb: 'my bad', im: 'i am', ill: 'i will', youre: 'you are', whats: 'what is', wheres: 'where is', whos: 'who is', hes: 'he is', shes: 'she is', theyre: 'they are', ive: 'i have', lets: 'let us',
};
const KITS: Record<string, BoxKit> = { sniper: 'sharpshooter', archer: 'sharpshooter', bow: 'sharpshooter', shooter: 'sharpshooter', medic: 'healer', heals: 'healer', flank: 'flanker', gadget: 'gadgeteer', gadgets: 'gadgeteer', web: 'gadgeteer', webs: 'gadgeteer', axe: 'scrapper', scrap: 'scrapper', ...Object.fromEntries(BOX_KITS.map((k) => [k, k])) };
const THINGS: [RegExp, Want][] = [
  [/\b(food|eat|hungry|starving|steaks?|bread|meat|carrots?)\b/, 'food'], [/\b(armor|helmets?|chestplates?|leggings|pants|boots)\b/, 'armor'], [/\b(swords?|axes?|weapons?|blades?)\b/, 'weapon'], [/\barrows?\b/, 'arrows'], [/\b(bows?|crossbows?)\b/, 'bow'],
  [/\b(blocks?|wool|concrete|planks?)\b/, 'blocks'], [/\bpotion\b/, 'potion'], [/\bpearl\b/, 'pearl'], [/\bapples?\b/, 'apple'], [/\blapis\b/, 'lapis'], [/\b(stuff|things?|items?|something|anything|loot|gear)\b/, 'anything'],
];

const fixed = new Map<string, string>();
/** A word as it was meant. */
function meant(w: string): string {
  if (w.length < 4 || w.startsWith('@') || COMMON.has(w) || KNOWN.has(w) || w in KITS || w in TEAMS || KNOWN.has(w.replace(/(ing|s|ed)$/, '')) || KNOWN.has(w.replace(/ing$/, 'e'))) return w;
  let r = fixed.get(w);
  if (r === undefined) {
    r = w;
    let least = w.length >= 7 ? 2.5 : 1.5;
    for (const v of WORDS) { if (v.length < 4) continue; const d = apart(w, v) + (v[0] === w[0] ? 0 : 0.6); if (d < least) { least = d; r = v; } }
    if (fixed.size > 500) fixed.clear();
    fixed.set(w, r);
  }
  return r;
}

const foeOf = (s: string, c: Cast): Foe | null => {
  const one = /#(\S+)/.exec(s);
  if (one) return { id: one[1] };
  const side = c.teams.find((t) => new RegExp(`\\b${t}s?\\b`).test(s));
  return side ? { team: side } : null;
};
const mateOf = (s: string): { mate?: string } => { const m = /@(\S+)/.exec(s); return m ? { mate: m[1] } : {}; };

/** One thing said, without the names it was said to. */
function read(s: string, asks: boolean, c: Cast): TeamOrder | null {
  const is = (re: RegExp) => re.test(s), foe = () => foeOf(s, c);
  if (!s) return null;
  // Short answers.
  if (is(/^(yes|okay|sure|alright|aight|bet|fine|got it|on it|on my way|omw|will do|coming|i am coming|of course|yes please|yes okay|okay sure|deal|agreed|true|roger|copy)( then| thanks| please)?$/)) return { do: 'yes' };
  if (is(/^(no|never|cant|i cant|no way|not now|busy|i am busy|no thanks|no thank you|not really|i dont want to|later|maybe later|dont want to)$/)) return { do: 'no' };
  if (is(/\b(be quiet|shut up|stop talking|stop chatting|stfu|silence|quiet|dont talk)\b/)) return { do: 'quiet' };
  if (is(/\b(talk again|you can talk|speak|start talking)\b/)) return { do: 'loud' };

  // Questions.
  const q = (asks || is(/^(where|what|who|how|are|do|does|is|which|any)\b/)) && !is(/^who has\b/);
  if (q) {
    if (is(/\bwhat (can|do) you (do|understand|know)\b|\bwhat (can|should) i (say|write|ask)\b|^(commands|orders)$/)) return { do: 'ask', about: 'can' };
    if (is(/\bwhere (are |is )?(you|you at|everyone|everybody|my team|our team|@\S+)( guys| at)?$/)) return { do: 'ask', about: 'where' };
    if (is(/\b(where|see|spot|hear)\b.*\b(they|them|enem(y|ies)|anyone|anybody|someone|hunter|runners?|he|she|others?|teams?)\b|\bwhere\b/) || (is(/\b(where|see)\b/) && foe())) return { do: 'ask', about: 'foes' };
    if (is(/\bhealth\b|\bare you (hurt|okay|alright|low|good|alive)\b|\bhow are you\b|^you (okay|good|alright)$/)) return { do: 'ask', about: 'health' };
    if (is(/\b(how many|who is|whos|anyone|anybody)\b.*\b(left|alive|remaining|up)\b/)) return { do: 'ask', about: 'left' };
    if (is(/\bwhat (should|do|can|are|will) (i|we)\b|\b(the|our) plan\b|\bwhat now\b|\bwhere (should|do) (i|we)\b/)) return { do: 'ask', about: 'plan' };
    if (is(/\bwhat (are )?(you|everyone|@\S+) (doing|up to|going)\b|\bwhere (are )?you going\b/)) return { do: 'ask', about: 'doing' };
    if (is(/\bwhat (do|did|have|is) (you|your)( have| got| get| carrying| gear| kit| inventory)?\b|\bwhat (have you|you) got\b|\bwhich kit\b/)) return { do: 'ask', about: 'have' };
    if (is(/\b(who|what) are you\b|\bare you (a )?(bot|ai|real|human|robot)\b/)) return { do: 'ask', about: 'who' };
  }

  // Who hunts (Parkour Tag), and the kits (Battle Box).
  if (is(/\b(you|@\S+) (hunt|be hunter|be the hunter|chase|are (the )?hunter|can hunt|should hunt|go hunter)\b|\bring the bell\b|^(be )?(the )?hunter$/)) return { do: 'hunter', you: true };
  if (is(/\b(i|me) (will |want to |am |can |wanna |should )?(hunt|be hunter|be the hunter|hunting|hunter|the hunter)\b|\blet me hunt\b|\bmy turn\b/)) return { do: 'hunter', you: false };
  const kit = s.split(' ').find((w) => w in KITS && (w === KITS[w] || is(/\b(kit|be|use|play|pick|choose|take)\b/)));
  if (kit && (is(/\b(take|be|use|pick|go|get|choose|play|kit|you|switch)\b/) || s === kit)) return { do: 'kit', kit: KITS[kit] };

  // Not that.
  if (is(/\b(dont|stop|no|quit) (attack|fight|push|rush|chas|hunt|kill)/)) return { do: 'back' };
  if (is(/\b(stop|dont|quit) follow/)) return { do: 'free' };
  if (is(/\b(dont|never) (die|lose|leave me)\b/)) return { do: 'follow' };

  // Something to be handed over.
  const thing = THINGS.find(([re]) => re.test(s))?.[1];
  if (is(/\b(heal|healing)\b/) && !is(/\bhealer\b/)) return { do: 'heal', ...mateOf(s) };
  if (is(/^i am (so |really )?(hungry|starving)$/)) return { do: 'give', what: 'food' };
  if (thing && is(/\b(give|throw|pass|share|spare|lend|hand|need|can i (have|get)|got any|have any|got|extra|want|who has|drop (me|us|your|some|@\S+))\b/) && !is(/\b(get|find|loot|open) (some |your |more )?(armor|gear|stuff|items|loot|things?|weapons?|blocks?)\b/)) return { do: 'give', what: thing, ...mateOf(s) };

  if (is(/\b(crate|airdrop|air drop|supply|care package|the drop|the beam)\b/)) return { do: 'crate' };
  if (is(/\b(enchant|enchanting|enchantment)\b|\btable\b/)) return { do: 'table' };
  if (is(/\b(split|spread|separate)\b|\bdifferent (ways?|directions?|places)\b|\baway from me\b/)) return { do: 'split' };

  // Under somebody's wing.
  if (is(/\b(help|save|cover|protect|defend|guard|backup|back up|sos|escort)\b/) && !is(/\bguard (here|this|it)\b/)) return { do: 'help', ...mateOf(s) };
  if (is(/\b(on|behind|after|hitting|attacking|chasing|hunting|shooting) (me|us)\b/) && (is(/\b(he|she|they|is|are|one|two|three|four|someone|somebody|guy|guys|enem(y|ies)|hunter|all)\b/) || foe())) return { do: 'help' };
  if (is(/\bi am (dying|low|almost dead|nearly dead|dead soon|getting (hit|attacked|jumped|chased|killed))\b|\bi am (hurt|weak)\b/)) return { do: 'help' };
  if (is(/\b(follow|with me|stick (with|to)|stay (with|close|near|by)|come with|come along|regroup|group up|together|stack up|team up|go with)\b/)) return { do: 'follow', ...(is(/\b(follow|with|to) @/) ? mateOf(s) : {}) };
  if (is(/\b(come|get) (here|over|back here|back to me|to me|on over)\b|^come( on)?$|\bover here\b|^(everyone |all )?(here|to me|on me)$|\btp to me\b/)) return { do: 'come' };

  // Off, or not from the spot.
  if (is(/\b(do what(ever)? you|your (own )?thing|free|nevermind|never mind|cancel|forget it|carry on|as you like|on your own|whatever you|continue|keep going|go on|you can go|do you)\b/)) return { do: 'free' };
  if (is(/^(back|run|hide|escape|retreat|away|flee|leave)\b|\b(fall back|get back|go back|move back|pull back|back off|back up|retreat|run away|get out|get away|hide|escape|be careful|watch out|disengage|stay back|stay alive|stay safe)\b/)) return { do: 'back' };
  if (is(/\b(stay|wait|hold|freeze|camp|stand still|dont move|stop|guard (here|this|it)|chill|one sec|hold on)\b/)) return { do: 'stay' };

  // At them.
  if (!is(/\bchests?\b|\bloot\b/) && is(/\b(attack|kill|fight|target|focus|hit|shoot|eliminate|chase|tag|destroy|take (out|down)|go (for|after|at)|get (them|him|her|#\S+)|jump (them|him|her|on|#\S+)|finish|smash|hunt)\b/) || (is(/\b(get|push|rush|go|charge)\b/) && foe())) return { do: 'attack', foe: foe() };
  if (is(/\b(wool|fill|cap|capture|colou?r)\b|\bplace (it|them|your|the|blocks)\b/)) return { do: 'wool' };
  if (is(/\bleft\b/)) return { do: 'left' };
  if (is(/\bright\b/) && !is(/\bright (now|here|there)\b/)) return { do: 'right' };
  if (is(/\bmiddle\b|\binside the border\b|\b(the )?border\b/)) return { do: 'middle' };
  if (is(/\b(loot|chests?|gear up|armor up|(get|find|open|grab|search|need to get|look for)\b.*\b(armor|stuff|gear|items?|things?|weapons?|better|loot|blocks?|food|swords?|helmets?))\b/)) return { do: 'loot' };
  if (is(/\b(push|rush|charge|go in|let us go|go go|engage|all in|send it)\b|^(go|now)( now)?$/)) return { do: 'attack', foe: null };

  // And just words.
  if (is(/\b(thanks|thank you|appreciate)\b/)) return { do: 'social', kind: 'thanks' };
  if (is(/\b(stupid|dumb|idiot|trash|useless|sucks?|bad bot|noob|worst|hate you|annoying|garbage|so bad|you are bad|terrible)\b/)) return { do: 'social', kind: 'insult' };
  if (is(/^(gg|ggs|good game|wp|well played)\b/)) return { do: 'social', kind: 'gg' };
  if (is(/\b(good|great|nice|awesome|amazing|perfect|cool|sick|wow|well done|brilliant|insane|cracked|goated|goat|the best|clean|beast)\b/)) return { do: 'social', kind: 'praise' };
  if (is(/\b(sorry|my bad|oops|my fault)\b/)) return { do: 'social', kind: 'sorry' };
  if (is(/\blove you\b|\bbest friends?\b/)) return { do: 'social', kind: 'love' };
  if (is(/\bjoke\b|\bfunny\b/)) return { do: 'social', kind: 'joke' };
  if (is(/\b(lol|lmao|haha+|hehe|xd|rofl)\b/)) return { do: 'social', kind: 'laugh' };
  if (is(/\b(bye|goodbye|see you|cya|gtg|goodnight)\b/)) return { do: 'social', kind: 'bye' };
  if (is(/\b(hello|good (morning|evening)|what is up|greetings)\b/)) return { do: 'social', kind: 'hello' };
  return null;
}

/** Everything somebody writes to their side: to whom, and what is asked of them. Where names come first, each gets what follows theirs. */
export function hearTeam(text: string, cast: Cast): Said[] {
  const asks = /\?/.test(text);
  let s = ` ${text.toLowerCase().replace(/\[bot\]/g, ' ').replace(/['’`]/g, '').replace(/[!?"()<>:*@#]/g, ' ').replace(/[;\n]|\.(?=\s|$)/g, ' then ').replace(/,/g, ' , ').replace(/\s+/g, ' ')} `;
  // Names first: what they are called is not to be taken for a slip. `@`: of one's own, `#`: of the others.
  for (const [all, mark] of [[cast.mates, '@'], [cast.foes, '#']] as const) for (const { id, name } of all) {
    const low = name.toLowerCase().replace(/^\[bot\] ?|#\d+$/g, '').replace(/['’`]/g, '');
    // (Nobody is called by a word of every line, as somebody named "You" would be.)
    if (!low || COMMON.has(low) || KNOWN.has(low) || low in SHORT || low in TEAMS) continue;
    while (s.includes(` ${low} `)) s = s.replace(` ${low} `, ` ${mark}${id} `);
    if (s.includes(` ${low}s `) && low.length > 2) s = s.replace(` ${low}s `, ` ${mark}${id} `);
    if (low.length < 4 || low.includes(' ') || mark === '#' || s.includes(`@${id} `)) continue;
    const w = s.trim().split(' ').slice(0, 2).find((k) => k.length > 3 && /^[a-z]+$/.test(k) && !KNOWN.has(k) && !COMMON.has(k) && !(k in SHORT) && !(k in TEAMS) && !(k in KITS) && apart(k, low) === 1);
    if (w) s = s.replace(` ${w} `, ` @${id} `);
  }
  s = ` ${s.trim().split(' ').map((w) => SHORT[w] ?? w).join(' ').split(' ').map(meant).join(' ')} `;
  const every = / (everyone|everybody|all of you|you all|yall|guys|bots|both of you|you (?:two|three|both)|all bots|you guys|boys|team)(?= )/;
  let all = false;
  if (!/ (my|our|red|blue|green|yellow|orange|purple|cyan|pink|white|other|enemy|which|what) team /.test(s) && every.test(s) && !/ (where|how many) /.test(s)) { all = true; s = s.replace(every, ' ').replace(/\s+/g, ' '); }
  // Whom it is about, and whom it is to: "help Ash" is not said to Ash.
  const about = /^(help|cover|heal|follow|protect|defend|save|guard|with|give|to|escort|pass|where|is|about|like)$/;
  const words = s.trim().split(' '), parts: { to: string[]; words: string[] }[] = [{ to: [], words: [] }];
  words.forEach((w, i) => {
    let now = parts[parts.length - 1];
    if (w.startsWith('@') && !about.test(words[i - 1] ?? '')) {
      // A name after something was said to somebody else begins anew; at the very end it says to whom all of it was.
      const rest = words.slice(i + 1).some((v) => !v.startsWith('@') && !/^(,|and|then|please)$/.test(v));
      if (now.words.some((v) => !/^(,|and|then|hello|okay|please)$/.test(v)) && rest) parts.push(now = { to: [], words: [] });
      now.to.push(w.slice(1));
    } else now.words.push(w);
  });
  const out: Said[] = [];
  for (const p of parts) {
    const line = p.words.join(' ').replace(/ ?, ?/g, ' , ').replace(/^( , |and |then )+|( , | and| then)+$/g, '').trim();
    const orders: TeamOrder[] = [], bits = ` ${line} `.split(/ (?:,|then|and then|after that) | and (?=(?:follow|stay|wait|come|go|guard|protect|cover|attack|kill|fight|help|give|drop|get|take|fill|push|run|hide|open|loot|dont|heal)\b)/).map((b) => b.trim()).filter(Boolean);
    for (const b of bits) {
      const bare = b.replace(/^((and|hello|okay|please|can you|could you|will you|would you|you should|you need to|you have to|i need you to|i want you to|you|now|so|bro|dude|man|just|quick|hurry|come on|quickly)( |$))+(?=\S)/, '').replace(/ (please|now|quick|quickly|fast|bro|dude|man|thanks)$/g, '');
      // (Without the trimmings first, and if that means nothing, as it stands.)
      const o = read(b, asks, cast) ?? read(bare, asks, cast), r = bare !== b ? read(bare, asks, cast) : null;
      const best = r && r.do !== 'social' && (!o || o.do === 'social' || o.do === 'yes') ? r : o;
      if (best && !orders.some((x) => JSON.stringify(x) === JSON.stringify(best))) orders.push(best);
    }
    // A word of thanks or a hello before an order needs no answer of its own.
    const real = orders.filter((o) => o.do !== 'social' && o.do !== 'yes');
    if (p.to.length || line) out.push({ to: p.to.length ? p.to : null, all, orders: real.length ? real : orders.slice(0, 1), lost: !orders.length && !!line });
  }
  return out;
}
