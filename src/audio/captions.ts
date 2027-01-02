/**
 * What a sound is, in words, for those who read it instead of hearing it
 * (vanilla Options > Music & Sounds > Show Subtitles). Made from the name of
 * the sound: who makes it, and what it does.
 */
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const plain = (s: string): string => s.replace(/_/g, ' ');

/** What a creature does when it makes this noise. */
const DOES: Record<string, string> = {
  ambient: 'calls', ambient_water: 'calls', ambient_land: 'calls', worried_ambient: 'worries', idle: 'breathes', hurt: 'is hurt', hurt_small: 'is hurt', hurt_land: 'is hurt', death: 'dies', death_small: 'dies', death_land: 'dies',
  attack: 'attacks', bite: 'bites', sting: 'stings', warning: 'warns', warn: 'warns', growl: 'growls', angry: 'gets angry', roar: 'roars', scream: 'screams', eat: 'eats', drink: 'drinks', milk: 'gets milked', shear: 'is shorn',
  swim: 'swims', splash: 'splashes', flop: 'flops', flap: 'flaps', fly: 'flies', jump: 'jumps', long_jump: 'jumps', land: 'lands', shoot: 'shoots', throw: 'throws', spit: 'spits', teleport: 'teleports', dash: 'dashes', dash_ready: 'is ready to dash',
  celebrate: 'cheers', yes: 'agrees', no: 'disagrees', trade: 'trades', happy: 'is happy', angered: 'gets angry', retreat: 'retreats', converted_to_zombified: 'turns', sniff: 'sniffs', sit: 'sits down', stand: 'gets up', whine: 'whines', purr: 'purrs',
  cast_spell: 'casts a spell', prepare_attack: 'prepares an attack', prepare_summon: 'prepares to summon', primed: 'hisses', explode: 'blows up', twitch: 'twitches', spawn: 'appears', charge: 'charges', idle_ground: 'whirrs', idle_air: 'whirrs', slide: 'slides',
  squish: 'squishes', squish_small: 'squishes', squirt: 'squirts', lay_egg: 'lays an egg', egg: 'lays an egg', hatch: 'hatches', puff_up: 'puffs up', blow_out: 'deflates', heartbeat: 'has a heartbeat', listening: 'takes notice', nearby_close: 'comes near', nearby_closer: 'comes nearer', emerge: 'comes out', dig: 'digs', saddle: 'is saddled', armor: 'is given armor', chest: 'is given a chest', gallop: 'gallops', fall: 'falls', transform: 'changes', open: 'opens', close: 'closes', levelup: 'Level rises', tongue: 'sticks out its tongue', croak: 'croaks', sweep: 'swings its claws', hunt: 'hunts',
};
/** What a block or a thing does. */
const HAPPENS: Record<string, string> = {
  open: 'opens', close: 'closes', break: 'breaks', place: 'is placed', fall: 'falls', extinguish: 'goes out', click_on: 'clicks', click_off: 'clicks', click: 'clicks', activate: 'starts', deactivate: 'stops', ambient: 'hums', fire_crackle: 'crackles', crackle: 'crackles',
  use: 'is used', land: 'lands', destroy: 'is destroyed', extend: 'moves', contract: 'moves', fill: 'fills', empty: 'empties', launch: 'is launched', shoot: 'shoots', hit: 'hits', hit_land: 'hits', eat: 'is eaten', bell: 'rings', resonate: 'hums', chime: 'chimes', dispense: 'dispenses', fail: 'clicks',
  craft: 'crafts', warp: 'warps', trigger: 'is triggered', travel: 'whooshes', throw: 'is thrown', retrieve: 'is reeled in', splash: 'splashes', lock: 'locks', flap: 'flaps', equip: 'is put on', primed: 'hisses', explode: 'bursts', blast: 'bursts', twinkle: 'twinkles', block: 'blocks', brew: 'bubbles', enchant: 'is used', page_turn: 'rustles', put: 'is put down', spawn_item: 'gives something', eject_item: 'gives something', step: 'creaks', bubble_pop: 'Bubbles pop', wax_on: 'is waxed', scrape: 'is scraped', strip: 'is stripped', till: 'tills', flatten: 'flattens', break_blade: 'breaks', shear: 'snip', turn_page: 'rustles', insert: 'takes something', take_result: 'is used',
};
/** Those with words of their own. */
const WHOLE: [RegExp, string][] = [
  [/^block\.note_block\./, 'Note block plays'], [/^music_disc\./, 'Music plays'], [/^(music|ui)\./, ''], [/^ambient\.(underwater\.(enter|exit))/, 'Splashing'], [/^ambient\.cave/, 'Eerie noise'], [/^ambient\.underwater/, ''], [/^ambient\./, 'Eerie noise'],
  [/^weather\.rain/, 'Rain falls'], [/thunder$/, 'Thunder roars'], [/lightning_bolt\.impact/, 'Lightning strikes'],
  [/^block\.[a-z_]+\.step$|^entity\.[a-z_]+\.step$/, 'Footsteps'], [/^block\.[a-z_]+\.break$/, 'Block broken'], [/^block\.[a-z_]+\.place$/, 'Block placed'], [/^block\.[a-z_]+\.hit$/, 'Block breaking'], [/^block\.[a-z_]+\.fall$/, 'Something falls on a block'],
  [/^entity\.player\.attack/, 'Attack'], [/^entity\.player\.(small_fall|big_fall)/, 'Something falls'], [/^entity\.player\.levelup/, 'Player dings'], [/^entity\.player\.burp/, 'Burp'], [/^entity\.player\.hurt/, 'Player hurts'],
  [/^entity\.generic\.explode/, 'Explosion'], [/^entity\.generic\.eat/, 'Eating'], [/^entity\.generic\.drink/, 'Sipping'], [/^entity\.generic\.extinguish/, 'Fire extinguished'], [/^entity\.generic\.(splash|swim)/, 'Splashing'], [/^entity\.item\.pickup/, 'Item plops'], [/^entity\.item\.break|^item\.break/, 'Item breaks'], [/experience_orb/, 'Experience gained'],
  [/^item\.trident\.throw/, 'Trident clangs'], [/^item\.trident\.hit_ground/, 'Trident vibrates'], [/^item\.trident\.hit/, 'Trident stabs'], [/^item\.trident\.return/, 'Trident returns'], [/^item\.trident\.riptide/, 'Trident zooms'], [/^item\.trident\.thunder/, 'Trident thunder cracks'], [/^entity\.drowned\.shoot/, 'Drowned throws trident'],
  [/^entity\.arrow\.shoot|^item\.bow\.shoot/, 'Arrow fired'], [/^entity\.arrow\.hit_player/, 'Player hit'], [/^entity\.arrow\.hit/, 'Arrow hits'], [/^item\.armor\.equip/, 'Gear equips'], [/^item\.elytra\.flying/, 'Swoosh'], [/^item\.totem/, 'Totem activates'], [/^item\.bucket\.(fill|empty)/, 'Bucket $1'],
  [/^block\.portal\.ambient/, 'Portal whooshes'], [/^block\.portal/, 'Portal noise'], [/^block\.fire\.ambient/, 'Fire crackles'], [/^block\.lava\.pop/, 'Lava pops'], [/^block\.lava/, 'Lava'], [/^block\.water\.ambient/, 'Water flows'], [/^block\.bubble_column/, 'Bubbles'], [/^block\.beacon\.(.*)$/, 'Beacon'],
  [/^entity\.tnt\.primed/, 'TNT fizzes'], [/^entity\.firework_rocket/, 'Firework'],
];

const known = new Map<string, string | null>();
/** The words for a sound, or null where it has none. */
export function captionOf(name: string): string | null {
  let c = known.get(name);
  if (c === undefined) known.set(name, c = make(name));
  return c;
}
function make(name: string): string | null {
  for (const [re, text] of WHOLE) { const m = re.exec(name); if (m) return text ? text.replace('$1', m[1] === 'fill' ? 'fills' : 'empties') : null; }
  const [kind, who, ...rest] = name.split('.'), act = rest[rest.length - 1];
  if (!who || !act) return null;
  if (/^(loop|additions|mood|music)$/.test(act)) return null;
  if (kind === 'entity') return `${title(who)} ${DOES[act] ?? HAPPENS[act] ?? `is heard (${plain(act)})`}`;
  return `${title(who)} ${HAPPENS[act] ?? DOES[act] ?? plain(act)}`;
}
