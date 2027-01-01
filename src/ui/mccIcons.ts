/** The small drawings of the minigames' screens, pixel by pixel. `t`: the colour of a side, `d` darker, `l` lighter. */
const INK: Record<string, string> = { k: '#16161c', w: '#f4f4f6', g: '#a9adb8', s: '#6c707c', y: '#ffd84a', h: '#fff3a8', o: '#c98a1c', b: '#8a5a2c', r: '#ff6b5e', e: '#7dff5a' };
const ART = {
  sword: ['.......ww', '......wgw', '.....wgw.', '....wgw..', 'k..wgw...', 'kkwgw....', '.kkw.....', 'b.kkk....', 'bb.......'],
  skull: ['.wwwwwww.', 'wwwwwwwww', 'wkkwwwkkw', 'wkkwwwkkw', 'wwwwkwwww', '.wwwwwww.', '.wkwkwkw.', '.gwgwgwg.'],
  person: ['..ttttt..', '..tktkt..', '..ttttt..', '...ddd...', '.ttttttt.', 't.ttttt.t', 't.ddddd.t', '..tt.tt..', '..dd.dd..'],
  shield: ['kkkkkkkkk', 'kllttttdk', 'kltttttdk', 'kltttttdk', 'kltttttdk', '.kltttdk.', '.kltttdk.', '..kltdk..', '...kkk...'],
  hand: ['...ww....', '...ww.w..', '.w.ww.ww.', '.wwwwwww.', '..wwwwww.', '.gwwwwww.', '.ggwwwww.', '..gggwg..', '...ttt...'],
  boot: ['.bbbb....', '.bbbb....', '.bbbb....', '.bbbbb...', '.bbbbbbb.', '.bbbbbbbb', '.kkkkkkkk'],
  down: ['...ww....', '...ww....', '...ww....', '.wwwwww..', '..wwww...', '...ww....', 'gggggggg.'],
  coin: ['...oo...', '..oyyo..', '.oyhyyo.', 'oyhyyyyo', 'oyyyyyoo', '.oyyyoo.', '..oyoo..', '...oo...'],
  coin2: ['...oo...', '...yo...', '..ohyo..', '..hyyo..', '..yyoo..', '..oyoo..', '...oo...', '...oo...'],
  coin3: ['...oo...', '...oo...', '...ho...', '...yo...', '...yo...', '...yo...', '...oo...', '...oo...'],
  crown: ['y...y...y', 'yy.yyy.yy', 'yyyyyyyyy', 'yhyyryyhy', 'yyyyyyyyy', 'ooooooooo'],
  flag: ['s.wkwkwk.', 'skwkwkwk.', 's.wkwkwk.', 'skwkwkwk.', 's........', 's........', 's........', 's........'],
  hen: ['...rr....', '..wwww...', '..wkww...', '.ooww.w..', '..rwwwwww', '..wwwwwww', '..wwwgww.', '...wwww..', '...o.o...'],
  bolt: ['....yyy', '...yyy.', '..yyy..', '.yyyyyy', '...yyy.', '..yyo..', '.yyo...', 'yo.....'],
  spark: ['...y...', '...y...', '..yhy..', 'yyhwhyy', '..yhy..', '...y...', '...y...'],
} as const;
export type MccIcon = keyof typeof ART;

const made = new Map<string, string>();
const shade = (css: string, k: number): string => { const n = parseInt(css.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : 255 - (255 - v) * (2 - k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
/** One of them as the address of a picture. */
export function mccIcon(name: MccIcon, team = '#ffffff'): string {
  const key = `${name}${team}`;
  let url = made.get(key);
  if (url) return url;
  const art: readonly string[] = ART[name], w = Math.max(...art.map((r) => r.length)), c = document.createElement('canvas'), g = (c.width = w, c.height = art.length, c.getContext('2d')!);
  art.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = ch === 't' ? team : ch === 'd' ? shade(team, 0.62) : ch === 'l' ? shade(team, 1.5) : INK[ch]; g.fillRect(x, y, 1, 1); }));
  made.set(key, url = c.toDataURL());
  return url;
}
export const mccImg = (name: MccIcon, team?: string): string => `<img class="mi" src="${mccIcon(name, team)}" alt="">`;
