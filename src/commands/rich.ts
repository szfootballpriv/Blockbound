import type { Reader } from './reader';

/** Text with colours, piece by piece. */
export interface Run { s: string; c?: string; b?: 1; i?: 1; u?: 1; x?: 1; /** Garbled. */ k?: 1; /** Clicking it writes this into the chat, or runs it. */ fill?: string; run?: string; /** Shown when pointed at. */ tip?: string; /** Clicking it in a book opens this page (1 is the first). */ page?: number }
export type Rich = Run[];

/** The sixteen colours of text. */
export const TEXT_COLOURS: Record<string, string> = {
  black: '#000000', dark_blue: '#0000AA', dark_green: '#00AA00', dark_aqua: '#00AAAA', dark_red: '#AA0000', dark_purple: '#AA00AA', gold: '#FFAA00', gray: '#AAAAAA',
  dark_gray: '#555555', blue: '#5555FF', green: '#55FF55', aqua: '#55FFFF', red: '#FF5555', light_purple: '#FF55FF', yellow: '#FFFF55', white: '#FFFFFF',
};

export const say = (s: string, more: Partial<Run> = {}): Rich => [{ s, ...more }];
export const plain = (t: Rich | string): string => (typeof t === 'string' ? t : t.map((r) => r.s).join(''));
/** `lay\`Gave ${n} ${what}\``: strings and rich text in one. */
export function lay(parts: TemplateStringsArray, ...with_: (string | number | Rich)[]): Rich {
  const out: Rich = [];
  parts.forEach((s, i) => { if (s) out.push({ s }); const w = with_[i]; if (w !== undefined) { if (Array.isArray(w)) out.push(...w); else out.push({ s: String(w) }); } });
  return out;
}

/** A value as written in a command (SNBT, of which JSON is a part). */
export type Value = string | number | boolean | Value[] | { [k: string]: Value };
export function readValue(r: Reader): Value {
  r.spaces();
  const c = r.peek();
  if (c === '{') {
    r.skip();
    const out: { [k: string]: Value } = {};
    for (r.spaces(); r.peek() !== '}'; ) {
      r.spaces();
      const key = r.peek() === '"' || r.peek() === "'" ? r.quoted() : r.take(/[0-9A-Za-z_\-.+]/);
      if (!key) throw r.error('Expected key');
      r.spaces(); r.expect(':'); 
      out[key] = readValue(r);
      r.spaces();
      if (r.peek() === ',') { r.skip(); continue; }
      if (r.peek() !== '}') throw r.error("Expected ',' or '}'");
    }
    r.skip();
    return out;
  }
  if (c === '[') {
    r.skip();
    // [I; 1, 2]
    if (/^[BIL];/.test(r.rest)) r.skip(2);
    const out: Value[] = [];
    for (r.spaces(); r.peek() !== ']'; ) {
      out.push(readValue(r));
      r.spaces();
      if (r.peek() === ',') { r.skip(); r.spaces(); continue; }
      if (r.peek() !== ']') throw r.error("Expected ',' or ']'");
    }
    r.skip();
    return out;
  }
  if (c === '"' || c === "'") return r.quoted();
  const s = r.take(/[0-9A-Za-z_\-.+#:/]/);
  if (!s) throw r.error('Expected value');
  if (s === 'true') return true;
  if (s === 'false') return false;
  const n = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)([bBsSlLfFdD]?)$/);
  return n ? Number(n[1]) : s;
}

const isMap = (v: Value | undefined): v is { [k: string]: Value } => !!v && typeof v === 'object' && !Array.isArray(v);
/** What only the place it is said at knows: names of those a selector finds, scores. */
export interface Fill { selector(s: string): string; score(name: string, objective: string): string }

