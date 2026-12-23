/**
 * A basic language filter. It hides swearing and slurs from whoever has it
 * on (everyone, until they turn it off), and keeps them out of names, which
 * nobody can turn off. The words are written shifted by 13 letters, so that
 * reading this file is not the price of maintaining it.
 */
const back = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97)).split(' ');
/** Hidden wherever a word begins with them. */
const STEMS = back('fuvg ohyyfuvg shpx zbgureshpx ovgpu phag nffubyr nefrubyr qvpxurnq pbpxfhpx jnaxre juber fyhg chffl onfgneq cbea qvyqb oybjwbo unaqwbo wvmm gjng obyybpx');
/** Hidden only as whole words: each is part of innocent ones. */
const WHOLE = new Set(back('nff nefr qvpx pbpx phz gvg gvgf nany nahf cravf intvan frk frkl qnza cvff cvffrq penc encr encvfg encrf encrq snt qlxr xlf ahqr ahqrf ubeal uragnv'));
/** Hidden with anything round them. */
const SLURS = back('avttre avttn snttbg ergneq genaal xvxr puvax fcvp jrgonpx tbbx cnxv');
/** Words that begin like a stem and mean no harm. */
const FINE = /^(pussycats?|pussywillow|shitt?akes?|spic(e|es|ed|y|ing|ier|iest)|chinks|retardants?)$/;

const LOOKALIKES: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't' };

/** Letters as they are meant: accents off, digits read as letters, long rows of one letter cut to one or two. */
function plain(word: string): string[] {
  const letters = [...word.normalize('NFKD').toLowerCase()].map((c) => LOOKALIKES[c] ?? c).filter((c) => c >= 'a' && c <= 'z').join('');
  return [letters, letters.replace(/(.)\1+/g, '$1'), letters.replace(/(.)\1{2,}/g, '$1$1')];
}

function foul(word: string): boolean {
  if (FINE.test(word.toLowerCase().replace(/[^a-z]/g, ''))) return false;
  return plain(word).some((w) => WHOLE.has(w) || STEMS.some((s) => w.startsWith(s)) || SLURS.some((s) => w.startsWith(s) || (s.length > 5 && w.includes(s))));
}

/** The text with foul words starred out. */
export function clean(text: string): string {
  const words = text.replace(/\S+/g, (w) => {
    // (What ends the sentence is no part of the word.)
    const end = /[.,;:!?)\]"']*$/.exec(w)![0], word = w.slice(0, w.length - end.length);
    return foul(word) || foul(w) ? '*'.repeat([...word].length) + end : w;
  });
  // Letters spelled out one by one: "f u c k".
  return words.replace(/(?<!\S)(?:\S[ ._-]){2,}\S(?!\S)/g, (run) => (foul(run.replace(/[ ._-]/g, '')) ? run.replace(/[^ ]/g, '*') : run));
}

/** May this be a name? Names have no spaces to tell words apart, so every stretch of one is looked at. */
export function decent(name: string): boolean {
  if (clean(name) !== name) return false;
  const parts = name.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s_\-.0-9]+/);
  if (foul(name.replace(/^[xX_\d]+|[xX_\d]+$/g, ''))) return false;
  if (parts.some((p) => p && foul(p)) || foul(name.replace(/[\s_\-.]+/g, ''))) return false;
  return !plain(name).some((w) => [...STEMS, ...SLURS].some((s) => s.length > 4 && w.includes(s)));
}