/** A text component (vanilla Component) as pieces of text; `what` is wrong with it otherwise. */
export function richOf(v: Value, fill: Fill, from: Partial<Run> = {}): Rich {
  if (typeof v === 'string') return [{ ...from, s: v }];
  if (typeof v === 'number' || typeof v === 'boolean') return [{ ...from, s: String(v) }];
  if (Array.isArray(v)) { if (!v.length) return []; const [first, ...rest] = v, head = richOf(first, fill, from), as = isMap(first) ? styleOf(first, from) : from; return [...head, ...rest.flatMap((x) => richOf(x, fill, as))]; }
  const as = styleOf(v, from), out: Rich = [];
  const score = v.score;
  if (v.text !== undefined) out.push({ ...as, s: String(v.text) });
  else if (v.selector !== undefined) out.push({ ...as, s: fill.selector(String(v.selector)) });
  else if (isMap(score)) out.push({ ...as, s: fill.score(String(score.name ?? ''), String(score.objective ?? '')) });
  else if (v.translate !== undefined) {
    // (There is one language: what is to be put in goes in, the rest is said as it stands.)
    const put = Array.isArray(v.with) ? v.with.map((x) => plain(richOf(x, fill))) : [];
    let i = 0;
    out.push({ ...as, s: String(v.fallback ?? v.translate).replace(/%(?:(\d+)\$)?s/g, (_, n: string | undefined) => put[n ? Number(n) - 1 : i++] ?? '') });
  } else if (v.keybind !== undefined) out.push({ ...as, s: String(v.keybind) });
  if (Array.isArray(v.extra)) for (const x of v.extra) out.push(...richOf(x, fill, as));
  if (!out.length) throw new Error('Invalid chat component');
  return out;
}
function styleOf(v: { [k: string]: Value }, from: Partial<Run>): Partial<Run> {
  const out: Partial<Run> = { ...from };
  if (v.color !== undefined) { const c = String(v.color); if (c === 'reset') delete out.c; else if (TEXT_COLOURS[c]) out.c = TEXT_COLOURS[c]; else if (/^#[0-9a-fA-F]{6}$/.test(c)) out.c = c; else throw new Error(`Invalid color name: ${c}`); }
  for (const [k, to] of [['bold', 'b'], ['italic', 'i'], ['underlined', 'u'], ['strikethrough', 'x'], ['obfuscated', 'k']] as const) if (v[k] !== undefined) { if (v[k]) out[to] = 1; else delete out[to]; }
  const click = v.click_event ?? v.clickEvent, hover = v.hover_event ?? v.hoverEvent;
  if (isMap(click)) { const s = String(click.command ?? click.value ?? ''); if (click.action === 'suggest_command') out.fill = s; else if (click.action === 'run_command') out.run = s.startsWith('/') ? s : `/${s}`; else if (click.action === 'change_page') { const n = Math.floor(Number(click.page ?? click.value)); if (n >= 1) out.page = n; } }
  if (isMap(hover) && hover.action === 'show_text') out.tip = plain(richOf((hover.value ?? hover.contents ?? '') as Value, { selector: (s) => s, score: () => '' }));
  return out;
}
/** Text out of the network, or of a save: only what may be there. */
export function cleanRich(v: unknown, most = 4000): Rich {
  const out: Rich = [];
  let n = 0;
  for (const r of Array.isArray(v) ? (v as Partial<Run>[]) : []) {
    if (!r || typeof r.s !== 'string' || n >= most) continue;
    const s = r.s.slice(0, most - n);
    n += s.length;
    out.push({ s, ...(typeof r.c === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.c) ? { c: r.c } : {}), ...(r.b ? { b: 1 } : {}), ...(r.i ? { i: 1 } : {}), ...(r.u ? { u: 1 } : {}), ...(r.x ? { x: 1 } : {}), ...(r.k ? { k: 1 } : {}), ...(Number.isInteger(r.page) ? { page: r.page } : {}), ...(typeof r.fill === 'string' ? { fill: r.fill } : {}), ...(typeof r.run === 'string' ? { run: r.run } : {}), ...(typeof r.tip === 'string' ? { tip: r.tip } : {}) });
  }
  return out;
}
